import WebSocket from 'ws';
import { EventEmitter } from 'node:events';
import { parseIRC } from '../lib/parse-irc.js';
import { makeMessage } from '../lib/message.js';

// Twitch chat is plain IRC over WebSocket. You can read any public channel
// anonymously by logging in as justinfan<random> with no token.
const TWITCH_WS = 'wss://irc-ws.chat.twitch.tv:443';

export class TwitchAdapter extends EventEmitter {
  constructor({ channel }) {
    super();
    this.channel = (channel || '').toLowerCase().replace(/^#/, '');
    this.ws = null;
    this.reconnectDelay = 2000;
    this.stopped = false;
  }

  start() {
    if (!this.channel) {
      this.emit('status', { source: 'twitch', state: 'disabled', detail: 'set TWITCH_CHANNEL to enable' });
      return;
    }
    this.stopped = false;
    this._connect();
  }

  _connect() {
    this.emit('status', { source: 'twitch', state: 'connecting', detail: `#${this.channel}` });
    const ws = new WebSocket(TWITCH_WS);
    this.ws = ws;

    ws.on('open', () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands'); // tags = color + display-name
      ws.send(`NICK justinfan${Math.floor(Math.random() * 80000 + 1000)}`); // anonymous
      ws.send(`JOIN #${this.channel}`);
      this.reconnectDelay = 2000;
      this.emit('status', { source: 'twitch', state: 'connected', detail: `#${this.channel}` });
    });

    ws.on('message', (raw) => {
      for (const line of raw.toString().split('\r\n')) {
        if (!line) continue;
        if (line.startsWith('PING')) { ws.send('PONG :tmi.twitch.tv'); continue; }

        const msg = parseIRC(line);
        if (msg.command !== 'PRIVMSG') continue;

        // /me messages are wrapped in \u0001ACTION … \u0001; the wrapper is NOT
        // counted in emote positions, so strip it before they're applied.
        let text = msg.trailing || '';
        const action = /^\u0001ACTION (.*)\u0001$/.exec(text);
        if (action) text = action[1];

        this.emit('message', makeMessage({
          source: 'twitch',
          username: msg.tags['display-name'] || (msg.prefix || '').split('!')[0],
          color: msg.tags.color || null,
          text,
          emotes: parseEmotesTag(msg.tags.emotes),
        }));
      }
    });

    ws.on('close', () => this._reconnect());
    ws.on('error', (err) => {
      this.emit('status', { source: 'twitch', state: 'error', detail: err.message });
      try { ws.close(); } catch {}
    });
  }

  _reconnect() {
    if (this.stopped) return;
    this.emit('status', { source: 'twitch', state: 'reconnecting', detail: `${this.reconnectDelay}ms` });
    setTimeout(() => this._connect(), this.reconnectDelay);
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30000);
  }

  stop() {
    this.stopped = true;
    if (this.ws) try { this.ws.close(); } catch {}
  }
}

// Twitch emote tag: "25:0-4,12-16/1902:6-10" → flat list of ranges.
// start/end are code-point indices into the message text (inclusive).
export function parseEmotesTag(tag) {
  if (!tag) return null;
  const out = [];
  for (const part of tag.split('/')) {
    const [id, ranges] = part.split(':');
    if (!id || !ranges) continue;
    for (const r of ranges.split(',')) {
      const [s, e] = r.split('-');
      const start = parseInt(s, 10);
      const end = parseInt(e, 10);
      if (Number.isInteger(start) && Number.isInteger(end)) out.push({ id, start, end });
    }
  }
  return out.length ? out : null;
}
