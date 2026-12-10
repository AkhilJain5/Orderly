// Live order updates from GET /api/events (server-sent events).
// EventSource can't send the Authorization header, so the stream is read with fetch.
// Reconnects with backoff; pages subscribe with live.on(fn) and get { type, ...order }.

import { api } from './api.js';
import { session } from './session.js';

const listeners = new Set();
const statusListeners = new Set();
let controller = null;
let state = 'off'; // off | connecting | live | retrying
let retry = 0;

function setState(next) {
  state = next;
  statusListeners.forEach(fn => fn(state));
}

function dispatch(block) {
  let type = 'message';
  const data = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) type = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return; // comment / heartbeat
  try {
    const payload = JSON.parse(data.join('\n'));
    listeners.forEach(fn => fn({ ...payload, type }));
  } catch { /* ignore malformed */ }
}

async function connect() {
  if (!session.isSignedIn) return;
  controller = new AbortController();
  const { signal } = controller;
  setState(retry ? 'retrying' : 'connecting');
  try {
    const response = await api.stream('/api/events', signal);
    if (!response.ok || !response.body) throw new Error(`stream ${response.status}`);
    setState('live');
    retry = 0;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value.replace(/\r\n/g, '\n');
      let cut;
      while ((cut = buffer.indexOf('\n\n')) >= 0) {
        dispatch(buffer.slice(0, cut));
        buffer = buffer.slice(cut + 2);
      }
    }
  } catch {
    if (signal.aborted) return;
  }
  if (signal.aborted) return;
  retry = Math.min(retry + 1, 6);
  setState('retrying');
  setTimeout(() => { if (!signal.aborted) connect(); }, 1000 * 2 ** retry);
}

export const live = {
  start() { if (!controller || controller.signal.aborted) { retry = 0; connect(); } },
  stop() { controller?.abort(); controller = null; setState('off'); },
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  onStatus(fn) { statusListeners.add(fn); fn(state); return () => statusListeners.delete(fn); },
  get state() { return state; }
};
