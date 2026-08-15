import { buildDashboard } from '../services/metrics.js';
import { REPORTS, build, toCsv } from '../services/reports.js';

export async function dashboard(req, res) {
  const { from, to, branchId } = req.query;
  res.json(await buildDashboard({ from, to, branchId: branchId || null }));
}

export async function catalogue(req, res) {
  res.json(REPORTS);
}

export async function report(req, res) {
  const { key } = req.params;
  const filters = {
    from: req.query.from,
    to: req.query.to,
    branchId: req.query.branchId,
    washerId: req.query.washerId,
    serviceId: req.query.serviceId,
    categoryId: req.query.categoryId,
    status: req.query.status
  };
  const result = await build(key, filters);

  if (req.query.format === 'csv') {
    const filename = `${key}-${result.subtitle.replace(/\s+/g, '')}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(toCsv(result));
  }
  return res.json(result);
}

export default { dashboard, catalogue, report };
