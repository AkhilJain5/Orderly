import { api } from '../api.js';
import { h, clear, loadingState, toast, busy, formValues, showFormErrors, clearFormErrors, fmt } from '../ui.js';
import { customerFields } from './customers.js';

export async function renderProfile(root) {
  clear(root, loadingState());

  let me;
  try {
    me = await api.get('/api/customers/me');
  } catch (err) {
    clear(root, h('div', { class: 'form-error', role: 'alert' }, err.message));
    return;
  }

  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save changes');
  const form = h('form', { class: 'form-grid', novalidate: true },
    customerFields(me, { allowEmail: false }),
    h('div', { class: 'wide' }, save));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    clearFormErrors(form);
    const v = formValues(form);
    try {
      me = await busy(save, 'Saving…', () => api.put(`/api/customers/${me.id}`, {
        firstName: v.firstName ?? '', lastName: v.lastName ?? '', phone: v.phone, address: v.address
      }));
      toast('Profile saved.');
    } catch (err) {
      showFormErrors(form, err);
    }
  });

  clear(root,
    h('div', { class: 'page-head' },
      h('div', {},
        h('h1', {}, 'Profile'),
        h('p', {}, `Customer since ${fmt.date(me.createdAt)}. Your address is used for deliveries.`))),
    h('div', { class: 'panel', style: 'max-width:640px;padding:22px' }, form));
}
