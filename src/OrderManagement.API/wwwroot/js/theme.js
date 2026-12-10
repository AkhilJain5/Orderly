// Light / dark / system theme. The choice is stored per browser; "system" follows the OS.
const KEY = 'om.theme';
const listeners = new Set();

function stored() {
  try { return localStorage.getItem(KEY) ?? 'system'; } catch { return 'system'; }
}

function apply(choice) {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
}

export const theme = {
  get choice() { return stored(); },
  get isDark() {
    const c = stored();
    return c === 'dark' || (c === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  },
  set(choice) {
    try { localStorage.setItem(KEY, choice); } catch { /* storage disabled */ }
    apply(choice);
    listeners.forEach(fn => fn(choice));
  },
  /** Light ↔ dark, starting from whatever is showing now. */
  toggle() { this.set(this.isDark ? 'light' : 'dark'); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
};

apply(stored());
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => listeners.forEach(fn => fn(stored())));
