import http from 'node:http';
import crypto from 'node:crypto';

const port = Number(process.env.PORT || 8787);
const clientId = process.env.FIGMA_CLIENT_ID;
const clientSecret = process.env.FIGMA_CLIENT_SECRET;
const redirectUri = process.env.FIGMA_REDIRECT_URI;
const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173/';
const sessions = new Map();
const states = new Set();

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

function parseFrameUrl(value) {
  const url = new URL(value);
  const match = url.pathname.match(/\/design\/([^/]+)/);
  const nodeId = url.searchParams.get('node-id')?.replace('-', ':');
  if (!match || !nodeId) throw new Error('Use a Figma design link with a node-id parameter.');
  return { fileKey: match[1], nodeId };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/health') return send(res, 200, { ok: true });
  if (url.pathname === '/auth/figma') {
    if (!clientId || !clientSecret || !redirectUri) return send(res, 503, { error: 'Figma OAuth is not configured.' });
    const state = crypto.randomBytes(24).toString('hex');
    states.add(state);
    const auth = new URL('https://www.figma.com/oauth');
    auth.searchParams.set('client_id', clientId);
    auth.searchParams.set('redirect_uri', redirectUri);
    auth.searchParams.set('scope', 'file_content:read');
    auth.searchParams.set('state', state);
    auth.searchParams.set('response_type', 'code');
    res.writeHead(302, { location: auth.toString() });
    return res.end();
  }
  if (url.pathname === '/auth/figma/callback') {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    if (!code || !state || !states.delete(state)) return send(res, 400, { error: 'Invalid Figma OAuth callback.' });
    const tokenResponse = await fetch('https://api.figma.com/v1/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code, grant_type: 'authorization_code' })
    });
    if (!tokenResponse.ok) return send(res, 502, { error: 'Figma token exchange failed.' });
    const token = await tokenResponse.json();
    const sessionId = crypto.randomBytes(32).toString('hex');
    sessions.set(sessionId, { accessToken: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 });
    res.writeHead(302, { location: `${frontendUrl}?figma=connected`, 'set-cookie': `figma_session=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/` });
    return res.end();
  }
  if (url.pathname === '/api/figma/frame') {
    try {
      const sessionId = req.headers.cookie?.match(/(?:^|; )figma_session=([^;]+)/)?.[1];
      const session = sessions.get(sessionId);
      if (!session || session.expiresAt < Date.now()) return send(res, 401, { error: 'Connect Figma first.' });
      const { fileKey, nodeId } = parseFrameUrl(url.searchParams.get('url'));
      const response = await fetch(`https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}`, { headers: { authorization: `Bearer ${session.accessToken}` } });
      const body = await response.json();
      return send(res, response.status, body);
    } catch (error) { return send(res, 400, { error: error.message }); }
  }
  send(res, 404, { error: 'Not found' });
});

server.listen(port, () => console.log(`Figma OAuth server listening on http://localhost:${port}`));
