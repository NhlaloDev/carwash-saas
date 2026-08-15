/**
 * server.js — wiring only.
 *
 * MVC map for this project:
 *   Model       src/models/*        record shape + rules for changing it
 *   Controller  src/controllers/*   request in, model calls, response out
 *   View        public/*            the browser client the staff actually use
 *   Routes      src/routes/*        who is allowed to call what
 *   Services    src/services/*      pricing, metrics and reports (domain logic
 *                                   shared by several controllers)
 */
import express from 'express';
import path from 'node:path';
import config from './src/config.js';
import api from './src/routes/index.js';
import { notFound, errorHandler } from './src/middleware/errors.js';
import { ensureDataDir } from './src/lib/store.js';
import { seed } from './src/seed.js';

const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Static client
app.use(express.static(config.publicDir, { extensions: ['html'] }));

// API
app.use('/api', api);
app.use('/api', notFound);

// Client-side routing fallback
app.get('*', (req, res) => res.sendFile(path.join(config.publicDir, 'index.html')));

app.use(errorHandler);

async function start() {
  await ensureDataDir();
  const result = await seed();          // no-op once data exists
  app.listen(config.port, () => {
    console.log('');
    console.log('  SparkBay Car Wash — operations system');
    console.log(`  ▸ http://localhost:${config.port}`);
    console.log(`  ▸ data: ${config.dataDir}`);
    if (result.created) {
      console.log('');
      console.log('  First run. Sign in with:');
      for (const account of result.accounts) {
        console.log(`    ${account.role.padEnd(11)} ${account.username} / ${account.password}`);
      }
      console.log('');
      console.log('  Change these passwords before going live.');
    }
    console.log('');
  });
}

start().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
