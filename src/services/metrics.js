/**
 * metrics.js — turns the job log into the numbers an owner actually manages by.
 *
 * Revenue counts every job that was not cancelled. Collected counts money that
 * has actually been taken. The gap between them is what is still owed, which is
 * the number most small washes lose money on.
 */
import { Job, User, ServiceType, VehicleCategory } from '../models/index.js';
import { dayKey, hourOf, daysBetween, minutesBetween, today, addDays } from '../lib/dates.js';
import { earningsFor } from './pricing.js';

const round = (n) => Math.round(Number(n || 0) * 100) / 100;

function inRange(job, from, to) {
  const key = dayKey(job.arrivedAt);
  return key >= from && key <= to;
}

export async function buildDashboard({ from, to, branchId = null } = {}) {
  const end = to || today();
  const start = from || addDays(end, -13);

  const [allJobs, users, services, categories] = await Promise.all([
    Job.all(), User.all(), ServiceType.all(), VehicleCategory.all()
  ]);

  const userById = new Map(users.map((u) => [u.id, u]));
  const serviceById = new Map(services.map((s) => [s.id, s]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  const scoped = allJobs.filter((j) => (!branchId || j.branchId === branchId));
  const jobs = scoped.filter((j) => inRange(j, start, end) && j.status !== 'cancelled');
  const cancelled = scoped.filter((j) => inRange(j, start, end) && j.status === 'cancelled');

  // ---- headline numbers -------------------------------------------------
  const revenue = round(jobs.reduce((sum, j) => sum + Number(j.total || 0), 0));
  const collected = round(jobs.filter((j) => j.paid).reduce((sum, j) => sum + Number(j.amountPaid || j.total || 0), 0));
  const outstanding = round(revenue - collected);

  const turnarounds = jobs
    .map((j) => minutesBetween(j.startedAt, j.finishedAt))
    .filter((m) => m !== null);
  const avgTurnaround = turnarounds.length
    ? Math.round(turnarounds.reduce((a, b) => a + b, 0) / turnarounds.length)
    : null;

  const waits = jobs
    .map((j) => minutesBetween(j.arrivedAt, j.startedAt))
    .filter((m) => m !== null);
  const avgWait = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;

  // ---- today, specifically ---------------------------------------------
  const todayKey = today();
  const todayJobs = scoped.filter((j) => dayKey(j.arrivedAt) === todayKey && j.status !== 'cancelled');
  const todayRevenue = round(todayJobs.reduce((sum, j) => sum + Number(j.total || 0), 0));
  const inBay = scoped.filter((j) => ['queued', 'assigned', 'washing'].includes(j.status));
  const awaitingPayment = scoped.filter((j) => j.status === 'done');

  // ---- series -----------------------------------------------------------
  const dayBuckets = new Map(daysBetween(start, end).map((d) => [d, { date: d, jobs: 0, revenue: 0 }]));
  for (const job of jobs) {
    const bucket = dayBuckets.get(dayKey(job.arrivedAt));
    if (!bucket) continue;
    bucket.jobs += 1;
    bucket.revenue = round(bucket.revenue + Number(job.total || 0));
  }

  const hourBuckets = Array.from({ length: 24 }, (_, h) => ({ hour: h, jobs: 0 }));
  for (const job of jobs) hourBuckets[hourOf(job.arrivedAt)].jobs += 1;

  const group = (keyFn, labelFn) => {
    const map = new Map();
    for (const job of jobs) {
      const key = keyFn(job) || 'unknown';
      const row = map.get(key) || { key, label: labelFn(key), jobs: 0, revenue: 0 };
      row.jobs += 1;
      row.revenue = round(row.revenue + Number(job.total || 0));
      map.set(key, row);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue);
  };

  const byService = group((j) => j.serviceId, (k) => serviceById.get(k)?.name || 'Unknown service');
  const byCategory = group((j) => j.categoryId, (k) => categoryById.get(k)?.name || 'Unknown size');
  const byPayment = (() => {
    const map = new Map();
    for (const job of jobs.filter((j) => j.paid)) {
      const key = job.paymentMethod || 'unknown';
      const row = map.get(key) || { key, label: key, jobs: 0, revenue: 0 };
      row.jobs += 1;
      row.revenue = round(row.revenue + Number(job.amountPaid || job.total || 0));
      map.set(key, row);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue);
  })();

  // ---- washer leaderboard ----------------------------------------------
  const washerMap = new Map();
  for (const job of jobs) {
    const splits = await earningsFor(job, userById);
    for (const split of splits) {
      const row = washerMap.get(split.washerId) || {
        washerId: split.washerId, label: split.washerName, jobs: 0, revenue: 0, earned: 0, minutes: 0, timed: 0
      };
      row.jobs += 1;
      row.revenue = round(row.revenue + split.share);
      row.earned = round(row.earned + split.earned);
      const mins = minutesBetween(job.startedAt, job.finishedAt);
      if (mins !== null) { row.minutes += mins; row.timed += 1; }
      washerMap.set(split.washerId, row);
    }
  }
  const byWasher = [...washerMap.values()]
    .map((r) => ({ ...r, avgMinutes: r.timed ? Math.round(r.minutes / r.timed) : null }))
    .sort((a, b) => b.jobs - a.jobs);

  // ---- repeat business --------------------------------------------------
  const plateCounts = new Map();
  for (const job of jobs) plateCounts.set(job.registration, (plateCounts.get(job.registration) || 0) + 1);
  const returning = [...plateCounts.values()].filter((n) => n > 1).length;

  return {
    range: { from: start, to: end },
    totals: {
      jobs: jobs.length,
      cancelled: cancelled.length,
      revenue,
      collected,
      outstanding,
      avgTicket: jobs.length ? round(revenue / jobs.length) : 0,
      avgTurnaround,
      avgWait,
      uniqueVehicles: plateCounts.size,
      returningVehicles: returning
    },
    today: {
      date: todayKey,
      jobs: todayJobs.length,
      revenue: todayRevenue,
      inBay: inBay.length,
      awaitingPayment: awaitingPayment.length
    },
    series: {
      byDay: [...dayBuckets.values()],
      byHour: hourBuckets,
      byService,
      byCategory,
      byPayment,
      byWasher
    },
    live: inBay
      .sort((a, b) => a.arrivedAt.localeCompare(b.arrivedAt))
      .map((j) => ({
        id: j.id,
        jobNumber: j.jobNumber,
        registration: j.registration,
        status: j.status,
        serviceName: serviceById.get(j.serviceId)?.name || '—',
        categoryName: categoryById.get(j.categoryId)?.name || '—',
        total: j.total,
        arrivedAt: j.arrivedAt,
        startedAt: j.startedAt,
        waitingMinutes: minutesBetween(j.arrivedAt, new Date().toISOString()),
        washers: (j.washerIds || []).map((id) => userById.get(id)?.name || 'Unknown')
      }))
  };
}

export default { buildDashboard };
