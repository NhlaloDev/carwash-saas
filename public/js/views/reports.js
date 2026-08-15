import api from '../api.js';
import {
  pageHeader, escapeHtml, money, number, plate, emptyState, loading, icon,
  on, $, $$, todayKey, shiftDays, toast, dateOf
} from '../ui.js';

const state = {
  key: 'daily-summary',
  from: shiftDays(todayKey(), -29),
  to: todayKey(),
  washerId: '',
  serviceId: '',
  categoryId: ''
};

export async function render(view) {
  const [catalogue, catalog, washers] = await Promise.all([
    api.get('/reports'), api.get('/catalog'), api.get('/washers')
  ]);

  view.innerHTML = pageHeader({
    title: 'Reports',
    subtitle: 'Pull the numbers for any period, then export or print them.',
    actions: `
      <button class="btn btn--ghost" id="btn-print">${icon('print')} Print</button>
      <button class="btn btn--primary" id="btn-csv">${icon('download')} Export CSV</button>`
  }) + `
    <div class="card" style="margin-bottom:14px">
      <div class="card__body stack">
        <div>
          <span class="field__label">Report</span>
          <div class="picker" id="report-picker">
            ${catalogue.map((r) => `
              <button type="button" class="picker__item" data-report="${r.key}" aria-pressed="${r.key === state.key}">
                <strong>${escapeHtml(r.name)}</strong>
                <small>${escapeHtml(r.blurb)}</small>
              </button>`).join('')}
          </div>
        </div>

        <div class="filters">
          <label class="field"><span class="field__label">From</span>
            <input type="date" id="f-from" value="${escapeHtml(state.from)}"></label>
          <label class="field"><span class="field__label">To</span>
            <input type="date" id="f-to" value="${escapeHtml(state.to)}"></label>
          <label class="field"><span class="field__label">Washer</span>
            <select id="f-washer"><option value="">All washers</option>
              ${washers.map((w) => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join('')}
            </select></label>
          <label class="field"><span class="field__label">Service</span>
            <select id="f-service"><option value="">All services</option>
              ${catalog.services.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')}
            </select></label>
          <label class="field"><span class="field__label">Vehicle size</span>
            <select id="f-category"><option value="">All sizes</option>
              ${catalog.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
            </select></label>
        </div>

        <div class="segment" style="max-width:520px">
          <button data-quick="today">Today</button>
          <button data-quick="week">This week</button>
          <button data-quick="month">Last 30 days</button>
          <button data-quick="quarter">Last 90 days</button>
        </div>
      </div>
    </div>

    <div id="report">${loading(4)}</div>`;

  const host = $('#report', view);

  async function draw() {
    host.innerHTML = loading(4);
    try {
      const report = await api.get(`/reports/${state.key}`, {
        from: state.from, to: state.to,
        washerId: state.washerId, serviceId: state.serviceId, categoryId: state.categoryId
      });
      host.innerHTML = paint(report);
    } catch (err) {
      host.innerHTML = `<div class="card"><div class="card__body"><p class="notice notice--error">${escapeHtml(err.message)}</p></div></div>`;
    }
  }

  on(view, '[data-report]', 'click', (e, button) => {
    state.key = button.dataset.report;
    $$('[data-report]', view).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    draw();
  });

  on(view, '[data-quick]', 'click', (e, button) => {
    const to = todayKey();
    const spans = { today: 0, week: 6, month: 29, quarter: 89 };
    state.from = shiftDays(to, -spans[button.dataset.quick]);
    state.to = to;
    $('#f-from', view).value = state.from;
    $('#f-to', view).value = state.to;
    draw();
  });

  $('#f-from', view).addEventListener('change', (e) => { state.from = e.target.value; draw(); });
  $('#f-to', view).addEventListener('change', (e) => { state.to = e.target.value; draw(); });
  $('#f-washer', view).addEventListener('change', (e) => { state.washerId = e.target.value; draw(); });
  $('#f-service', view).addEventListener('change', (e) => { state.serviceId = e.target.value; draw(); });
  $('#f-category', view).addEventListener('change', (e) => { state.categoryId = e.target.value; draw(); });

  $('#btn-print', view).addEventListener('click', () => window.print());
  $('#btn-csv', view).addEventListener('click', async () => {
    try {
      await api.download(`/reports/${state.key}`, {
        format: 'csv', from: state.from, to: state.to,
        washerId: state.washerId, serviceId: state.serviceId, categoryId: state.categoryId
      }, `${state.key}-${state.from}-to-${state.to}.csv`);
      toast('Export downloaded.', 'good');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  await draw();
}

function cell(column, value) {
  if (value === undefined || value === null || value === '') return '—';
  if (column.type === 'money') return escapeHtml(money(value));
  if (column.type === 'number') return escapeHtml(number(value));
  if (column.type === 'plate') return plate(value, 'sm');
  return escapeHtml(value);
}

function paint(report) {
  if (!report.rows.length) {
    return `<div class="card">${emptyState({
      title: 'Nothing in this period',
      message: 'No jobs match those dates and filters. Widen the range and try again.'
    })}</div>`;
  }

  return `
    <div class="print-head">
      <h2>${escapeHtml(report.title)}</h2>
      <p>${escapeHtml(report.subtitle)} · generated ${escapeHtml(dateOf(new Date().toISOString()))}</p>
    </div>
    <div class="card">
      <div class="card__head">
        <h3>${escapeHtml(report.title)}</h3>
        <span class="push tag">${escapeHtml(report.subtitle)}</span>
        <span class="tag">${report.rows.length} row${report.rows.length === 1 ? '' : 's'}</span>
      </div>
      <div class="card__body card__body--flush">
        <div class="table-wrap">
          <table class="data responsive">
            <thead><tr>${report.columns.map((c) =>
              `<th class="${['money', 'number'].includes(c.type) ? 'num' : ''}">${escapeHtml(c.label)}</th>`).join('')}</tr></thead>
            <tbody>
              ${report.rows.map((row) => `<tr>${report.columns.map((c) =>
                `<td data-label="${escapeHtml(c.label)}" class="${['money', 'number'].includes(c.type) ? 'num' : ''}">${cell(c, row[c.key])}</td>`
              ).join('')}</tr>`).join('')}
            </tbody>
            ${report.totals ? `<tfoot><tr>${report.columns.map((c) =>
              `<td data-label="${escapeHtml(c.label)}" class="${['money', 'number'].includes(c.type) ? 'num' : ''}">${
                report.totals[c.key] === undefined ? '' : cell(c, report.totals[c.key])
              }</td>`).join('')}</tr></tfoot>` : ''}
          </table>
        </div>
      </div>
    </div>`;
}

export default { render };
