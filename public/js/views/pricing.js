import api, { session } from '../api.js';
import {
  pageHeader, escapeHtml, money, modal, toast, on, $, $$, icon, emptyState, loading, confirmAction
} from '../ui.js';

export async function render(view) {
  view.innerHTML = loading(3);

  // Held in the outer scope so the handlers below — registered once — always
  // read the latest catalogue rather than a stale copy from an earlier draw.
  let catalog = null;
  const isAdmin = session.user.role === 'admin';

  const draw = async () => {
    catalog = await api.get('/catalog');

    view.innerHTML = pageHeader({
      title: 'Services & pricing',
      subtitle: 'What you sell, the vehicle sizes you charge by, and the price for each combination.',
      actions: `
        <button class="btn btn--ghost" data-new="category">Add vehicle size</button>
        <button class="btn btn--primary" data-new="service">Add service</button>`
    }) + `
      <div class="card" style="margin-bottom:16px">
        <div class="card__head">
          <h3>Price matrix</h3>
          <span class="push field__hint" style="margin:0">Tap any price to change it</span>
        </div>
        <div class="card__body card__body--flush">
          ${catalog.services.length && catalog.categories.length ? `
          <div class="table-wrap">
            <table class="data">
              <thead><tr>
                <th>Service</th>
                ${catalog.categories.map((c) => `<th class="num">${escapeHtml(c.name)}</th>`).join('')}
              </tr></thead>
              <tbody>
                ${catalog.services.map((s) => `
                  <tr>
                    <td>
                      <strong>${escapeHtml(s.name)}</strong>
                      <div style="font-size:12px;color:var(--muted)">${escapeHtml(s.description || '')}</div>
                    </td>
                    ${catalog.categories.map((c) => {
                      const cell = catalog.matrix?.[s.id]?.[c.id];
                      return `<td class="num">
                        <button class="btn btn--quiet btn--sm" data-cell="${s.id}|${c.id}"
                                style="font-family:var(--mono);font-weight:700">
                          ${cell ? escapeHtml(money(cell.price)) : '<span style="color:var(--flag)">set price</span>'}
                        </button>
                        ${cell?.estimatedMinutes ? `<div style="font-size:11px;color:var(--muted)">~${cell.estimatedMinutes} min</div>` : ''}
                      </td>`;
                    }).join('')}
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : emptyState({
            title: 'Nothing priced yet',
            message: 'Add at least one service and one vehicle size, then set the prices.'
          })}
        </div>
      </div>

      <div class="grid grid--2">
        <div class="card">
          <div class="card__head"><h3>Services</h3></div>
          <div class="card__body stack">
            ${catalog.services.map((s) => `
              <div class="row" style="align-items:flex-start">
                <div style="flex:1;min-width:0">
                  <strong>${escapeHtml(s.name)}</strong>
                  <div style="font-size:12.5px;color:var(--muted)">${escapeHtml(s.description || '')}</div>
                  ${(s.includes || []).length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px">
                    ${s.includes.map((i) => `<span class="tag">${escapeHtml(i)}</span>`).join('')}
                  </div>` : ''}
                </div>
                <button class="btn btn--ghost btn--sm" data-edit-service="${s.id}">Edit</button>
                ${isAdmin ? `<button class="btn btn--quiet btn--sm" data-archive-service="${s.id}">Remove</button>` : ''}
              </div>`).join('') || '<p class="field__hint">No services yet.</p>'}
          </div>
        </div>

        <div class="card">
          <div class="card__head"><h3>Vehicle sizes</h3></div>
          <div class="card__body stack">
            ${catalog.categories.map((c) => `
              <div class="row" style="align-items:flex-start">
                <div style="flex:1;min-width:0">
                  <strong>${escapeHtml(c.name)}</strong>
                  <div style="font-size:12.5px;color:var(--muted)">${escapeHtml(c.examples || c.description || '')}</div>
                </div>
                <button class="btn btn--ghost btn--sm" data-edit-category="${c.id}">Edit</button>
                ${isAdmin ? `<button class="btn btn--quiet btn--sm" data-archive-category="${c.id}">Remove</button>` : ''}
              </div>`).join('') || '<p class="field__hint">No vehicle sizes yet.</p>'}
          </div>
        </div>
      </div>`;
  };

  /* ---- price cell -------------------------------------------------- */
  on(view, '[data-cell]', 'click', async (e, button) => {
    const [serviceId, categoryId] = button.dataset.cell.split('|');
    const service = catalog.services.find((s) => s.id === serviceId);
    const category = catalog.categories.find((c) => c.id === categoryId);
    const cell = catalog.matrix?.[serviceId]?.[categoryId];

    const result = await modal({
      title: `${service.name} — ${category.name}`,
      subtitle: 'Price charged and roughly how long it takes.',
      body: `
        <label class="field" style="margin-bottom:12px"><span class="field__label">Price</span>
          <input id="p-price" type="number" inputmode="decimal" step="5" min="0" value="${cell?.price ?? ''}"></label>
        <label class="field"><span class="field__label">Estimated minutes</span>
          <input id="p-mins" type="number" inputmode="numeric" step="5" min="0" value="${cell?.estimatedMinutes ?? ''}">
          <span class="field__hint">Used to tell drivers how long to wait.</span></label>`,
      actions: [
        { label: 'Cancel', className: 'btn--ghost', value: null },
        {
          label: 'Save price',
          className: 'btn--primary',
          handler: (wrap) => ({
            price: Number(wrap.querySelector('#p-price').value),
            estimatedMinutes: Number(wrap.querySelector('#p-mins').value)
          })
        }
      ]
    });
    if (!result) return;
    await api.post('/catalog/prices', { serviceId, categoryId, ...result });
    toast('Price updated.', 'good');
    await draw();
  });

  /* ---- service and category editors -------------------------------- */
  on(view, '[data-new], [data-edit-service], [data-edit-category]', 'click', async (e, button) => {
    const isService = button.dataset.new === 'service' || 'editService' in button.dataset;
    const id = button.dataset.editService || button.dataset.editCategory || null;
    const existing = id
      ? (isService ? catalog.services : catalog.categories).find((r) => r.id === id)
      : null;

    const result = await modal({
      title: existing ? `Edit ${existing.name}` : (isService ? 'New service' : 'New vehicle size'),
      body: `
        <label class="field" style="margin-bottom:12px"><span class="field__label">Name</span>
          <input id="c-name" value="${escapeHtml(existing?.name || '')}" placeholder="${isService ? 'Full house' : 'SUV / bakkie'}"></label>
        <label class="field" style="margin-bottom:12px"><span class="field__label">Short description</span>
          <input id="c-desc" value="${escapeHtml(existing?.description || '')}"></label>
        ${isService
          ? `<label class="field"><span class="field__label">What it includes</span>
               <textarea id="c-extra" placeholder="One item per line">${escapeHtml((existing?.includes || []).join('\n'))}</textarea></label>`
          : `<label class="field"><span class="field__label">Example vehicles</span>
               <input id="c-extra" value="${escapeHtml(existing?.examples || '')}" placeholder="Fortuner, Hilux, Ranger"></label>`}`,
      actions: [
        { label: 'Cancel', className: 'btn--ghost', value: null },
        {
          label: 'Save',
          className: 'btn--primary',
          handler: (wrap) => ({
            name: wrap.querySelector('#c-name').value.trim(),
            description: wrap.querySelector('#c-desc').value.trim(),
            extra: wrap.querySelector('#c-extra').value
          })
        }
      ]
    });
    if (!result || !result.name) return;

    try {
      if (isService) {
        await api.post('/catalog/services', {
          id, name: result.name, description: result.description,
          includes: result.extra.split('\n').map((s) => s.trim()).filter(Boolean)
        });
      } else {
        await api.post('/catalog/categories', {
          id, name: result.name, description: result.description, examples: result.extra
        });
      }
      toast('Saved.', 'good');
      await draw();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  on(view, '[data-archive-service], [data-archive-category]', 'click', async (e, button) => {
    const isService = 'archiveService' in button.dataset;
    const id = button.dataset.archiveService || button.dataset.archiveCategory;
    const ok = await confirmAction({
      title: 'Remove this from the catalogue?',
      message: 'Past jobs keep their prices and stay in reports. It just stops appearing on new jobs.',
      confirmLabel: 'Remove',
      tone: 'btn--danger'
    });
    if (!ok) return;
    await api.del(isService ? `/catalog/services/${id}` : `/catalog/categories/${id}`);
    toast('Removed.');
    await draw();
  });

  await draw();
}

export default { render };
