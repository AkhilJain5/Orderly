import { api, ORDER_STATUSES, NEXT_STATUS, canCancel } from '../api.js';
import { session } from '../session.js';
import {
  h, clear, fmt, badge, pager, emptyState, loadingState, statusTrack, timeline, segmented, skeletonRows,
  openSheet, confirmSheet, toast, toastError, busy, field, icon, debounce, onPageEvents
} from '../ui.js';

export function renderOrders(root, params, ctx) {
  const isAdmin = ctx.isAdmin;
  const state = {
    page: 1,
    pageSize: 15,
    status: params.get('status') ?? '',
    search: params.get('search') ?? '',
    fromDate: '',
    toDate: '',
    customerId: isAdmin ? params.get('customerId') ?? '' : '',
    customerName: params.get('customerName') ?? ''
  };

  const tableHost = h('div');

  const tabs = segmented(tabOptions(null), state.status, v => { state.status = v; reload(false); }, 'Filter by status');

  const search = h('input', {
    class: 'input', type: 'search', value: state.search,
    placeholder: isAdmin ? 'Order number or customer' : 'Order number',
    'aria-label': 'Search orders',
    oninput: debounce(e => { state.search = e.target.value.trim(); reload(); })
  });
  const fromInput = h('input', { class: 'input', type: 'date', 'aria-label': 'Placed from', onchange: e => { state.fromDate = e.target.value; reload(); } });
  const toInput = h('input', { class: 'input', type: 'date', 'aria-label': 'Placed to', onchange: e => { state.toDate = e.target.value; reload(); } });

  const customerChip = state.customerId
    ? h('span', { class: 'chip' }, `Customer: ${state.customerName || `#${state.customerId}`}`,
        h('button', { type: 'button', 'aria-label': 'Show all customers', onclick: () => ctx.navigate('orders') }, icon('close', { size: 14 })))
    : null;

  const exportBtn = h('button', { class: 'btn', type: 'button', onclick: e => exportCsv(e.currentTarget) }, icon('download', { size: 16 }), 'Export CSV');

  const makeAction = () => isAdmin
    ? h('button', {
        class: 'btn primary', type: 'button',
        onclick: () => ctx.navigate('new-order', state.customerId ? { customerId: state.customerId, customerName: state.customerName } : undefined)
      }, icon('plus', { size: 16 }), 'New order')
    : h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.navigate('shop') }, 'Browse products');

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, isAdmin ? 'Orders' : 'My orders'),
        h('p', {}, isAdmin ? 'Open an order to move it to the next step, add a tracking number or cancel it.' : 'Open an order to see its items and where it is.')),
      h('div', { class: 'head-actions' }, exportBtn, makeAction())),
    h('div', { class: 'tabs-row' }, tabs),
    h('div', { class: 'toolbar' },
      h('label', { class: 'field grow' }, h('span', { class: 'field-label' }, 'Search'), search),
      field('Placed from', fromInput),
      field('Placed to', toInput),
      customerChip),
    tableHost);

  function tabOptions(counts) {
    return [
      { value: '', label: 'All', count: counts?.all },
      ...ORDER_STATUSES.map(s => ({ value: s, label: s, count: counts?.byStatus?.[s] }))
    ];
  }

  function query(extra = {}) {
    return {
      status: state.status,
      search: state.search,
      customerId: state.customerId,
      fromDate: state.fromDate,
      toDate: state.toDate ? `${state.toDate}T23:59:59` : '',
      ...extra
    };
  }

  function reload(withCounts = true) { state.page = 1; load(withCounts); }

  async function loadCounts() {
    try {
      const counts = await api.get('/api/orders/stats', query({ status: '' }));
      tabs.update(tabOptions(counts), state.status);
    } catch { /* tabs still work without counts */ }
  }

  async function load(withCounts = true) {
    clear(tableHost, skeletonRows(8, isAdmin ? 6 : 5));
    if (withCounts) loadCounts();
    try {
      draw(await api.get('/api/orders', query({ page: state.page, pageSize: state.pageSize })));
    } catch (err) {
      clear(tableHost, h('div', { class: 'form-error', role: 'alert' }, err.message));
    }
  }

  function draw(result) {
    if (result.totalCount === 0) {
      const filtered = state.status || state.search || state.fromDate || state.toDate || state.customerId;
      clear(tableHost, h('div', { class: 'table-wrap' }, emptyState(
        filtered ? 'No orders match these filters.' : isAdmin ? 'No orders yet. Place one for a customer to get started.' : "You haven't placed any orders yet.",
        filtered ? null : makeAction()
      )));
      return;
    }

    const rows = result.items.map(order => {
      const open = () => openOrderSheet(order.id, { onChange: () => load() });
      return h('tr', {
        class: 'clickable', tabindex: '0',
        onclick: open,
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }
      },
        h('td', {}, h('span', { class: 'code' }, order.orderNumber)),
        isAdmin ? h('td', {}, order.customerName) : null,
        h('td', {}, h('span', { title: fmt.dateTime(order.orderDate) }, fmt.ago(order.orderDate))),
        h('td', { class: 'num' }, fmt.plural(order.items.reduce((s, i) => s + i.quantity, 0), 'item')),
        h('td', { class: 'right num' }, fmt.money(order.totalAmount)),
        h('td', {}, badge(order.status)));
    });

    clear(tableHost,
      h('div', { class: 'table-wrap' },
        h('table', {},
          h('thead', {}, h('tr', {},
            h('th', {}, 'Order'),
            isAdmin ? h('th', {}, 'Customer') : null,
            h('th', {}, 'Placed'),
            h('th', {}, 'Items'),
            h('th', { class: 'right' }, 'Total'),
            h('th', {}, 'Status'))),
          h('tbody', {}, rows))),
      pager(result, p => { state.page = p; load(false); }));
  }

  async function exportCsv(button) {
    try {
      const name = await busy(button, 'Exporting', () => api.download('/api/orders/export', query(), 'orders.csv'));
      toast(`Exported ${name}.`);
    } catch (err) {
      toastError(err);
    }
  }

  onPageEvents(debounce(() => load(), 400));
  load().then(() => {
    const openId = Number(params.get('open'));
    if (openId > 0) openOrderSheet(openId, { onChange: () => load() });
  });
}

/** Order detail drawer: route, items, delivery details, timeline, and the actions allowed for this user. */
export async function openOrderSheet(id, { onChange } = {}) {
  const isAdmin = session.isAdmin;
  const sheet = openSheet({ title: 'Order', body: loadingState(), side: true });

  let order;
  try {
    order = await api.get(`/api/orders/${id}`);
  } catch (err) {
    sheet.setBody(h('div', { class: 'form-error', role: 'alert' }, err.message));
    return;
  }
  draw();

  function draw() {
    const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
    const placed = `${isAdmin ? 'placed' : 'Placed'} ${fmt.dateTime(order.orderDate)}`;
    sheet.setTitle(order.orderNumber,
      [isAdmin ? order.customerName : null, placed, fmt.plural(itemCount, 'item')].filter(Boolean).join(', '));

    const details = [
      order.trackingNumber ? ['Tracking number', h('span', { class: 'code' }, order.trackingNumber)] : null,
      order.shippingAddress ? ['Deliver to', order.shippingAddress] : null,
      order.notes ? ['Note from customer', order.notes] : null
    ].filter(Boolean);

    sheet.setBody(
      h('div', { class: 'order-status' },
        badge(order.status),
        order.status === 'Cancelled'
          ? h('p', { class: 'muted flush' }, 'This order was cancelled. Its items went back into stock.')
          : statusTrack(order.status)),
      details.length ? h('dl', { class: 'details' }, details.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])) : null,
      h('section', {},
        h('h3', { class: 'section-title' }, 'Items'),
        h('div', { class: 'table-wrap flat' },
          h('table', {},
            h('thead', {}, h('tr', {},
              h('th', {}, 'Product'),
              h('th', { class: 'right' }, 'Qty'),
              h('th', { class: 'right' }, 'Amount'))),
            h('tbody', {}, order.items.map(i => h('tr', {},
              h('td', {}, i.productName, h('span', { class: 'sub num' }, `${fmt.money(i.unitPrice)} each`)),
              h('td', { class: 'right num' }, i.quantity),
              h('td', { class: 'right num' }, fmt.money(i.lineTotal))))),
            h('tfoot', {}, h('tr', {},
              h('td', { colspan: '2' }, 'Total'),
              h('td', { class: 'right num' }, fmt.money(order.totalAmount)))))),
        h('p', { class: 'muted small' }, 'Prices are fixed at the moment the order was placed.')),
      order.history?.length ? h('section', {}, h('h3', { class: 'section-title' }, 'Timeline'), timeline(order.history, { showActor: isAdmin })) : null);

    const footer = [];
    if (canCancel(order, isAdmin)) {
      footer.push(h('button', { class: 'btn danger left', type: 'button', onclick: e => cancel(e.currentTarget) }, 'Cancel order'));
    }
    footer.push(h('button', { class: 'btn', type: 'button', onclick: () => sheet.close() }, 'Close'));
    const next = NEXT_STATUS[order.status];
    if (isAdmin && next) {
      footer.push(h('button', { class: 'btn step', type: 'button', onclick: e => advance(e.currentTarget, next) },
        next === 'Shipped' ? icon('truck', { size: 16 }) : icon('check', { size: 16 }), `Mark as ${next.toLowerCase()}`));
    }
    sheet.setFooter(footer);
  }

  async function advance(button, next) {
    let body = { status: next };
    if (next === 'Shipped') {
      const details = await askShipping();
      if (!details) return;
      body = { ...body, ...details };
    }
    try {
      order = await busy(button, 'Saving', () => api.patch(`/api/orders/${order.id}/status`, body));
      toast(`${order.orderNumber} marked as ${next.toLowerCase()}.`);
      draw();
      onChange?.();
    } catch (err) {
      toastError(err);
    }
  }

  function askShipping() {
    return new Promise(resolve => {
      let result = null;
      const tracking = h('input', { class: 'input', name: 'trackingNumber', maxlength: '64', placeholder: 'e.g. DLV482913377', autocomplete: 'off' });
      const note = h('textarea', { class: 'input', name: 'note', rows: 2, maxlength: '500', placeholder: 'e.g. Sent with Delhivery' });
      const ship = openSheet({
        title: `Ship ${order.orderNumber}`,
        body: h('div', { class: 'stack' },
          field('Tracking number', tracking, 'Optional. The customer sees it on their order.'),
          field('Note', note, 'Optional. Shown on the order timeline.')),
        footer: [
          h('button', { class: 'btn', type: 'button', onclick: () => ship.close() }, 'Back'),
          h('button', {
            class: 'btn step', type: 'button',
            onclick: () => { result = { trackingNumber: tracking.value.trim() || null, note: note.value.trim() || null }; ship.close(); }
          }, icon('truck', { size: 16 }), 'Mark as shipped')
        ],
        onClose: () => resolve(result)
      });
      tracking.focus();
    });
  }

  async function cancel(button) {
    const answer = await confirmSheet({
      title: `Cancel ${order.orderNumber}?`,
      message: 'The items go back into stock. A cancelled order can’t be reopened.',
      confirmLabel: 'Cancel order',
      danger: true,
      withNote: { label: 'Reason', placeholder: isAdmin ? 'e.g. Customer asked by phone' : 'e.g. Ordered the wrong size' }
    });
    if (!answer) return;
    try {
      order = await busy(button, 'Cancelling', () => api.post(`/api/orders/${order.id}/cancel`, { reason: answer.note }));
      toast(`${order.orderNumber} cancelled.`);
      draw();
      onChange?.();
    } catch (err) {
      toastError(err);
    }
  }
}
