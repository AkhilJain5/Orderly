import { api } from '../api.js';
import { session } from '../session.js';
import { theme } from '../theme.js';
import {
  h, clear, loadingState, toast, busy, formValues, showFormErrors, clearFormErrors, fmt, field, input, segmented, avatar
} from '../ui.js';
import { customerFields } from './customers.js';

export async function renderProfile(root) {
  const isAdmin = session.isAdmin;
  const profileHost = h('div', {}, isAdmin ? null : loadingState());

  clear(root,
    h('div', { class: 'page-head' },
      h('div', { class: 'with-tile' },
        avatar(session.email, 48),
        h('div', {},
          h('h1', {}, isAdmin ? 'Account' : 'Profile'),
          h('p', {}, session.email)))),
    h('div', { class: 'settings' },
      isAdmin ? null : h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Your details')),
        profileHost),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Password')),
        passwordForm()),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h3', {}, 'Appearance')),
        h('div', { class: 'stack' },
          h('p', { class: 'muted flush' }, 'Choose how Orderly looks on this device.'),
          segmented(
            [{ value: 'system', label: 'Match system' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }],
            theme.choice, v => theme.set(v), 'Theme')))));

  if (isAdmin) return;

  let me;
  try {
    me = await api.get('/api/customers/me');
  } catch (err) {
    clear(profileHost, h('div', { class: 'form-error', role: 'alert' }, err.message));
    return;
  }

  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save changes');
  const form = h('form', { class: 'form-grid', novalidate: true },
    customerFields(me, { allowEmail: false }),
    h('div', { class: 'wide form-actions' }, save, h('span', { class: 'muted small' }, `Customer since ${fmt.date(me.createdAt)}. Your address is used for deliveries.`)));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    clearFormErrors(form);
    const v = formValues(form);
    try {
      me = await busy(save, 'Saving', () => api.put(`/api/customers/${me.id}`, {
        firstName: v.firstName ?? '', lastName: v.lastName ?? '', phone: v.phone, address: v.address
      }));
      toast('Profile saved.');
    } catch (err) {
      showFormErrors(form, err);
    }
  });

  clear(profileHost, form);
}

function passwordForm() {
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Change password');
  const form = h('form', { class: 'form-grid', novalidate: true },
    field('Current password', input('currentPassword', { type: 'password', autocomplete: 'current-password', required: true, wide: true })),
    field('New password', input('newPassword', { type: 'password', autocomplete: 'new-password', required: true, wide: true }),
      'At least 8 characters, with an uppercase letter, a lowercase letter and a digit.'),
    h('div', { class: 'wide form-actions' }, save));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    clearFormErrors(form);
    const v = formValues(form);
    try {
      await busy(save, 'Changing', () => api.post('/api/auth/change-password', {
        currentPassword: v.currentPassword ?? '', newPassword: v.newPassword ?? ''
      }));
      form.reset();
      toast('Password changed.');
    } catch (err) {
      showFormErrors(form, err);
    }
  });
  return form;
}
