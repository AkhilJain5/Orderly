import { api } from '../api.js';
import {
  h, clear, fmt, pager, emptyState, skeletonRows, openSheet, confirmSheet, avatar, icon,
  toast, toastError, busy, field, input, formValues, showFormErrors, debounce
} from '../ui.js';

const fullName = c => `${c.firstName} ${c.lastName}`.trim();

export function renderCustomers(root, params, ctx) {
  const state = { page: 1, pageSize: 15, search: '' };
  const tableHost = h('div');

  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Name or email',
    oninput: debounce(e => { state.search = e.target.value.trim(); state.page = 1; load(); })
  });

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Customers'),
        h('p', {}, 'Customers who register sign in themselves. Customers you add here are for orders taken by phone or in person.')),
      h('button', { class: 'btn primary', type: 'button', onclick: () => openCustomerForm(null, { onSaved: load }) }, icon('plus', { size: 16 }), 'Add customer')),
    h('div', { class: 'toolbar' }, h('label', { class: 'field grow' }, h('span', { class: 'field-label' }, 'Search'), search)),
    tableHost);

  async function load() {
    clear(tableHost, skeletonRows(8, 5));
    try {
      draw(await api.get('/api/customers', state));
    } catch (err) {
      clear(tableHost, h('div', { class: 'form-error', role: 'alert' }, err.message));
    }
  }

  function draw(result) {
    if (result.totalCount === 0) {
      clear(tableHost, h('div', { class: 'table-wrap' }, emptyState(
        state.search ? `No customers match “${state.search}”.` : 'No customers yet.',
        h('button', { class: 'btn primary', type: 'button', onclick: () => openCustomerForm(null, { onSaved: load }) }, 'Add customer'), 'customers')));
      return;
    }

    clear(tableHost,
      h('div', { class: 'table-wrap' },
        h('table', {},
          h('thead', {}, h('tr', {},
            h('th', {}, 'Name'),
            h('th', {}, 'Email'),
            h('th', {}, 'Phone'),
            h('th', {}, 'Customer since'),
            h('th', {}, h('span', { class: 'sr-only' }, 'Actions')))),
          h('tbody', {}, result.items.map(c => h('tr', {},
            h('td', {}, h('div', { class: 'with-tile' }, avatar(fullName(c), 34),
              h('div', {}, h('strong', {}, fullName(c)), c.address ? h('span', { class: 'sub' }, c.address) : null))),
            h('td', {}, c.email),
            h('td', { class: 'num' }, c.phone ?? h('span', { class: 'muted' }, '—')),
            h('td', {}, fmt.date(c.createdAt)),
            h('td', { class: 'actions' },
              h('button', {
                class: 'btn small', type: 'button',
                onclick: () => ctx.navigate('orders', { customerId: c.id, customerName: fullName(c) })
              }, 'Orders'),
              h('button', {
                class: 'btn small', type: 'button',
                onclick: () => ctx.navigate('new-order', { customerId: c.id, customerName: fullName(c) })
              }, 'New order'),
              h('button', { class: 'btn small', type: 'button', onclick: () => openCustomerForm(c, { onSaved: load }) }, 'Edit'),
              h('button', { class: 'btn small danger', type: 'button', onclick: () => remove(c) }, 'Delete'))))))),
      pager(result, p => { state.page = p; load(); }));
  }

  async function remove(customer) {
    const ok = await confirmSheet({
      title: `Delete ${fullName(customer)}?`,
      message: 'Only customers without orders can be deleted. This can’t be undone.',
      confirmLabel: 'Delete customer',
      danger: true
    });
    if (!ok) return;
    try {
      await api.del(`/api/customers/${customer.id}`);
      toast(`${fullName(customer)} deleted.`);
      load();
    } catch (err) {
      toastError(err);
    }
  }

  load();
}

/** Create (customer = null, admin only) or edit form. Also used by the customer's own profile page. */
export function customerFields(customer, { allowEmail }) {
  return [
    field('First name', input('firstName', { value: customer?.firstName, required: true, maxlength: '100', autocomplete: 'given-name' })),
    field('Last name', input('lastName', { value: customer?.lastName, required: true, maxlength: '100', autocomplete: 'family-name' })),
    allowEmail
      ? field('Email', input('email', { type: 'email', required: true, maxlength: '256', wide: true }))
      : field('Email', input('email', { value: customer?.email, readonly: true, wide: true }), 'Email can’t be changed.'),
    field('Phone', input('phone', { type: 'tel', value: customer?.phone, maxlength: '20', autocomplete: 'tel' }), 'Optional'),
    field('Address', input('address', { type: 'textarea', value: customer?.address, maxlength: '500', rows: 3, wide: true }), 'Optional')
  ];
}

export function openCustomerForm(customer, { onSaved } = {}) {
  const editing = !!customer;
  const save = h('button', { class: 'btn primary', type: 'submit' }, editing ? 'Save changes' : 'Add customer');
  const form = h('form', { class: 'form-grid', novalidate: true, id: `f${Date.now()}` },
    customerFields(customer, { allowEmail: !editing }));

  const sheet = openSheet({
    title: editing ? `Edit ${fullName(customer)}` : 'Add customer',
    body: form,
    footer: [h('button', { class: 'btn', type: 'button', onclick: () => sheet.close() }, 'Cancel'), save]
  });
  save.setAttribute('form', form.id);

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const v = formValues(form);
    const body = { firstName: v.firstName ?? '', lastName: v.lastName ?? '', phone: v.phone, address: v.address };
    if (!editing) body.email = v.email ?? '';
    try {
      const saved = await busy(save, 'Saving', () =>
        editing ? api.put(`/api/customers/${customer.id}`, body) : api.post('/api/customers', body));
      toast(editing ? `${fullName(saved)} saved.` : `${fullName(saved)} added.`);
      sheet.close();
      onSaved?.(saved);
    } catch (err) {
      showFormErrors(form, err);
    }
  });

  form.querySelector('input')?.focus();
}
