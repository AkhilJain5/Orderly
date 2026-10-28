// One screen, two uses:
//  - mode 'admin':    "New order" — pick a customer, add products, place the order for them.
//  - mode 'customer': "Shop" — add products to the cart (kept in the browser), then place the order.

import { api } from '../api.js';
import { cart, addLine, lineLimit } from '../cart.js';
import {
  h, clear, fmt, pager, emptyState, loadingState, toast, toastError, busy, field, debounce
} from '../ui.js';
import { stockCell } from './products.js';

export function renderOrderBuilder(root, params, ctx, mode) {
  const isAdmin = mode === 'admin';
  let lines = isAdmin ? [] : cart.lines();
  let customer = isAdmin && Number(params.get('customerId')) > 0
    ? { id: Number(params.get('customerId')), name: params.get('customerName') || `Customer #${params.get('customerId')}` }
    : null;
  let lastProducts = null;
  const state = { page: 1, pageSize: 10, search: '', sortBy: 'name', inStockOnly: true };

  const customerHost = h('div', { class: 'summary-body' });
  const productsHost = h('div');
  const summaryHost = h('div');

  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Name or SKU',
    oninput: debounce(e => { state.search = e.target.value.trim(); state.page = 1; loadProducts(); })
  });
  const sort = h('select', { class: 'input', onchange: e => { state.sortBy = e.target.value; state.page = 1; loadProducts(); } },
    h('option', { value: 'name' }, 'Name'),
    h('option', { value: 'price' }, 'Price: low to high'),
    h('option', { value: 'price_desc' }, 'Price: high to low'),
    h('option', { value: 'newest' }, 'Newest first'));
  const inStock = h('input', {
    type: 'checkbox', checked: true,
    onchange: e => { state.inStockOnly = e.target.checked; state.page = 1; loadProducts(); }
  });

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, isAdmin ? 'New order' : 'Shop'),
        h('p', {}, isAdmin
          ? 'Place an order for a customer. Stock is reserved as soon as the order is placed.'
          : 'Add products to your cart, then place the order from the summary.'))),
    h('div', { class: 'builder' },
      h('div', { style: 'display:flex;flex-direction:column;gap:20px;min-width:0' },
        isAdmin ? h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Customer')), customerHost) : null,
        h('section', {},
          h('div', { class: 'toolbar' },
            h('label', { class: 'field grow' }, h('span', {}, 'Find products'), search),
            field('Sort by', sort),
            h('label', { class: 'check', style: 'padding-bottom:9px' }, inStock, 'In stock only')),
          productsHost)),
      h('aside', { class: 'panel summary' }, summaryHost)));

  /* ---------- Customer picker (admin) ---------- */

  function drawCustomer() {
    if (!isAdmin) return;
    if (customer) {
      clear(customerHost, h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px' },
        h('strong', {}, customer.name),
        h('button', { class: 'btn small', type: 'button', onclick: () => { customer = null; drawCustomer(); drawSummary(); } }, 'Change')));
      return;
    }
    const results = h('div');
    const box = h('input', {
      class: 'input', type: 'search', placeholder: 'Search by name or email',
      oninput: debounce(async e => {
        const term = e.target.value.trim();
        if (!term) { clear(results); return; }
        try {
          const found = await api.get('/api/customers', { search: term, pageSize: 8 });
          clear(results, found.items.length
            ? h('div', { class: 'picker-results' }, found.items.map(c => h('button', {
                type: 'button',
                onclick: () => { customer = { id: c.id, name: `${c.firstName} ${c.lastName}`.trim() }; drawCustomer(); drawSummary(); }
              }, h('strong', {}, `${c.firstName} ${c.lastName}`), h('span', { class: 'muted' }, ` ${c.email}`))))
            : h('p', { class: 'muted', style: 'margin:0' }, 'No customers found. Add them on the Customers page first.'));
        } catch (err) {
          clear(results, h('div', { class: 'form-error' }, err.message));
        }
      }, 250)
    });
    clear(customerHost, h('label', { class: 'field' }, h('span', {}, 'Who is this order for?'), box), results);
    box.focus();
  }

  /* ---------- Product list ---------- */

  async function loadProducts() {
    clear(productsHost, loadingState());
    try {
      lastProducts = await api.get('/api/products', state);
      drawProducts();
    } catch (err) {
      clear(productsHost, h('div', { class: 'form-error', role: 'alert' }, err.message));
    }
  }

  function drawProducts() {
    const result = lastProducts;
    if (!result) return;
    if (result.totalCount === 0) {
      clear(productsHost, h('div', { class: 'table-wrap' },
        emptyState(state.search ? `No products match “${state.search}”.` : 'No products are available right now.')));
      return;
    }

    clear(productsHost,
      h('div', { class: 'table-wrap' },
        h('table', {},
          h('thead', {}, h('tr', {},
            h('th', {}, 'Product'),
            h('th', { class: 'right' }, 'Price'),
            h('th', { class: 'right' }, 'Stock'),
            h('th', {}, h('span', { class: 'sr-only' }, 'Add')))),
          h('tbody', {}, result.items.map(p => {
            const inOrder = lines.find(l => l.productId === p.id)?.quantity ?? 0;
            const limit = lineLimit(p.stockQuantity);
            const blocked = !p.isActive || limit === 0 || inOrder >= limit;
            return h('tr', {},
              h('td', {}, h('strong', {}, p.name),
                h('span', { class: 'sub' }, p.description || p.sku)),
              h('td', { class: 'right num' }, fmt.money(p.price)),
              h('td', { class: 'right' }, p.isActive ? stockCell(p.stockQuantity) : h('span', { class: 'badge Cancelled' }, 'Hidden')),
              h('td', { class: 'actions' },
                inOrder ? h('span', { class: 'muted num', style: 'margin-right:8px;font-size:.85rem' }, `${inOrder} added`) : null,
                h('button', {
                  class: 'btn small', type: 'button', disabled: blocked,
                  title: inOrder >= limit && limit > 0 ? 'You have all available stock in this order' : null,
                  onclick: () => { addLine(lines, p, 1); changed(); if (!isAdmin) toast(`${p.name} added to your cart.`); }
                }, isAdmin ? 'Add' : 'Add to cart')));
          })))),
      pager(result, page => { state.page = page; loadProducts(); }));
  }

  /* ---------- Summary ---------- */

  function changed() {
    if (!isAdmin) cart.replace(lines);
    drawSummary();
    drawProducts();
  }

  function setQuantity(line, value) {
    const limit = lineLimit(line.stock);
    line.quantity = Math.max(1, Math.min(limit || 1, Math.round(Number(value) || 1)));
    changed();
  }

  function drawSummary() {
    const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
    const count = lines.reduce((sum, l) => sum + l.quantity, 0);
    const needsCustomer = isAdmin && !customer;
    const place = h('button', {
      class: 'btn primary', type: 'button', disabled: lines.length === 0 || needsCustomer,
      onclick: () => placeOrder(place)
    }, 'Place order');

    clear(summaryHost,
      h('div', { class: 'panel-head' },
        h('h3', {}, isAdmin ? 'Order' : 'Your cart'),
        h('span', { class: 'muted num' }, fmt.plural(count, 'item'))),
      lines.length === 0
        ? emptyState(isAdmin ? 'Add products from the list.' : 'Your cart is empty. Add products from the list.')
        : h('div', { class: 'summary-body' }, lines.map(line => {
            const limit = lineLimit(line.stock);
            const qtyInput = h('input', {
              type: 'number', min: '1', max: String(limit), value: String(line.quantity),
              'aria-label': `Quantity of ${line.name}`,
              onchange: e => setQuantity(line, e.target.value)
            });
            return h('div', { class: 'line' },
              h('span', { class: 'name' }, line.name),
              h('span', { class: 'num' }, fmt.money(line.price * line.quantity)),
              h('div', { class: 'controls' },
                h('span', { class: 'qty' },
                  h('button', { type: 'button', 'aria-label': 'One fewer', disabled: line.quantity <= 1, onclick: () => setQuantity(line, line.quantity - 1) }, '−'),
                  qtyInput,
                  h('button', { type: 'button', 'aria-label': 'One more', disabled: line.quantity >= limit, onclick: () => setQuantity(line, line.quantity + 1) }, '+')),
                h('span', { class: 'muted num', style: 'font-size:.85rem' }, `× ${fmt.money(line.price)}`),
                h('button', {
                  class: 'btn link', type: 'button', style: 'margin-left:auto',
                  onclick: () => { lines = lines.filter(l => l !== line); changed(); }
                }, 'Remove')));
          })),
      h('div', { class: 'total-row' }, h('span', {}, 'Total'), h('strong', { class: 'num' }, fmt.money(total))),
      h('div', { class: 'summary-foot' },
        place,
        needsCustomer && lines.length ? h('small', { class: 'muted' }, 'Choose a customer first.') : null,
        lines.length ? h('small', { class: 'muted' }, 'Stock and prices are checked again when the order is placed.') : null));
  }

  async function placeOrder(button) {
    const body = {
      customerId: isAdmin ? customer.id : null,
      items: lines.map(l => ({ productId: l.productId, quantity: l.quantity }))
    };
    try {
      const order = await busy(button, 'Placing order…', () => api.post('/api/orders', body));
      lines = [];
      if (!isAdmin) cart.clear();
      toast(`Order ${order.orderNumber} placed.`);
      ctx.navigate('orders', { open: order.id });
    } catch (err) {
      toastError(err);
      // Stock may have changed since the list was loaded (422 or 409): show the current numbers.
      if (err.status === 422 || err.status === 409) loadProducts();
    }
  }

  drawCustomer();
  drawSummary();
  loadProducts();
}
