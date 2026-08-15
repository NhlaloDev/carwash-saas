import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  root: path.resolve(here, '..'),
  dataDir: process.env.DATA_DIR || path.resolve(here, '..', 'data'),
  publicDir: path.resolve(here, '..', 'public'),
  port: Number(process.env.PORT || 4000),
  // Override in production:  JWT_SECRET=... node server.js
  jwtSecret: process.env.JWT_SECRET || 'sparkbay-dev-secret-change-me',
  tokenTtlHours: Number(process.env.TOKEN_TTL_HOURS || 12),
  currency: process.env.CURRENCY || 'R',
  locale: process.env.LOCALE || 'en-ZA',
  timezone: process.env.TZ_NAME || 'Africa/Johannesburg'
};

export default config;
