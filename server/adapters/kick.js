import WebSocket from 'ws';
import { EventEmitter } from 'node:events';
import { makeMessage } from '../lib/message.js';

// Kick has no official public chat API, but the site itself reads chat over
// Pusher with a public app key. We resolve the channel's chatroom id, then
// subscribe to chatrooms.<id>.v2 and listen for ChatMessageEvent.
//
// NOTE: Kick rotates this app key occasionally. If chat stops connecting, grab
// the current one from a browser: open the channel → DevTools → Network → filter
// "pusher" → the ws URL is .../app/<THIS_KEY>?... Override it with KICK_PUSHER_KEY.
const PUSHER_KEY = process.env.KICK_PUSHER_KEY || '32cbd69e4b950bf97679';
const PUSHER_CLUSTER = process.env.KICK_PUSHER_CLUSTER || 'us2';
const PUSHER_URL = `wss://ws-${PUSHER_CLUSTER}.pusher.com/app/${PUSHER_KEY}?protocol=7&client=js&version=8.4.0&flash=false`;
const CHAT_EVENT = 'App\\Events\\ChatMessageEvent';

export class KickAdapter extends EventEmitter {
  constructor({ channel, chatroomId }) {
    super();
    this.channel = (channel || '').toLowerCase();
    this.chatroomId = chatroomId || null;
    this.ws = null;
    this.reconnectDelay = 2000;
    this.stopped = false;
    this.debug = process.env.KICK_DEBUG === '1';
  }

  async start() {
    if (!this.channel && !this.chatroomId) {
      this.emit('status', { source: 'kick', state: 'disabled', detail: 'set KICK_CHANNEL to enable' });
      return;
    }
    this.stopped = false;

    if (!this.chatroomId) {
      try {
        this.chatroomId = await this._resolveChatroomId();
      } catch (err) {
        this.emit('status', {
          source: 'kick',
          state: 'error',
          detail: `chatroom lookup failed (${err.message}). Set KICK_CHATROOM_ID to bypass.`,
        });
        this._reconnect();
        return;
      }
    }
    this._connect();
  }

  async _resolveChatroomId() {
    const res = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(this.channel)}`, {
      headers: {
        // Kick sits behind Cloudflare; a browser-like UA avoids most blocks.
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        Accept: 'application/json',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} — Cloudflare may be blocking server requests`);
    const data = await res.json();
    const id = data?.chatroom?.id;
    if (!id) throw new Error('chatroom.id missing in response');
    return id;
  }

  _connect() {
    this.emit('status', { source: 'kick', state: 'connecting', detail: `chatroom ${this.chatroomId}` });
    const ws = new WebSocket(PUSHER_URL);
    this.ws = ws;

    ws.on('open', () => {
      ws.send(JSON.stringify({
        event: 'pusher:subscribe',
        data: { auth: '', channel: `chatrooms.${this.chatroomId}.v2` },
      }));
    });

    ws.on('message', (raw) => {
      let frame;
      try { frame = JSON.parse(raw.toString()); } catch { return; }

      // KICK_DEBUG=1 → print everything on the wire except pings.
      if (this.debug && frame.event !== 'pusher:ping') {
        const preview = typeof frame.data === 'string' ? frame.data.slice(0, 160) : JSON.stringify(frame.data).slice(0, 160);
        console.log(`[kick:debug] event="${frame.event}" data=${preview}`);
      }

      switch (frame.event) {
        case 'pusher:connection_established':
          this.emit('status', { source: 'kick', state: 'connecting', detail: 'pusher socket up, subscribing…' });
          return;
        case 'pusher:ping':
          ws.send(JSON.stringify({ event: 'pusher:pong', data: {} }));
          return;
        case 'pusher:error': {
          let info = frame.data;
          try { info = typeof frame.data === 'string' ? JSON.parse(frame.data) : frame.data; } catch {}
          this.emit('status', {
            source: 'kick',
            state: 'error',
            detail: `pusher rejected (${info?.code ?? '?'}): ${info?.message || 'unknown'} — app key may be stale, set KICK_PUSHER_KEY`,
          });
          try { ws.close(); } catch {}
          return;
        }
        case 'pusher_internal:subscription_succeeded':
          this.reconnectDelay = 2000;
          this.emit('status', { source: 'kick', state: 'connected', detail: `chatroom ${this.chatroomId}` });
          return;
        case CHAT_EVENT: {
          let payload;
          try { payload = JSON.parse(frame.data); } catch { return; }
          this.emit('message', makeMessage({
            source: 'kick',
            username: payload?.sender?.username,
            color: payload?.sender?.identity?.color || null,
            text: payload?.content || '',
          }));
          return;
        }
      }
    });

    ws.on('close', () => this._reconnect());
    ws.on('error', (err) => {
      this.emit('status', { source: 'kick', state: 'error', detail: err.message });
      try { ws.close(); } catch {}
    });
  }

  _reconnect() {
    if (this.stopped) return;
    this.emit('status', { source: 'kick', state: 'reconnecting', detail: `${this.reconnectDelay}ms` });
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30000);
    setTimeout(() => {
      if (this.chatroomId) this._connect();
      else this.start();
    }, delay);
  }

  stop() {
    this.stopped = true;
    if (this.ws) try { this.ws.close(); } catch {}
  }
}
