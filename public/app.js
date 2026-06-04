// ---------- platform glyphs ----------
const ICONS = {
  twitch: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714z"/></svg>',
  x: '<svg viewBox="0 0 512 512" fill="currentColor"><path d="M389.2 48h70.6L305.6 224.2 487 464H345L233.7 318.6 106.5 464H35.8L200.7 275.5 26.8 48h145.6l100.5 132.9zM364.4 421.8h39.1L151.1 88h-42z"/></svg>',
  kick: '<span class="k">K</span>',
};
const LABEL = { twitch: 'Twitch', x: 'X', kick: 'Kick' };

// ---------- state ----------
const feed = document.getElementById('feed');
const counts = { twitch: 0, x: 0, kick: 0 };
const active = new Set(['twitch', 'x', 'kick']);
const MAX_ROWS = 300;
const rateWindow = []; // timestamps of recent messages
let newWhileScrolled = 0;

// ---------- helpers ----------
function escapeHTML(s) {
  return s.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function emoteImg(src, name) {
  const n = escapeHTML(name || 'emote');
  return `<img class="emote" src="${src}" alt="${n}" title="${n}" data-name="${n}" loading="lazy">`;
}

// Kick sends emotes inline as [emote:ID:NAME].
const KICK_EMOTE_RE = /\[emote:(\d+):([^\]]*)\]/g;
function renderKickEmotes(text) {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(KICK_EMOTE_RE)) {
    out += escapeHTML(text.slice(last, m.index));
    out += emoteImg(`https://files.kick.com/emotes/${m[1]}/fullsize`, m[2]);
    last = m.index + m[0].length;
  }
  out += escapeHTML(text.slice(last));
  return out;
}

// Twitch sends emotes out-of-band as {id,start,end} ranges over the message,
// indexed by CODE POINT (not UTF-16 unit) — so we split into code points first.
function renderTwitchEmotes(text, emotes) {
  const cp = Array.from(text);
  const ranges = emotes.slice().sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const e of ranges) {
    if (e.start < cursor || e.start > cp.length) continue; // skip overlaps / out-of-bounds
    out += escapeHTML(cp.slice(cursor, e.start).join(''));
    const name = cp.slice(e.start, e.end + 1).join('');
    out += emoteImg(`https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(e.id)}/default/dark/2.0`, name);
    cursor = e.end + 1;
  }
  out += escapeHTML(cp.slice(cursor).join(''));
  return out;
}

// Dispatch on source. X and emote-less messages just get escaped.
function renderMessageHTML(m) {
  if (m.source === 'twitch' && m.emotes && m.emotes.length) return renderTwitchEmotes(m.text, m.emotes);
  if (m.source === 'kick') return renderKickEmotes(m.text);
  return escapeHTML(m.text);
}

// Derive a readable color from a username when the platform gives none,
// and lift colors that are too dark to read on the dark background.
function userColor(name, provided) {
  if (provided) return lift(provided);
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return `hsl(${h} 70% 68%)`;
}
function lift(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum < 90) { // too dark — blend toward white
    r = Math.round(r + (255 - r) * 0.55);
    g = Math.round(g + (255 - g) * 0.55);
    b = Math.round(b + (255 - b) * 0.55);
  }
  return `rgb(${r} ${g} ${b})`;
}

function nearBottom() {
  return feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
}

function timeStr(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ---------- rendering ----------
function addMessage(m) {
  const stick = nearBottom();

  const row = document.createElement('div');
  row.className = 'msg';
  row.dataset.source = m.source;
  row.innerHTML = `
    <span class="badge badge-${m.source}">${ICONS[m.source]}${LABEL[m.source]}</span>
    <span class="user" style="color:${userColor(m.username, m.color)}">${escapeHTML(m.username)}</span>
    <span class="text">${renderMessageHTML(m)}</span>
    ${m.simulated ? '<span class="sim">sim</span>' : ''}
    <time>${timeStr(m.ts)}</time>`;
  feed.appendChild(row);

  // if an emote image 404s, fall back to its name as text
  row.querySelectorAll('img.emote').forEach((img) => {
    img.addEventListener('error', () => img.replaceWith(document.createTextNode(img.dataset.name || '')));
  });

  while (feed.childElementCount > MAX_ROWS) feed.removeChild(feed.firstChild);

  // counters
  counts[m.source]++;
  document.querySelector(`[data-count="${m.source}"]`).textContent = counts[m.source];

  // rolling rate
  rateWindow.push(Date.now());

  // auto-scroll vs jump pill
  if (stick) {
    feed.scrollTop = feed.scrollHeight;
  } else if (active.has(m.source)) {
    newWhileScrolled++;
    showJump();
  }
}

// ---------- rate readout ----------
const rateNum = document.getElementById('rate-num');
setInterval(() => {
  const cutoff = Date.now() - 60000;
  while (rateWindow.length && rateWindow[0] < cutoff) rateWindow.shift();
  rateNum.textContent = rateWindow.length;
}, 1000);

// ---------- jump-to-latest ----------
const jump = document.getElementById('jump');
const jumpCount = document.getElementById('jump-count');
function showJump() { jumpCount.textContent = newWhileScrolled; jump.hidden = false; }
function hideJump() { newWhileScrolled = 0; jump.hidden = true; }
jump.addEventListener('click', () => { feed.scrollTop = feed.scrollHeight; hideJump(); });
feed.addEventListener('scroll', () => { if (nearBottom()) hideJump(); });

// ---------- source filters ----------
document.getElementById('rail').addEventListener('click', (e) => {
  const btn = e.target.closest('.src');
  if (!btn) return;
  const src = btn.dataset.source;
  if (active.has(src)) { active.delete(src); btn.classList.remove('on'); feed.classList.add(`hide-${src}`); }
  else { active.add(src); btn.classList.add('on'); feed.classList.remove(`hide-${src}`); }
});

// ---------- per-source connection state ----------
function applyStatus(source, state) {
  const btn = document.querySelector(`.src[data-source="${source}"]`);
  if (!btn) return;
  btn.classList.toggle('connected', state === 'connected');
}

// ---------- backend connection status ----------
const connDot = document.getElementById('conn-dot');
const connText = document.getElementById('conn-text');
function setConn(state) {
  if (state === 'open') { connDot.className = 'dot ok'; connText.textContent = 'connected'; }
  else if (state === 'down') { connDot.className = 'dot bad'; connText.textContent = 'reconnecting…'; }
  else { connDot.className = 'dot warn'; connText.textContent = 'connecting…'; }
}

// ---------- websocket ----------
let ws;
let backoff = 1000;
function connect() {
  setConn('connecting');
  // Use the backend URL from config.js if set (split deploy: Vercel + remote
  // backend); otherwise connect to whatever host served this page.
  const url = window.CHAT_WS_URL
    || ((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws = new WebSocket(url);

  ws.onopen = () => { setConn('open'); backoff = 1000; };

  ws.onmessage = (ev) => {
    const data = JSON.parse(ev.data);
    if (data.type === 'hello') {
      for (const [src, st] of Object.entries(data.sourceStatus || {})) applyStatus(src, st);
      (data.backlog || []).forEach(addMessage);
      feed.scrollTop = feed.scrollHeight;
    } else if (data.type === 'message') {
      addMessage(data.message);
    } else if (data.type === 'status') {
      applyStatus(data.status.source, data.status.state);
    }
  };

  ws.onclose = () => {
    setConn('down');
    setTimeout(connect, backoff);
    backoff = Math.min(backoff * 2, 15000);
  };
  ws.onerror = () => { try { ws.close(); } catch {} };
}
connect();
