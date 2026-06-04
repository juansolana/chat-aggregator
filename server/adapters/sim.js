import { EventEmitter } from 'node:events';
import { makeMessage } from '../lib/message.js';

// Emits plausible chat messages at a randomized cadence.
// Used for the X feed (always) and optionally Twitch/Kick in demo mode.
export class SimAdapter extends EventEmitter {
  constructor({ source, handles, lines, minDelay = 2000, maxDelay = 6000 }) {
    super();
    this.source = source;
    this.handles = handles;
    this.lines = lines;
    this.minDelay = minDelay;
    this.maxDelay = maxDelay;
    this.timer = null;
    this.stopped = false;
  }

  start() {
    this.stopped = false;
    this.emit('status', { source: this.source, state: 'connected', detail: 'simulated feed' });
    this._tick();
  }

  _tick() {
    if (this.stopped) return;
    const delay = this.minDelay + Math.random() * (this.maxDelay - this.minDelay);
    this.timer = setTimeout(() => {
      this.emit('message', makeMessage({
        source: this.source,
        username: pick(this.handles),
        text: pick(this.lines),
        simulated: true,
      }));
      this._tick();
    }, delay);
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
