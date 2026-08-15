import { ServiceType, VehicleCategory, Price, Branch, AuditLog } from '../models/index.js';

/** One call gives the intake form everything it needs to render. */
export async function index(req, res) {
  const [services, categories, matrix, branches] = await Promise.all([
    ServiceType.ordered(), VehicleCategory.ordered(), Price.matrix(), Branch.active()
  ]);
  res.json({ services, categories, matrix, branches });
}

export async function saveService(req, res) {
  const { id, name, description, includes, sortOrder } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Give the service a name.' });
  const payload = {
    name: String(name).trim(),
    description: description || '',
    includes: Array.isArray(includes) ? includes : String(includes || '').split('\n').map((s) => s.trim()).filter(Boolean),
    sortOrder: Number(sortOrder) || 0
  };
  const record = id
    ? await ServiceType.update(id, payload)
    : await ServiceType.create({ ...payload, archivedAt: null });
  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: id ? 'service.update' : 'service.create', entity: 'service_type', entityId: record.id,
    details: payload
  });
  res.json(record);
}

export async function saveCategory(req, res) {
  const { id, name, description, examples, sortOrder } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Give the vehicle size a name.' });
  const payload = {
    name: String(name).trim(),
    description: description || '',
    examples: examples || '',
    sortOrder: Number(sortOrder) || 0
  };
  const record = id
    ? await VehicleCategory.update(id, payload)
    : await VehicleCategory.create({ ...payload, archivedAt: null });
  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: id ? 'category.update' : 'category.create', entity: 'vehicle_category', entityId: record.id,
    details: payload
  });
  res.json(record);
}

export async function savePrice(req, res) {
  const { serviceId, categoryId, price, estimatedMinutes } = req.body || {};
  if (!serviceId || !categoryId) return res.status(400).json({ error: 'Pick a service and a vehicle size.' });
  const record = await Price.setCell(serviceId, categoryId, price, estimatedMinutes);
  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: 'price.set', entity: 'price', entityId: record.id,
    details: { serviceId, categoryId, price, estimatedMinutes }
  });
  res.json(record);
}

export async function archiveService(req, res) {
  await ServiceType.archive(req.params.id);
  res.json({ ok: true });
}

export async function archiveCategory(req, res) {
  await VehicleCategory.archive(req.params.id);
  res.json({ ok: true });
}

export async function saveBranch(req, res) {
  const { id, name, address, phone } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Give the branch a name.' });
  const payload = { name: String(name).trim(), address: address || '', phone: phone || '' };
  const record = id ? await Branch.update(id, payload) : await Branch.create({ ...payload, archivedAt: null });
  res.json(record);
}

export default { index, saveService, saveCategory, savePrice, archiveService, archiveCategory, saveBranch };
