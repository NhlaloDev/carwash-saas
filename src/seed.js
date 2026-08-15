/**
 * seed.js — first-run setup.
 *
 * Runs automatically on boot and does nothing once staff accounts exist, so it
 * is safe to leave in place. `npm run reset` wipes the data folder and rebuilds
 * it, including two weeks of demo jobs so the dashboard has something to draw.
 */
import fs from 'node:fs/promises';
import config from './config.js';
import { resetCache } from './lib/store.js';
import { User, Branch, VehicleCategory, ServiceType, Price, Vehicle, Customer, Job } from './models/index.js';
import { nextSequence } from './lib/ids.js';

const ACCOUNTS = [
  { name: 'Thandiwe Moyo', username: 'admin', password: 'admin123', role: 'admin', phone: '082 000 0001', commissionRate: 0 },
  { name: 'Sipho Dlamini', username: 'supervisor', password: 'super123', role: 'supervisor', phone: '082 000 0002', commissionRate: 0 },
  { name: 'Blessing Ncube', username: 'blessing', password: 'wash123', role: 'washer', phone: '082 000 0003', commissionRate: 0.3 },
  { name: 'Kagiso Mahlangu', username: 'kagiso', password: 'wash123', role: 'washer', phone: '082 000 0004', commissionRate: 0.3 },
  { name: 'Farai Chikore', username: 'farai', password: 'wash123', role: 'washer', phone: '082 000 0005', commissionRate: 0.28 },
  { name: 'Lerato Khumalo', username: 'lerato', password: 'wash123', role: 'washer', phone: '082 000 0006', commissionRate: 0.32 }
];

const CATEGORIES = [
  { name: 'Small car', examples: 'Polo, Corolla, i10, Swift', description: 'Hatchbacks and sedans', sortOrder: 1 },
  { name: 'SUV / bakkie', examples: 'Fortuner, Hilux, X-Trail, Ranger', description: 'SUVs, double cabs and 4x4s', sortOrder: 2 },
  { name: 'Bus / taxi', examples: 'Quantum, Sprinter, Iveco', description: 'Minibuses, panel vans and light trucks', sortOrder: 3 }
];

const SERVICES = [
  {
    name: 'Wash & go',
    description: 'Quick outside wash while the driver waits.',
    includes: ['Exterior hand wash', 'Wheels and rims', 'Windows outside', 'Hand dry'],
    sortOrder: 1
  },
  {
    name: 'Full house',
    description: 'The complete inside-and-out treatment.',
    includes: ['Everything in Wash & go', 'Interior vacuum', 'Dashboard and door panels', 'Windows inside', 'Boot cleaned', 'Tyre shine'],
    sortOrder: 2
  }
];

// price + estimated minutes, indexed [service][category]
const MATRIX = [
  [{ price: 70, mins: 20 }, { price: 100, mins: 30 }, { price: 160, mins: 40 }],
  [{ price: 150, mins: 45 }, { price: 220, mins: 60 }, { price: 380, mins: 90 }]
];

const DEMO_PLATES = [
  ['KZ 44 TP GP', 'Volkswagen', 'Polo Vivo', 'White', 0],
  ['JH 09 XT GP', 'Toyota', 'Corolla Quest', 'Silver', 0],
  ['FT 82 LR GP', 'Hyundai', 'i20', 'Blue', 0],
  ['DR 51 KM GP', 'Suzuki', 'Swift', 'Red', 0],
  ['BN 73 QC GP', 'Toyota', 'Fortuner', 'Grey', 1],
  ['MP 18 VD GP', 'Ford', 'Ranger', 'Black', 1],
  ['CW 66 ZL GP', 'Nissan', 'X-Trail', 'White', 1],
  ['TS 29 HB GP', 'Isuzu', 'D-Max', 'Silver', 1],
  ['LK 05 NW GP', 'Toyota', 'Quantum', 'White', 2],
  ['GV 91 RS GP', 'Mercedes-Benz', 'Sprinter', 'White', 2]
];

const DRIVERS = [
  ['Nomsa Sithole', '083 412 7788'], ['Peter van Wyk', '072 998 1200'],
  ['Ahmed Patel', '084 220 3311'], ['Refilwe Mokoena', '081 774 5566'],
  ['Grace Mutasa', '073 651 0099'], ['Johan Botha', '082 335 7712'],
  ['Zanele Nkosi', '076 118 4432'], ['Tinashe Gumbo', '079 502 6688']
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (min, max) => min + Math.random() * (max - min);

export async function seed({ withDemoJobs = true } = {}) {
  const existing = await User.all();
  if (existing.length) return { created: false, accounts: [] };

  const branch = await Branch.create({
    name: 'Main branch', address: 'Cnr Main & Oak, Johannesburg', phone: '011 000 0000', archivedAt: null
  });

  const categories = [];
  for (const c of CATEGORIES) categories.push(await VehicleCategory.create({ ...c, archivedAt: null }));

  const services = [];
  for (const s of SERVICES) services.push(await ServiceType.create({ ...s, archivedAt: null }));

  for (let si = 0; si < services.length; si += 1) {
    for (let ci = 0; ci < categories.length; ci += 1) {
      const cell = MATRIX[si][ci];
      await Price.setCell(services[si].id, categories[ci].id, cell.price, cell.mins);
    }
  }

  const users = [];
  for (const account of ACCOUNTS) {
    users.push(await User.createUser({ ...account, branchId: branch.id }));
  }
  const washers = users.filter((u) => u.role === 'washer');
  const desk = users.find((u) => u.role === 'supervisor');

  if (withDemoJobs) {
    await buildDemoJobs({ branch, categories, services, washers, desk });
  }

  return {
    created: true,
    accounts: ACCOUNTS.map(({ username, password, role }) => ({ username, password, role }))
  };
}

async function buildDemoJobs({ branch, categories, services, washers, desk }) {
  const vehicles = [];
  for (const [plate, make, model, colour, catIndex] of DEMO_PLATES) {
    const driver = pick(DRIVERS);
    const customer = await Customer.upsert({ name: driver[0], phone: driver[1] });
    const { vehicle } = await Vehicle.upsert({
      registration: plate, categoryId: categories[catIndex].id, make, model, colour, customerId: customer.id
    });
    vehicles.push({ vehicle, customer, catIndex });
  }

  const now = new Date();
  for (let daysAgo = 13; daysAgo >= 0; daysAgo -= 1) {
    const count = daysAgo === 0 ? 6 : Math.round(between(7, 16));
    for (let i = 0; i < count; i += 1) {
      const target = vehicles[Math.floor(Math.random() * vehicles.length)];
      const serviceIndex = Math.random() < 0.55 ? 0 : 1;
      const cell = MATRIX[serviceIndex][target.catIndex];
      const driver = pick(DRIVERS);

      const arrived = new Date(now);
      arrived.setDate(arrived.getDate() - daysAgo);
      arrived.setHours(Math.floor(between(7, 17)), Math.floor(between(0, 59)), 0, 0);

      const waitMins = between(2, 18);
      const started = new Date(arrived.getTime() + waitMins * 60000);
      const workMins = cell.mins * between(0.8, 1.4);
      const finished = new Date(started.getTime() + workMins * 60000);
      const closed = new Date(finished.getTime() + between(2, 12) * 60000);

      const crew = Math.random() < 0.25
        ? [pick(washers).id, pick(washers).id]
        : [pick(washers).id];
      const washerIds = Array.from(new Set(crew));

      // Today's jobs are spread across the live board; older days are closed off.
      let status = 'closed';
      let paid = true;
      if (daysAgo === 0) {
        status = pick(['queued', 'assigned', 'washing', 'done', 'closed', 'closed']);
        paid = status === 'closed';
      } else if (Math.random() < 0.06) {
        status = 'done';
        paid = false;
      }

      const method = pick(['cash', 'cash', 'card', 'transfer']);
      const jobNumber = await nextSequence('job', 'CW');

      await Job.create({
        jobNumber,
        branchId: branch.id,
        vehicleId: target.vehicle.id,
        registration: target.vehicle.registration,
        categoryId: categories[target.catIndex].id,
        customerId: target.customer.id,
        driverName: driver[0],
        driverPhone: driver[1],
        serviceId: services[serviceIndex].id,
        unitPrice: cell.price,
        discount: 0,
        total: cell.price,
        estimatedMinutes: cell.mins,
        washerIds: ['queued'].includes(status) ? [] : washerIds,
        status,
        notes: '',
        arrivedAt: arrived.toISOString(),
        startedAt: ['washing', 'done', 'closed'].includes(status) ? started.toISOString() : null,
        finishedAt: ['done', 'closed'].includes(status) ? finished.toISOString() : null,
        closedAt: status === 'closed' ? closed.toISOString() : null,
        cancelledAt: null,
        cancelReason: '',
        paid,
        paymentMethod: paid ? method : null,
        paidAt: paid ? closed.toISOString() : null,
        amountPaid: paid ? cell.price : 0,
        createdBy: desk.id,
        timeline: [{ at: arrived.toISOString(), status: 'queued', by: desk.id, note: 'Job captured at the desk' }]
      });
    }
  }
}

/* Run directly:  node src/seed.js [--force] */
const invokedDirectly = process.argv[1] && process.argv[1].endsWith('seed.js');
if (invokedDirectly) {
  const force = process.argv.includes('--force');
  if (force) {
    await fs.rm(config.dataDir, { recursive: true, force: true });
    resetCache();
    console.log('Cleared', config.dataDir);
  }
  const result = await seed();
  if (!result.created) {
    console.log('Data already exists — nothing seeded. Use `npm run reset` to start over.');
  } else {
    console.log('Seeded. Sign in with:');
    for (const a of result.accounts) console.log(`  ${a.role.padEnd(11)} ${a.username} / ${a.password}`);
  }
}

export default seed;
