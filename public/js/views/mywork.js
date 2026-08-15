import api, { session } from '../api.js';
import {
  pageHeader, escapeHtml, money, number, duration, timeOf, plate, statusChip,
  emptyState, loading, on, $, $$, todayKey, shiftDays, dateOf
} from '../ui.js';
import { actionsFor, bindJobActions } from './jobActions.js';

let day = null;

export async function render(view) {
  day = day || todayKey();

  view.innerHTML = pageHeader({
    title: 'My work',
    subtitle: 'The cars assigned to you, and what you have earned.'
  }) + `
    <div class="segment" style="margin-bottom:14px;max-width:360px">
      <button data-day="${shiftDays(todayKey(), -1)}" aria-pressed="${day === shiftDays(todayKey(), -1)}">Yesterday</button>
      <button data-day="${todayKey()}" aria-pressed="${day === todayKey()}">Today</button>
    </div>
    <div id="work">${loading(3)}</div>`;

  const host = $('#work', view);

  async function draw() {
    host.innerHTML = loading(3);
    const data = await api.get('/jobs/my-work', { date: day });
    host.innerHTML = paint(data);
  }

  on(view, '[data-day]', 'click', (e, button) => {
    day = button.dataset.day;
    $$('[data-day]', view).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    draw();
  });

  bindJobActions(view, draw);
  await draw();
}

function paint(data) {
  const { summary, jobs } = data;

  const header = `
    <div class="stats" style="margin-bottom:16px">
      <div class="stat stat--accent">
        <div class="stat__label">Cars ${data.date === todayKey() ? 'today' : 'that day'}</div>
        <div class="stat__value">${number(summary.total)}</div>
        <div class="stat__note">${number(summary.finished)} finished</div>
      </div>
      <div class="stat stat--marine">
        <div class="stat__label">On the go</div>
        <div class="stat__value">${number(summary.inProgress)}</div>
        <div class="stat__note">${number(summary.waiting)} still to start</div>
      </div>
      <div class="stat stat--foam">
        <div class="stat__label">You earned</div>
        <div class="stat__value">${escapeHtml(money(summary.earned, { decimals: true }))}</div>
        <div class="stat__note">on ${escapeHtml(money(summary.valueHandled))} of work</div>
      </div>
      <div class="stat">
        <div class="stat__label">Average time</div>
        <div class="stat__value">${summary.avgMinutes !== null ? number(summary.avgMinutes) : '—'}<span style="font-size:14px"> min</span></div>
        <div class="stat__note">per car</div>
      </div>
    </div>`;

  if (!jobs.length) {
    return header + `<div class="card">${emptyState({
      title: 'Nothing assigned yet',
      message: 'When the desk puts a car on your name it shows up here. Check back in a bit.'
    })}</div>`;
  }

  const order = { washing: 0, assigned: 1, queued: 2, done: 3, closed: 4 };
  const sorted = [...jobs].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));

  return header + `<div class="tickets">${sorted.map((job) => {
    const mine = job.earnings.find((e) => e.washerId === session.user.id);
    return `
      <article class="ticket ticket--${job.status}">
        <a href="#/job/${job.id}" style="text-decoration:none;color:inherit;display:block">
          <div class="ticket__top">
            ${plate(job.registration, 'sm')}
            ${statusChip(job.status, job.statusLabel)}
          </div>
          <div class="ticket__body">
            <div class="ticket__lines">
              <strong>${escapeHtml(job.serviceName)}</strong> · ${escapeHtml(job.categoryName)}<br>
              ${escapeHtml(job.driverName || '')}
            </div>
            <div class="ticket__price" style="font-size:15px;color:var(--foam)">
              ${mine ? escapeHtml(money(mine.earned, { decimals: true })) : '—'}
            </div>
          </div>
          ${job.notes ? `<p class="notice notice--info" style="margin-top:9px;font-size:12.5px">${escapeHtml(job.notes)}</p>` : ''}
          <div class="ticket__foot">
            <span>${job.status === 'washing'
              ? `Started ${escapeHtml(timeOf(job.startedAt))}`
              : `Arrived ${escapeHtml(timeOf(job.arrivedAt))}`}</span>
            ${job.durationMinutes !== null ? `<span class="push">Took ${escapeHtml(duration(job.durationMinutes))}</span>` : ''}
          </div>
        </a>
        <div class="ticket__actions">${actionsFor(job, { compact: true })}</div>
      </article>`;
  }).join('')}</div>`;
}

export default { render };
