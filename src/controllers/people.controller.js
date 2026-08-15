import { User, Vehicle, Customer, Job, ROLES, AuditLog } from '../models/index.js';
import { dayKey, today } from '../lib/dates.js';

/* ------------------------------------------------------------------ team -- */

export async function listUsers(req, res) {
  const rows = await User.all();
  const jobs = await Job.all();
  const todayKey = today();

  const enriched = rows
    .filter((u) => !u.archivedAt)
    .map((u) => {
      const mine = jobs.filter((j) => (j.washerIds || []).includes(u.id) && j.status !== 'cancelled');
      return {
        ...User.safe(u),
        jobsToday: mine.filter((j) => dayKey(j.arrivedAt) === todayKey).length,
        jobsAllTime: mine.length,
        onJobNow: mine.some((j) => j.status === 'washing')
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json(enriched);
}

/** Washers only — used by the assignment picker on the intake form. */
export async function listWashers(req, res) {
  const [washers, jobs] = await Promise.all([User.washers(), Job.all()]);
  const todayKey = today();
  res.json(washers.map((w) => {
    const mine = jobs.filter((j) => (j.washerIds || []).includes(w.id) && j.status !== 'cancelled');
    return {
      ...User.safe(w),
      jobsToday: mine.filter((j) => dayKey(j.arrivedAt) === todayKey).length,
      busy: mine.some((j) => j.status === 'washing')
    };
  }).sort((a, b) => a.jobsToday - b.jobsToday));
}

export async function saveUser(req, res) {
  const { id, name, username, password, role, phone, branchId, commissionRate, active } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Enter the person\'s name.' });
  if (role && !ROLES.includes(role)) return res.status(400).json({ error: 'Choose a valid role.' });

  if (id) {
    const changes = {
      name: String(name).trim(),
      role,
      phone: phone || '',
      branchId: branchId || null,
      commissionRate: Number(commissionRate ?? 0.3),
      active: active !== false
    };
    const updated = await User.update(id, changes);
    if (!updated) return res.status(404).json({ error: 'That person is not in the system.' });
    if (password) await User.setPassword(id, password);
    await AuditLog.record({
      actorId: req.user.id, actorName: req.user.name,
      action: 'user.update', entity: 'user', entityId: id, details: changes
    });
    return res.json(User.safe(await User.find(id)));
  }

  if (!username || !password) {
    return res.status(400).json({ error: 'A new user needs a username and a password.' });
  }
  if (await User.byUsername(username)) {
    return res.status(409).json({ error: 'That username is already taken.' });
  }
  const created = await User.createUser({ name, username, password, role, phone, branchId, commissionRate });
  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: 'user.create', entity: 'user', entityId: created.id,
    details: { name: created.name, username: created.username, role: created.role }
  });
  return res.status(201).json(User.safe(created));
}

export async function archiveUser(req, res) {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: 'You cannot remove your own account.' });
  }
  await User.archive(req.params.id);
  await AuditLog.record({
    actorId: req.user.id, actorName: req.user.name,
    action: 'user.archive', entity: 'user', entityId: req.params.id
  });
  res.json({ ok: true });
}

/* -------------------------------------------------- vehicles & customers -- */

export async function searchVehicles(req, res) {
  const rows = await Vehicle.search(req.query.q);
  const jobs = await Job.all();
  res.json(rows.map((v) => {
    const history = jobs.filter((j) => j.vehicleId === v.id && j.status !== 'cancelled');
    return {
      ...v,
      visits: history.length,
      spend: Math.round(history.reduce((s, j) => s + Number(j.total || 0), 0) * 100) / 100
    };
  }).sort((a, b) => (b.lastVisitAt || '').localeCompare(a.lastVisitAt || '')));
}

/** Intake calls this on plate blur so a returning car fills itself in. */
export async function lookupPlate(req, res) {
  const vehicle = await Vehicle.byPlate(req.params.plate);
  if (!vehicle) return res.json({ found: false });
  const jobs = await Job.all();
  const history = jobs
    .filter((j) => j.vehicleId === vehicle.id)
    .sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt));
  const customer = vehicle.customerId ? await Customer.find(vehicle.customerId) : null;
  res.json({
    found: true,
    vehicle,
    customer,
    lastJob: history[0] || null,
    visits: history.filter((j) => j.status !== 'cancelled').length
  });
}

export async function searchCustomers(req, res) {
  res.json(await Customer.search(req.query.q));
}

export async function auditTrail(req, res) {
  res.json(await AuditLog.recent(Number(req.query.limit) || 150));
}

export default {
  listUsers, listWashers, saveUser, archiveUser,
  searchVehicles, lookupPlate, searchCustomers, auditTrail
};
