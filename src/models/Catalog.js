/**
 * Catalog.js — the things an owner configures once and then sells against:
 * branches, vehicle categories, service types and the price matrix that joins
 * the last two together.
 */
import Model from './Model.js';

class BranchModel extends Model {
  constructor() { super('branches', 'brn'); }
}

class VehicleCategoryModel extends Model {
  constructor() { super('vehicle_categories', 'cat'); }

  async ordered() {
    const rows = await this.active();
    return rows.sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
  }
}

class ServiceTypeModel extends Model {
  constructor() { super('service_types', 'svc'); }

  async ordered() {
    const rows = await this.active();
    return rows.sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
  }
}

class PriceModel extends Model {
  constructor() { super('prices', 'prc'); }

  async lookup(serviceId, categoryId) {
    return this.findBy((p) => p.serviceId === serviceId && p.categoryId === categoryId && !p.archivedAt);
  }

  /** Insert or update a cell of the price matrix. */
  async setCell(serviceId, categoryId, price, estimatedMinutes) {
    const existing = await this.lookup(serviceId, categoryId);
    const changes = {
      price: Math.max(0, Number(price) || 0),
      estimatedMinutes: Math.max(0, Number(estimatedMinutes) || 0)
    };
    if (existing) return this.update(existing.id, changes);
    return this.create({ serviceId, categoryId, ...changes, archivedAt: null });
  }

  /** The full matrix as a nested map: matrix[serviceId][categoryId]. */
  async matrix() {
    const rows = await this.active();
    const out = {};
    for (const row of rows) {
      out[row.serviceId] = out[row.serviceId] || {};
      out[row.serviceId][row.categoryId] = row;
    }
    return out;
  }
}

export const Branch = new BranchModel();
export const VehicleCategory = new VehicleCategoryModel();
export const ServiceType = new ServiceTypeModel();
export const Price = new PriceModel();

export default { Branch, VehicleCategory, ServiceType, Price };
