// Small DOM toolkit shared by all pages. Everything is built with createElement and
// textContent (never innerHTML with data), so names typed by users can't inject markup.

import { FLOW } from './api.js';

/** h('div', { class: 'x', onclick: fn }, child, 'text', [more]) */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  for (const c of children.flat()) if (c) el.append(c);
  return el;
}

/* ---------- Icons (24px grid, drawn with strokes) ---------- */

const ICONS = {
  overview: 'M4 13h6V4H4zM14 20h6v-9h-6zM14 4v4h6V4zM4 20h6v-4H4z',
  orders: 'M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9',
  plus: 'M12 5v14M5 12h14',
  products: 'M3 12V4h8l9.5 9.5-8 8zM7.5 8.5h.01',
  customers: 'M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9.5 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 20v-1.5a4 4 0 0 0-3-3.85M15.5 3.6a3.5 3.5 0 0 1 0 6.8',
  shop: 'M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  close: 'M6 6l12 12M18 6 6 18',
  menu: 'M4 7h16M4 12h16M4 17h16',
  api: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14',
  truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  key: 'M14.5 9.5a4.5 4.5 0 1 1-1.3-3.2M14.5 9.5 21 16v3h-3v-2h-2v-2h-2',
  bag: 'M6 7h12l1.5 13h-15zM9 7a3 3 0 0 1 6 0',
  // category glyphs for product tiles
  'cat-accessories': 'M7 4h10a3 3 0 0 1 3 3v6a7 7 0 0 1-14 0V7a3 3 0 0 1 3-3zM12 4v5',
  'cat-displays': 'M3 5h18v11H3zM9 20h6M12 16v4',
  'cat-connectivity': 'M8 3v5M16 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3',
  'cat-workspace': 'M3 9h18M5 9v11M19 9v11M8 5h8l1 4H7z',
  'cat-audio': 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H4zM17 14h3v6h-3z',
  'cat-video': 'M3 7h12v10H3zM15 11l6-3.5v9L15 13',
  'cat-other': 'M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5zM3.5 7.5 12 12l8.5-4.5M12 12v9'
};

export function icon(name, { size = 18, label } = {}) {
  const el = svg('svg', {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    class: 'icon', 'aria-hidden': label ? null : 'true', role: label ? 'img' : null, 'aria-label': label ?? null
  }, svg('path', { d: ICONS[name] ?? ICONS['cat-other'] }));
  return el;
}

export function categoryIcon(category, size) {
  const key = `cat-${String(category ?? '').toLowerCase()}`;
  return icon(ICONS[key] ? key : 'cat-other', { size });
}

/** Deterministic hue for a string (product category tiles, avatars). */
export function hueFor(text) {
  let hash = 0;
  for (const ch of String(text ?? '')) hash = (hash * 31 + ch.codePointAt(0)) | 0;
  return Math.abs(hash) % 360;
}

/* ---------- Formatting ---------- */

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const moneyShort = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const dayFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const rel = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** The API stores UTC; values read back from SQL Server come without a 'Z', so add it. */
export function parseUtc(value) {
  if (!value) return null;
  const s = String(value);
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}

export const fmt = {
  money: n => money.format(Number(n) || 0),
  moneyShort: n => moneyShort.format(Number(n) || 0),
  date: v => { const d = parseUtc(v); return d ? dateFmt.format(d) : ''; },
  day: v => { const d = parseUtc(v); return d ? dayFmt.format(d) : ''; },
  dateTime: v => { const d = parseUtc(v); return d ? dateTimeFmt.format(d) : ''; },
  ago(v) {
    const d = parseUtc(v);
    if (!d) return '';
    const s = (d.getTime() - Date.now()) / 1000;
    const abs = Math.abs(s);
    if (abs < 45) return 'just now';
    if (abs < 3600) return rel.format(Math.round(s / 60), 'minute');
    if (abs < 86400) return rel.format(Math.round(s / 3600), 'hour');
    if (abs < 86400 * 7) return rel.format(Math.round(s / 86400), 'day');
    return dateFmt.format(d);
  },
  plural: (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
};

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Toasts ---------- */

export function toast(message, kind = 'info', { action } = {}) {
  const host = document.getElementById('toasts');
  const el = h('div', { class: `toast ${kind}` },
    kind === 'error' ? null : h('span', { class: 'toast-dot', 'aria-hidden': 'true' }),
    h('span', { class: 'toast-text' }, message),
    action ? h('button', { type: 'button', class: 'toast-action', onclick: () => { action.run(); el.remove(); } }, action.label) : null);
  host.append(el);
  // The host is a popover so toasts sit in the top layer, above any open dialog.
  // Re-showing it moves it above dialogs opened after it.
  if (host.showPopover) {
    if (host.matches(':popover-open')) host.hidePopover();
    host.showPopover();
  }
  setTimeout(() => {
    el.remove();
    if (!host.childElementCount && host.hidePopover && host.matches(':popover-open')) host.hidePopover();
  }, kind === 'error' ? 6500 : action ? 6000 : 3500);
}

export function toastError(err) {
  toast(err?.message ?? 'Something went wrong.', 'error');
}

/* ---------- Dialogs and drawers ---------- */

/**
 * Opens a modal sheet. `side: true` slides it in from the right as a drawer.
 * `body` is a node; `footer` is an array of nodes.
 * Returns { dialog, close, setTitle, setBody, setFooter }.
 */
export function openSheet({ title, subtitle, body, footer = [], wide = false, side = false, onClose }) {
  const titleId = `t${Math.random().toString(36).slice(2, 8)}`;
  const bodyEl = h('div', { class: 'sheet-body' }, body);
  const footEl = h('div', { class: 'sheet-foot' }, footer);
  const titleEl = h('h2', { id: titleId }, title);
  const subEl = h('p', { hidden: !subtitle }, subtitle ?? '');
  const dialog = h('dialog', { class: `sheet ${wide ? 'wide' : ''} ${side ? 'side' : ''}`, 'aria-labelledby': titleId },
    h('div', { class: 'sheet-head' },
      h('div', { class: 'sheet-titles' }, titleEl, subEl),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => close() }, icon('close'))),
    bodyEl,
    footEl);

  // Clicking the backdrop closes the sheet.
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); });

  function close() {
    if (!dialog.open) return;
    if (reducedMotion()) { dialog.close(); return; }
    dialog.classList.add('closing');
    setTimeout(() => dialog.close(), 160);
  }

  document.body.append(dialog);
  dialog.showModal();
  footEl.hidden = footer.length === 0;

  return {
    dialog,
    close,
    setTitle(text, sub) {
      titleEl.textContent = text;
      if (sub !== undefined) { subEl.textContent = sub; subEl.hidden = !sub; }
    },
    setBody(...nodes) { clear(bodyEl, nodes); },
    setFooter(...nodes) { clear(footEl, nodes); footEl.hidden = nodes.flat().filter(Boolean).length === 0; }
  };
}

/** Resolves to true when confirmed. With `withNote`, resolves to { note } or false. */
export function confirmSheet({ title, message, confirmLabel, cancelLabel = 'Keep it', danger = false, withNote }) {
  return new Promise(resolve => {
    let answered = false;
    const note = withNote ? h('textarea', { class: 'input', rows: 2, maxlength: '500', placeholder: withNote.placeholder }) : null;
    const sheet = openSheet({
      title,
      body: h('div', { class: 'stack' },
        h('p', { class: 'flush' }, message),
        note ? field(withNote.label, note, 'Optional. Shown on the order timeline.') : null),
      footer: [
        h('button', { class: 'btn', type: 'button', onclick: () => sheet.close() }, cancelLabel),
        h('button', {
          class: `btn ${danger ? 'danger solid' : 'primary'}`, type: 'button',
          onclick: () => { answered = true; sheet.close(); }
        }, confirmLabel)
      ],
      onClose: () => resolve(answered ? (withNote ? { note: note.value.trim() || null } : true) : false)
    });
    note?.focus();
  });
}

/* ---------- Forms ---------- */

export function field(label, input, hint) {
  return h('label', { class: `field ${input.dataset?.wide ? 'wide' : ''}` },
    h('span', { class: 'field-label' }, label), input, hint ? h('small', {}, hint) : null);
}

export function input(name, { type = 'text', value = '', required = false, wide = false, ...rest } = {}) {
  const tag = type === 'textarea' ? 'textarea' : 'input';
  const el = h(tag, { class: 'input', name, required, ...(tag === 'input' ? { type } : {}), ...rest });
  el.value = value ?? '';
  if (wide) el.dataset.wide = '1';
  return el;
}

export function formValues(form) {
  const values = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') values[el.name] = el.checked;
    else if (el.type === 'number') values[el.name] = el.value === '' ? null : Number(el.value);
    else values[el.name] = el.value.trim() === '' ? null : el.value.trim();
  }
  return values;
}

export function clearFormErrors(form) {
  form.querySelectorAll('.field-error, .form-error').forEach(n => n.remove());
  form.querySelectorAll('[aria-invalid]').forEach(n => n.removeAttribute('aria-invalid'));
}

/**
 * Puts server validation messages (ValidationProblemDetails.errors) next to the matching inputs.
 * Keys arrive as C# property names ("FirstName", "Items[0].Quantity"); inputs use camelCase names.
 * Anything that doesn't match an input is shown at the top of the form.
 */
export function showFormErrors(form, err) {
  clearFormErrors(form);
  const unmatched = [];
  const errors = err?.fieldErrors ?? {};
  for (const [key, messages] of Object.entries(errors)) {
    const name = key.split('.').pop().replace(/\[\d+\]/g, '').toLowerCase();
    const target = [...form.elements].find(el => el.name && el.name.toLowerCase() === name);
    if (target) {
      target.setAttribute('aria-invalid', 'true');
      target.closest('.field')?.append(h('span', { class: 'field-error' }, messages.join(' ')));
    } else {
      unmatched.push(...messages);
    }
  }
  if (!err?.fieldErrors || unmatched.length) {
    form.prepend(h('div', { class: 'form-error', role: 'alert' }, unmatched.length ? unmatched.join(' ') : err?.message));
  }
  form.querySelector('[aria-invalid="true"]')?.focus();
}

/** Disables a button while an async action runs and restores its content afterwards. */
export async function busy(button, label, action) {
  const original = [...button.childNodes];
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), label);
  try { return await action(); }
  finally { button.disabled = false; button.removeAttribute('aria-busy'); button.replaceChildren(...original); }
}

/* ---------- Pieces ---------- */

export function badge(status) {
  return h('span', { class: `badge ${status}` }, h('span', { class: 'badge-dot', 'aria-hidden': 'true' }), status);
}

export function avatar(name, size = 32) {
  const initials = String(name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  return h('span', { class: 'avatar', 'aria-hidden': 'true', style: `--h:${hueFor(name)};--s:${size}px` }, initials);
}

export function pager(result, onPage) {
  if (!result || result.totalCount === 0) return null;
  const from = (result.page - 1) * result.pageSize + 1;
  const to = Math.min(result.page * result.pageSize, result.totalCount);
  return h('div', { class: 'pager' },
    h('span', { class: 'num muted' }, `${from}–${to} of ${result.totalCount}`),
    h('div', { class: 'btns' },
      h('button', { class: 'btn small', type: 'button', disabled: !result.hasPreviousPage, onclick: () => onPage(result.page - 1) }, 'Previous'),
      h('button', { class: 'btn small', type: 'button', disabled: !result.hasNextPage, onclick: () => onPage(result.page + 1) }, 'Next')));
}

export function emptyState(message, action, iconName = 'orders') {
  return h('div', { class: 'empty' },
    h('span', { class: 'empty-icon' }, icon(iconName, { size: 22 })),
    h('p', {}, message), action ?? null);
}

/** Placeholder rows shaped like the table that's loading. */
export function skeletonRows(rows = 6, cols = 5) {
  return h('div', { class: 'table-wrap', 'aria-busy': 'true', 'aria-label': 'Loading' },
    h('table', {}, h('tbody', {}, Array.from({ length: rows }, () => h('tr', {},
      Array.from({ length: cols }, (_, i) => h('td', {}, h('span', { class: 'skel', style: `width:${i === 0 ? 70 : 40 + ((i * 17) % 45)}%` }))))))));
}

export function loadingState() {
  return h('div', { class: 'loading', 'aria-busy': 'true' }, h('span', { class: 'skel', style: 'width:40%' }), h('span', { class: 'skel', style: 'width:65%' }), h('span', { class: 'skel', style: 'width:52%' }));
}

/** Segmented control. options: [{ value, label, count? }] */
export function segmented(options, current, onChange, label) {
  const group = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label });
  const draw = value => {
    clear(group, options.map(o => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(o.value === value),
      onclick: () => { draw(o.value); onChange(o.value); }
    }, o.label, o.count !== undefined && o.count !== null ? h('span', { class: 'seg-count num' }, o.count) : null)));
  };
  draw(current);
  group.update = (opts, value) => { options = opts; draw(value); };
  return group;
}

/**
 * The route: Pending → Confirmed → Shipped → Delivered drawn as stations on a line.
 * `current` is the order status; `meta` maps a status to a small caption under the station.
 * `counts` turns stations into links with big numbers (dashboard pipeline).
 */
export function statusTrack(current, { meta = {}, counts, hrefFor } = {}) {
  const index = FLOW.indexOf(current);
  const stopped = current === 'Cancelled';
  return h('ol', { class: `route ${stopped ? 'stopped' : ''} ${counts ? 'pipeline' : ''}`, 'aria-label': counts ? 'Orders by status' : `Order status: ${current}` },
    FLOW.map((status, i) => {
      const cls = counts
        ? (counts[status] > 0 && status !== 'Delivered' ? 'hot' : '')
        : (i < index ? 'done' : i === index ? 'current' : '');
      const content = [
        h('span', { class: 'stop', 'aria-hidden': 'true' }),
        counts ? h('span', { class: 'big num' }, counts[status] ?? 0) : null,
        h('span', { class: 'label' }, status),
        meta[status] ? h('span', { class: 'meta' }, meta[status]) : null
      ];
      return h('li', { class: cls, 'aria-current': !counts && i === index ? 'step' : null },
        hrefFor ? h('a', { href: hrefFor(status) }, content) : content);
    }));
}

/** Vertical timeline from OrderDto.history. */
export function timeline(history, { showActor = true } = {}) {
  if (!history?.length) return null;
  const items = [...history].reverse();
  return h('ol', { class: 'timeline' }, items.map((entry, i) => h('li', { class: `${entry.toStatus} ${i === 0 ? 'latest' : ''}` },
    h('span', { class: 'tl-dot', 'aria-hidden': 'true' }),
    h('div', { class: 'tl-body' },
      h('div', { class: 'tl-title' },
        h('strong', {}, entry.fromStatus ? (entry.toStatus === 'Cancelled' ? 'Cancelled' : `Marked as ${entry.toStatus.toLowerCase()}`) : 'Order placed'),
        h('time', { class: 'muted', datetime: entry.changedAt, title: fmt.dateTime(entry.changedAt) }, fmt.ago(entry.changedAt))),
      entry.note ? h('p', { class: 'tl-note' }, entry.note) : null,
      showActor && entry.changedBy ? h('span', { class: 'tl-by muted' }, entry.changedBy) : null))));
}

/* ---------- Charts (hand-drawn SVG, no library) ---------- */

/**
 * Area chart of a daily series. points: [{ date, value, orders }].
 * Hover / focus shows the day's figures; the series is also listed for screen readers.
 */
export function areaChart(points, { height = 220, format = fmt.money } = {}) {
  const width = 720;
  const pad = { t: 16, r: 8, b: 4, l: 8 };
  const max = Math.max(1, ...points.map(p => p.value));
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const x = i => pad.l + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = v => pad.t + innerH - (v / max) * innerH;

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const area = `${line}L${x(points.length - 1).toFixed(1)},${pad.t + innerH}L${x(0).toFixed(1)},${pad.t + innerH}Z`;
  const gid = `g${Math.random().toString(36).slice(2, 7)}`;

  const guides = [0.25, 0.5, 0.75, 1].map(f => svg('line', { x1: pad.l, x2: width - pad.r, y1: y(max * f), y2: y(max * f), class: 'guide' }));
  const every = Math.ceil(points.length / 6);
  const last = points.length - 1;
  const tickIdx = points.map((_, i) => i).filter(i => i === last || (i % every === 0 && last - i >= every * 0.75));
  // Tick labels are HTML, not SVG text, so they don't stretch with the chart.
  const ticks = h('div', { class: 'chart-ticks', 'aria-hidden': 'true' }, tickIdx.map((i, k) => h('span', {
    style: `left:${(x(i) / width) * 100}%`,
    class: i === 0 ? 'first' : i === last ? 'last' : k % 2 ? 'minor' : '' // minor ticks hide on narrow screens
  }, fmt.day(points[i].date))));

  const cursor = svg('line', { class: 'cursor', y1: pad.t, y2: pad.t + innerH, x1: -10, x2: -10 });
  const dot = svg('circle', { class: 'cursor-dot', r: 4.5, cx: -10, cy: -10 });

  const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'area-chart', preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Daily revenue' },
    svg('defs', {}, svg('linearGradient', { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 },
      svg('stop', { offset: '0%', class: 'area-top' }), svg('stop', { offset: '100%', class: 'area-bottom' }))),
    ...guides,
    svg('path', { d: area, fill: `url(#${gid})` }),
    svg('path', { d: line, class: 'area-line', 'vector-effect': 'non-scaling-stroke' }),
    cursor, dot);

  const tip = h('div', { class: 'chart-tip', hidden: true });
  const wrap = h('div', { class: 'chart', tabindex: '0', 'aria-label': 'Daily revenue chart. Use arrow keys to read each day.' }, chart, ticks, tip,
    h('table', { class: 'sr-only' }, h('tbody', {}, points.map(p => h('tr', {}, h('td', {}, fmt.date(p.date)), h('td', {}, format(p.value)))))));

  let active = -1;
  function show(i) {
    active = Math.max(0, Math.min(points.length - 1, i));
    const p = points[active];
    cursor.setAttribute('x1', x(active)); cursor.setAttribute('x2', x(active));
    dot.setAttribute('cx', x(active)); dot.setAttribute('cy', y(p.value));
    clear(tip, h('strong', { class: 'num' }, format(p.value)), h('span', {}, `${fmt.day(p.date)}, ${fmt.plural(p.orders ?? 0, 'order')}`));
    tip.hidden = false;
    wrap.classList.add('active');
    tip.style.left = `${(x(active) / width) * 100}%`;
  }
  function hide() { active = -1; tip.hidden = true; wrap.classList.remove('active'); cursor.setAttribute('x1', -10); cursor.setAttribute('x2', -10); dot.setAttribute('cx', -10); }

  wrap.addEventListener('pointermove', e => {
    const r = chart.getBoundingClientRect();
    const rel = ((e.clientX - r.left) / r.width) * width;
    show(Math.round(((rel - pad.l) / innerW) * (points.length - 1)));
  });
  wrap.addEventListener('pointerleave', hide);
  wrap.addEventListener('blur', hide);
  wrap.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); show(active < 0 ? points.length - 1 : active + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(active < 0 ? points.length - 1 : active - 1); }
    if (e.key === 'Escape') hide();
  });
  return wrap;
}

/** Tiny trend line for a KPI. */
export function sparkline(values, { width = 96, height = 28 } = {}) {
  if (!values?.length) return null;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`).join('');
  return svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'spark', 'aria-hidden': 'true' },
    svg('path', { d, 'vector-effect': 'non-scaling-stroke' }));
}

/**
 * Lets a page react to live order events and palette refreshes until the user navigates away.
 * Returns nothing; listeners are removed on the next route change.
 */
export function onPageEvents(handler) {
  const fn = e => handler(e.detail ?? null);
  window.addEventListener('om:order', fn);
  window.addEventListener('om:refresh', fn);
  window.addEventListener('om:leave', function off() {
    window.removeEventListener('om:order', fn);
    window.removeEventListener('om:refresh', fn);
    window.removeEventListener('om:leave', off);
  });
}

