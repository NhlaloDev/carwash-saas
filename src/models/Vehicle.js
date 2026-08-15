/**
 * Vehicle.js — the registration plate is the natural key of a car wash, so it
 * is normalised on the way in (upper case, punctuation stripped) and stored
 * alongside the plate exactly as the driver would write it.
 */
import Model from './Model.js';

export function normalisePlate(input) {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatPlate(input) {
  return String(input || '').toUpperCase().trim().replace(/\s+/g, ' ');
}

class VehicleModel extends Model {
  constructor() { super('vehicles', 'veh'); }

  async byPlate(plate) {
    const key = normalisePlate(plate);
    if (!key) return null;
    return this.findBy((v) => v.plateKey === key);
  }

  async search(term) {
    const needle = String(term || '').toLowerCase().trim();
    const rows = await this.active();
    if (!needle) return rows.slice(0, 50);
    const key = normalisePlate(term);
    return rows.filter((v) =>
      (key && v.plateKey.includes(key)) ||
      `${v.make} ${v.model} ${v.colour}`.toLowerCase().includes(needle)
    ).slice(0, 50);
  }

  /**
   * Look the plate up, create it if it is new, and refresh any detail the
   * driver has corrected since last visit. Intake should never make the
   * cashier decide whether a car already exists.
   */
  async upsert({ registration, categoryId, make, model, colour, customerId }) {
    const plateKey = normalisePlate(registration);
    if (!plateKey) throw Object.assign(new Error('A registration number is required'), { status: 400 });

    const existing = await this.byPlate(plateKey);
    const changes = {
      registration: formatPlate(registration),
      categoryId: categoryId || existing?.categoryId || null,
      make: make ?? existing?.make ?? '',
      model: model ?? existing?.model ?? '',
      colour: colour ?? existing?.colour ?? '',
      customerId: customerId ?? existing?.customerId ?? null
    };

    if (existing) {
      await this.update(existing.id, changes);
      return { vehicle: { ...existing, ...changes }, created: false };
    }
    const vehicle = await this.create({
      plateKey,
      ...changes,
      visitCount: 0,
      lastVisitAt: null,
      archivedAt: null
    });
    return { vehicle, created: true };
  }

  async recordVisit(id) {
    const vehicle = await this.find(id);
    if (!vehicle) return null;
    return this.update(id, {
      visitCount: (vehicle.visitCount || 0) + 1,
      lastVisitAt: new Date().toISOString()
    });
  }
}

class CustomerModel extends Model {
  constructor() { super('customers', 'cus'); }

  async byPhone(phone) {
    const key = String(phone || '').replace(/\D/g, '');
    if (!key) return null;
    return this.findBy((c) => String(c.phone || '').replace(/\D/g, '') === key);
  }

  async search(term) {
    const needle = String(term || '').toLowerCase().trim();
    const rows = await this.active();
    if (!needle) return rows.slice(0, 50);
    return rows.filter((c) =>
      `${c.name} ${c.phone} ${c.email} ${c.company}`.toLowerCase().includes(needle)
    ).slice(0, 50);
  }

  /** Match on phone number first; fall back to creating a light record. */
  async upsert({ name, phone, email, company, notes }) {
    if (!name && !phone) return null;
    const existing = phone ? await this.byPhone(phone) : null;
    const changes = {
      name: String(name || existing?.name || '').trim(),
      phone: String(phone || existing?.phone || '').trim(),
      email: String(email ?? existing?.email ?? '').trim(),
      company: String(company ?? existing?.company ?? '').trim(),
      notes: notes ?? existing?.notes ?? ''
    };
    if (existing) {
      await this.update(existing.id, changes);
      return { ...existing, ...changes };
    }
    return this.create({ ...changes, archivedAt: null });
  }
}

export const Vehicle = new VehicleModel();
export const Customer = new CustomerModel();
export default { Vehicle, Customer };
