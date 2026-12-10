// Thin fetch wrapper for the Order Management API.
// Every failure is thrown as an ApiError that carries the ProblemDetails body
// produced by ExceptionHandlingMiddleware (or a sensible default when the body is empty,
// e.g. the bare 401/403 responses from [Authorize]).

import { session } from './session.js';

export class ApiError extends Error {
  constructor(status, problem) {
    super(messageFor(status, problem));
    this.status = status;
    this.problem = problem;
    this.fieldErrors = problem?.errors ?? null;
  }
}

function messageFor(status, problem) {
  if (problem?.errors) {
    const first = Object.values(problem.errors).flat()[0];
    if (first) return first;
  }
  if (problem?.detail) return problem.detail;
  const defaults = {
    0: "Can't reach the server. Check that the API is running.",
    401: 'Your session has expired. Sign in again.',
    403: "You don't have permission to do that.",
    404: 'That item no longer exists.',
    429: 'Too many attempts. Wait a minute and try again.',
    500: 'The server hit an unexpected error. Try again.'
  };
  return defaults[status] ?? problem?.title ?? `Request failed with status ${status}.`;
}

let unauthorizedHandler = () => {};
export function onUnauthorized(fn) { unauthorizedHandler = fn; }

export function buildUrl(path, query) {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

function authHeaders(extra = {}) {
  const headers = { ...extra };
  const token = session.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function send(method, path, { body, query, headers: extra } = {}) {
  const headers = authHeaders({ Accept: 'application/json', ...extra });
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError(0, null);
  }

  if (!response.ok) {
    const text = await response.text();
    let data = null;
    if (text) { try { data = JSON.parse(text); } catch { data = { detail: text }; } }
    // An expired or revoked token: drop the session and send the user to sign in.
    if (response.status === 401 && headers.Authorization && !path.startsWith('/api/auth/')) unauthorizedHandler();
    throw new ApiError(response.status, data);
  }
  return response;
}

async function request(method, path, options) {
  const response = await send(method, path, options);
  const text = response.status === 204 ? '' : await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return { detail: text }; }
}

export const api = {
  get: (path, query) => request('GET', path, { query }),
  post: (path, body, headers) => request('POST', path, { body: body ?? {}, headers }),
  put: (path, body) => request('PUT', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  del: path => request('DELETE', path),

  /** Downloads a file response (e.g. the CSV export) and saves it with the server's file name. */
  async download(path, query, fallbackName = 'download') {
    const response = await send('GET', path, { query, headers: { Accept: '*/*' } });
    const disposition = response.headers.get('Content-Disposition') ?? '';
    const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
    const name = match ? decodeURIComponent(match[1]) : fallbackName;
    const url = URL.createObjectURL(await response.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return name;
  },

  /** Opens a streaming GET with the bearer token (EventSource can't send headers). */
  stream: (path, signal) => fetch(path, { headers: authHeaders({ Accept: 'text/event-stream' }), signal })
};

export const ORDER_STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];
export const FLOW = ['Pending', 'Confirmed', 'Shipped', 'Delivered'];
export const NEXT_STATUS = { Pending: 'Confirmed', Confirmed: 'Shipped', Shipped: 'Delivered' };

/** Mirrors Order.AllowedTransitions and OrderService.CancelAsync. */
export function canCancel(order, isAdmin) {
  return isAdmin ? ['Pending', 'Confirmed'].includes(order.status) : order.status === 'Pending';
}

/** A fresh Idempotency-Key for one checkout attempt; reused if the same attempt is retried. */
export function newIdempotencyKey() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
