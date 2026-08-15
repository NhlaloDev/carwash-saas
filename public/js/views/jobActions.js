import api, { session } from '../api.js';
import { modal, confirmAction, toast, escapeHtml, money, initials, on } from '../ui.js';

const isManager = () => ['admin', 'supervisor'].includes(session.user.role);
const assignedToMe = (job) => (job.washerIds || []).includes(session.user.id);

/** The buttons a given person may press on a given job, right now. */
export function actionsFor(job, { compact = false } = {}) {
  const size = compact ? 'btn--sm' : '';
  const buttons = [];
  const canWork = isManager() || assignedToMe(job);

  if (['queued', 'assigned'].includes(job.status) && canWork && job.washerIds?.length) {
    buttons.push(`<button class="btn btn--accent ${size}" data-job-action="washing" data-job="${job.id}">Start washing</button>`);
  }
  if (job.status === 'washing' && canWork) {
    buttons.push(`<button class="btn btn--foam ${size}" data-job-action="done" data-job="${job.id}">Mark finished</button>`);
  }
  if (isManager() && ['queued', 'assigned', 'washing'].includes(job.status)) {
    buttons.push(`<button class="btn btn--ghost ${size}" data-job-assign="${job.id}">${job.washerIds?.length ? 'Reassign' : 'Assign washer'}</button>`);
  }
  if (isManager() && job.status === 'done') {
    buttons.push(`<button class="btn btn--accent ${size}" data-job-pay="${job.id}">Take payment</button>`);
  }
  if (isManager() && job.status === 'closed' && !job.paid) {
    buttons.push(`<button class="btn btn--danger ${size}" data-job-pay="${job.id}">Record payment</button>`);
  }
  return buttons.join('');
}

/**
 * Wire every job action inside a container. `refresh` is called after any
 * successful change so the calling view can redraw itself.
 */
export function bindJobActions(scope, refresh) {
  on(scope, '[data-job-action]', 'click', async (e, button) => {
    e.preventDefault();
    e.stopPropagation();
    const { jobAction, job } = button.dataset;
    button.disabled = true;
    try {
      const updated = await api.post(`/jobs/${job}/status`, { status: jobAction });
      toast(jobAction === 'washing'
        ? `Started on ${updated.registration}`
        : `${updated.registration} finished — send it to the desk`, 'good');
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
      button.disabled = false;
    }
  });

  on(scope, '[data-job-assign]', 'click', async (e, button) => {
    e.preventDefault();
    e.stopPropagation();
    await openAssign(button.dataset.jobAssign, refresh);
  });

  on(scope, '[data-job-pay]', 'click', async (e, button) => {
    e.preventDefault();
    e.stopPropagation();
    await openPayment(button.dataset.jobPay, refresh);
  });

  on(scope, '[data-job-cancel]', 'click', async (e, button) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await confirmAction({
      title: 'Cancel this job?',
      message: 'It stays in the register as cancelled and is left out of revenue.',
      confirmLabel: 'Cancel job',
      tone: 'btn--danger'
    });
    if (!ok) return;
    try {
      await api.post(`/jobs/${button.dataset.jobCancel}/status`, { status: 'cancelled', note: 'Cancelled at the desk' });
      toast('Job cancelled.');
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

/* ------------------------------------------------------------- assigning -- */

export async function openAssign(jobId, refresh) {
  const [job, washers] = await Promise.all([api.get(`/jobs/${jobId}`), api.get('/washers')]);
  const selected = new Set(job.washerIds || []);

  const result = await modal({
    title: `Assign ${job.registration}`,
    subtitle: `${job.serviceName} · ${job.categoryName}`,
    body: `<div class="crew" id="assign-crew">
      ${washers.map((w) => `
        <button type="button" class="crew__item" data-pick="${w.id}" aria-pressed="${selected.has(w.id)}">
          <span class="avatar">${escapeHtml(initials(w.name))}</span>
          <span>${escapeHtml(w.name)}<br><small>${w.busy ? 'On a car now' : `${w.jobsToday} today`}</small></span>
        </button>`).join('')}
    </div>
    ${washers.length ? '' : '<p class="notice notice--info">No washers on the system yet.</p>'}`,
    actions: [
      { label: 'Cancel', className: 'btn--ghost', value: null },
      {
        label: 'Save assignment',
        className: 'btn--primary',
        handler: () => [...selected]
      }
    ],
    onMount: (wrap) => {
      wrap.addEventListener('click', (e) => {
        const pick = e.target.closest('[data-pick]');
        if (!pick) return;
        const id = pick.dataset.pick;
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        pick.setAttribute('aria-pressed', String(selected.has(id)));
      });
    }
  });

  if (!result) return;
  try {
    await api.post(`/jobs/${jobId}/assign`, { washerIds: result });
    toast(result.length ? 'Assignment saved.' : 'Assignment cleared.', 'good');
    await refresh();
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* --------------------------------------------------------------- payment -- */

export async function openPayment(jobId, refresh) {
  const job = await api.get(`/jobs/${jobId}`);
  let method = 'cash';

  const result = await modal({
    title: `Take payment · ${money(job.total)}`,
    subtitle: `${job.jobNumber} — ${job.registration}, ${job.serviceName}`,
    body: `
      <span class="field__label">How did they pay?</span>
      <div class="picker" id="pay-methods" style="margin-bottom:14px">
        ${[['cash', 'Cash'], ['card', 'Card'], ['transfer', 'Transfer'], ['account', 'On account']].map(([key, label]) => `
          <button type="button" class="picker__item" data-method="${key}" aria-pressed="${key === 'cash'}"
                  style="flex-basis:110px;min-height:52px;align-items:center;text-align:center">
            <strong>${label}</strong>
          </button>`).join('')}
      </div>
      <label class="field"><span class="field__label">Amount received</span>
        <input id="pay-amount" type="number" inputmode="decimal" step="1" value="${job.total}"></label>`,
    actions: [
      { label: 'Cancel', className: 'btn--ghost', value: null },
      {
        label: 'Record payment',
        className: 'btn--accent',
        handler: (wrap) => ({ method, amount: Number(wrap.querySelector('#pay-amount').value) })
      }
    ],
    onMount: (wrap) => {
      wrap.addEventListener('click', (e) => {
        const button = e.target.closest('[data-method]');
        if (!button) return;
        method = button.dataset.method;
        wrap.querySelectorAll('[data-method]').forEach((b) =>
          b.setAttribute('aria-pressed', String(b === button)));
      });
    }
  });

  if (!result) return;
  try {
    await api.post(`/jobs/${jobId}/pay`, { method: result.method, amount: result.amount, close: true });
    toast(`${money(result.amount)} received — job closed.`, 'good');
    await refresh();
  } catch (err) {
    toast(err.message, 'error');
  }
}

export default { actionsFor, bindJobActions, openAssign, openPayment };
