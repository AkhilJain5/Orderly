import { api } from '../api.js';
import {
  h, clear, fmt, pager, emptyState, skeletonRows, openSheet, confirmSheet, categoryIcon, hueFor,
  toast, toastError, busy, field, input, formValues, showFormErrors, debounce, icon
} from '../ui.js';

export const LOW_STOCK = 10;

export function stockCell(stock) {
  if (stock === 0) return h('span', { class: 'stock-out num' }, 'Out of stock');
  if (stock <= LOW_STOCK) return h('span', { class: 'stock-low num' }, `${stock} left`);
  return h('span', { class: 'num' }, stock);
}

/** Small square tile with the category glyph, tinted per category. */
export function productTile(product, size = 40) {
  return h('span', { class: 'tile', style: `--h:${hueFor(product.category ?? product.name)};--s:${size}px`, 'aria-hidden': 'true' },
    categoryIcon(product.category, Math.round(size * 0.5)));
}

/** Category chips: [All] [Accessories 4] … Calls onChange(name|''). */
export function categoryChips(categories, current, onChange) {
  const host = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Category' });
  const draw = value => clear(host,
    [{ name: '', productCount: null }, ...categories].map(c => h('button', {
      type: 'button', class: 'chip-btn', role: 'radio', 'aria-checked': String((c.name || '') === value),
      onclick: () => { draw(c.name); onChange(c.name); }
    }, c.name ? [categoryIcon(c.name, 14), c.name] : 'All', c.productCount !== null ? h('span', { class: 'num muted' }, c.productCount) : null)));
  draw(current);
  return host;
}

export function renderProducts(root, params) {
  const state = {
    page: 1, pageSize: 15, search: params.get('search') ?? '', sortBy: 'name',
    inStockOnly: false, lowStockOnly: params.get('lowStock') === '1', lowStockThreshold: LOW_STOCK, category: ''
  };
  const tableHost = h('div');
  const chipsHost = h('div');

  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Name or SKU', value: state.search,
    oninput: debounce(e => { state.search = e.target.value.trim(); reload(); })
  });
  const sort = h('select', { class: 'input', onchange: e => { state.sortBy = e.target.value; reload(); } },
    h('option', { value: 'name' }, 'Name'),
    h('option', { value: 'price' }, 'Price: low to high'),
    h('option', { value: 'price_desc' }, 'Price: high to low'),
    h('option', { value: 'stock' }, 'Stock: lowest first'),
    h('option', { value: 'newest' }, 'Newest first'));
  const inStock = h('input', { type: 'checkbox', onchange: e => { state.inStockOnly = e.target.checked; reload(); } });
  const lowStock = h('input', { type: 'checkbox', checked: state.lowStockOnly, onchange: e => { state.lowStockOnly = e.target.checked; reload(); } });

  const addBtn = () => h('button', { class: 'btn primary', type: 'button', onclick: () => openProductForm(null, { onSaved: () => { load(); loadCategories(); } }) }, icon('plus', { size: 16 }), 'Add product');

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Products'),
        h('p', {}, 'Hidden products stay in past orders but customers can no longer buy them.')),
      addBtn()),
    chipsHost,
    h('div', { class: 'toolbar' },
      h('label', { class: 'field grow' }, h('span', { class: 'field-label' }, 'Search'), search),
      field('Sort by', sort),
      h('label', { class: 'check' }, inStock, 'In stock only'),
      h('label', { class: 'check' }, lowStock, `${LOW_STOCK} or fewer left`)),
    tableHost);

  function reload() { state.page = 1; load(); }

  async function loadCategories() {
    try {
      const categories = await api.get('/api/products/categories');
      clear(chipsHost, categories.length ? categoryChips(categories, state.category, c => { state.category = c; reload(); }) : null);
    } catch { clear(chipsHost); }
  }

  async function load() {
    clear(tableHost, skeletonRows(8, 6));
    try {
      draw(await api.get('/api/products', state));
    } catch (err) {
      clear(tableHost, h('div', { class: 'form-error', role: 'alert' }, err.message));
    }
  }

  function draw(result) {
    if (result.totalCount === 0) {
      const filtered = state.search || state.inStockOnly || state.lowStockOnly || state.category;
      clear(tableHost, h('div', { class: 'table-wrap' }, emptyState(
        filtered ? 'No products match these filters.' : 'No products yet. Add the first one to start taking orders.',
        filtered ? null : addBtn(), 'products')));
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
            h('td', {}, h('div', { class: 'with-tile' }, productTile(p, 36),
              h('div', {}, h('strong', {}, p.name), h('span', { class: 'sub' }, [p.category, p.description].filter(Boolean).join(', ') || 'No category')))),
            h('td', {}, h('span', { class: 'code' }, p.sku)),
            h('td', { class: 'right num' }, fmt.money(p.price)),
            h('td', { class: 'right' }, stockCell(p.stockQuantity)),
            h('td', {}, p.isActive ? h('span', { class: 'badge neutral' }, 'For sale') : h('span', { class: 'badge Cancelled' }, 'Hidden')),
            h('td', { class: 'actions' },
              h('button', { class: 'btn small', type: 'button', onclick: () => openProductForm(p, { onSaved: () => { load(); loadCategories(); } }) }, 'Edit'),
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
      loadCategories();
    } catch (err) {
      toastError(err);
    }
  }

  loadCategories();
  load();
}

/** Create (product = null) or edit form. Calls onSaved(productDto) after a successful save. */
export function openProductForm(product, { onSaved, focus } = {}) {
  const editing = !!product;
  const save = h('button', { class: 'btn primary', type: 'submit' }, editing ? 'Save changes' : 'Add product');
  const listId = `cats${Date.now()}`;
  const categories = h('datalist', { id: listId });
  api.get('/api/products/categories').then(list => clear(categories, list.map(c => h('option', { value: c.name })))).catch(() => {});

  const form = h('form', { class: 'form-grid', novalidate: true },
    field('Name', input('name', { value: product?.name, required: true, maxlength: '200', wide: true })),
    editing
      ? field('SKU', input('sku', { value: product.sku, readonly: true }), 'SKUs can’t be changed.')
      : field('SKU', input('sku', { required: true, maxlength: '50', placeholder: 'ACC-MOUSE-02' }), 'Letters, digits and hyphens. Saved in uppercase.'),
    field('Category', input('category', { value: product?.category, maxlength: '60', list: listId, placeholder: 'e.g. Accessories' }), 'Pick one or type a new one.'),
    field('Price (₹)', input('price', { type: 'number', value: product?.price, min: '0.01', step: '0.01', required: true })),
    field('Stock', input('stockQuantity', { type: 'number', value: product?.stockQuantity ?? 0, min: '0', step: '1', required: true })),
    editing
      ? h('label', { class: 'check', style: 'align-self:end;padding-bottom:10px' },
          h('input', { type: 'checkbox', name: 'isActive', checked: product.isActive }), 'For sale')
      : null,
    field('Description', input('description', { type: 'textarea', value: product?.description, maxlength: '1000', wide: true, rows: 3 }), 'Optional'),
    categories);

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
    const common = { name: v.name ?? '', description: v.description, category: v.category, price: v.price ?? 0, stockQuantity: v.stockQuantity ?? 0 };
    const body = editing ? { ...common, isActive: v.isActive } : { ...common, sku: v.sku ?? '' };
    try {
      const saved = await busy(save, 'Saving', () =>
        editing ? api.put(`/api/products/${product.id}`, body) : api.post('/api/products', body));
      toast(editing ? `${saved.name} saved.` : `${saved.name} added.`);
      sheet.close();
      onSaved?.(saved);
    } catch (err) {
      showFormErrors(form, err);
    }
  });

  const target = focus ? form.elements.namedItem(focus) : form.querySelector('input:not([readonly])');
  target?.focus();
  target?.select?.();
}
