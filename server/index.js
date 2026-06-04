import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

import { TwitchAdapter } from './adapters/twitch.js';
import { KickAdapter } from './adapters/kick.js';
import { XAdapter } from './adapters/x.js';
import { SimAdapter } from './adapters/sim.js';
import {
  TWITCH_HANDLES, TWITCH_LINES, KICK_HANDLES, KICK_LINES,
} from './lib/sim-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const DEMO = process.env.DEMO_SIMULATE_ALL === '1';

const app = express();
app.use(express.static(path.join(__dirname, '..', 'public')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// Keep a small backlog so a freshly-opened page isn't empty.
const BACKLOG_SIZE = 60;
const backlog = [];
const sourceStatus = { twitch: 'idle', kick: 'idle', x: 'idle' };

function broadcast(obj) {
  const data = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(data);
  }
}

function onMessage(msg) {
  backlog.push(msg);
  if (backlog.length > BACKLOG_SIZE) backlog.shift();
  broadcast({ type: 'message', message: msg });
}

function onStatus(s) {
  sourceStatus[s.source] = s.state;
  broadcast({ type: 'status', status: s });
  console.log(`[${s.source}]`.padEnd(10) + `${s.state}${s.detail ? ' — ' + s.detail : ''}`);
}

wss.on('connection', (client) => {
  client.send(JSON.stringify({ type: 'hello', sourceStatus, backlog }));
});

// Ping every client periodically. Browsers auto-reply with a pong, which counts
// as traffic — this keeps connections alive through proxies with idle timeouts
// (e.g. Cloudflare Tunnel closes idle WebSockets after ~100s).
const HEARTBEAT_MS = 30000;
const heartbeat = setInterval(() => {
  for (const client of wss.clients) {
    if (client.readyState === 1) { try { client.ping(); } catch {} }
  }
}, HEARTBEAT_MS);

// --- choose a source for each platform ---
// Real adapter if a channel is configured; simulated fallback only in DEMO mode.
function buildTwitch() {
  if (process.env.TWITCH_CHANNEL) return new TwitchAdapter({ channel: process.env.TWITCH_CHANNEL });
  if (DEMO) return new SimAdapter({ source: 'twitch', handles: TWITCH_HANDLES, lines: TWITCH_LINES });
  return new TwitchAdapter({ channel: '' }); // emits 'disabled'
}
function buildKick() {
  if (process.env.KICK_CHANNEL || process.env.KICK_CHATROOM_ID) {
    return new KickAdapter({ channel: process.env.KICK_CHANNEL, chatroomId: process.env.KICK_CHATROOM_ID });
  }
  if (DEMO) return new SimAdapter({ source: 'kick', handles: KICK_HANDLES, lines: KICK_LINES });
  return new KickAdapter({ channel: '' }); // emits 'disabled'
}

const adapters = [buildTwitch(), buildKick(), new XAdapter()];
for (const a of adapters) {
  a.on('message', onMessage);
  a.on('status', onStatus);
}

server.listen(PORT, () => {
  console.log(`\n  Unified Chat Aggregator  →  http://localhost:${PORT}\n`);
  console.log(`  twitch : ${process.env.TWITCH_CHANNEL || (DEMO ? 'simulated (demo)' : 'disabled — set TWITCH_CHANNEL')}`);
  console.log(`  kick   : ${process.env.KICK_CHANNEL || process.env.KICK_CHATROOM_ID || (DEMO ? 'simulated (demo)' : 'disabled — set KICK_CHANNEL')}`);
  console.log(`  x      : simulated\n`);
  for (const a of adapters) a.start();
});

function shutdown() {
  console.log('\nshutting down…');
  clearInterval(heartbeat);
  for (const a of adapters) a.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
