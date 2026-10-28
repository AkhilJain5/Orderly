import { api } from '../api.js';
import {
  h, clear, fmt, pager, emptyState, loadingState, openSheet, confirmSheet,
  toast, toastError, busy, field, input, formValues, showFormErrors, debounce
} from '../ui.js';

export const LOW_STOCK = 10;

export function stockCell(stock) {
  if (stock === 0) return h('span', { class: 'stock-out num' }, 'Out of stock');
  if (stock <= LOW_STOCK) return h('span', { class: 'stock-low num' }, `${stock} left`);
  return h('span', { class: 'num' }, stock);
}

export function renderProducts(root) {
  const state = { page: 1, pageSize: 15, search: '', sortBy: 'name', inStockOnly: false };
  const tableHost = h('div');

  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Name or SKU',
    oninput: debounce(e => { state.search = e.target.value.trim(); reload(); })
  });
  const sort = h('select', { class: 'input', onchange: e => { state.sortBy = e.target.value; reload(); } },
    h('option', { value: 'name' }, 'Name'),
    h('option', { value: 'price' }, 'Price: low to high'),
    h('option', { value: 'price_desc' }, 'Price: high to low'),
    h('option', { value: 'newest' }, 'Newest first'));
  const inStock = h('input', { type: 'checkbox', onchange: e => { state.inStockOnly = e.target.checked; reload(); } });

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Products'),
        h('p', {}, 'Hidden products stay in past orders but customers can no longer buy them.')),
      h('button', { class: 'btn primary', type: 'button', onclick: () => openProductForm(null, { onSaved: load }) }, 'Add product')),
    h('div', { class: 'toolbar' },
      h('label', { class: 'field grow' }, h('span', {}, 'Search'), search),
      field('Sort by', sort),
      h('label', { class: 'check', style: 'padding-bottom:9px' }, inStock, 'In stock only')),
    tableHost);

  function reload() { state.page = 1; load(); }

  async function load() {
    clear(tableHost, loadingState());
    try {
      const result = await api.get('/api/products', state);
      draw(result);
    } catch (err) {
      clear(tableHost, h('div', { class: 'form-error', role: 'alert' }, err.message));
    }
  }

  function draw(result) {
    if (result.totalCount === 0) {
      clear(tableHost, h('div', { class: 'table-wrap' }, emptyState(
        state.search || state.inStockOnly ? 'No products match these filters.' : 'No products yet.',
        h('button', { class: 'btn primary', type: 'button', onclick: () => openProductForm(null, { onSaved: load }) }, 'Add product'))));
      return;
    }

    clear(tableHost,
      h('div', { class: 'table-wrap' },
        h('table', {},
          h('thead', {}, h('tr', {},
            h('th', {}, 'Product'),
            h('th', {}, 'SKU'),
            h('th', { class: 'right' }, 'Price'),
            h('th', { class: 'right' }, 'Stock'),
            h('th', {}, 'Visibility'),
            h('th', {}, h('span', { class: 'sr-only' }, 'Actions')))),
          h('tbody', {}, result.items.map(p => h('tr', {},
            h('td', {}, h('strong', {}, p.name), p.description ? h('span', { class: 'sub' }, p.description) : null),
            h('td', {}, h('span', { class: 'code' }, p.sku)),
            h('td', { class: 'right num' }, fmt.money(p.price)),
            h('td', { class: 'right' }, stockCell(p.stockQuantity)),
            h('td', {}, p.isActive ? h('span', { class: 'badge neutral' }, 'For sale') : h('span', { class: 'badge Cancelled' }, 'Hidden')),
            h('td', { class: 'actions' },
              h('button', { class: 'btn small', type: 'button', onclick: () => openProductForm(p, { onSaved: load }) }, 'Edit'),
              h('button', { class: 'btn small danger', type: 'button', onclick: () => remove(p) }, 'Delete'))))))),
      pager(result, p => { state.page = p; load(); }));
  }

  async function remove(product) {
    const ok = await confirmSheet({
      title: `Delete ${product.name}?`,
      message: 'If this product appears in any order it will be hidden instead, so order history stays intact. Otherwise it is removed permanently.',
      confirmLabel: 'Delete product',
      danger: true
    });
    if (!ok) return;
    try {
      await api.del(`/api/products/${product.id}`);
      toast(`${product.name} deleted.`);
      load();
    } catch (err) {
      toastError(err);
    }
  }

  load();
}

/** Create (product = null) or edit form. Calls onSaved(productDto) after a successful save. */
export function openProductForm(product, { onSaved } = {}) {
  const editing = !!product;
  const save = h('button', { class: 'btn primary', type: 'submit' }, editing ? 'Save changes' : 'Add product');

  const form = h('form', { class: 'form-grid', novalidate: true },
    field('Name', input('name', { value: product?.name, required: true, maxlength: '200', wide: true })),
    editing
      ? field('SKU', input('sku', { value: product.sku, readonly: true }), 'SKUs can’t be changed.')
      : field('SKU', input('sku', { required: true, maxlength: '50', placeholder: 'ACC-MOUSE-02' }), 'Letters, digits and hyphens. Saved in uppercase.'),
    field('Price (₹)', input('price', { type: 'number', value: product?.price, min: '0.01', step: '0.01', required: true })),
    field('Stock', input('stockQuantity', { type: 'number', value: product?.stockQuantity ?? 0, min: '0', step: '1', required: true })),
    editing
      ? h('label', { class: 'check', style: 'align-self:end;padding-bottom:9px' },
          h('input', { type: 'checkbox', name: 'isActive', checked: product.isActive }), 'For sale')
      : null,
    field('Description', input('description', { type: 'textarea', value: product?.description, maxlength: '1000', wide: true }), 'Optional'));

  const sheet = openSheet({
    title: editing ? `Edit ${product.name}` : 'Add product',
    body: form,
    footer: [
      h('button', { class: 'btn', type: 'button', onclick: () => sheet.close() }, 'Cancel'),
      save
    ]
  });
  save.setAttribute('form', form.id = `f${Date.now()}`);

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const v = formValues(form);
    const body = editing
      ? { name: v.name ?? '', description: v.description, price: v.price ?? 0, stockQuantity: v.stockQuantity ?? 0, isActive: v.isActive }
      : { name: v.name ?? '', description: v.description, sku: v.sku ?? '', price: v.price ?? 0, stockQuantity: v.stockQuantity ?? 0 };
    try {
      const saved = await busy(save, 'Saving…', () =>
        editing ? api.put(`/api/products/${product.id}`, body) : api.post('/api/products', body));
      toast(editing ? `${saved.name} saved.` : `${saved.name} added.`);
      sheet.close();
      onSaved?.(saved);
    } catch (err) {
      showFormErrors(form, err);
    }
  });

  form.querySelector('input:not([readonly])')?.focus();
}
