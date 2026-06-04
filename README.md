# Unified Chat Aggregator

Twitch + X + Kick chat merged into one real-time feed, with per-message source labels.
Built for the $10,000 Vibe Code Challenge.

A Node backend opens a live connection to each platform, normalizes every message to one
shape, and broadcasts it over a WebSocket to a single dark-themed web feed.

```
┌──────────┐   IRC/ws    ┌──────────────┐
│  Twitch  │────────────▶│              │
├──────────┤   Pusher    │   Node       │   WebSocket   ┌──────────┐
│  Kick    │────────────▶│  aggregator  │──────────────▶│  Web UI  │
├──────────┤  simulated  │ (normalizes) │   (one feed)  └──────────┘
│  X       │────────────▶│              │
└──────────┘             └──────────────┘
```

## Run it

```bash
npm install
cp .env.example .env      # then set TWITCH_CHANNEL / KICK_CHANNEL
npm start                 # → http://localhost:3000
```

Just want to see the full three-source UI immediately, no live channels?

```bash
DEMO_SIMULATE_ALL=1 npm start
```

Run the tests with `npm test`.

## How each source works

**Twitch — live, no credentials.** Twitch chat is plain IRC over WebSocket. The adapter
logs in anonymously (`justinfan…`), joins your channel, and parses `PRIVMSG` lines
(with tags for username color). Set `TWITCH_CHANNEL` to any public channel.

**Kick — live, unofficial.** Kick has no official public chat API, but the site reads chat
over Pusher with a public app key. The adapter resolves your channel's `chatroom.id`, then
subscribes to `chatrooms.<id>.v2` and listens for `ChatMessageEvent`. Set `KICK_CHANNEL`.
Kick sits behind Cloudflare, so if the server-side channel lookup ever returns 403, grab the
id from `https://kick.com/api/v2/channels/<slug>` and set `KICK_CHATROOM_ID` to skip it.

**X — simulated.** X has no free real-time chat stream, so this feed generates plausible
messages and tags every one with a small `sim` label (the UI never pretends it's live). To
make it real, swap `server/adapters/x.js` for a connector to the **X API v2 filtered-stream**
endpoint (paid tier) — keep emitting the same `makeMessage({ source: 'x', … })` shape and the
rest of the app works unchanged.

## Adding another platform

Every adapter is an `EventEmitter` that emits `message` (normalized via `lib/message.js`) and
`status`. Write a new one, wire it up in `server/index.js`, and the UI renders it for free.

## Structure

```
server/
  index.js              WS server + serves the UI + wires adapters
  adapters/
    twitch.js           anonymous IRC reader
    kick.js             Pusher chat reader
    x.js                simulated X feed
    sim.js              generic simulated source
  lib/
    parse-irc.js        IRCv3 line parser
    message.js          normalized message shape
    sim-data.js         sample handles/lines
public/
  index.html / styles.css / app.js   the feed
test/
  parse.test.js
```

## Deploying: backend on Umbrel + frontend on Vercel

The backend is a persistent WebSocket server, so it needs an always-on host (not
Vercel's serverless functions). A nice setup is the backend on your Umbrel and the
static frontend on Vercel.

**1. Backend on Umbrel.** Install the **Portainer** (or **Dockge**) app, then deploy
this repo's `docker-compose.yml` as a stack. Fill in `TWITCH_CHANNEL` and
`KICK_CHATROOM_ID`. It's stateless, so no volumes are needed; set restart to
`unless-stopped`.

**2. Expose it over HTTPS.** The Vercel page is served over HTTPS, so the browser can
only open a `wss://` socket — your LAN address won't do. Put the backend behind a
tunnel that gives you a public HTTPS hostname:
- **Cloudflare Tunnel** — run `cloudflared` on Umbrel → `wss://chat.yourdomain.com/ws`
  (needs a domain on Cloudflare, free; works behind CGNAT). A server-side heartbeat is
  built in to survive Cloudflare's ~100s idle-WebSocket timeout.
- **Tailscale Funnel** — Umbrel integrates Tailscale; Funnel gives a public
  `https://<machine>.<tailnet>.ts.net` with WebSocket support, no domain needed.

**3. Frontend on Vercel.** Deploy this repo (or just the `public/` folder). Set the
backend URL in `public/config.js`:
```js
window.CHAT_WS_URL = "wss://chat.yourdomain.com/ws";
```
That's the only change — everything else points there automatically.

> Single-host alternative: leave `CHAT_WS_URL` empty and deploy the whole repo to one
> WebSocket-friendly host (Railway / Render / Fly.io); the frontend then connects to
> the same host that served it.
