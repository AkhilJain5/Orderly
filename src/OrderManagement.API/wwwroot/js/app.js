// Entry point: picks the screens for the signed-in role, draws the side rail,
// and renders a page for each #/route. Hash routing means the API needs no
// server-side fallback route: it only serves index.html and these static files.

import { session } from './session.js';
import { onUnauthorized } from './api.js';
import { cart } from './cart.js';
import { h, clear, toast } from './ui.js';
import { renderLogin } from './pages/login.js';
import { renderOverview } from './pages/overview.js';
import { renderOrders } from './pages/orders.js';
import { renderProducts } from './pages/products.js';
import { renderCustomers } from './pages/customers.js';
import { renderOrderBuilder } from './pages/order-builder.js';
import { renderProfile } from './pages/profile.js';

const ROUTES = {
  Admin: [
    { path: 'overview', label: 'Overview', render: renderOverview },
    { path: 'orders', label: 'Orders', render: renderOrders },
    { path: 'new-order', label: 'New order', render: (el, p, ctx) => renderOrderBuilder(el, p, ctx, 'admin') },
    { path: 'products', label: 'Products', render: renderProducts },
    { path: 'customers', label: 'Customers', render: renderCustomers }
  ],
  Customer: [
    { path: 'shop', label: 'Shop', render: (el, p, ctx) => renderOrderBuilder(el, p, ctx, 'customer'), showCartCount: true },
    { path: 'orders', label: 'My orders', render: renderOrders },
    { path: 'profile', label: 'Profile', render: renderProfile }
  ]
};

const app = document.getElementById('app');
let shell = null; // { root, nav, main, unsubscribe }

export function navigate(path, params) {
  const qs = params ? new URLSearchParams(params).toString() : '';
  const target = `#/${path}${qs ? `?${qs}` : ''}`;
  if (location.hash === target) route();
  else location.hash = target;
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  return { path, params: new URLSearchParams(query) };
}

function signOut(message) {
  session.clear();
  shell?.unsubscribe?.();
  shell = null;
  if (message) toast(message, 'error');
  history.replaceState(null, '', location.pathname);
  route();
}

onUnauthorized(() => signOut('Your session has expired. Sign in again.'));

function buildShell(routes) {
  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' },
    routes.map(r => h('a', { href: `#/${r.path}`, dataset: { path: r.path } },
      h('span', {}, r.label),
      r.showCartCount ? h('span', { class: 'count', dataset: { cartCount: '' } }) : null)));

  const main = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  const root = h('div', { class: 'shell' },
    h('aside', { class: 'rail' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), 'Order Management'),
      nav,
      h('div', { class: 'rail-foot' },
        h('div', { class: 'who' }, session.email),
        h('div', { class: 'role' }, session.isAdmin ? 'Administrator' : 'Customer'),
        h('button', { type: 'button', onclick: () => signOut() }, 'Sign out'),
        session.isAdmin ? h('a', { class: 'api-link', href: '/swagger', target: '_blank', rel: 'noopener' }, 'API reference') : null)),
    main);

  const updateCount = () => {
    const badge = nav.querySelector('[data-cart-count]');
    if (!badge) return;
    const n = cart.count();
    badge.textContent = n;
    badge.hidden = n === 0;
    badge.setAttribute('aria-label', `${n} items in cart`);
  };
  updateCount();
  const unsubscribe = cart.onChange(updateCount);

  clear(app, root);
  return { root, nav, main, unsubscribe };
}

function route() {
  if (!session.isSignedIn) {
    shell = null;
    renderLogin(app, { onSignedIn: () => { history.replaceState(null, '', location.pathname); route(); } });
    return;
  }

  const routes = ROUTES[session.role] ?? ROUTES.Customer;
  const { path, params } = parseHash();
  const current = routes.find(r => r.path === path);
  if (!current) {
    navigate(routes[0].path);
    return;
  }

  if (!shell) shell = buildShell(routes);
  for (const link of shell.nav.querySelectorAll('a')) {
    if (link.dataset.path === current.path) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  // Each render gets its own element, so a slow request from a page the user
  // already left can only write into a detached node.
  const page = h('div', { class: 'page' });
  clear(shell.main, page);
  document.title = `${current.label} · Order Management`;
  current.render(page, params, { navigate, isAdmin: session.isAdmin });
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
route();
