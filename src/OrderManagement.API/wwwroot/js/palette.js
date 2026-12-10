// Command palette (⌘K / Ctrl+K). Jumps to screens, runs actions and searches
// orders, products and customers through the API as you type.

import { api } from './api.js';
import { h, clear, icon, fmt, badge, debounce } from './ui.js';

let openDialog = null;

/**
 * ctx: { routes, navigate, actions: [{ label, icon, run, hint }], isAdmin, openOrder(id), openProduct(p), openCustomer(c) }
 */
export function openPalette(ctx) {
  if (openDialog) { openDialog.querySelector('input')?.focus(); return; }

  const box = h('input', {
    class: 'palette-input', type: 'search', placeholder: ctx.isAdmin ? 'Search orders, products, customers, or jump to…' : 'Search products and your orders, or jump to…',
    'aria-label': 'Search', autocomplete: 'off', spellcheck: false,
    role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list'
  });
  const list = h('div', { class: 'palette-list', id: 'palette-list', role: 'listbox' });
  const dialog = h('dialog', { class: 'palette', 'aria-label': 'Command palette' },
    h('div', { class: 'palette-head' }, icon('search'), box, h('kbd', {}, 'Esc')),
    list);

  let items = [];
  let active = 0;
  let seq = 0;

  const staticItems = () => [
    ...ctx.routes.map(r => ({ group: 'Go to', label: r.label, icon: r.icon, run: () => ctx.navigate(r.path) })),
    ...ctx.actions.map(a => ({ group: 'Actions', ...a }))
  ];

  function render() {
    const groups = new Map();
    items.forEach((item, i) => {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push([item, i]);
    });
    clear(list, items.length === 0
      ? h('p', { class: 'palette-empty' }, box.value.trim() ? `Nothing matches “${box.value.trim()}”.` : 'Type to search.')
      : [...groups].map(([group, entries]) => h('div', { class: 'palette-group', role: 'group', 'aria-label': group },
          h('div', { class: 'palette-group-label' }, group),
          entries.map(([item, i]) => h('div', {
            class: 'palette-item', role: 'option', id: `pi-${i}`, 'aria-selected': String(i === active),
            onpointermove: () => { if (active !== i) { active = i; mark(); } },
            onclick: () => choose(i)
          },
            h('span', { class: 'pi-icon' }, icon(item.icon ?? 'search', { size: 16 })),
            h('span', { class: 'pi-label' }, item.label),
            item.meta ? h('span', { class: 'pi-meta muted' }, item.meta) : null,
            item.status ? badge(item.status) : null,
            item.hint ? h('kbd', {}, item.hint) : null)))));
    box.setAttribute('aria-activedescendant', items.length ? `pi-${active}` : '');
  }

  function mark() {
    list.querySelectorAll('.palette-item').forEach(el => el.setAttribute('aria-selected', String(el.id === `pi-${active}`)));
    box.setAttribute('aria-activedescendant', `pi-${active}`);
    list.querySelector(`#pi-${active}`)?.scrollIntoView({ block: 'nearest' });
  }

  function choose(i) {
    const item = items[i];
    if (!item) return;
    close();
    item.run();
  }

  const search = debounce(async term => {
    const mine = ++seq;
    const lower = term.toLowerCase();
    const local = staticItems().filter(i => i.label.toLowerCase().includes(lower));
    if (term.length < 2) { items = local; active = 0; render(); return; }

    const calls = [
      api.get('/api/orders', { search: term, pageSize: 5 }).then(r => r.items.map(o => ({
        group: 'Orders', icon: 'orders', label: o.orderNumber, status: o.status,
        meta: ctx.isAdmin ? `${o.customerName}, ${fmt.money(o.totalAmount)}` : fmt.money(o.totalAmount),
        run: () => ctx.openOrder(o.id)
      }))).catch(() => []),
      api.get('/api/products', { search: term, pageSize: 5 }).then(r => r.items.map(p => ({
        group: 'Products', icon: 'products', label: p.name, meta: `${p.sku}, ${fmt.money(p.price)}`,
        run: () => ctx.openProduct(p)
      }))).catch(() => [])
    ];
    if (ctx.isAdmin) {
      calls.push(api.get('/api/customers', { search: term, pageSize: 5 }).then(r => r.items.map(c => ({
        group: 'Customers', icon: 'customers', label: `${c.firstName} ${c.lastName}`.trim(), meta: c.email,
        run: () => ctx.openCustomer(c)
      }))).catch(() => []));
    }
    const results = (await Promise.all(calls)).flat();
    if (mine !== seq) return; // a newer search started
    items = [...local, ...results];
    active = 0;
    render();
  }, 180);

  box.addEventListener('input', () => search(box.value.trim()));
  box.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) { active = (active + 1) % items.length; mark(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { active = (active - 1 + items.length) % items.length; mark(); } }
    else if (e.key === 'Enter') { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); } // don't just clear the search field
  });

  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => { dialog.remove(); openDialog = null; });
  function close() { if (dialog.open) dialog.close(); }

  document.body.append(dialog);
  openDialog = dialog;
  dialog.showModal();
  items = staticItems();
  render();
  box.focus();
}
