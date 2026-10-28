import { api, ORDER_STATUSES, NEXT_STATUS, canCancel } from '../api.js';
import { session } from '../session.js';
import {
  h, clear, fmt, badge, pager, emptyState, loadingState, statusTrack,
  openSheet, confirmSheet, toast, toastError, busy, field
} from '../ui.js';

export function renderOrders(root, params, ctx) {
  const isAdmin = ctx.isAdmin;
  const state = {
    page: 1,
    pageSize: 15,
    status: params.get('status') ?? '',
    fromDate: '',
    toDate: '',
    customerId: isAdmin ? params.get('customerId') ?? '' : '',
    customerName: params.get('customerName') ?? ''
  };

  const tableHost = h('div');

  const statusSelect = h('select', { class: 'input', name: 'status', onchange: e => { state.status = e.target.value; reload(); } },
    h('option', { value: '' }, 'All statuses'),
    ORDER_STATUSES.map(s => h('option', { value: s, selected: s === state.status }, s)));
  const fromInput = h('input', { class: 'input', type: 'date', onchange: e => { state.fromDate = e.target.value; reload(); } });
  const toInput = h('input', { class: 'input', type: 'date', onchange: e => { state.toDate = e.target.value; reload(); } });

  const customerChip = state.customerId
    ? h('span', { class: 'chip' }, `Customer: ${state.customerName || `#${state.customerId}`}`,
        h('button', { type: 'button', 'aria-label': 'Show all customers', onclick: () => ctx.navigate('orders') }, '×'))
    : null;

  const makeAction = () => isAdmin
    ? h('button', {
        class: 'btn primary', type: 'button',
        onclick: () => ctx.navigate('new-order', state.customerId ? { customerId: state.customerId, customerName: state.customerName } : undefined)
      }, 'New order')
    : h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.navigate('shop') }, 'Browse products');
  const headAction = makeAction();

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, isAdmin ? 'Orders' : 'My orders'),
        h('p', {}, isAdmin ? 'Open an order to move it to the next step or cancel it.' : 'Open an order to see its items and progress.')),
      headAction),
    h('div', { class: 'toolbar' },
      field('Status', statusSelect),
      field('Placed from', fromInput),
      field('Placed to', toInput),
      customerChip),
    tableHost);

  function reload() { state.page = 1; load(); }

  async function load() {
    clear(tableHost, loadingState());
    try {
      const result = await api.get('/api/orders', {
        page: state.page,
        pageSize: state.pageSize,
        status: state.status,
        customerId: state.customerId,
        fromDate: state.fromDate,
        toDate: state.toDate ? `${state.toDate}T23:59:59` : ''
      });
      draw(result);
    } catch (err) {
      clear(tableHost, h('div', { class: 'form-error', role: 'alert' }, err.message));
    }
  }

  function draw(result) {
    if (result.totalCount === 0) {
      const filtered = state.status || state.fromDate || state.toDate || state.customerId;
      clear(tableHost, h('div', { class: 'table-wrap' }, emptyState(
        filtered ? 'No orders match these filters.' : isAdmin ? 'No orders yet. Place one for a customer to get started.' : "You haven't placed any orders yet.",
        filtered ? null : makeAction()
      )));
      return;
    }

    const rows = result.items.map(order => {
      const open = () => openOrderSheet(order.id, { onChange: load });
      return h('tr', {
        class: 'clickable', tabindex: '0',
        onclick: open,
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }
      },
        h('td', {}, h('span', { class: 'code' }, order.orderNumber)),
        isAdmin ? h('td', {}, order.customerName) : null,
        h('td', {}, fmt.dateTime(order.orderDate)),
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
      pager(result, p => { state.page = p; load(); }));
  }

  load().then(() => {
    const openId = Number(params.get('open'));
    if (openId > 0) openOrderSheet(openId, { onChange: load });
  });
}

/** Order detail with the status track and the actions allowed for the current user. */
export async function openOrderSheet(id, { onChange } = {}) {
  const isAdmin = session.isAdmin;
  const sheet = openSheet({ title: 'Order', body: loadingState(), wide: true });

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
    sheet.setTitle(order.orderNumber,
      [isAdmin ? order.customerName : null, `Placed ${fmt.dateTime(order.orderDate)}`, fmt.plural(itemCount, 'item')]
        .filter(Boolean).join(', '));

    sheet.setBody(
      order.status === 'Cancelled'
        ? h('div', { class: 'cancel-note' }, 'This order was cancelled. Its items went back into stock.')
        : statusTrack(order.status),
      h('div', { class: 'table-wrap' },
        h('table', {},
          h('thead', {}, h('tr', {},
            h('th', {}, 'Product'),
            h('th', { class: 'right' }, 'Qty'),
            h('th', { class: 'right' }, 'Unit price'),
            h('th', { class: 'right' }, 'Amount'))),
          h('tbody', {}, order.items.map(i => h('tr', {},
            h('td', {}, i.productName),
            h('td', { class: 'right num' }, i.quantity),
            h('td', { class: 'right num' }, fmt.money(i.unitPrice)),
            h('td', { class: 'right num' }, fmt.money(i.lineTotal))))),
          h('tfoot', {}, h('tr', {},
            h('td', { colspan: '3' }, 'Total'),
            h('td', { class: 'right num' }, fmt.money(order.totalAmount)))))),
      h('p', { class: 'muted', style: 'margin:0;font-size:.85rem' },
        'Prices are fixed at the moment the order was placed.'));

    const footer = [];
    if (canCancel(order, isAdmin)) {
      footer.push(h('button', { class: 'btn danger left', type: 'button', onclick: e => cancel(e.currentTarget) }, 'Cancel order'));
    }
    footer.push(h('button', { class: 'btn', type: 'button', onclick: () => sheet.close() }, 'Close'));
    const next = NEXT_STATUS[order.status];
    if (isAdmin && next) {
      footer.push(h('button', { class: 'btn step', type: 'button', onclick: e => advance(e.currentTarget, next) }, `Mark as ${next.toLowerCase()}`));
    }
    sheet.setFooter(footer);
  }

  async function advance(button, next) {
    try {
      order = await busy(button, 'Saving…', () => api.patch(`/api/orders/${order.id}/status`, { status: next }));
      toast(`${order.orderNumber} marked as ${next.toLowerCase()}.`);
      draw();
      onChange?.();
    } catch (err) {
      toastError(err);
    }
  }

  async function cancel(button) {
    const ok = await confirmSheet({
      title: `Cancel ${order.orderNumber}?`,
      message: 'The items go back into stock. A cancelled order can’t be reopened.',
      confirmLabel: 'Cancel order',
      danger: true
    });
    if (!ok) return;
    try {
      order = await busy(button, 'Cancelling…', () => api.post(`/api/orders/${order.id}/cancel`));
      toast(`${order.orderNumber} cancelled.`);
      draw();
      onChange?.();
    } catch (err) {
      toastError(err);
    }
  }
}
