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
    500: 'The server hit an unexpected error. Try again.'
  };
  return defaults[status] ?? problem?.title ?? `Request failed with status ${status}.`;
}

let unauthorizedHandler = () => {};
export function onUnauthorized(fn) { unauthorizedHandler = fn; }

function buildUrl(path, query) {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

async function request(method, path, { body, query } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = session.token;
  if (token) headers.Authorization = `Bearer ${token}`;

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

  const text = response.status === 204 ? '' : await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { detail: text }; }
  }

  if (!response.ok) {
    // An expired or revoked token: drop the session and send the user to sign in.
    if (response.status === 401 && token && !path.startsWith('/api/auth/')) unauthorizedHandler();
    throw new ApiError(response.status, data);
  }
  return data;
}

export const api = {
  get: (path, query) => request('GET', path, { query }),
  post: (path, body) => request('POST', path, { body: body ?? {} }),
  put: (path, body) => request('PUT', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  del: path => request('DELETE', path)
};

export const ORDER_STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];
export const FLOW = ['Pending', 'Confirmed', 'Shipped', 'Delivered'];
export const NEXT_STATUS = { Pending: 'Confirmed', Confirmed: 'Shipped', Shipped: 'Delivered' };

/** Mirrors Order.AllowedTransitions and OrderService.CancelAsync. */
export function canCancel(order, isAdmin) {
  return isAdmin ? ['Pending', 'Confirmed'].includes(order.status) : order.status === 'Pending';
}
