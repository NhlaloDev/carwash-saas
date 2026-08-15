import api, { session } from '../api.js';
import {
  html, raw, escapeHtml, money, duration, pageHeader, toast, icon, initials, plate, on, $, $$
} from '../ui.js';
import { go } from '../router.js';

const state = {
  categoryId: null,
  serviceId: null,
  washerIds: [],
  discount: 0,
  lookupNote: ''
};

export async function render(view) {
  const [catalog, washers] = await Promise.all([api.get('/catalog'), api.get('/washers')]);

  if (!catalog.services.length || !catalog.categories.length) {
    view.innerHTML = pageHeader({ title: 'New job' }) + `
      <div class="card"><div class="card__body">
        <p class="notice notice--info">Set up your services, vehicle sizes and prices before capturing jobs.</p>
        <p style="margin-top:14px"><a class="btn btn--primary" href="#/pricing">Go to services &amp; pricing</a></p>
      </div></div>`;
    return;
  }

  state.categoryId = state.categoryId || catalog.categories[0].id;
  state.serviceId = state.serviceId || catalog.services[0].id;
  state.washerIds = [];
  state.discount = 0;
  state.lookupNote = '';

  view.innerHTML = pageHeader({
    title: 'New job',
    subtitle: 'Capture the car, the driver and the service. The price fills itself in.'
  }) + `
  <form id="intake" class="stack" novalidate>

    <div class="card">
      <div class="card__head"><h3>1. The car</h3></div>
      <div class="card__body stack">
        <label class="field">
          <span class="field__label">Registration number</span>
          <input name="registration" class="input--plate" placeholder="ABC 123 GP"
                 autocapitalize="characters" autocomplete="off" spellcheck="false" required>
          <span class="field__hint" id="plate-note">Type the plate — if the car has been here before, its details fill in.</span>
        </label>

        <div>
          <span class="field__label">Vehicle size</span>
          <div class="picker" id="category-picker">
            ${catalog.categories.map((c) => `
              <button type="button" class="picker__item" data-category="${c.id}"
                      aria-pressed="${c.id === state.categoryId}">
                <strong>${escapeHtml(c.name)}</strong>
                <small>${escapeHtml(c.examples || c.description || '')}</small>
                <span class="price" data-price-for="${c.id}"></span>
              </button>`).join('')}
          </div>
        </div>

        <div class="grid grid--3">
          <label class="field"><span class="field__label">Make <em style="font-weight:400;color:var(--muted)">(optional)</em></span>
            <input name="make" autocomplete="off"></label>
          <label class="field"><span class="field__label">Model <em style="font-weight:400;color:var(--muted)">(optional)</em></span>
            <input name="model" autocomplete="off"></label>
          <label class="field"><span class="field__label">Colour <em style="font-weight:400;color:var(--muted)">(optional)</em></span>
            <input name="colour" autocomplete="off"></label>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card__head"><h3>2. The service</h3></div>
      <div class="card__body">
        <div class="picker" id="service-picker">
          ${catalog.services.map((s) => `
            <button type="button" class="picker__item" data-service="${s.id}"
                    aria-pressed="${s.id === state.serviceId}" style="flex-basis:220px">
              <strong>${escapeHtml(s.name)}</strong>
              <small>${escapeHtml(s.description || '')}</small>
              <span class="price" data-service-price="${s.id}"></span>
            </button>`).join('')}
        </div>
        <p class="field__hint" id="service-includes" style="margin-top:10px"></p>
      </div>
    </div>

    <div class="card">
      <div class="card__head"><h3>3. The driver</h3></div>
      <div class="card__body grid grid--2">
        <label class="field"><span class="field__label">Driver's name</span>
          <input name="driverName" autocomplete="off" required></label>
        <label class="field"><span class="field__label">Phone number</span>
          <input name="driverPhone" type="tel" inputmode="tel" autocomplete="off"
                 placeholder="082 000 0000"></label>
      </div>
    </div>

    <div class="card">
      <div class="card__head">
        <h3>4. Who washes it</h3>
        <span class="push field__hint">Optional — you can assign later from the board</span>
      </div>
      <div class="card__body stack">
        ${washers.length ? `<div class="crew" id="crew-picker">
          ${washers.map((w) => `
            <button type="button" class="crew__item" data-washer="${w.id}" aria-pressed="false">
              <span class="avatar">${escapeHtml(initials(w.name))}</span>
              <span>${escapeHtml(w.name)}<br><small>${w.busy ? 'On a car now' : `${w.jobsToday} today`}</small></span>
            </button>`).join('')}
        </div>` : '<p class="field__hint">No washers on the system yet. Add them under Team.</p>'}

        <label class="field"><span class="field__label">Notes for the bay <em style="font-weight:400;color:var(--muted)">(optional)</em></span>
          <textarea name="notes" placeholder="Dog hair in the boot. Careful with the loose bumper."></textarea></label>

        <label class="field" style="max-width:220px"><span class="field__label">Discount</span>
          <input name="discount" type="number" min="0" step="5" value="0" inputmode="decimal"></label>
      </div>
    </div>

    <div class="pricebar">
      <div>
        <div class="pricebar__label">Total to charge</div>
        <div class="pricebar__value" id="total">—</div>
      </div>
      <button class="btn btn--accent btn--lg" type="submit" id="submit">Capture job</button>
    </div>
  </form>`;

  const form = $('#intake', view);
  const matrix = catalog.matrix;

  /* ---- live pricing ---------------------------------------------------- */
  function priceFor(serviceId, categoryId) {
    return matrix?.[serviceId]?.[categoryId] || null;
  }

  function refreshPrices() {
    for (const button of $$('[data-price-for]', view)) {
      const cell = priceFor(state.serviceId, button.dataset.priceFor);
      button.textContent = cell ? money(cell.price) : 'No price set';
    }
    for (const button of $$('[data-service-price]', view)) {
      const cell = priceFor(button.dataset.servicePrice, state.categoryId);
      button.textContent = cell ? money(cell.price) : 'No price set';
    }

    const service = catalog.services.find((s) => s.id === state.serviceId);
    const includes = service?.includes || [];
    $('#service-includes', view).textContent = includes.length
      ? `Includes: ${includes.join(' · ')}`
      : (service?.description || '');

    const cell = priceFor(state.serviceId, state.categoryId);
    const discount = Math.max(0, Number(form.discount.value) || 0);
    const totalNode = $('#total', view);
    const submit = $('#submit', view);

    if (!cell) {
      totalNode.textContent = 'No price';
      submit.disabled = true;
      return;
    }
    const total = Math.max(0, cell.price - discount);
    totalNode.innerHTML = `${escapeHtml(money(total))}${cell.estimatedMinutes
      ? ` <span style="font-size:13px;font-weight:500;opacity:.75">· ~${escapeHtml(duration(cell.estimatedMinutes))}</span>` : ''}`;
    submit.disabled = false;
  }

  on(view, '[data-category]', 'click', (e, button) => {
    state.categoryId = button.dataset.category;
    $$('[data-category]', view).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    refreshPrices();
  });

  on(view, '[data-service]', 'click', (e, button) => {
    state.serviceId = button.dataset.service;
    $$('[data-service]', view).forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    refreshPrices();
  });

  on(view, '[data-washer]', 'click', (e, button) => {
    const id = button.dataset.washer;
    const pressed = button.getAttribute('aria-pressed') === 'true';
    button.setAttribute('aria-pressed', String(!pressed));
    state.washerIds = pressed
      ? state.washerIds.filter((w) => w !== id)
      : [...state.washerIds, id];
  });

  form.discount.addEventListener('input', refreshPrices);

  /* ---- returning car lookup ------------------------------------------- */
  const plateInput = form.registration;
  plateInput.addEventListener('input', () => {
    plateInput.value = plateInput.value.toUpperCase();
  });
  plateInput.addEventListener('blur', async () => {
    const value = plateInput.value.trim();
    const note = $('#plate-note', view);
    if (value.length < 3) return;
    try {
      const result = await api.get(`/vehicles/plate/${encodeURIComponent(value)}`);
      if (!result.found) {
        note.textContent = 'New car — it will be added to the system.';
        return;
      }
      const { vehicle, customer, visits } = result;
      form.make.value = vehicle.make || '';
      form.model.value = vehicle.model || '';
      form.colour.value = vehicle.colour || '';
      if (customer && !form.driverName.value) {
        form.driverName.value = customer.name || '';
        form.driverPhone.value = customer.phone || '';
      }
      if (vehicle.categoryId) {
        state.categoryId = vehicle.categoryId;
        $$('[data-category]', view).forEach((b) =>
          b.setAttribute('aria-pressed', String(b.dataset.category === vehicle.categoryId)));
      }
      note.innerHTML = `Seen here before — visit number ${visits + 1}. ${vehicle.make ? escapeHtml(`${vehicle.make} ${vehicle.model}`) : ''}`;
      refreshPrices();
    } catch {
      /* lookup is a convenience; a failure must not block intake */
    }
  });

  /* ---- submit ---------------------------------------------------------- */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('#submit', view);
    const payload = {
      registration: form.registration.value.trim(),
      categoryId: state.categoryId,
      make: form.make.value.trim(),
      model: form.model.value.trim(),
      colour: form.colour.value.trim(),
      driverName: form.driverName.value.trim(),
      driverPhone: form.driverPhone.value.trim(),
      serviceId: state.serviceId,
      discount: Number(form.discount.value) || 0,
      washerIds: state.washerIds,
      notes: form.notes.value.trim(),
      branchId: session.user.branchId
    };

    if (!payload.registration) { toast('Enter the registration number.', 'error'); form.registration.focus(); return; }
    if (!payload.driverName) { toast('Enter the driver\'s name.', 'error'); form.driverName.focus(); return; }

    submit.disabled = true;
    submit.textContent = 'Saving…';
    try {
      const job = await api.post('/jobs', payload);
      toast(`${job.jobNumber} captured — ${job.registration}`, 'good');
      go(`/job/${job.id}`);
    } catch (err) {
      toast(err.message, 'error');
      submit.disabled = false;
      submit.textContent = 'Capture job';
    }
  });

  refreshPrices();
  if (window.innerWidth > 700) plateInput.focus();
}

export default { render };
