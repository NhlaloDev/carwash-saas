import api from '../api.js';
import {
  pageHeader, escapeHtml, money, plate, statusChip, timeOf, duration, emptyState,
  loading, icon, on, $, todayKey
} from '../ui.js';
import { actionsFor, bindJobActions } from './jobActions.js';

const LANES = [
  { key: 'queued', title: 'Waiting', hint: 'Captured, no washer yet' },
  { key: 'assigned', title: 'Assigned', hint: 'Washer picked, not started' },
  { key: 'washing', title: 'In the bay', hint: 'Being washed now' },
  { key: 'done', title: 'Ready for payment', hint: 'Finished, money not taken' }
];

let refreshTimer = null;

export async function render(view) {
  view.innerHTML = pageHeader({
    title: 'Live board',
    subtitle: 'Every car on the property right now.',
    actions: `<a class="btn btn--accent" href="#/new">${icon('plus')} New job</a>`
  }) + `<div id="board">${loading(2)}</div>`;

  const board = $('#board', view);
  const draw = async () => {
    const jobs = await api.get('/jobs', { status: 'open', limit: 120 });
    board.innerHTML = paint(jobs);
  };

  bindJobActions(view, draw);
  await draw();

  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => {
    if (location.hash.startsWith('#/board') && !document.hidden) draw().catch(() => {});
  }, 30000);
}

export function teardown() {
  clearInterval(refreshTimer);
  refreshTimer = null;
}

function paint(jobs) {
  if (!jobs.length) {
    return `<div class="card">${emptyState({
      title: 'The yard is clear',
      message: 'No cars waiting, washing or unpaid. Capture a job when the next one pulls in.',
      action: '<a class="btn btn--accent" href="#/new">Capture a job</a>'
    })}</div>`;
  }

  const oldestWait = Math.max(...jobs.filter((j) => j.status === 'queued').map((j) => j.waitMinutes || 0), 0);

  return `
    <div class="card" style="margin-bottom:16px">
      <div class="bay-strip">
        <h3>On the property</h3>
        <span class="count">${jobs.length}</span>
      </div>
      <div class="card__body" style="padding:12px 16px">
        <div class="row" style="gap:18px;font-size:13px;color:var(--ink-2)">
          ${LANES.map((lane) => {
            const n = jobs.filter((j) => j.status === lane.key).length;
            return `<span><strong style="font-family:var(--mono);font-size:16px">${n}</strong> ${escapeHtml(lane.title.toLowerCase())}</span>`;
          }).join('')}
          ${oldestWait > 20 ? `<span class="chip chip--washing push">Longest wait ${escapeHtml(duration(oldestWait))}</span>` : ''}
        </div>
      </div>
    </div>

    ${LANES.map((lane) => {
      const laneJobs = jobs.filter((j) => j.status === lane.key);
      if (!laneJobs.length) return '';
      return `
        <section style="margin-bottom:20px">
          <div class="row" style="margin-bottom:9px">
            <h2 style="font-size:15px">${escapeHtml(lane.title)}</h2>
            <span class="tag">${laneJobs.length}</span>
            <span class="field__hint push" style="margin:0">${escapeHtml(lane.hint)}</span>
          </div>
          <div class="tickets">${laneJobs.map(ticket).join('')}</div>
        </section>`;
    }).join('')}`;
}

export function ticket(job) {
  const crew = job.washers.map((w) => w.name).join(', ');
  const clock = job.status === 'washing'
    ? `Started ${timeOf(job.startedAt)}`
    : job.status === 'done'
      ? `Finished ${timeOf(job.finishedAt)} · took ${duration(job.durationMinutes)}`
      : `Arrived ${timeOf(job.arrivedAt)} · waiting ${duration(job.waitMinutes)}`;

  return `
    <article class="ticket ticket--${job.status}">
      <a href="#/job/${job.id}" style="text-decoration:none;color:inherit;display:block">
        <div class="ticket__top">
          ${plate(job.registration, 'sm')}
          ${statusChip(job.status, job.statusLabel)}
          <span class="ticket__no push">${escapeHtml(job.jobNumber)}</span>
        </div>
        <div class="ticket__body">
          <div class="ticket__lines">
            <strong>${escapeHtml(job.serviceName)}</strong> · ${escapeHtml(job.categoryName)}<br>
            ${escapeHtml(job.driverName || 'Driver not recorded')}
          </div>
          <div class="ticket__price">${escapeHtml(money(job.total))}</div>
        </div>
        <div class="ticket__foot">
          <span>${escapeHtml(clock)}</span>
          ${crew ? `<span class="push">${escapeHtml(crew)}</span>` : '<span class="push" style="color:var(--flag)">Unassigned</span>'}
        </div>
      </a>
      <div class="ticket__actions">${actionsFor(job, { compact: true })}</div>
    </article>`;
}

export default { render, teardown, ticket };
