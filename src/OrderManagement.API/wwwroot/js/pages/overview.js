import { api, FLOW } from '../api.js';
import { h, clear, fmt, emptyState, loadingState, toast, toastError, busy } from '../ui.js';
import { openOrderSheet } from './orders.js';
import { openProductForm, stockCell, LOW_STOCK } from './products.js';

const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export function renderOverview(root, params, ctx) {
  const pipelineHost = h('section', { class: 'pipeline', 'aria-label': 'Orders by status' }, loadingState());
  const pendingHost = h('div', {}, loadingState());
  const stockHost = h('div', {}, loadingState());

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Overview'),
        h('p', {}, today.format(new Date()))),
      h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.navigate('new-order') }, 'New order')),
    pipelineHost,
    h('div', { class: 'panels' },
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Waiting for confirmation'),
          h('a', { href: '#/orders?status=Pending' }, 'All pending orders')),
        pendingHost),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Running low'),
          h('a', { href: '#/products' }, 'All products')),
        stockHost)));

  const refresh = () => { loadPipeline(); loadPending(); loadStock(); };

  async function loadPipeline() {
    try {
      // One small request per status: the API returns totalCount with every page.
      const statuses = [...FLOW, 'Cancelled'];
      const pages = await Promise.all(statuses.map(status => api.get('/api/orders', { status, pageSize: 1 })));
      const counts = Object.fromEntries(statuses.map((s, i) => [s, pages[i].totalCount]));
      const open = counts.Pending + counts.Confirmed + counts.Shipped;

      clear(pipelineHost,
        h('ol', { class: 'track' },
          FLOW.map(status => h('li', { class: counts[status] > 0 && status !== 'Delivered' ? 'hot' : '' },
            h('a', { href: `#/orders?status=${status}` },
              h('span', { class: 'big' }, counts[status]),
              h('span', { class: 'label' }, status),
              h('span', { class: 'meta' }, captions[status](counts[status])))))),
        h('div', { class: 'pipeline-foot' },
          h('span', {}, open === 0 ? 'No open orders right now.' : `${fmt.plural(open, 'open order')} in progress.`),
          counts.Cancelled > 0
            ? h('a', { href: '#/orders?status=Cancelled' }, `${counts.Cancelled} cancelled`)
            : h('span', {}, 'No cancelled orders.')));
    } catch (err) {
      clear(pipelineHost, h('div', { class: 'form-error' }, err.message));
    }
  }

  async function loadPending() {
    try {
      const result = await api.get('/api/orders', { status: 'Pending', pageSize: 6 });
      if (result.totalCount === 0) {
        clear(pendingHost, emptyState('Nothing to confirm. New orders will appear here.'));
        return;
      }
      clear(pendingHost, h('div', { style: 'overflow-x:auto' }, h('table', {},
        h('thead', {}, h('tr', {},
          h('th', {}, 'Order'), h('th', {}, 'Customer'), h('th', { class: 'right' }, 'Total'),
          h('th', {}, h('span', { class: 'sr-only' }, 'Actions')))),
        h('tbody', {}, result.items.map(order => h('tr', {},
          h('td', {},
            h('button', { class: 'btn link', type: 'button', style: 'padding:0;color:inherit', onclick: () => openOrderSheet(order.id, { onChange: refresh }) },
              h('span', { class: 'code' }, order.orderNumber)),
            h('span', { class: 'sub' }, fmt.dateTime(order.orderDate))),
          h('td', {}, order.customerName),
          h('td', { class: 'right num' }, fmt.money(order.totalAmount)),
          h('td', { class: 'actions' },
            h('button', { class: 'btn small step', type: 'button', onclick: e => confirm(e.currentTarget, order) }, 'Confirm'))))))));
    } catch (err) {
      clear(pendingHost, h('div', { class: 'form-error' }, err.message));
    }
  }

  async function confirm(button, order) {
    try {
      await busy(button, '…', () => api.patch(`/api/orders/${order.id}/status`, { status: 'Confirmed' }));
      toast(`${order.orderNumber} confirmed.`);
      refresh();
    } catch (err) {
      toastError(err);
    }
  }

  async function loadStock() {
    try {
      // The API has no stock filter, so take the first 100 products by name and filter here.
      const result = await api.get('/api/products', { sortBy: 'name', pageSize: 100 });
      const low = result.items
        .filter(p => p.isActive && p.stockQuantity <= LOW_STOCK)
        .sort((a, b) => a.stockQuantity - b.stockQuantity)
        .slice(0, 8);
      if (low.length === 0) {
        clear(stockHost, emptyState(`Every product has more than ${LOW_STOCK} in stock.`));
        return;
      }
      clear(stockHost, h('div', { style: 'overflow-x:auto' }, h('table', {},
        h('tbody', {}, low.map(p => h('tr', {},
          h('td', {}, h('strong', {}, p.name), h('span', { class: 'sub code' }, p.sku)),
          h('td', { class: 'right' }, stockCell(p.stockQuantity)),
          h('td', { class: 'actions' },
            h('button', { class: 'btn small', type: 'button', onclick: () => openProductForm(p, { onSaved: loadStock }) }, 'Restock'))))))));
    } catch (err) {
      clear(stockHost, h('div', { class: 'form-error' }, err.message));
    }
  }

  refresh();
}

const captions = {
  Pending: n => (n ? 'to confirm' : 'none waiting'),
  Confirmed: n => (n ? 'to ship' : 'none to ship'),
  Shipped: n => (n ? 'on the way' : 'none on the way'),
  Delivered: () => 'completed'
};
