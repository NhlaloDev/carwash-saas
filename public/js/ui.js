import { session } from './api.js';

/* ------------------------------------------------------------- rendering -- */

export const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Tagged template that escapes interpolations unless they are marked raw. */
export function html(strings, ...values) {
  return strings.reduce((out, chunk, i) => {
    if (i === 0) return chunk;
    const value = values[i - 1];
    const rendered = Array.isArray(value)
      ? value.join('')
      : (value && value.__raw ? value.value : escapeHtml(value));
    return out + rendered + chunk;
  }, '');
}
export const raw = (value) => ({ __raw: true, value: value ?? '' });

export const $ = (selector, scope = document) => scope.querySelector(selector);
export const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

/** Delegated click binding — survives re-renders of the view container. */
export function on(scope, selector, event, handler) {
  scope.addEventListener(event, (e) => {
    const target = e.target.closest(selector);
    if (target && scope.contains(target)) handler(e, target);
  });
}

/* ------------------------------------------------------------ formatting -- */

export function money(value, { decimals = false } = {}) {
  const number = Number(value || 0);
  const body = number.toLocaleString(session.settings.locale || 'en-ZA', {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0
  });
  return `${session.settings.currency || 'R'}${body}`;
}

export const number = (value) => Number(value || 0).toLocaleString(session.settings.locale || 'en-ZA');

export function timeOf(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString(session.settings.locale || 'en-ZA', {
    hour: '2-digit', minute: '2-digit', hour12: false
  });
}

export function dateOf(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(session.settings.locale || 'en-ZA', {
    day: 'numeric', month: 'short', year: 'numeric'
  });
}

export function dateTimeOf(iso) {
  if (!iso) return '—';
  return `${dateOf(iso)}, ${timeOf(iso)}`;
}

export function duration(minutes) {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '—';
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

export const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export function shiftDays(dayString, delta) {
  const d = new Date(`${dayString}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const initials = (name) => String(name || '?')
  .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/* ---------------------------------------------------------- small pieces -- */

export const plate = (registration, size = '') =>
  `<span class="plate ${size ? `plate--${size}` : ''}"><span>${escapeHtml(registration)}</span></span>`;

export const statusChip = (status, label) =>
  `<span class="chip chip--${escapeHtml(status)}">${escapeHtml(label || status)}</span>`;

export const paidChip = (paid) => paid
  ? '<span class="chip chip--paid">Paid</span>'
  : '<span class="chip chip--unpaid">Unpaid</span>';

export const ICONS = {
  dashboard: '<path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z"/>',
  board: '<path d="M4 4h16v4H4V4zm0 6h7v10H4V10zm9 0h7v10h-7V10z"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>',
  car: '<path d="M5 11l1.5-4.5A2 2 0 018.4 5h7.2a2 2 0 011.9 1.5L19 11m-14 0h14v6h-2.5a1.5 1.5 0 01-3 0h-3a1.5 1.5 0 01-3 0H5v-6z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/>',
  tag: '<path d="M4 4h7l9 9-7 7-9-9V4z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/><circle cx="8.5" cy="8.5" r="1.6" fill="currentColor"/>',
  team: '<circle cx="9" cy="8" r="3.2" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M3 19c0-3.3 2.7-5 6-5s6 1.7 6 5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M17 11a2.6 2.6 0 100-5.2M18 19c0-2.4-.8-3.9-2-4.7" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  report: '<path d="M6 3h8l4 4v14H6V3z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/><path d="M9 13h6M9 17h6M9 9h3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  me: '<circle cx="12" cy="8" r="3.6" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M4.5 20c0-4 3.4-6 7.5-6s7.5 2 7.5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  back: '<path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  download: '<path d="M12 4v10m0 0l-4-4m4 4l4-4M5 19h14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  print: '<path d="M7 9V4h10v5M7 18H5v-6h14v6h-2M8 14h8v6H8v-6z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/>',
  search: '<circle cx="11" cy="11" r="6" stroke="currentColor" stroke-width="2" fill="none"/><path d="M15.5 15.5L20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
};

export const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${ICONS[name] || ''}</svg>`;

/* --------------------------------------------------------------- toasts -- */

export function toast(message, tone = '') {
  const host = document.getElementById('toasts');
  const node = document.createElement('div');
  node.className = `toast${tone ? ` toast--${tone}` : ''}`;
  node.textContent = message;
  host.appendChild(node);
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transition = 'opacity .2s';
    setTimeout(() => node.remove(), 220);
  }, 3400);
}

/* --------------------------------------------------------------- modals -- */

let closeCurrentModal = null;

/**
 * Opens a modal and resolves with whatever the body calls `done(value)` with,
 * or null when dismissed.
 */
export function modal({ title, subtitle, body, actions = [], onMount }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.innerHTML = `
      <div class="modal__panel" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <h2 class="modal__title">${escapeHtml(title)}</h2>
        ${subtitle ? `<p class="modal__sub">${escapeHtml(subtitle)}</p>` : ''}
        <div class="modal__content">${body || ''}</div>
        ${actions.length ? `<div class="modal__actions">${actions.map((a, i) =>
          `<button class="btn ${a.className || 'btn--ghost'}" data-action="${i}">${escapeHtml(a.label)}</button>`
        ).join('')}</div>` : ''}
      </div>`;

    const finish = (value) => {
      document.removeEventListener('keydown', onKey);
      wrap.remove();
      closeCurrentModal = null;
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') finish(null); };

    wrap.addEventListener('click', (e) => { if (e.target === wrap) finish(null); });
    wrap.addEventListener('click', (e) => {
      const button = e.target.closest('[data-action]');
      if (!button) return;
      const action = actions[Number(button.dataset.action)];
      if (action.handler) {
        const result = action.handler(wrap, finish);
        if (result !== undefined && !(result instanceof Promise)) finish(result);
      } else {
        // `??` would turn an intentional `value: null` into `true`.
        finish('value' in action ? action.value : true);
      }
    });

    document.addEventListener('keydown', onKey);
    root.appendChild(wrap);
    closeCurrentModal = finish;
    if (onMount) onMount(wrap, finish);
    const first = wrap.querySelector('input, select, textarea, button');
    if (first && window.innerWidth > 700) first.focus();
  });
}

export const closeModal = (value = null) => closeCurrentModal && closeCurrentModal(value);

export function confirmAction({ title, message, confirmLabel = 'Confirm', tone = 'btn--primary' }) {
  return modal({
    title,
    subtitle: message,
    actions: [
      { label: 'Cancel', className: 'btn--ghost', value: false },
      { label: confirmLabel, className: tone, value: true }
    ]
  }).then((value) => value === true);
}

/* ------------------------------------------------------------- fragments -- */

export const pageHeader = ({ title, subtitle, actions = '' }) => `
  <div class="page">
    <div>
      <h1 class="page__title">${escapeHtml(title)}</h1>
      ${subtitle ? `<p class="page__sub">${escapeHtml(subtitle)}</p>` : ''}
    </div>
    ${actions ? `<div class="page__actions">${actions}</div>` : ''}
  </div>`;

export const emptyState = ({ title, message, action = '' }) => `
  <div class="empty">
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(message)}</p>
    ${action}
  </div>`;

export const loading = (count = 3) =>
  `<div class="stack">${Array.from({ length: count }, () => '<div class="skeleton"></div>').join('')}</div>`;

export default { html, raw, money, timeOf, toast, modal };
