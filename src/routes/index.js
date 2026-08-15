/**
 * routes/index.js — the whole API surface in one readable table.
 * Routes decide who may call what; controllers decide what happens.
 */
import { Router } from 'express';
import { authenticate, allow, managers } from '../middleware/auth.js';
import { wrap } from '../middleware/errors.js';

import auth from '../controllers/auth.controller.js';
import jobs from '../controllers/job.controller.js';
import catalog from '../controllers/catalog.controller.js';
import people from '../controllers/people.controller.js';
import insight from '../controllers/insight.controller.js';

const router = Router();

/* ---- open ------------------------------------------------------------- */
router.post('/auth/login', wrap(auth.login));
router.get('/health', (req, res) => res.json({ ok: true, at: new Date().toISOString() }));

/* ---- everything below needs a session --------------------------------- */
router.use(wrap(authenticate));

router.get('/auth/me', wrap(auth.me));
router.post('/auth/password', wrap(auth.changePassword));

/* ---- catalogue -------------------------------------------------------- */
router.get('/catalog', wrap(catalog.index));
router.post('/catalog/services', managers, wrap(catalog.saveService));
router.delete('/catalog/services/:id', allow('admin'), wrap(catalog.archiveService));
router.post('/catalog/categories', managers, wrap(catalog.saveCategory));
router.delete('/catalog/categories/:id', allow('admin'), wrap(catalog.archiveCategory));
router.post('/catalog/prices', managers, wrap(catalog.savePrice));
router.post('/catalog/branches', allow('admin'), wrap(catalog.saveBranch));

/* ---- jobs ------------------------------------------------------------- */
router.get('/jobs/price-check', wrap(jobs.priceCheck));
router.get('/jobs/my-work', wrap(jobs.myWork));
router.get('/jobs', wrap(jobs.list));
router.post('/jobs', managers, wrap(jobs.create));
router.get('/jobs/:id', wrap(jobs.show));
router.patch('/jobs/:id', managers, wrap(jobs.update));
router.post('/jobs/:id/status', wrap(jobs.transition));
router.post('/jobs/:id/assign', managers, wrap(jobs.assign));
router.post('/jobs/:id/pay', managers, wrap(jobs.pay));

/* ---- people ----------------------------------------------------------- */
router.get('/washers', wrap(people.listWashers));
router.get('/users', managers, wrap(people.listUsers));
router.post('/users', allow('admin'), wrap(people.saveUser));
router.delete('/users/:id', allow('admin'), wrap(people.archiveUser));

router.get('/vehicles', managers, wrap(people.searchVehicles));
router.get('/vehicles/plate/:plate', wrap(people.lookupPlate));
router.get('/customers', managers, wrap(people.searchCustomers));
router.get('/audit', allow('admin'), wrap(people.auditTrail));

/* ---- insight ---------------------------------------------------------- */
router.get('/dashboard', managers, wrap(insight.dashboard));
router.get('/reports', managers, wrap(insight.catalogue));
router.get('/reports/:key', managers, wrap(insight.report));

export default router;
