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

/* ---------- Formatting ---------- */

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** The API stores UTC; values read back from SQL Server come without a 'Z', so add it. */
function parseUtc(value) {
  if (!value) return null;
  const s = String(value);
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}

export const fmt = {
  money: n => money.format(Number(n) || 0),
  date: v => { const d = parseUtc(v); return d ? dateFmt.format(d) : ''; },
  dateTime: v => { const d = parseUtc(v); return d ? dateTimeFmt.format(d) : ''; },
  plural: (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
};

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* ---------- Toasts ---------- */

export function toast(message, kind = 'info') {
  const host = document.getElementById('toasts');
  const el = h('div', { class: `toast ${kind === 'error' ? 'error' : ''}` }, message);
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
  }, kind === 'error' ? 6000 : 3500);
}

export function toastError(err) {
  toast(err?.message ?? 'Something went wrong.', 'error');
}

/* ---------- Dialogs ---------- */

/**
 * Opens a modal sheet. `body` is a node; `footer` is an array of nodes.
 * Returns { dialog, close, setBody, setFooter }.
 */
export function openSheet({ title, subtitle, body, footer = [], wide = false, onClose }) {
  const titleId = `t${Math.random().toString(36).slice(2, 8)}`;
  const bodyEl = h('div', { class: 'sheet-body' }, body);
  const footEl = h('div', { class: 'sheet-foot' }, footer);
  const titleEl = h('h2', { id: titleId }, title);
  const subEl = h('p', { hidden: !subtitle }, subtitle ?? '');
  const dialog = h('dialog', { class: `sheet ${wide ? 'wide' : ''}`, 'aria-labelledby': titleId },
    h('div', { class: 'sheet-head' },
      h('div', {}, titleEl, subEl),
      h('button', { class: 'sheet-close', type: 'button', 'aria-label': 'Close', onclick: () => close() }, '×')),
    bodyEl,
    footEl);

  // Clicking the backdrop closes the sheet.
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); });

  function close() { if (dialog.open) dialog.close(); }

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

export function confirmSheet({ title, message, confirmLabel, danger = false }) {
  return new Promise(resolve => {
    let answered = false;
    const sheet = openSheet({
      title,
      body: h('p', { style: 'margin:0' }, message),
      footer: [
        h('button', { class: 'btn', type: 'button', onclick: () => sheet.close() }, 'Keep it'),
        h('button', {
          class: `btn ${danger ? 'danger solid' : 'primary'}`, type: 'button',
          onclick: () => { answered = true; sheet.close(); }
        }, confirmLabel)
      ],
      onClose: () => resolve(answered)
    });
  });
}

/* ---------- Forms ---------- */

export function field(label, input, hint) {
  return h('label', { class: `field ${input.dataset.wide ? 'wide' : ''}` },
    h('span', {}, label), input, hint ? h('small', {}, hint) : null);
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

/** Disables a button while an async action runs and restores its label afterwards. */
export async function busy(button, label, action) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = label;
  try { return await action(); }
  finally { button.disabled = false; button.textContent = original; }
}

/* ---------- Pieces ---------- */

export function badge(status) {
  return h('span', { class: `badge ${status}` }, status);
}

export function pager(result, onPage) {
  if (!result || result.totalCount === 0) return null;
  const from = (result.page - 1) * result.pageSize + 1;
  const to = Math.min(result.page * result.pageSize, result.totalCount);
  return h('div', { class: 'pager' },
    h('span', { class: 'num' }, `${from}–${to} of ${result.totalCount}`),
    h('div', { class: 'btns' },
      h('button', { class: 'btn small', type: 'button', disabled: !result.hasPreviousPage, onclick: () => onPage(result.page - 1) }, 'Previous'),
      h('button', { class: 'btn small', type: 'button', disabled: !result.hasNextPage, onclick: () => onPage(result.page + 1) }, 'Next')));
}

export function emptyState(message, action) {
  return h('div', { class: 'empty' }, h('p', {}, message), action ?? null);
}

export function loadingState(text = 'Loading…') {
  return h('div', { class: 'loading' }, text);
}

/**
 * The status rail: Pending → Confirmed → Shipped → Delivered.
 * `current` is the order status; `meta` maps a status to a small caption.
 */
export function statusTrack(current, { meta = {} } = {}) {
  const index = FLOW.indexOf(current);
  const stopped = current === 'Cancelled';
  const fillPct = index <= 0 ? 0 : (index / (FLOW.length - 1)) * 75;
  return h('ol', { class: `track ${stopped ? 'stopped' : ''}`, 'aria-label': `Order status: ${current}` },
    h('li', { class: 'fill', style: `width:${fillPct}%`, 'aria-hidden': 'true' }),
    FLOW.map((status, i) => h('li', {
      class: i < index ? 'done' : i === index ? 'current' : '',
      'aria-current': i === index ? 'step' : null
    },
      h('span', { class: 'dot', 'aria-hidden': 'true' }),
      h('span', { class: 'label' }, status),
      meta[status] ? h('span', { class: 'meta' }, meta[status]) : null)));
}
