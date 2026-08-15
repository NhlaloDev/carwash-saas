/**
 * reports.js — every report returns the same shape:
 *   { key, title, subtitle, columns, rows, totals }
 * so one renderer draws it on screen, one function turns it into CSV, and the
 * print stylesheet works for all of them without special cases.
 */
import { Job, User, ServiceType, VehicleCategory, Vehicle, Customer } from '../models/index.js';
import { dayKey, daysBetween, minutesBetween, today, addDays } from '../lib/dates.js';
import { earningsFor } from './pricing.js';

const round = (n) => Math.round(Number(n || 0) * 100) / 100;

export const REPORTS = [
  { key: 'daily-summary', name: 'Daily summary', blurb: 'Takings, jobs and outstanding money, day by day.' },
  { key: 'jobs', name: 'Job register', blurb: 'Every wash in the period, one line each.' },
  { key: 'washers', name: 'Washer performance', blurb: 'Jobs done, value handled and commission payable.' },
  { key: 'services', name: 'Service mix', blurb: 'Which services sell, and what they bring in.' },
  { key: 'categories', name: 'Vehicle mix', blurb: 'Small cars vs SUVs vs buses.' },
  { key: 'outstanding', name: 'Unpaid jobs', blurb: 'Cars that left without paying.' },
  { key: 'vehicles', name: 'Vehicle history', blurb: 'Plates ranked by visits and spend.' }
];

async function scope({ from, to, branchId, washerId, serviceId, categoryId, status }) {
  const end = to || today();
  const start = from || addDays(end, -29);
  const all = await Job.all();
  const rows = all.filter((j) => {
    const key = dayKey(j.arrivedAt);
    if (key < start || key > end) return false;
    if (branchId && j.branchId !== branchId) return false;
    if (serviceId && j.serviceId !== serviceId) return false;
    if (categoryId && j.categoryId !== categoryId) return false;
    if (washerId && !(j.washerIds || []).includes(washerId)) return false;
    if (status && j.status !== status) return false;
    return true;
  });
  return { start, end, rows };
}

export async function build(key, filters = {}) {
  const { start, end, rows } = await scope(filters);
  const billable = rows.filter((j) => j.status !== 'cancelled');
  const [users, services, categories] = await Promise.all([User.all(), ServiceType.all(), VehicleCategory.all()]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const serviceName = (id) => services.find((s) => s.id === id)?.name || '—';
  const categoryName = (id) => categories.find((c) => c.id === id)?.name || '—';
  const subtitle = `${start} to ${end}`;

  switch (key) {
    case 'daily-summary': {
      const buckets = new Map(daysBetween(start, end).map((d) => [d, {
        date: d, jobs: 0, revenue: 0, collected: 0, cancelled: 0
      }]));
      for (const job of rows) {
        const b = buckets.get(dayKey(job.arrivedAt));
        if (!b) continue;
        if (job.status === 'cancelled') { b.cancelled += 1; continue; }
        b.jobs += 1;
        b.revenue = round(b.revenue + Number(job.total || 0));
        if (job.paid) b.collected = round(b.collected + Number(job.amountPaid || job.total || 0));
      }
      const out = [...buckets.values()].map((b) => ({
        ...b,
        outstanding: round(b.revenue - b.collected),
        avgTicket: b.jobs ? round(b.revenue / b.jobs) : 0
      }));
      return {
        key, title: 'Daily summary', subtitle,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'jobs', label: 'Jobs', type: 'number' },
          { key: 'cancelled', label: 'Cancelled', type: 'number' },
          { key: 'revenue', label: 'Revenue', type: 'money' },
          { key: 'collected', label: 'Collected', type: 'money' },
          { key: 'outstanding', label: 'Outstanding', type: 'money' },
          { key: 'avgTicket', label: 'Avg ticket', type: 'money' }
        ],
        rows: out,
        totals: {
          date: 'Total',
          jobs: out.reduce((s, r) => s + r.jobs, 0),
          cancelled: out.reduce((s, r) => s + r.cancelled, 0),
          revenue: round(out.reduce((s, r) => s + r.revenue, 0)),
          collected: round(out.reduce((s, r) => s + r.collected, 0)),
          outstanding: round(out.reduce((s, r) => s + r.outstanding, 0)),
          avgTicket: billable.length ? round(out.reduce((s, r) => s + r.revenue, 0) / billable.length) : 0
        }
      };
    }

    case 'jobs': {
      const out = rows
        .sort((a, b) => a.arrivedAt.localeCompare(b.arrivedAt))
        .map((j) => ({
          date: dayKey(j.arrivedAt),
          jobNumber: j.jobNumber,
          registration: j.registration,
          category: categoryName(j.categoryId),
          service: serviceName(j.serviceId),
          driver: j.driverName || '—',
          washers: (j.washerIds || []).map((id) => userById.get(id)?.name || '—').join(', ') || '—',
          minutes: minutesBetween(j.startedAt, j.finishedAt) ?? '',
          status: j.status,
          total: Number(j.total || 0),
          paid: j.paid ? (j.paymentMethod || 'yes') : 'no'
        }));
      return {
        key, title: 'Job register', subtitle,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'jobNumber', label: 'Job no.' },
          { key: 'registration', label: 'Plate', type: 'plate' },
          { key: 'category', label: 'Size' },
          { key: 'service', label: 'Service' },
          { key: 'driver', label: 'Driver' },
          { key: 'washers', label: 'Washer(s)' },
          { key: 'minutes', label: 'Mins', type: 'number' },
          { key: 'status', label: 'Status' },
          { key: 'total', label: 'Total', type: 'money' },
          { key: 'paid', label: 'Paid' }
        ],
        rows: out,
        totals: { date: 'Total', jobNumber: `${out.length} jobs`, total: round(billable.reduce((s, j) => s + Number(j.total || 0), 0)) }
      };
    }

    case 'washers': {
      const map = new Map();
      for (const job of billable) {
        for (const split of await earningsFor(job, userById)) {
          const row = map.get(split.washerId) || {
            washer: split.washerName, jobs: 0, value: 0, commission: 0, minutes: 0, timed: 0
          };
          row.jobs += 1;
          row.value = round(row.value + split.share);
          row.commission = round(row.commission + split.earned);
          const mins = minutesBetween(job.startedAt, job.finishedAt);
          if (mins !== null) { row.minutes += mins; row.timed += 1; }
          map.set(split.washerId, row);
        }
      }
      const out = [...map.values()]
        .map((r) => ({ ...r, avgMinutes: r.timed ? Math.round(r.minutes / r.timed) : '', avgValue: r.jobs ? round(r.value / r.jobs) : 0 }))
        .sort((a, b) => b.value - a.value);
      return {
        key, title: 'Washer performance', subtitle,
        columns: [
          { key: 'washer', label: 'Washer' },
          { key: 'jobs', label: 'Jobs', type: 'number' },
          { key: 'value', label: 'Value handled', type: 'money' },
          { key: 'avgValue', label: 'Avg per job', type: 'money' },
          { key: 'avgMinutes', label: 'Avg mins', type: 'number' },
          { key: 'commission', label: 'Commission due', type: 'money' }
        ],
        rows: out,
        totals: {
          washer: 'Total',
          jobs: out.reduce((s, r) => s + r.jobs, 0),
          value: round(out.reduce((s, r) => s + r.value, 0)),
          commission: round(out.reduce((s, r) => s + r.commission, 0))
        }
      };
    }

    case 'services':
    case 'categories': {
      const isService = key === 'services';
      const map = new Map();
      for (const job of billable) {
        const id = isService ? job.serviceId : job.categoryId;
        const label = isService ? serviceName(id) : categoryName(id);
        const row = map.get(id) || { name: label, jobs: 0, revenue: 0 };
        row.jobs += 1;
        row.revenue = round(row.revenue + Number(job.total || 0));
        map.set(id, row);
      }
      const total = round([...map.values()].reduce((s, r) => s + r.revenue, 0));
      const out = [...map.values()]
        .map((r) => ({ ...r, avgTicket: r.jobs ? round(r.revenue / r.jobs) : 0, share: total ? `${Math.round((r.revenue / total) * 100)}%` : '0%' }))
        .sort((a, b) => b.revenue - a.revenue);
      return {
        key,
        title: isService ? 'Service mix' : 'Vehicle mix',
        subtitle,
        columns: [
          { key: 'name', label: isService ? 'Service' : 'Vehicle size' },
          { key: 'jobs', label: 'Jobs', type: 'number' },
          { key: 'revenue', label: 'Revenue', type: 'money' },
          { key: 'avgTicket', label: 'Avg ticket', type: 'money' },
          { key: 'share', label: 'Share of revenue' }
        ],
        rows: out,
        totals: { name: 'Total', jobs: out.reduce((s, r) => s + r.jobs, 0), revenue: total, share: '100%' }
      };
    }

    case 'outstanding': {
      const out = billable
        .filter((j) => !j.paid)
        .sort((a, b) => a.arrivedAt.localeCompare(b.arrivedAt))
        .map((j) => ({
          date: dayKey(j.arrivedAt),
          jobNumber: j.jobNumber,
          registration: j.registration,
          driver: j.driverName || '—',
          phone: j.driverPhone || '—',
          service: serviceName(j.serviceId),
          status: j.status,
          total: Number(j.total || 0)
        }));
      return {
        key, title: 'Unpaid jobs', subtitle,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'jobNumber', label: 'Job no.' },
          { key: 'registration', label: 'Plate', type: 'plate' },
          { key: 'driver', label: 'Driver' },
          { key: 'phone', label: 'Phone' },
          { key: 'service', label: 'Service' },
          { key: 'status', label: 'Status' },
          { key: 'total', label: 'Owed', type: 'money' }
        ],
        rows: out,
        totals: { date: 'Total', jobNumber: `${out.length} jobs`, total: round(out.reduce((s, r) => s + r.total, 0)) }
      };
    }

    case 'vehicles': {
      const [vehicles, customers] = await Promise.all([Vehicle.all(), Customer.all()]);
      const vehById = new Map(vehicles.map((v) => [v.id, v]));
      const custById = new Map(customers.map((c) => [c.id, c]));
      const map = new Map();
      for (const job of billable) {
        const row = map.get(job.registration) || {
          registration: job.registration,
          category: categoryName(job.categoryId),
          owner: custById.get(job.customerId)?.name || vehById.get(job.vehicleId)?.make || '—',
          visits: 0, spend: 0, lastVisit: ''
        };
        row.visits += 1;
        row.spend = round(row.spend + Number(job.total || 0));
        const d = dayKey(job.arrivedAt);
        if (d > row.lastVisit) row.lastVisit = d;
        map.set(job.registration, row);
      }
      const out = [...map.values()].sort((a, b) => b.spend - a.spend);
      return {
        key, title: 'Vehicle history', subtitle,
        columns: [
          { key: 'registration', label: 'Plate', type: 'plate' },
          { key: 'category', label: 'Size' },
          { key: 'owner', label: 'Owner / driver' },
          { key: 'visits', label: 'Visits', type: 'number' },
          { key: 'spend', label: 'Total spend', type: 'money' },
          { key: 'lastVisit', label: 'Last visit' }
        ],
        rows: out,
        totals: {
          registration: 'Total',
          visits: out.reduce((s, r) => s + r.visits, 0),
          spend: round(out.reduce((s, r) => s + r.spend, 0))
        }
      };
    }

    default:
      throw Object.assign(new Error(`Unknown report "${key}"`), { status: 404 });
  }
}

const escapeCell = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function toCsv(report) {
  const head = report.columns.map((c) => escapeCell(c.label)).join(',');
  const body = report.rows.map((row) => report.columns.map((c) => escapeCell(row[c.key])).join(','));
  const foot = report.totals
    ? [report.columns.map((c) => escapeCell(report.totals[c.key] ?? '')).join(',')]
    : [];
  return [`${report.title} — ${report.subtitle}`, '', head, ...body, ...foot].join('\n');
}

export default { REPORTS, build, toCsv };
