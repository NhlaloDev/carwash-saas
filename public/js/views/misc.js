import api, { session } from '../api.js';
import {
  pageHeader, escapeHtml, money, number, plate, dateOf, emptyState, loading,
  modal, toast, on, $, icon, initials
} from '../ui.js';

/* =============================================================== vehicles */

export async function renderVehicles(view) {
  view.innerHTML = pageHeader({
    title: 'Vehicles',
    subtitle: 'Every plate the wash has seen, with how often it comes back.',
    actions: `<a class="btn btn--accent" href="#/new">${icon('plus')} New job</a>`
  }) + `
    <div class="card" style="margin-bottom:14px">
      <div class="card__body">
        <label class="field">
          <span class="field__label">Search by plate, make or colour</span>
          <input id="v-search" type="search" placeholder="e.g. KZ 44 TP or Fortuner">
        </label>
      </div>
    </div>
    <div id="v-results">${loading(3)}</div>`;

  const host = $('#v-results', view);

  async function draw(term = '') {
    host.innerHTML = loading(2);
    const rows = await api.get('/vehicles', { q: term });
    host.innerHTML = rows.length ? `
      <div class="card">
        <div class="card__head"><h3>${rows.length} vehicle${rows.length === 1 ? '' : 's'}</h3></div>
        <div class="card__body card__body--flush">
          <div class="table-wrap">
            <table class="data responsive">
              <thead><tr><th>Plate</th><th>Vehicle</th><th class="num">Visits</th><th class="num">Total spend</th><th>Last seen</th></tr></thead>
              <tbody>${rows.map((v) => `
                <tr>
                  <td data-label="Plate">${plate(v.registration, 'sm')}</td>
                  <td data-label="Vehicle">${escapeHtml([v.colour, v.make, v.model].filter(Boolean).join(' ') || '—')}</td>
                  <td data-label="Visits" class="num">${number(v.visits)}</td>
                  <td data-label="Total spend" class="num">${escapeHtml(money(v.spend))}</td>
                  <td data-label="Last seen">${v.lastVisitAt ? escapeHtml(dateOf(v.lastVisitAt)) : '—'}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>` : `<div class="card">${emptyState({
        title: 'No vehicles found',
        message: 'Nothing matches that search. Cars are added automatically the first time they come through.'
      })}</div>`;
  }

  let timer;
  $('#v-search', view).addEventListener('input', (e) => {
    clearTimeout(timer);
    const value = e.target.value;
    timer = setTimeout(() => draw(value), 250);
  });

  await draw();
}

/* ================================================================ account */

export async function renderAccount(view) {
  const roleLabel = { admin: 'Owner / Admin', supervisor: 'Supervisor', washer: 'Washer' }[session.user.role];

  view.innerHTML = pageHeader({ title: 'My account' }) + `
    <div class="grid grid--2">
      <div class="card">
        <div class="card__head"><h3>Signed in as</h3></div>
        <div class="card__body">
          <div class="row" style="gap:12px;margin-bottom:14px">
            <span class="avatar" style="width:48px;height:48px;flex-basis:48px;font-size:17px;background:var(--marine);color:#fff">
              ${escapeHtml(initials(session.user.name))}</span>
            <div>
              <strong style="font-size:17px">${escapeHtml(session.user.name)}</strong>
              <div style="font-size:13px;color:var(--muted)">${escapeHtml(roleLabel)}${
                session.branch ? ` · ${escapeHtml(session.branch.name)}` : ''}</div>
            </div>
          </div>
          <dl class="dl">
            <dt>Username</dt><dd style="font-family:var(--mono)">${escapeHtml(session.user.username)}</dd>
            <dt>Phone</dt><dd>${escapeHtml(session.user.phone || '—')}</dd>
            ${session.user.role === 'washer'
              ? `<dt>Commission per job</dt><dd>${Math.round((session.user.commissionRate || 0) * 100)}%</dd>` : ''}
          </dl>
        </div>
      </div>

      <div class="card">
        <div class="card__head"><h3>Security</h3></div>
        <div class="card__body stack">
          <p class="field__hint" style="margin:0">Change your password if anyone else has seen it.</p>
          <button class="btn btn--primary" id="btn-password">Change password</button>
          <button class="btn btn--ghost" id="btn-signout">Sign out</button>
        </div>
      </div>
    </div>`;

  $('#btn-password', view).addEventListener('click', async () => {
    const result = await modal({
      title: 'Change password',
      body: `
        <label class="field" style="margin-bottom:12px"><span class="field__label">Current password</span>
          <input id="pw-current" type="password" autocomplete="current-password"></label>
        <label class="field"><span class="field__label">New password</span>
          <input id="pw-new" type="password" autocomplete="new-password">
          <span class="field__hint">At least 6 characters.</span></label>`,
      actions: [
        { label: 'Cancel', className: 'btn--ghost', value: null },
        {
          label: 'Change it',
          className: 'btn--primary',
          handler: (wrap) => ({
            currentPassword: wrap.querySelector('#pw-current').value,
            newPassword: wrap.querySelector('#pw-new').value
          })
        }
      ]
    });
    if (!result) return;
    try {
      await api.post('/auth/password', result);
      toast('Password changed.', 'good');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#btn-signout', view).addEventListener('click', () => {
    session.token = null;
    location.reload();
  });
}

export default { renderVehicles, renderAccount };
