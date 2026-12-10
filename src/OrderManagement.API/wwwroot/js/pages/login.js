import { api } from '../api.js';
import { session } from '../session.js';
import { h, clear, field, input, formValues, showFormErrors, clearFormErrors, busy, statusTrack } from '../ui.js';

export function renderLogin(root, { onSignedIn }) {
  let mode = 'signin';
  const formHost = h('div');

  const tabs = h('div', { class: 'segmented auth-tabs', role: 'tablist' },
    tab('signin', 'Sign in'),
    tab('register', 'Create account'));

  function tab(id, label) {
    return h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(mode === id), dataset: { mode: id },
      onclick: () => { mode = id; update(); }
    }, label);
  }

  function update() {
    tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
    clear(formHost, mode === 'signin' ? signInForm() : registerForm());
    formHost.querySelector('input')?.focus();
  }

  async function submit(form, button, call) {
    clearFormErrors(form);
    try {
      const auth = await busy(button, 'Please wait', call);
      session.set(auth);
      onSignedIn();
    } catch (err) {
      showFormErrors(form, err);
    }
  }

  function signInForm() {
    const button = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');
    const form = h('form', { class: 'auth-form', novalidate: true },
      field('Email', input('email', { type: 'email', autocomplete: 'username', required: true })),
      field('Password', input('password', { type: 'password', autocomplete: 'current-password', required: true })),
      button);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = formValues(form);
      submit(form, button, () => api.post('/api/auth/login', { email: v.email ?? '', password: v.password ?? '' }));
    });
    return form;
  }

  function registerForm() {
    const button = h('button', { class: 'btn primary block', type: 'submit' }, 'Create account');
    const form = h('form', { class: 'auth-form', novalidate: true },
      h('div', { class: 'form-grid' },
        field('First name', input('firstName', { autocomplete: 'given-name', required: true })),
        field('Last name', input('lastName', { autocomplete: 'family-name', required: true }))),
      field('Email', input('email', { type: 'email', autocomplete: 'email', required: true })),
      field('Password', input('password', { type: 'password', autocomplete: 'new-password', required: true }),
        'At least 8 characters, with an uppercase letter, a lowercase letter and a digit.'),
      field('Phone', input('phone', { type: 'tel', autocomplete: 'tel' }), 'Optional'),
      field('Delivery address', input('address', { type: 'textarea', autocomplete: 'street-address', rows: 2 }), 'Optional'),
      button);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = formValues(form);
      submit(form, button, () => api.post('/api/auth/register', {
        firstName: v.firstName ?? '', lastName: v.lastName ?? '', email: v.email ?? '',
        password: v.password ?? '', phone: v.phone, address: v.address
      }));
    });
    return form;
  }

  clear(root, h('div', { class: 'auth' },
    h('section', { class: 'auth-side' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), 'Orderly'),
      h('div', { class: 'auth-pitch' },
        h('h1', {}, 'Every order, from placed to delivered.'),
        h('p', {}, 'Customers browse the catalogue and place orders. Your team confirms, ships and tracks them, with stock kept right at every step.')),
      h('div', { class: 'auth-route' },
        statusTrack('Shipped', { meta: { Pending: 'Stock reserved', Confirmed: 'Accepted', Shipped: 'On the way', Delivered: 'Received' } }))),
    h('section', { class: 'auth-main' },
      h('div', { class: 'auth-card' },
        h('p', { class: 'muted' }, 'Sign in to manage orders, or create a customer account to start shopping.'),
        tabs, formHost))));

  update();
}
