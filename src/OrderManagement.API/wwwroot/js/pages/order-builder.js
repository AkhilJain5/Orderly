// One screen, two uses:
//  - mode 'admin':    "New order" — pick a customer, add products, place the order for them.
//  - mode 'customer': "Shop" — browse a product grid, fill the cart (kept in the browser), check out.

import { api, newIdempotencyKey } from '../api.js';
import { cart, addLine, lineLimit } from '../cart.js';
import {
  h, clear, fmt, pager, emptyState, skeletonRows, toast, toastError, busy, field, debounce, avatar, icon
} from '../ui.js';
import { stockCell, productTile, categoryChips } from './products.js';

export function renderOrderBuilder(root, params, ctx, mode) {
  const isAdmin = mode === 'admin';
  let lines = isAdmin ? [] : cart.lines();
  let customer = isAdmin && Number(params.get('customerId')) > 0
    ? { id: Number(params.get('customerId')), name: params.get('customerName') || `Customer #${params.get('customerId')}` }
    : null;
  let lastProducts = null;
  let checkoutKey = null; // one Idempotency-Key per checkout attempt, so a retried click can't double-order
  let notes = '';
  let address = null; // customer: delivery address, prefilled from the profile
  const state = { page: 1, pageSize: isAdmin ? 10 : 12, search: params.get('search') ?? '', sortBy: 'name', inStockOnly: true, category: '' };

  const customerHost = h('div');
  const productsHost = h('div');
  const summaryHost = h('div');
  const chipsHost = h('div');

  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Name or SKU', value: state.search,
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

  const summary = h('aside', { class: 'panel summary', id: 'cart', 'aria-label': isAdmin ? 'Order summary' : 'Your cart' }, summaryHost);

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, isAdmin ? 'New order' : 'Shop'),
        h('p', {}, isAdmin
          ? 'Place an order for a customer. Stock is reserved as soon as the order is placed.'
          : 'Add products to your cart, then place the order from the cart.'))),
    h('div', { class: 'builder' },
      h('div', { class: 'builder-main' },
        isAdmin ? h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, 'Customer')), customerHost) : null,
        h('section', {},
          chipsHost,
          h('div', { class: 'toolbar' },
            h('label', { class: 'field grow' }, h('span', { class: 'field-label' }, 'Find products'), search),
            field('Sort by', sort),
            h('label', { class: 'check' }, inStock, 'In stock only')),
          productsHost)),
      summary),
    isAdmin ? null : h('a', { class: 'cart-bar', href: '#cart', onclick: e => { e.preventDefault(); summary.scrollIntoView({ behavior: 'smooth' }); } }));

  /* ---------- Customer picker (admin) ---------- */

  function drawCustomer() {
    if (!isAdmin) return;
    if (customer) {
      clear(customerHost, h('div', { class: 'picked' },
        avatar(customer.name, 34),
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
            ? h('div', { class: 'picker-results' }, found.items.map(c => {
                const name = `${c.firstName} ${c.lastName}`.trim();
                return h('button', {
                  type: 'button',
                  onclick: () => { customer = { id: c.id, name }; drawCustomer(); drawSummary(); }
                }, avatar(name, 28), h('span', {}, h('strong', {}, name), h('span', { class: 'muted' }, ` ${c.email}`)));
              }))
            : h('p', { class: 'muted flush' }, 'No customers found. Add them on the Customers page first.'));
        } catch (err) {
          clear(results, h('div', { class: 'form-error' }, err.message));
        }
      }, 250)
    });
    clear(customerHost, h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Who is this order for?'), box), results);
    box.focus();
  }

  /* ---------- Product list ---------- */

  async function loadCategories() {
    try {
      const categories = await api.get('/api/products/categories');
      clear(chipsHost, categories.length > 1
        ? categoryChips(categories, state.category, c => { state.category = c; state.page = 1; loadProducts(); })
        : null);
    } catch { /* chips are optional */ }
  }

  async function loadProducts() {
    clear(productsHost, isAdmin ? skeletonRows(6, 4) : h('div', { class: 'product-grid' }, Array.from({ length: 6 }, () => h('div', { class: 'product-card skel-card' }))));
    try {
      lastProducts = await api.get('/api/products', state);
      drawProducts();
    } catch (err) {
      clear(productsHost, h('div', { class: 'form-error', role: 'alert' }, err.message));
    }
  }

  function addButton(p, label) {
    const inOrder = lines.find(l => l.productId === p.id)?.quantity ?? 0;
    const limit = lineLimit(p.stockQuantity);
    const blocked = !p.isActive || limit === 0 || inOrder >= limit;
    return h('button', {
      class: `btn small ${isAdmin ? '' : 'primary'}`, type: 'button', disabled: blocked,
      title: inOrder >= limit && limit > 0 ? 'You have all available stock in this order' : null,
      onclick: () => { addLine(lines, p, 1); changed(); if (!isAdmin) toast(`${p.name} added to your cart.`); }
    }, label);
  }

  function drawProducts() {
    const result = lastProducts;
    if (!result) return;
    if (result.totalCount === 0) {
      clear(productsHost, h('div', { class: 'table-wrap' },
        emptyState(state.search ? `No products match “${state.search}”.` : 'No products are available right now.', null, 'products')));
      return;
    }

    if (!isAdmin) {
      clear(productsHost,
        h('div', { class: 'product-grid' }, result.items.map(p => {
          const inCart = lines.find(l => l.productId === p.id)?.quantity ?? 0;
          return h('article', { class: 'product-card' },
            productTile(p, 56),
            h('div', { class: 'pc-body' },
              h('h3', {}, p.name),
              h('p', { class: 'muted' }, p.description || p.sku)),
            h('div', { class: 'pc-foot' },
              h('div', {},
                h('strong', { class: 'num price' }, fmt.money(p.price)),
                inCart ? h('span', { class: 'in-cart num' }, `${inCart} in cart`)
                  : p.stockQuantity > 10 ? h('span', { class: 'muted num' }, 'In stock') : stockCell(p.stockQuantity)),
              addButton(p, 'Add to cart')));
        })),
        pager(result, page => { state.page = page; loadProducts(); }));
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
            return h('tr', {},
              h('td', {}, h('div', { class: 'with-tile' }, productTile(p, 32),
                h('div', {}, h('strong', {}, p.name), h('span', { class: 'sub' }, p.description || p.sku)))),
              h('td', { class: 'right num' }, fmt.money(p.price)),
              h('td', { class: 'right' }, p.isActive ? stockCell(p.stockQuantity) : h('span', { class: 'badge Cancelled' }, 'Hidden')),
              h('td', { class: 'actions' },
                inOrder ? h('span', { class: 'muted num small', style: 'margin-right:8px' }, `${inOrder} added`) : null,
                addButton(p, 'Add')));
          })))),
      pager(result, page => { state.page = page; loadProducts(); }));
  }

  /* ---------- Summary ---------- */

  function changed() {
    checkoutKey = null; // the cart changed, so this is a new checkout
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
      class: 'btn primary block', type: 'button', disabled: lines.length === 0 || needsCustomer,
      onclick: () => placeOrder(place)
    }, 'Place order');

    const notesInput = h('textarea', {
      class: 'input', rows: 2, maxlength: '500', name: 'notes',
      placeholder: isAdmin ? 'e.g. Taken by phone, deliver after 5 pm' : 'e.g. Leave with the security desk',
      oninput: e => { notes = e.target.value; }
    });
    notesInput.value = notes;

    const addressInput = !isAdmin && address !== null ? h('textarea', {
      class: 'input', rows: 2, maxlength: '500', name: 'shippingAddress',
      oninput: e => { address = e.target.value; }
    }) : null;
    if (addressInput) addressInput.value = address;

    clear(summaryHost,
      h('div', { class: 'panel-head' },
        h('h3', {}, isAdmin ? 'Order' : 'Your cart'),
        h('span', { class: 'muted num' }, fmt.plural(count, 'item'))),
      lines.length === 0
        ? emptyState(isAdmin ? 'Add products from the list.' : 'Your cart is empty. Add products from the list.', null, 'bag')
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
                  h('button', { type: 'button', 'aria-label': `One fewer ${line.name}`, disabled: line.quantity <= 1, onclick: () => setQuantity(line, line.quantity - 1) }, '−'),
                  qtyInput,
                  h('button', { type: 'button', 'aria-label': `One more ${line.name}`, disabled: line.quantity >= limit, onclick: () => setQuantity(line, line.quantity + 1) }, '+')),
                h('span', { class: 'muted num small' }, `× ${fmt.money(line.price)}`),
                h('button', {
                  class: 'link-btn muted', type: 'button', style: 'margin-left:auto',
                  onclick: () => { lines = lines.filter(l => l !== line); changed(); }
                }, 'Remove')));
          })),
      lines.length ? h('div', { class: 'stack summary-extra' },
        addressInput ? field('Deliver to', addressInput, 'Defaults to the address on your profile.') : null,
        field(isAdmin ? 'Note' : 'Note for the store', notesInput, 'Optional')) : null,
      h('div', { class: 'total-row' }, h('span', {}, 'Total'), h('strong', { class: 'num' }, fmt.money(total))),
      h('div', { class: 'summary-foot' },
        place,
        needsCustomer && lines.length ? h('small', { class: 'muted' }, 'Choose a customer first.') : null,
        lines.length ? h('small', { class: 'muted' }, 'Stock and prices are checked again when the order is placed.') : null));

    drawCartBar(count, total);
  }

  function drawCartBar(count, total) {
    const bar = root.querySelector('.cart-bar');
    if (!bar) return;
    bar.hidden = count === 0;
    clear(bar, icon('bag', { size: 18 }), h('span', {}, `${fmt.plural(count, 'item')} in cart`), h('strong', { class: 'num' }, fmt.money(total)));
  }

  async function placeOrder(button) {
    checkoutKey ??= newIdempotencyKey();
    const body = {
      customerId: isAdmin ? customer.id : null,
      items: lines.map(l => ({ productId: l.productId, quantity: l.quantity })),
      notes: notes.trim() || null,
      shippingAddress: !isAdmin && address ? address.trim() || null : null
    };
    try {
      const order = await busy(button, 'Placing order', () => api.post('/api/orders', body, { 'Idempotency-Key': checkoutKey }));
      lines = [];
      notes = '';
      checkoutKey = null;
      if (!isAdmin) cart.clear();
      toast(`Order ${order.orderNumber} placed.`);
      ctx.navigate('orders', { open: order.id });
    } catch (err) {
      toastError(err);
      // Stock may have changed since the list was loaded (422 or 409): show the current numbers.
      if (err.status === 422 || err.status === 409) { checkoutKey = null; loadProducts(); }
    }
  }

  async function loadAddress() {
    if (isAdmin) return;
    try {
      const me = await api.get('/api/customers/me');
      address = me.address ?? '';
      drawSummary();
    } catch { /* checkout still works with the saved address */ }
  }

  drawCustomer();
  drawSummary();
  loadCategories();
  loadProducts();
  loadAddress();
  if (params.get('cart')) requestAnimationFrame(() => summary.scrollIntoView({ block: 'start' }));
}
