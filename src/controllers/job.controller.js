import {
  Job, Vehicle, Customer, User, ServiceType, VehicleCategory, AuditLog,
  STATUS_LABELS, PAYMENT_METHODS
} from '../models/index.js';
import { quote, earningsFor } from '../services/pricing.js';
import { dayKey, today, minutesBetween } from '../lib/dates.js';

/** Attach the names and derived values the UI needs, without extra round trips. */
async function decorate(jobs) {
  const list = Array.isArray(jobs) ? jobs : [jobs];
  const [users, services, categories] = await Promise.all([
    User.all(), ServiceType.all(), VehicleCategory.all()
  ]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const serviceById = new Map(services.map((s) => [s.id, s]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  const out = [];
  for (const job of list) {
    out.push({
      ...job,
      serviceName: serviceById.get(job.serviceId)?.name || 'Unknown service',
      categoryName: categoryById.get(job.categoryId)?.name || 'Unknown size',
      statusLabel: STATUS_LABELS[job.status] || job.status,
      washers: (job.washerIds || []).map((id) => ({
        id, name: userById.get(id)?.name || 'Removed user'
      })),
      durationMinutes: minutesBetween(job.startedAt, job.finishedAt),
      waitMinutes: minutesBetween(job.arrivedAt, job.startedAt || new Date().toISOString()),
      earnings: await earningsFor(job, userById)
    });
  }
  return Array.isArray(jobs) ? out : out[0];
}

/** Preview a price before the job is captured — the intake form calls this live. */
export async function priceCheck(req, res) {
  const { serviceId, categoryId, discount } = req.query;
  res.json(await quote({ serviceId, categoryId, discount }));
}

export async function create(req, res) {
  const {
    registration, categoryId, make, model, colour,
    driverName, driverPhone, customerName, customerEmail,
    serviceId, discount = 0, washerIds = [], notes, branchId
  } = req.body || {};

  if (!registration || !String(registration).trim()) {
    return res.status(400).json({ error: 'Enter the registration number.' });
  }
  if (!driverName || !String(driverName).trim()) {
    return res.status(400).json({ error: 'Enter the driver\'s name.' });
  }

  const priced = await quote({ serviceId, categoryId, discount });

  const customer = await Customer.upsert({
    name: customerName || driverName,
    phone: driverPhone,
    email: customerEmail
  });

  const { vehicle } = await Vehicle.upsert({
    registration, categoryId, make, model, colour,
    customerId: customer?.id || null
  });

  const job = await Job.createJob({
    branchId: branchId || req.user.branchId || null,
    vehicleId: vehicle.id,
    registration: vehicle.registration,
    categoryId,
    customerId: customer?.id || null,
    driverName: String(driverName).trim(),
    driverPhone: String(driverPhone || '').trim(),
    serviceId,
    unitPrice: priced.unitPrice,
    discount: priced.discount,
    total: priced.total,
    estimatedMinutes: priced.estimatedMinutes,
    washerIds: Array.isArray(washerIds) ? washerIds : [washerIds].filter(Boolean),
    notes,
    createdBy: req.user.id
  });

  await Vehicle.recordVisit(vehicle.id);
  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: 'job.create', entity: 'job', entityId: job.id,
    details: { jobNumber: job.jobNumber, registration: job.registration, total: job.total }
  });

  res.status(201).json(await decorate(job));
}

export async function list(req, res) {
  const { status, from, to, washerId, q, date, limit = 200 } = req.query;
  const needle = String(q || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  let rows = await Job.all();
  rows = rows.filter((job) => {
    const key = dayKey(job.arrivedAt);
    if (date && key !== date) return false;
    if (from && key < from) return false;
    if (to && key > to) return false;
    if (status && status !== 'open' && job.status !== status) return false;
    if (status === 'open' && ['closed', 'cancelled'].includes(job.status)) return false;
    if (washerId && !(job.washerIds || []).includes(washerId)) return false;
    if (needle) {
      const plate = job.registration.replace(/[^A-Z0-9]/g, '');
      const number = job.jobNumber.replace(/[^A-Z0-9]/g, '');
      const driver = String(job.driverName || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!plate.includes(needle) && !number.includes(needle) && !driver.includes(needle)) return false;
    }
    return true;
  });

  rows.sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt));
  res.json(await decorate(rows.slice(0, Number(limit))));
}

export async function show(req, res) {
  const job = await Job.find(req.params.id);
  if (!job) return res.status(404).json({ error: 'That job no longer exists.' });
  const decorated = await decorate(job);
  const customer = job.customerId ? await Customer.find(job.customerId) : null;
  const vehicle = job.vehicleId ? await Vehicle.find(job.vehicleId) : null;
  res.json({ ...decorated, customer, vehicle });
}

/** Washers may only touch jobs they are assigned to. */
function guardWasher(req, job) {
  if (req.user.role !== 'washer') return null;
  if ((job.washerIds || []).includes(req.user.id)) return null;
  return 'This job is not assigned to you.';
}

export async function transition(req, res) {
  const { status, note } = req.body || {};
  const job = await Job.find(req.params.id);
  if (!job) return res.status(404).json({ error: 'That job no longer exists.' });

  const denial = guardWasher(req, job);
  if (denial) return res.status(403).json({ error: denial });
  if (req.user.role === 'washer' && !['washing', 'done'].includes(status)) {
    return res.status(403).json({ error: 'Washers can start and finish a job, nothing else.' });
  }

  const extra = status === 'cancelled' ? { cancelReason: note || '' } : {};
  const updated = await Job.transition(req.params.id, status, { by: req.user.id, note, extra });

  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: `job.${status}`, entity: 'job', entityId: job.id,
    details: { jobNumber: job.jobNumber, from: job.status, to: status, note: note || '' }
  });
  res.json(await decorate(updated));
}

export async function assign(req, res) {
  const { washerIds } = req.body || {};
  const job = await Job.find(req.params.id);
  if (!job) return res.status(404).json({ error: 'That job no longer exists.' });

  const updated = await Job.assign(req.params.id, Array.isArray(washerIds) ? washerIds : [], req.user.id);
  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: 'job.assign', entity: 'job', entityId: job.id,
    details: { jobNumber: job.jobNumber, washerIds }
  });
  res.json(await decorate(updated));
}

export async function pay(req, res) {
  const { method, amount, close = true } = req.body || {};
  if (!PAYMENT_METHODS.includes(method)) {
    return res.status(400).json({ error: 'Choose how the customer paid.' });
  }
  const job = await Job.find(req.params.id);
  if (!job) return res.status(404).json({ error: 'That job no longer exists.' });
  if (job.paid) return res.status(409).json({ error: 'This job is already paid.' });

  let updated = await Job.recordPayment(req.params.id, {
    method,
    amount: amount ?? job.total,
    by: req.user.id
  });
  if (close && updated.status === 'done') {
    updated = await Job.transition(req.params.id, 'closed', { by: req.user.id, note: 'Paid and closed' });
  }

  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: 'job.pay', entity: 'job', entityId: job.id,
    details: { jobNumber: job.jobNumber, method, amount: amount ?? job.total }
  });
  res.json(await decorate(updated));
}

export async function update(req, res) {
  const allowed = ['notes', 'driverName', 'driverPhone'];
  const changes = {};
  for (const field of allowed) {
    if (field in (req.body || {})) changes[field] = req.body[field];
  }
  if (!Object.keys(changes).length) return res.status(400).json({ error: 'Nothing to update.' });
  const updated = await Job.update(req.params.id, changes);
  if (!updated) return res.status(404).json({ error: 'That job no longer exists.' });
  res.json(await decorate(updated));
}

/** The washer's own day: what they are on, what they finished, what they earned. */
export async function myWork(req, res) {
  const date = req.query.date || today();
  const washerId = req.query.washerId && req.user.role !== 'washer' ? req.query.washerId : req.user.id;

  const all = await Job.all();
  const mine = all.filter((j) =>
    (j.washerIds || []).includes(washerId) &&
    dayKey(j.arrivedAt) === date &&
    j.status !== 'cancelled'
  );

  const decorated = await decorate(mine.sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt)));
  const earned = decorated.reduce((sum, job) => {
    const split = job.earnings.find((e) => e.washerId === washerId);
    return sum + (split ? split.earned : 0);
  }, 0);
  const durations = decorated.map((j) => j.durationMinutes).filter((m) => m !== null);

  res.json({
    date,
    jobs: decorated,
    summary: {
      total: decorated.length,
      finished: decorated.filter((j) => ['done', 'closed'].includes(j.status)).length,
      inProgress: decorated.filter((j) => j.status === 'washing').length,
      waiting: decorated.filter((j) => j.status === 'assigned').length,
      valueHandled: Math.round(decorated.reduce((s, j) => {
        const split = j.earnings.find((e) => e.washerId === washerId);
        return s + (split ? split.share : 0);
      }, 0) * 100) / 100,
      earned: Math.round(earned * 100) / 100,
      avgMinutes: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null
    }
  });
}

export default { create, list, show, transition, assign, pay, update, myWork, priceCheck };
