import api from '../api.js';
import {
  pageHeader, escapeHtml, money, number, duration, timeOf, plate, statusChip,
  loading, icon, on, $, $$, todayKey, shiftDays, emptyState
} from '../ui.js';
import { trendChart, hourChart, donutChart, rankChart } from '../charts.js';

const RANGES = [
  { key: '7', label: '7 days' },
  { key: '14', label: '14 days' },
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' }
];

let range = '14';

export async function render(view) {
  view.innerHTML = pageHeader({
    title: 'Dashboard',
    subtitle: 'How the wash is running.',
    actions: `<a class="btn btn--ghost" href="#/reports">${icon('report')} Reports</a>
              <a class="btn btn--accent" href="#/new">${icon('plus')} New job</a>`
  }) + `
    <div class="segment" style="margin-bottom:14px;max-width:420px">
      ${RANGES.map((r) => `<button data-range="${r.key}" aria-pressed="${r.key === range}">${r.label}</button>`).join('')}
    </div>
    <div id="metrics">${loading(5)}</div>`;

  const host = $('#metrics', view);

  async function draw() {
    host.innerHTML = loading(5);
    const to = todayKey();
    const from = shiftDays(to, -(Number(range) - 1));
    const data = await api.get('/dashboard', { from, to });
    host.innerHTML = paint(data);
  }

  on(view, '[data-range]', 'click', (e, button) => {
    range = button.dataset.range;
    $$('[data-range]', view).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    draw();
  });

  await draw();
}

function paint(data) {
  const { totals, today, series, live } = data;

  return `
  <div class="stack stack--lg">

    <!-- today ------------------------------------------------------------ -->
    <section>
      <h2 style="font-size:15px;margin-bottom:9px">Today</h2>
      <div class="stats">
        <div class="stat stat--accent">
          <div class="stat__label">Cars today</div>
          <div class="stat__value">${number(today.jobs)}</div>
          <div class="stat__note">${escapeHtml(money(today.revenue))} billed</div>
        </div>
        <div class="stat stat--marine">
          <div class="stat__label">On the property</div>
          <div class="stat__value">${number(today.inBay)}</div>
          <div class="stat__note">waiting or in the bay</div>
        </div>
        <div class="stat ${today.awaitingPayment ? 'stat--flag' : ''}">
          <div class="stat__label">Ready for payment</div>
          <div class="stat__value">${number(today.awaitingPayment)}</div>
          <div class="stat__note">finished, money not taken</div>
        </div>
        <div class="stat stat--foam">
          <div class="stat__label">Average wash time</div>
          <div class="stat__value">${totals.avgTurnaround !== null ? number(totals.avgTurnaround) : '—'}<span style="font-size:14px"> min</span></div>
          <div class="stat__note">${totals.avgWait !== null ? `${escapeHtml(duration(totals.avgWait))} average wait` : 'no timing data yet'}</div>
        </div>
      </div>
    </section>

    <!-- period ----------------------------------------------------------- -->
    <section>
      <h2 style="font-size:15px;margin-bottom:9px">
        ${escapeHtml(data.range.from)} to ${escapeHtml(data.range.to)}
      </h2>
      <div class="stats">
        <div class="stat">
          <div class="stat__label">Revenue</div>
          <div class="stat__value">${escapeHtml(money(totals.revenue))}</div>
          <div class="stat__note">${number(totals.jobs)} jobs</div>
        </div>
        <div class="stat">
          <div class="stat__label">Collected</div>
          <div class="stat__value">${escapeHtml(money(totals.collected))}</div>
          <div class="stat__note">money actually taken</div>
        </div>
        <div class="stat ${totals.outstanding > 0 ? 'stat--flag' : ''}">
          <div class="stat__label">Outstanding</div>
          <div class="stat__value">${escapeHtml(money(totals.outstanding))}</div>
          <div class="stat__note">${totals.outstanding > 0 ? 'chase this' : 'all settled'}</div>
        </div>
        <div class="stat">
          <div class="stat__label">Average ticket</div>
          <div class="stat__value">${escapeHtml(money(totals.avgTicket))}</div>
          <div class="stat__note">${number(totals.returningVehicles)} of ${number(totals.uniqueVehicles)} cars came back</div>
        </div>
      </div>
    </section>

    <!-- trend ------------------------------------------------------------ -->
    <div class="card">
      <div class="card__head"><h3>Revenue and volume, day by day</h3></div>
      <div class="card__body">${trendChart(series.byDay)}</div>
    </div>

    <div class="grid grid--2">
      <div class="card">
        <div class="card__head"><h3>Where the money comes from</h3></div>
        <div class="card__body">${donutChart(series.byService)}</div>
      </div>
      <div class="card">
        <div class="card__head"><h3>What kind of vehicles</h3></div>
        <div class="card__body">${donutChart(series.byCategory)}</div>
      </div>
    </div>

    <div class="card">
      <div class="card__head">
        <h3>When cars arrive</h3>
        <span class="push field__hint" style="margin:0">Hour of day — put extra washers on the tall bars</span>
      </div>
      <div class="card__body">${hourChart(series.byHour)}</div>
    </div>

    <div class="grid grid--2">
      <div class="card">
        <div class="card__head"><h3>Washers by jobs done</h3></div>
        <div class="card__body">
          ${series.byWasher.length
            ? rankChart(series.byWasher, { labelKey: 'label', valueKey: 'jobs', formatter: number })
            : '<p class="field__hint">No jobs assigned to washers in this period.</p>'}
        </div>
      </div>
      <div class="card">
        <div class="card__head"><h3>Commission owed</h3></div>
        <div class="card__body">
          ${series.byWasher.length
            ? rankChart(series.byWasher, { labelKey: 'label', valueKey: 'earned', formatter: money })
            : '<p class="field__hint">Nothing owed yet.</p>'}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card__head"><h3>How people pay</h3></div>
      <div class="card__body">
        ${series.byPayment.length
          ? rankChart(series.byPayment.map((p) => ({ ...p, label: p.key })), { valueKey: 'revenue', formatter: money })
          : '<p class="field__hint">No payments recorded in this period.</p>'}
      </div>
    </div>

    <!-- live ------------------------------------------------------------- -->
    <div class="card">
      <div class="bay-strip">
        <h3>In the yard now</h3>
        <span class="count">${live.length}</span>
      </div>
      <div class="card__body card__body--flush">
        ${live.length ? `
        <div class="table-wrap">
          <table class="data responsive">
            <thead><tr><th>Vehicle</th><th>Service</th><th>Status</th><th>Washer</th><th class="num">Waiting</th><th class="num">Total</th></tr></thead>
            <tbody>${live.map((job) => `
              <tr>
                <td data-label="Vehicle"><a href="#/job/${job.id}">${plate(job.registration, 'sm')}</a></td>
                <td data-label="Service">${escapeHtml(job.serviceName)}<div style="font-size:12px;color:var(--muted)">${escapeHtml(job.categoryName)}</div></td>
                <td data-label="Status">${statusChip(job.status)}</td>
                <td data-label="Washer">${escapeHtml(job.washers.join(', ') || '—')}</td>
                <td data-label="Waiting" class="num">${escapeHtml(duration(job.waitingMinutes))}</td>
                <td data-label="Total" class="num">${escapeHtml(money(job.total))}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>` : emptyState({ title: 'Yard is clear', message: 'No cars waiting or being washed right now.' })}
      </div>
    </div>
  </div>`;
}

export default { render };
