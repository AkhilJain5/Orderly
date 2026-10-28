// Keeps the JWT returned by /api/auth/login or /api/auth/register and exposes
// the claims the UI needs (role, email, customer_id). The token is only decoded
// here for display and routing; the API still validates it on every request.

const KEY = 'om.session';

function decodePayload(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = part.padEnd(Math.ceil(part.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(padded), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const claims = decodePayload(data.token);
    if (!claims || (claims.exp && claims.exp * 1000 <= Date.now())) {
      localStorage.removeItem(KEY);
      return null;
    }
    return { ...data, claims };
  } catch {
    return null;
  }
}

let current = load();

export const session = {
  get isSignedIn() { return !!current && (!current.claims.exp || current.claims.exp * 1000 > Date.now()); },
  get token() { return this.isSignedIn ? current.token : null; },
  get email() { return current?.email ?? ''; },
  get role() { return current?.role ?? ''; },
  get isAdmin() { return current?.role === 'Admin'; },
  get customerId() {
    const id = Number(current?.claims?.customer_id);
    return Number.isFinite(id) && id > 0 ? id : null;
  },

  /** Stores an AuthResponse ({ token, expiresAt, email, role }). */
  set(auth) {
    const data = { token: auth.token, email: auth.email, role: auth.role };
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage disabled: keep in memory */ }
    current = { ...data, claims: decodePayload(auth.token) ?? {} };
  },

  clear() {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    current = null;
  }
};
