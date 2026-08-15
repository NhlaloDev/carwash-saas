import api, { session } from '../api.js';
import {
  pageHeader, escapeHtml, money, plate, statusChip, paidChip, timeOf, dateOf, dateTimeOf,
  duration, emptyState, loading, icon, on, $, $$, todayKey, shiftDays, toast, initials
} from '../ui.js';
import { actionsFor, bindJobActions } from './jobActions.js';

/* ================================================================ register */

const filters = { date: '', status: '', q: '', range: 'today' };

export async function render(view) {
  if (!filters.date && filters.range === 'today') filters.date = todayKey();

  view.innerHTML = pageHeader({
    title: 'Job register',
    subtitle: 'Every car that has come through, searchable by plate, job number or driver.',
    actions: `<a class="btn btn--accent" href="#/new">${icon('plus')} New job</a>`
  }) + `
    <div class="card" style="margin-bottom:14px">
      <div class="card__body">
        <div class="filters">
          <label class="field">
            <span class="field__label">Search</span>
            <input id="f-q" type="search" placeholder="Plate, job number or driver" value="${escapeHtml(filters.q)}">
          </label>
          <label class="field">
            <span class="field__label">Day</span>
            <input id="f-date" type="date" value="${escapeHtml(filters.date)}">
          </label>
          <label class="field">
            <span class="field__label">Status</span>
            <select id="f-status">
              <option value="">All statuses</option>
              <option value="open">Still open</option>
              <option value="queued">Waiting</option>
              <option value="assigned">Assigned</option>
              <option value="washing">Washing</option>
              <option value="done">Ready for payment</option>
              <option value="closed">Closed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <div>
            <span class="field__label">&nbsp;</span>
            <button class="btn btn--ghost btn--block" id="f-clear">Clear filters</button>
          </div>
        </div>
        <div class="segment" style="margin-top:12px">
          <button data-range="today" aria-pressed="${filters.range === 'today'}">Today</button>
          <button data-range="yesterday" aria-pressed="${filters.range === 'yesterday'}">Yesterday</button>
          <button data-range="week" aria-pressed="${filters.range === 'week'}">Last 7 days</button>
          <button data-range="all" aria-pressed="${filters.range === 'all'}">Everything</button>
        </div>
      </div>
    </div>
    <div id="results">${loading(4)}</div>`;

  const results = $('#results', view);

  async function draw() {
    const query = { q: filters.q, status: filters.status, limit: 250 };
    if (filters.range === 'today') query.date = todayKey();
    else if (filters.range === 'yesterday') query.date = shiftDays(todayKey(), -1);
    else if (filters.range === 'week') { query.from = shiftDays(todayKey(), -6); query.to = todayKey(); }
    if (filters.date && filters.range === 'custom') query.date = filters.date;

    results.innerHTML = loading(3);
    const jobs = await api.get('/jobs', query);
    results.innerHTML = table(jobs);
  }

  const debounce = (fn, ms = 260) => {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  };

  $('#f-q', view).addEventListener('input', debounce((e) => { filters.q = e.target.value; draw(); }));
  $('#f-status', view).addEventListener('change', (e) => { filters.status = e.target.value; draw(); });
  $('#f-date', view).addEventListener('change', (e) => {
    filters.date = e.target.value;
    filters.range = 'custom';
    $$('[data-range]', view).forEach((b) => b.setAttribute('aria-pressed', 'false'));
    draw();
  });
  $('#f-clear', view).addEventListener('click', () => {
    Object.assign(filters, { date: todayKey(), status: '', q: '', range: 'today' });
    render(view);
  });
  on(view, '[data-range]', 'click', (e, button) => {
    filters.range = button.dataset.range;
    filters.date = '';
    $('#f-date', view).value = '';
    $$('[data-range]', view).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    draw();
  });

  bindJobActions(view, draw);
  await draw();
}

function table(jobs) {
  if (!jobs.length) {
    return `<div class="card">${emptyState({
      title: 'No jobs match that',
      message: 'Try a different day, or clear the filters to see everything.'
    })}</div>`;
  }

  const revenue = jobs.filter((j) => j.status !== 'cancelled').reduce((s, j) => s + j.total, 0);
  const unpaid = jobs.filter((j) => j.status !== 'cancelled' && !j.paid).reduce((s, j) => s + j.total, 0);

  return `
    <div class="card">
      <div class="card__head">
        <h3>${jobs.length} job${jobs.length === 1 ? '' : 's'}</h3>
        <span class="push tag">${escapeHtml(money(revenue))} billed</span>
        ${unpaid ? `<span class="chip chip--unpaid chip--plain">${escapeHtml(money(unpaid))} unpaid</span>` : ''}
      </div>
      <div class="card__body card__body--flush">
        <div class="table-wrap">
          <table class="data responsive">
            <thead><tr>
              <th>Job</th><th>Vehicle</th><th>Service</th><th>Driver</th>
              <th>Washer</th><th>Status</th><th class="num">Total</th><th></th>
            </tr></thead>
            <tbody>
              ${jobs.map((job) => `
                <tr>
                  <td data-label="Job">
                    <a href="#/job/${job.id}" style="font-family:var(--mono);font-size:12.5px;font-weight:600">${escapeHtml(job.jobNumber)}</a>
                    <div style="font-size:12px;color:var(--muted)">${escapeHtml(dateOf(job.arrivedAt))} · ${escapeHtml(timeOf(job.arrivedAt))}</div>
                  </td>
                  <td data-label="Vehicle">${plate(job.registration, 'sm')}
                    <div style="font-size:12px;color:var(--muted);margin-top:3px">${escapeHtml(job.categoryName)}</div></td>
                  <td data-label="Service">${escapeHtml(job.serviceName)}</td>
                  <td data-label="Driver">${escapeHtml(job.driverName || '—')}</td>
                  <td data-label="Washer">${job.washers.length
                    ? escapeHtml(job.washers.map((w) => w.name).join(', '))
                    : '<span style="color:var(--flag)">Unassigned</span>'}</td>
                  <td data-label="Status">${statusChip(job.status, job.statusLabel)}
                    ${job.status !== 'cancelled' ? ` ${paidChip(job.paid)}` : ''}</td>
                  <td data-label="Total" class="num">${escapeHtml(money(job.total))}</td>
                  <td data-label="" class="row row--tight">${actionsFor(job, { compact: true })}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
}

/* ================================================================== detail */

export async function renderDetail(view, { id }) {
  view.innerHTML = loading(3);

  const draw = async () => {
    const job = await api.get(`/jobs/${id}`);
    const isManager = ['admin', 'supervisor'].includes(session.user.role);

    view.innerHTML = `
      <div class="page">
        <div>
          <a class="btn btn--quiet btn--sm" href="#/board" style="margin-bottom:8px">${icon('back')} Back</a>
          <div class="row" style="gap:12px">
            ${plate(job.registration, 'lg')}
            ${statusChip(job.status, job.statusLabel)}
          </div>
          <p class="page__sub">${escapeHtml(job.jobNumber)} · captured ${escapeHtml(dateTimeOf(job.arrivedAt))}</p>
        </div>
        <div class="page__actions">${actionsFor(job)}
          ${isManager && ['queued', 'assigned', 'washing', 'done'].includes(job.status)
            ? `<button class="btn btn--danger" data-job-cancel="${job.id}">Cancel job</button>` : ''}
        </div>
      </div>

      <div class="grid grid--2 stack--lg">
        <div class="stack">
          <div class="card">
            <div class="card__head"><h3>The job</h3><span class="push">${paidChip(job.paid)}</span></div>
            <div class="card__body">
              <dl class="dl">
                <dt>Service</dt><dd>${escapeHtml(job.serviceName)}</dd>
                <dt>Vehicle size</dt><dd>${escapeHtml(job.categoryName)}</dd>
                <dt>Vehicle</dt><dd>${escapeHtml([job.vehicle?.colour, job.vehicle?.make, job.vehicle?.model].filter(Boolean).join(' ') || '—')}</dd>
                <dt>Driver</dt><dd>${escapeHtml(job.driverName || '—')}</dd>
                <dt>Phone</dt><dd>${job.driverPhone ? `<a href="tel:${escapeHtml(job.driverPhone)}">${escapeHtml(job.driverPhone)}</a>` : '—'}</dd>
                <dt>Washer${job.washers.length === 1 ? '' : 's'}</dt>
                <dd>${job.washers.length ? escapeHtml(job.washers.map((w) => w.name).join(', ')) : 'Not assigned'}</dd>
                <dt>Price</dt><dd>${escapeHtml(money(job.unitPrice))}</dd>
                ${job.discount ? `<dt>Discount</dt><dd style="color:var(--flag)">− ${escapeHtml(money(job.discount))}</dd>` : ''}
                <dt style="font-weight:700;color:var(--ink)">Total</dt>
                <dd style="font-family:var(--mono);font-size:18px">${escapeHtml(money(job.total))}</dd>
                ${job.paid ? `<dt>Paid by</dt><dd>${escapeHtml(job.paymentMethod)} · ${escapeHtml(timeOf(job.paidAt))}</dd>` : ''}
              </dl>
              ${job.notes ? `<p class="notice notice--info" style="margin-top:14px">${escapeHtml(job.notes)}</p>` : ''}
            </div>
          </div>

          <div class="card">
            <div class="card__head"><h3>Time in the yard</h3></div>
            <div class="card__body">
              <dl class="dl">
                <dt>Arrived</dt><dd>${escapeHtml(timeOf(job.arrivedAt))}</dd>
                <dt>Started</dt><dd>${escapeHtml(timeOf(job.startedAt))}</dd>
                <dt>Finished</dt><dd>${escapeHtml(timeOf(job.finishedAt))}</dd>
                <dt>Waited before washing</dt><dd>${escapeHtml(duration(job.waitMinutes))}</dd>
                <dt>Wash took</dt><dd>${escapeHtml(duration(job.durationMinutes))}</dd>
                ${job.estimatedMinutes ? `<dt>Estimated</dt><dd>${escapeHtml(duration(job.estimatedMinutes))}</dd>` : ''}
              </dl>
            </div>
          </div>
        </div>

        <div class="stack">
          ${job.earnings.length ? `
          <div class="card">
            <div class="card__head"><h3>Commission on this job</h3></div>
            <div class="card__body">
              <table class="data">
                <thead><tr><th>Washer</th><th class="num">Share</th><th class="num">Rate</th><th class="num">Earns</th></tr></thead>
                <tbody>${job.earnings.map((e) => `
                  <tr>
                    <td>${escapeHtml(e.washerName)}</td>
                    <td class="num">${escapeHtml(money(e.share))}</td>
                    <td class="num">${Math.round(e.rate * 100)}%</td>
                    <td class="num" style="font-weight:700">${escapeHtml(money(e.earned, { decimals: true }))}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>` : ''}

          <div class="card">
            <div class="card__head"><h3>What happened</h3></div>
            <div class="card__body">
              <div class="timeline">
                ${[...job.timeline].reverse().map((entry, i) => `
                  <div class="timeline__item ${i === 0 ? 'timeline__item--now' : ''}">
                    <div class="timeline__when">${escapeHtml(dateTimeOf(entry.at))}</div>
                    <div class="timeline__what">${escapeHtml(entry.note || entry.status)}</div>
                  </div>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>`;
  };

  bindJobActions(view, draw);
  await draw();
}

export default { render, renderDetail };
