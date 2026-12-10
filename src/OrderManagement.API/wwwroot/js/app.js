// Entry point: picks the screens for the signed-in role, draws the shell (side rail,
// top bar, command palette, live updates) and renders a page for each #/route.
// Hash routing means the API needs no server-side fallback route.

import { session } from './session.js';
import { onUnauthorized } from './api.js';
import { cart } from './cart.js';
import { live } from './live.js';
import { theme } from './theme.js';
import { openPalette } from './palette.js';
import { h, clear, toast, icon, avatar, fmt, reducedMotion } from './ui.js';
import { renderLogin } from './pages/login.js';
import { renderOverview } from './pages/overview.js';
import { renderOrders, openOrderSheet } from './pages/orders.js';
import { renderProducts, openProductForm } from './pages/products.js';
import { renderCustomers, openCustomerForm } from './pages/customers.js';
import { renderOrderBuilder } from './pages/order-builder.js';
import { renderProfile } from './pages/profile.js';

const ROUTES = {
  Admin: [
    { path: 'overview', label: 'Overview', icon: 'overview', render: renderOverview },
    { path: 'orders', label: 'Orders', icon: 'orders', render: renderOrders },
    { path: 'new-order', label: 'New order', icon: 'plus', render: (el, p, ctx) => renderOrderBuilder(el, p, ctx, 'admin') },
    { path: 'products', label: 'Products', icon: 'products', render: renderProducts },
    { path: 'customers', label: 'Customers', icon: 'customers', render: renderCustomers },
    { path: 'profile', label: 'Account', icon: 'profile', render: renderProfile, hidden: true }
  ],
  Customer: [
    { path: 'shop', label: 'Shop', icon: 'shop', render: (el, p, ctx) => renderOrderBuilder(el, p, ctx, 'customer'), showCartCount: true },
    { path: 'orders', label: 'My orders', icon: 'orders', render: renderOrders },
    { path: 'profile', label: 'Profile', icon: 'profile', render: renderProfile }
  ]
};

const RAIL_KEY = 'om.rail';
const app = document.getElementById('app');
let shell = null; // { root, nav, main, cleanup[] }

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
  live.stop();
  session.clear();
  shell?.cleanup.forEach(fn => fn());
  shell = null;
  if (message) toast(message, 'error');
  history.replaceState(null, '', location.pathname);
  route();
}

onUnauthorized(() => signOut('Your session has expired. Sign in again.'));

function paletteContext(routes) {
  return {
    routes: routes,
    navigate,
    isAdmin: session.isAdmin,
    actions: [
      ...(session.isAdmin ? [
        { label: 'Place a new order', icon: 'plus', run: () => navigate('new-order') },
        { label: 'Add a product', icon: 'products', run: () => { navigate('products'); openProductForm(null, { onSaved: () => navigate('products') }); } },
        { label: 'Add a customer', icon: 'customers', run: () => { navigate('customers'); openCustomerForm(null, { onSaved: () => navigate('customers') }); } }
      ] : [
        { label: 'Open my cart', icon: 'bag', run: () => navigate('shop', { cart: 1 }) }
      ]),
      { label: theme.isDark ? 'Switch to light theme' : 'Switch to dark theme', icon: theme.isDark ? 'sun' : 'moon', run: () => theme.toggle() },
      { label: 'Sign out', icon: 'logout', run: () => signOut() }
    ],
    openOrder: id => openOrderSheet(id, { onChange: () => window.dispatchEvent(new CustomEvent('om:refresh')) }),
    openProduct: p => session.isAdmin
      ? openProductForm(p, { onSaved: () => window.dispatchEvent(new CustomEvent('om:refresh')) })
      : navigate('shop', { search: p.name }),
    openCustomer: c => navigate('orders', { customerId: c.id, customerName: `${c.firstName} ${c.lastName}`.trim() })
  };
}

function buildShell(routes) {
  const cleanup = [];
  const visible = routes.filter(r => !r.hidden);

  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' },
    visible.map(r => h('a', { href: `#/${r.path}`, dataset: { path: r.path }, title: r.label },
      icon(r.icon, { size: 19 }),
      h('span', { class: 'nav-label' }, r.label),
      r.showCartCount ? h('span', { class: 'count num', dataset: { cartCount: '' } }) : null)));

  const collapsed = (() => { try { return localStorage.getItem(RAIL_KEY) === 'collapsed'; } catch { return false; } })();
  const collapseBtn = h('button', {
    class: 'icon-btn rail-toggle', type: 'button', 'aria-label': 'Collapse sidebar', 'aria-expanded': String(!collapsed),
    onclick: () => {
      const now = !root.classList.toggle('rail-collapsed');
      collapseBtn.setAttribute('aria-expanded', String(now));
      try { localStorage.setItem(RAIL_KEY, now ? 'open' : 'collapsed'); } catch { /* ignore */ }
    }
  }, icon('menu'));

  const liveDot = h('span', { class: 'live', role: 'status' }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }), h('span', { class: 'live-text' }));
  cleanup.push(live.onStatus(state => {
    liveDot.dataset.state = state;
    liveDot.lastChild.textContent = { live: 'Live', connecting: 'Connecting', retrying: 'Reconnecting', off: 'Offline' }[state];
    liveDot.title = state === 'live' ? 'Order updates arrive as they happen' : 'Live updates are paused; the page still works';
  }));

  const themeBtn = h('button', { class: 'icon-btn', type: 'button', onclick: () => theme.toggle() });
  const drawTheme = () => {
    clear(themeBtn, icon(theme.isDark ? 'sun' : 'moon'));
    themeBtn.setAttribute('aria-label', theme.isDark ? 'Switch to light theme' : 'Switch to dark theme');
  };
  drawTheme();
  cleanup.push(theme.onChange(drawTheme));

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const searchBtn = h('button', { class: 'search-pill', type: 'button', onclick: () => openPalette(paletteContext(routes)) },
    icon('search', { size: 16 }), h('span', {}, 'Search or jump to'), h('kbd', {}, isMac ? '⌘K' : 'Ctrl K'));

  const main = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  const root = h('div', { class: `shell ${collapsed ? 'rail-collapsed' : ''}` },
    h('a', { class: 'skip', href: '#main', onclick: e => { e.preventDefault(); main.focus(); } }, 'Skip to content'),
    h('aside', { class: 'rail' },
      h('div', { class: 'rail-top' },
        h('a', { class: 'brand', href: `#/${visible[0].path}`, 'aria-label': 'Orderly home' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), h('span', { class: 'brand-name' }, 'Orderly')),
        collapseBtn),
      nav,
      h('div', { class: 'rail-foot' },
        session.isAdmin ? h('a', { class: 'rail-link', href: '/swagger', target: '_blank', rel: 'noopener', title: 'API reference' }, icon('api', { size: 18 }), h('span', { class: 'nav-label' }, 'API reference')) : null,
        h('a', { class: 'rail-user', href: '#/profile', title: session.email },
          avatar(session.email, 30),
          h('span', { class: 'nav-label rail-user-text' },
            h('span', { class: 'who' }, session.email),
            h('span', { class: 'role muted' }, session.isAdmin ? 'Administrator' : 'Customer'))),
        h('button', { class: 'rail-link', type: 'button', onclick: () => signOut(), title: 'Sign out' }, icon('logout', { size: 18 }), h('span', { class: 'nav-label' }, 'Sign out')))),
    h('div', { class: 'workspace' },
      h('header', { class: 'topbar' }, searchBtn, h('div', { class: 'topbar-end' }, liveDot, themeBtn)),
      main));

  const updateCount = () => {
    const badgeEl = nav.querySelector('[data-cart-count]');
    if (!badgeEl) return;
    const n = cart.count();
    badgeEl.textContent = n;
    badgeEl.hidden = n === 0;
    badgeEl.setAttribute('aria-label', `${n} items in cart`);
  };
  updateCount();
  cleanup.push(cart.onChange(updateCount));

  const onKey = e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '');
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !document.querySelector('dialog[open]'))) {
      e.preventDefault();
      openPalette(paletteContext(routes));
    }
  };
  document.addEventListener('keydown', onKey);
  cleanup.push(() => document.removeEventListener('keydown', onKey));

  // Live order updates: tell the user, and let the current page refresh itself.
  cleanup.push(live.on(e => {
    window.dispatchEvent(new CustomEvent('om:order', { detail: e }));
    const open = { label: 'Open', run: () => openOrderSheet(e.orderId, { onChange: () => window.dispatchEvent(new CustomEvent('om:refresh')) }) };
    if (session.isAdmin && e.type === 'order.created') {
      toast(`New order ${e.orderNumber} from ${e.customerName}, ${fmt.money(e.totalAmount)}.`, 'live', { action: open });
    } else if (!session.isAdmin && e.type === 'order.status_changed') {
      toast(`${e.orderNumber} is now ${e.status.toLowerCase()}.`, 'live', { action: open });
    }
  }));
  live.start();

  clear(app, root);
  return { root, nav, main, cleanup };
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
  const swap = () => {
    window.dispatchEvent(new CustomEvent('om:leave'));
    const page = h('div', { class: 'page' });
    clear(shell.main, page);
    document.title = `${current.label} · Orderly`;
    current.render(page, params, { navigate, isAdmin: session.isAdmin });
    window.scrollTo(0, 0);
  };
  if (document.startViewTransition && !reducedMotion()) document.startViewTransition(swap);
  else swap();
}

window.addEventListener('hashchange', route);
route();
