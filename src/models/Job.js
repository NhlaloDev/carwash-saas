/**
 * Job.js — one car, one visit, one service.
 *
 * The status machine is the contract between the front desk and the bay:
 *
 *   queued ──assign──▶ assigned ──start──▶ washing ──finish──▶ done ──close──▶ closed
 *      └──────────────────── cancel ────────────────────┘
 *
 * The desk creates and assigns, the washer starts and finishes, the desk takes
 * payment and closes. Nobody can skip a step, so the board always reflects what
 * is physically happening in the bays.
 */
import Model from './Model.js';
import { nextSequence } from '../lib/ids.js';

export const STATUSES = ['queued', 'assigned', 'washing', 'done', 'closed', 'cancelled'];

export const STATUS_LABELS = {
  queued: 'Waiting',
  assigned: 'Assigned',
  washing: 'Washing',
  done: 'Ready for payment',
  closed: 'Closed',
  cancelled: 'Cancelled'
};

export const OPEN_STATUSES = ['queued', 'assigned', 'washing', 'done'];

const TRANSITIONS = {
  queued: ['assigned', 'washing', 'cancelled'],
  assigned: ['washing', 'queued', 'cancelled'],
  washing: ['done', 'assigned', 'cancelled'],
  done: ['closed', 'washing', 'cancelled'],
  closed: [],
  cancelled: []
};

export const PAYMENT_METHODS = ['cash', 'card', 'transfer', 'account'];

export function canTransition(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}

class JobModel extends Model {
  constructor() { super('jobs', 'job'); }

  async open() {
    return this.filter((j) => OPEN_STATUSES.includes(j.status));
  }

  async byNumber(number) {
    return this.findBy((j) => j.jobNumber === String(number).toUpperCase());
  }

  async createJob(attrs) {
    const jobNumber = await nextSequence('job', 'CW');
    return this.create({
      jobNumber,
      branchId: attrs.branchId || null,

      vehicleId: attrs.vehicleId,
      registration: attrs.registration,
      categoryId: attrs.categoryId,

      customerId: attrs.customerId || null,
      driverName: attrs.driverName || '',
      driverPhone: attrs.driverPhone || '',

      serviceId: attrs.serviceId,
      unitPrice: attrs.unitPrice,
      discount: attrs.discount || 0,
      total: attrs.total,
      estimatedMinutes: attrs.estimatedMinutes || 0,

      washerIds: attrs.washerIds || [],
      status: attrs.washerIds?.length ? 'assigned' : 'queued',
      notes: attrs.notes || '',

      arrivedAt: new Date().toISOString(),
      startedAt: null,
      finishedAt: null,
      closedAt: null,
      cancelledAt: null,
      cancelReason: '',

      paid: false,
      paymentMethod: null,
      paidAt: null,
      amountPaid: 0,

      createdBy: attrs.createdBy,
      timeline: [{
        at: new Date().toISOString(),
        status: attrs.washerIds?.length ? 'assigned' : 'queued',
        by: attrs.createdBy,
        note: 'Job captured at the desk'
      }]
    });
  }

  /** Push a status change plus its timestamp and audit line in one write. */
  async transition(id, to, { by, note = '', extra = {} } = {}) {
    const job = await this.find(id);
    if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });
    if (job.status === to) return job;
    if (!canTransition(job.status, to)) {
      throw Object.assign(
        new Error(`A job that is "${STATUS_LABELS[job.status]}" cannot move to "${STATUS_LABELS[to]}"`),
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const stamps = {
      washing: { startedAt: job.startedAt || now },
      done: { finishedAt: now },
      closed: { closedAt: now },
      cancelled: { cancelledAt: now }
    }[to] || {};

    const timeline = [...(job.timeline || []), { at: now, status: to, by, note }];
    return this.update(id, { status: to, ...stamps, ...extra, timeline });
  }

  async assign(id, washerIds, by) {
    const job = await this.find(id);
    if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });
    const ids = Array.from(new Set(washerIds.filter(Boolean)));
    const now = new Date().toISOString();
    const timeline = [...(job.timeline || []), {
      at: now, status: job.status, by,
      note: ids.length ? `Assigned to ${ids.length} washer(s)` : 'Assignment cleared'
    }];

    let status = job.status;
    if (ids.length && job.status === 'queued') status = 'assigned';
    if (!ids.length && job.status === 'assigned') status = 'queued';

    return this.update(id, { washerIds: ids, status, timeline });
  }

  async recordPayment(id, { method, amount, by }) {
    const job = await this.find(id);
    if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });
    const now = new Date().toISOString();
    const timeline = [...(job.timeline || []), {
      at: now, status: job.status, by, note: `Payment received (${method})`
    }];
    return this.update(id, {
      paid: true,
      paymentMethod: method,
      amountPaid: Number(amount),
      paidAt: now,
      timeline
    });
  }
}

export const Job = new JobModel();
export default Job;
