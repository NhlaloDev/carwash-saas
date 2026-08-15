import api, { session } from '../api.js';
import {
  pageHeader, escapeHtml, number, initials, modal, toast, confirmAction,
  on, $, loading, emptyState, dateTimeOf
} from '../ui.js';

const ROLE_LABELS = { admin: 'Owner / Admin', supervisor: 'Supervisor', washer: 'Washer' };

export async function render(view) {
  view.innerHTML = loading(3);
  const isAdmin = session.user.role === 'admin';

  // Outer scope so the handlers below, registered once, always see the newest
  // list instead of a copy captured during an earlier draw.
  let people = [];

  const draw = async () => {
    people = await api.get('/users');

    view.innerHTML = pageHeader({
      title: 'Team',
      subtitle: 'Who works here, what they may do, and what they are earning per job.',
      actions: isAdmin ? '<button class="btn btn--primary" data-add-user>Add a person</button>' : ''
    }) + `
      <div class="card">
        <div class="card__body card__body--flush">
          <div class="table-wrap">
            <table class="data responsive">
              <thead><tr>
                <th>Name</th><th>Role</th><th>Username</th><th>Phone</th>
                <th class="num">Commission</th><th class="num">Jobs today</th><th class="num">All time</th><th></th>
              </tr></thead>
              <tbody>
                ${people.map((p) => `
                  <tr>
                    <td data-label="Name">
                      <span class="row row--tight">
                        <span class="avatar" style="background:var(--surface-3);color:var(--ink-2)">${escapeHtml(initials(p.name))}</span>
                        <span><strong>${escapeHtml(p.name)}</strong>
                        ${p.onJobNow ? '<span class="chip chip--washing" style="margin-left:6px">On a car</span>' : ''}
                        ${p.active === false ? '<span class="chip chip--cancelled" style="margin-left:6px">Disabled</span>' : ''}
                        </span>
                      </span>
                    </td>
                    <td data-label="Role">${escapeHtml(ROLE_LABELS[p.role] || p.role)}</td>
                    <td data-label="Username" style="font-family:var(--mono);font-size:13px">${escapeHtml(p.username)}</td>
                    <td data-label="Phone">${escapeHtml(p.phone || '—')}</td>
                    <td data-label="Commission" class="num">${p.role === 'washer' ? `${Math.round((p.commissionRate || 0) * 100)}%` : '—'}</td>
                    <td data-label="Jobs today" class="num">${number(p.jobsToday)}</td>
                    <td data-label="All time" class="num">${number(p.jobsAllTime)}</td>
                    <td data-label="">
                      ${isAdmin ? `<span class="row row--tight">
                        <button class="btn btn--ghost btn--sm" data-edit-user="${p.id}">Edit</button>
                        ${p.id !== session.user.id ? `<button class="btn btn--quiet btn--sm" data-remove-user="${p.id}">Remove</button>` : ''}
                      </span>` : ''}
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      ${isAdmin ? `
      <div class="card" style="margin-top:16px">
        <div class="card__head"><h3>Recent activity</h3></div>
        <div class="card__body card__body--flush"><div id="audit">${loading(1)}</div></div>
      </div>` : ''}`;

    if (isAdmin) {
      const trail = await api.get('/audit', { limit: 40 });
      $('#audit', view).innerHTML = trail.length ? `
        <div class="table-wrap">
          <table class="data responsive">
            <thead><tr><th>When</th><th>Who</th><th>Did what</th><th>Detail</th></tr></thead>
            <tbody>${trail.map((row) => `
              <tr>
                <td data-label="When" style="white-space:nowrap;font-size:12.5px;color:var(--muted)">${escapeHtml(dateTimeOf(row.at))}</td>
                <td data-label="Who">${escapeHtml(row.actorName)}</td>
                <td data-label="Did what" style="font-family:var(--mono);font-size:12.5px">${escapeHtml(row.action)}</td>
                <td data-label="Detail" style="font-size:12.5px;color:var(--muted)">${escapeHtml(
                  row.details?.jobNumber || row.details?.name || row.details?.username || '—')}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>` : emptyState({ title: 'Nothing logged yet', message: 'Activity appears here as staff use the system.' });
    }
  };

  on(view, '[data-add-user], [data-edit-user]', 'click', async (e, button) => {
    const id = button.dataset.editUser || null;
    const person = id ? people.find((p) => p.id === id) : null;

    const result = await modal({
      title: person ? `Edit ${person.name}` : 'Add a person',
      subtitle: person ? 'Leave the password blank to keep the current one.' : 'They sign in with the username and password you set here.',
      body: `
        <div class="stack">
          <label class="field"><span class="field__label">Full name</span>
            <input id="u-name" value="${escapeHtml(person?.name || '')}"></label>
          <label class="field"><span class="field__label">Username</span>
            <input id="u-username" autocapitalize="none" spellcheck="false"
                   value="${escapeHtml(person?.username || '')}" ${person ? 'disabled' : ''}></label>
          <label class="field"><span class="field__label">${person ? 'New password' : 'Password'}</span>
            <input id="u-password" type="text" autocomplete="new-password" placeholder="${person ? 'Leave blank to keep' : 'At least 6 characters'}"></label>
          <label class="field"><span class="field__label">Role</span>
            <select id="u-role">
              ${Object.entries(ROLE_LABELS).map(([key, label]) =>
                `<option value="${key}" ${person?.role === key ? 'selected' : ''}>${label}</option>`).join('')}
            </select></label>
          <label class="field"><span class="field__label">Phone</span>
            <input id="u-phone" type="tel" value="${escapeHtml(person?.phone || '')}"></label>
          <label class="field"><span class="field__label">Commission on each job (%)</span>
            <input id="u-commission" type="number" min="0" max="100" step="1"
                   value="${Math.round((person?.commissionRate ?? 0.3) * 100)}">
            <span class="field__hint">Only applies to washers. Split evenly when two people share a car.</span></label>
        </div>`,
      actions: [
        { label: 'Cancel', className: 'btn--ghost', value: null },
        {
          label: 'Save',
          className: 'btn--primary',
          handler: (wrap) => ({
            name: wrap.querySelector('#u-name').value.trim(),
            username: wrap.querySelector('#u-username').value.trim(),
            password: wrap.querySelector('#u-password').value,
            role: wrap.querySelector('#u-role').value,
            phone: wrap.querySelector('#u-phone').value.trim(),
            commissionRate: Number(wrap.querySelector('#u-commission').value) / 100
          })
        }
      ]
    });
    if (!result) return;

    try {
      await api.post('/users', { id, ...result, branchId: session.user.branchId });
      toast('Saved.', 'good');
      await draw();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  on(view, '[data-remove-user]', 'click', async (e, button) => {
    const ok = await confirmAction({
      title: 'Remove this person?',
      message: 'They can no longer sign in. Their past jobs and commission history stay in the reports.',
      confirmLabel: 'Remove',
      tone: 'btn--danger'
    });
    if (!ok) return;
    try {
      await api.del(`/users/${button.dataset.removeUser}`);
      toast('Removed.');
      await draw();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  await draw();
}

export default { render };
