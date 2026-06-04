import { SimAdapter } from './sim.js';
import { X_HANDLES, X_LINES } from '../lib/sim-data.js';

// X has no free real-time chat stream, so this feed is SIMULATED.
// To make it real: replace this class with a connector to the X API v2
// filtered-stream endpoint (paid tier) — keep emitting makeMessage({ source:'x', ... }).
export class XAdapter extends SimAdapter {
  constructor(opts = {}) {
    super({ source: 'x', handles: X_HANDLES, lines: X_LINES, ...opts });
  }
}
