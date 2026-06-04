// ── Backend connection ──────────────────────────────────────────────
// If you deploy the frontend and backend separately (e.g. frontend on Vercel,
// backend on your Umbrel behind a tunnel), set this to the backend's PUBLIC
// WebSocket URL. It must be wss:// (an https:// page cannot open a ws:// socket).
//
//   window.CHAT_WS_URL = "wss://chat.yourdomain.com/ws";        // Cloudflare Tunnel
//   window.CHAT_WS_URL = "wss://my-umbrel.tailXXXX.ts.net/ws";  // Tailscale Funnel
//
// Leave it empty for a single-host deploy (backend serves this page itself).
window.CHAT_WS_URL = "";
