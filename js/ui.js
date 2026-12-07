// Bottom sheets, confirm dialogs and toasts.

import { esc } from './util.js';

const stack = [];

/**
 * Open a bottom sheet. Returns { el, close }.
 * onMount(el, api) runs after the sheet is in the DOM; onClose runs once when it closes.
 */
export function openSheet({ title, body, onMount, onClose }) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-backdrop" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-head">
        <h2>${esc(title)}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Close">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        </button>
      </div>
      <div class="sheet-body">${body}</div>
    </div>`;
  document.body.appendChild(wrap);
  document.documentElement.classList.add('sheet-open');

  let closed = false;
  const api = {
    el: wrap,
    close() {
      if (closed) return;
      closed = true;
      stack.splice(stack.indexOf(api), 1);
      if (!stack.length) document.documentElement.classList.remove('sheet-open');
      wrap.classList.remove('open');
      setTimeout(() => wrap.remove(), 250);
      onClose?.();
    },
  };
  stack.push(api);
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) api.close(); });
  // Force a layout so the opening transition runs.
  void wrap.offsetHeight;
  wrap.classList.add('open');
  onMount?.(wrap, api);
  return api;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close();
});

/** Ask a yes/no question in a sheet. Resolves true when confirmed. */
export function confirmDialog({ title, message, ok = 'OK', danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    openSheet({
      title,
      body: `
        <p class="sheet-text">${esc(message)}</p>
        <div class="btn-row">
          <button type="button" class="btn" data-close>Cancel</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(ok)}</button>
        </div>`,
      onMount(el, api) {
        el.querySelector('[data-ok]').addEventListener('click', () => { result = true; api.close(); });
      },
      onClose: () => resolve(result),
    });
  });
}

let toastTimer;
/** Show a short message at the bottom. Optional action button. */
export function toast(message, { action, onAction, duration = 3000 } = {}) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { el.classList.remove('show'); onAction?.(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  if (duration) toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

/** Show an error message inside a form. */
export function formError(form, message) {
  const el = form.querySelector('.form-error');
  el.textContent = message;
  el.hidden = !message;
}
