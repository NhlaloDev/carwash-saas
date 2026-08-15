/**
 * pricing.js — the one place a price is decided.
 *
 * A job stores the price it was quoted at, not a pointer to the price list, so
 * changing tomorrow's prices never rewrites yesterday's takings.
 */
import { Price, ServiceType, VehicleCategory, User } from '../models/index.js';

export async function quote({ serviceId, categoryId, discount = 0 }) {
  const [service, category] = await Promise.all([
    ServiceType.find(serviceId),
    VehicleCategory.find(categoryId)
  ]);
  if (!service) throw Object.assign(new Error('Choose a service'), { status: 400 });
  if (!category) throw Object.assign(new Error('Choose a vehicle size'), { status: 400 });

  const cell = await Price.lookup(serviceId, categoryId);
  if (!cell) {
    throw Object.assign(
      new Error(`No price is set for ${service.name} on a ${category.name}. Add it under Services & pricing.`),
      { status: 400 }
    );
  }

  const unitPrice = Number(cell.price);
  const off = Math.min(Math.max(Number(discount) || 0, 0), unitPrice);
  return {
    serviceId,
    categoryId,
    serviceName: service.name,
    categoryName: category.name,
    unitPrice,
    discount: off,
    total: Math.round((unitPrice - off) * 100) / 100,
    estimatedMinutes: Number(cell.estimatedMinutes) || 0
  };
}

/**
 * Split a job's value across the washers who did it. Each washer's own
 * commission rate applies to their equal share of the job.
 */
export async function earningsFor(job, washerCache = null) {
  const ids = job.washerIds || [];
  if (!ids.length || job.status === 'cancelled') return [];
  const share = Number(job.total || 0) / ids.length;

  const out = [];
  for (const id of ids) {
    const washer = washerCache ? washerCache.get(id) : await User.find(id);
    const rate = Number(washer?.commissionRate ?? 0);
    out.push({
      washerId: id,
      washerName: washer?.name || 'Removed user',
      share: Math.round(share * 100) / 100,
      rate,
      earned: Math.round(share * rate * 100) / 100
    });
  }
  return out;
}

export default { quote, earningsFor };
