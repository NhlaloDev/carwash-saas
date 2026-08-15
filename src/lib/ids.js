import crypto from 'node:crypto';
import { mutate } from './store.js';

/** Opaque record id, e.g. job_9f2c1a4b7d. */
export function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

/**
 * Human-facing sequential number, e.g. CW-2026-000417.
 * Counters live in their own collection so a crash never reissues a number.
 */
export async function nextSequence(key, prefix) {
  const year = new Date().getFullYear();
  const scoped = `${key}:${year}`;
  const value = await mutate('counters', (rows) => {
    const row = rows.find((r) => r.key === scoped);
    if (row) {
      row.value += 1;
      return row.value;
    }
    rows.push({ key: scoped, value: 1 });
    return 1;
  });
  return `${prefix}-${year}-${String(value).padStart(6, '0')}`;
}

export default { newId, nextSequence };
