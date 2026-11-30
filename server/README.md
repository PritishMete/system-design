# Figma OAuth connection

The GitHub Pages frontend is static, so OAuth runs in this small companion server. Each browser receives its own HTTP-only session after signing in with Figma; access tokens are never sent to the frontend or committed to the repository.

1. Create a Figma OAuth app at `https://www.figma.com/developers/apps`.
2. Set its redirect URL to the value of `FIGMA_REDIRECT_URI`.
3. Copy `.env.example` to `.env` and fill in the OAuth values on the server host only.
4. Run `npm run oauth-server`.
5. Set the frontend build variable `VITE_FIGMA_CONNECT_URL` to `https://your-oauth-host.example.com/auth/figma`.

The server exposes `/auth/figma`, `/auth/figma/callback`, `/api/figma/frame`, and `/health`. Deploy it separately from the static GitHub Pages frontend (Render, Cloudflare Workers, or another HTTPS server).
