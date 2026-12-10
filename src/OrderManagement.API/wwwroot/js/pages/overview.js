import { api } from '../api.js';
import {
  h, clear, fmt, emptyState, loadingState, toast, toastError, busy, statusTrack,
  areaChart, sparkline, segmented, skeletonRows, icon, onPageEvents, debounce
} from '../ui.js';
import { openOrderSheet } from './orders.js';
import { openProductForm, stockCell, LOW_STOCK } from './products.js';

const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const PERIOD_KEY = 'om.overview.days';

export function renderOverview(root, params, ctx) {
  let days = (() => { try { return Number(localStorage.getItem(PERIOD_KEY)) || 30; } catch { return 30; } })();

  const pipelineHost = h('section', { class: 'pipeline-host' }, h('div', { class: 'route-skel skel' }));
  const kpiHost = h('section', { class: 'kpis', 'aria-label': 'Key figures' }, loadingState());
  const chartHost = h('div', { class: 'chart-host' }, loadingState());
  const topHost = h('div', {}, loadingState());
  const pendingHost = h('div', {}, skeletonRows(4, 4));
  const stockHost = h('div', {}, skeletonRows(4, 3));

  const period = segmented(
    [{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }],
    days,
    v => { days = v; try { localStorage.setItem(PERIOD_KEY, v); } catch { /* ignore */ } loadSummary(); },
    'Reporting period');

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Overview'),
        h('p', {}, today.format(new Date()))),
      h('div', { class: 'head-actions' },
        period,
        h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.navigate('new-order') }, icon('plus', { size: 16 }), 'New order'))),
    pipelineHost,
    kpiHost,
    h('div', { class: 'grid-2-1' },
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Revenue'), h('span', { class: 'muted small', dataset: { range: '' } })),
        chartHost),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Best sellers')),
        topHost)),
    h('div', { class: 'grid-2' },
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Waiting for confirmation'),
          h('a', { href: '#/orders?status=Pending' }, 'All pending orders')),
        pendingHost),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Running low'),
          h('a', { href: '#/products?lowStock=1' }, 'All low-stock products')),
        stockHost)));

  async function loadSummary() {
    try {
      const s = await api.get('/api/analytics/summary', { days, lowStockThreshold: LOW_STOCK });
      drawPipeline(s.ordersByStatus);
      drawKpis(s);
      drawChart(s);
      drawTop(s.topProducts);
      drawStock(s.lowStock);
    } catch (err) {
      clear(kpiHost, h('div', { class: 'form-error' }, err.message));
      clear(chartHost);
    }
  }

  function drawPipeline(counts) {
    const open = counts.Pending + counts.Confirmed + counts.Shipped;
    clear(pipelineHost,
      statusTrack(null, {
        counts,
        hrefFor: s => `#/orders?status=${s}`,
        meta: {
          Pending: counts.Pending ? 'to confirm' : 'none waiting',
          Confirmed: counts.Confirmed ? 'to ship' : 'none to ship',
          Shipped: counts.Shipped ? 'on the way' : 'none on the way',
          Delivered: 'completed'
        }
      }),
      h('div', { class: 'pipeline-foot' },
        h('span', {}, open === 0 ? 'No open orders right now.' : `${fmt.plural(open, 'open order')} in progress.`),
        counts.Cancelled > 0
          ? h('a', { href: '#/orders?status=Cancelled' }, `${counts.Cancelled} cancelled`)
          : h('span', { class: 'muted' }, 'No cancelled orders.')));
  }

  function drawKpis(s) {
    const revenueSeries = s.revenueByDay.map(p => p.revenue);
    const orderSeries = s.revenueByDay.map(p => p.orders);
    clear(kpiHost,
      kpi('Revenue', fmt.money(s.revenue), s.revenue, s.previousRevenue, revenueSeries),
      kpi('Orders', s.orders, s.orders, s.previousOrders, orderSeries),
      kpi('Average order', fmt.money(s.averageOrderValue), s.averageOrderValue, s.previousAverageOrderValue),
      kpi('New customers', s.newCustomers, s.newCustomers, s.previousNewCustomers));
  }

  function kpi(label, display, now, before, series) {
    let delta = null;
    if (before > 0) {
      const pct = ((now - before) / before) * 100;
      const dir = Math.abs(pct) < 0.5 ? 'flat' : pct > 0 ? 'up' : 'down';
      delta = h('span', { class: `delta ${dir}`, title: `Previous ${days} days: ${typeof display === 'string' && display.startsWith('₹') ? fmt.money(before) : before}` },
        dir === 'flat' ? 'No change' : `${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}%`);
    } else if (now > 0) {
      delta = h('span', { class: 'delta up' }, 'New');
    }
    return h('div', { class: 'kpi' },
      h('div', { class: 'kpi-head' }, h('span', { class: 'kpi-label' }, label), series ? sparkline(series, { width: 88, height: 24 }) : null),
      h('strong', { class: 'kpi-value num' }, display),
      h('div', { class: 'kpi-foot' }, delta, h('span', { class: 'muted' }, `vs previous ${days} days`)));
  }

  function drawChart(s) {
    root.querySelector('[data-range]').textContent = `${fmt.day(s.from)} to ${fmt.day(s.to)}, cancelled orders excluded`;
    const points = s.revenueByDay.map(p => ({ date: p.date, value: p.revenue, orders: p.orders }));
    clear(chartHost, s.revenue === 0
      ? emptyState(`No revenue in the last ${days} days.`, null, 'overview')
      : areaChart(points));
  }

  function drawTop(top) {
    if (!top.length) { clear(topHost, emptyState('Best sellers appear once orders come in.', null, 'products')); return; }
    const max = Math.max(...top.map(t => t.revenue));
    clear(topHost, h('ol', { class: 'ranked' }, top.map(t => h('li', {},
      h('div', { class: 'ranked-row' },
        h('span', { class: 'ranked-name' }, t.productName),
        h('span', { class: 'num' }, fmt.money(t.revenue))),
      h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.max(4, (t.revenue / max) * 100)}%` })),
      h('span', { class: 'muted small' }, `${fmt.plural(t.quantity, 'unit')} sold`)))));
  }

  function drawStock(low) {
    if (low.length === 0) {
      clear(stockHost, emptyState(`Every product has more than ${LOW_STOCK} in stock.`, null, 'products'));
      return;
    }
    clear(stockHost, h('div', { class: 'table-wrap flat' }, h('table', {},
      h('tbody', {}, low.map(p => h('tr', {},
        h('td', {}, h('strong', {}, p.name), h('span', { class: 'sub' }, h('span', { class: 'code' }, p.sku), h('span', { class: 'show-sm' }, ', ', stockCell(p.stockQuantity)))),
        h('td', { class: 'right hide-sm' }, stockCell(p.stockQuantity)),
        h('td', { class: 'actions' },
          h('button', {
            class: 'btn small', type: 'button',
            onclick: async () => {
              try {
                const full = await api.get(`/api/products/${p.id}`);
                openProductForm(full, { onSaved: loadSummary, focus: 'stockQuantity' });
              } catch (err) { toastError(err); }
            }
          }, 'Restock'))))))));
  }

  async function loadPending() {
    try {
      const result = await api.get('/api/orders', { status: 'Pending', pageSize: 6 });
      if (result.totalCount === 0) {
        clear(pendingHost, emptyState('Nothing to confirm. New orders will appear here.', null, 'check'));
        return;
      }
      clear(pendingHost, h('div', { class: 'table-wrap flat' }, h('table', {},
        h('tbody', {}, result.items.map(order => h('tr', {},
          h('td', {},
            h('button', { class: 'link-btn', type: 'button', onclick: () => openOrderSheet(order.id, { onChange: refresh }) },
              h('span', { class: 'code' }, order.orderNumber)),
            h('span', { class: 'sub' }, `${order.customerName}, ${fmt.ago(order.orderDate)}`, h('span', { class: 'show-sm' }, `, ${fmt.money(order.totalAmount)}`))),
          h('td', { class: 'right num hide-sm' }, fmt.money(order.totalAmount)),
          h('td', { class: 'actions' },
            h('button', { class: 'btn small step', type: 'button', onclick: e => confirm(e.currentTarget, order) }, 'Confirm'))))))));
    } catch (err) {
      clear(pendingHost, h('div', { class: 'form-error' }, err.message));
    }
  }

  async function confirm(button, order) {
    try {
      await busy(button, 'Confirming', () => api.patch(`/api/orders/${order.id}/status`, { status: 'Confirmed' }));
      toast(`${order.orderNumber} confirmed.`);
      refresh();
    } catch (err) {
      toastError(err);
    }
  }

  const refresh = () => { loadSummary(); loadPending(); };
  onPageEvents(debounce(refresh, 400));
  refresh();
}
