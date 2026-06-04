import { randomUUID } from 'node:crypto';

// Every source produces the same normalized shape so the frontend
// can render any platform identically.
export function makeMessage({ source, username, color = null, text, simulated = false, emotes = null }) {
  return {
    id: randomUUID(),
    source,            // 'twitch' | 'kick' | 'x'
    username: username || 'unknown',
    color,             // username hex color, or null (frontend derives one)
    text: text || '',
    simulated,         // true for the X feed
    emotes,            // Twitch: [{ id, start, end }] in code-point coords; else null
    ts: Date.now(),
  };
}
