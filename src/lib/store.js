/**
 * store.js — the persistence layer.
 *
 * A tiny document store backed by one JSON file per collection. It exists behind
 * the models so that swapping to PostgreSQL later means rewriting this file and
 * nothing else: models only ever call read()/write() and never touch fs.
 *
 * Two habits keep it honest:
 *   1. Every read and write is deep-cloned, so callers can never hold a live
 *      reference into the cache and mutate it by accident.
 *   2. Writes go through a per-file promise chain and land via temp-file rename,
 *      so a crash mid-write cannot leave a half-written file on disk.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import config from '../config.js';

const cache = new Map();       // collection -> array (canonical in-memory copy)
const writeChains = new Map(); // collection -> Promise (serialises writes)
const loading = new Map();     // collection -> Promise (dedupes cold loads)

let flushCounter = 0;

const clone = (value) => structuredClone(value);
const fileFor = (collection) => path.join(config.dataDir, `${collection}.json`);

export async function ensureDataDir() {
  await fs.mkdir(config.dataDir, { recursive: true });
}

/**
 * Load a collection from disk into the cache. Missing file => empty collection.
 *
 * Single-flight: without this, two requests arriving together for a collection
 * that is not yet cached would both read the file, both create it, and the
 * slower one would overwrite the faster one's cache with an empty array.
 */
export async function load(collection) {
  if (cache.has(collection)) return;
  if (loading.has(collection)) return loading.get(collection);

  const job = (async () => {
    await ensureDataDir();
    try {
      const raw = await fs.readFile(fileFor(collection), 'utf8');
      const parsed = JSON.parse(raw);
      cache.set(collection, Array.isArray(parsed) ? parsed : []);
    } catch (err) {
      if (err.code !== 'ENOENT') {
        throw new Error(`Could not read ${collection}.json: ${err.message}`);
      }
      cache.set(collection, []);
      await flush(collection);
    }
  })().finally(() => loading.delete(collection));

  loading.set(collection, job);
  return job;
}

/** Every row in a collection, deep-cloned. */
export async function read(collection) {
  await load(collection);
  return clone(cache.get(collection));
}

/** Replace a whole collection and persist it. */
export async function write(collection, rows) {
  await load(collection);
  cache.set(collection, clone(rows));
  await flush(collection);
  return clone(rows);
}

/**
 * Read-modify-write under a lock. Anything touching a collection concurrently
 * must go through here or updates will be lost.
 */
export async function mutate(collection, mutator) {
  await load(collection);
  const previous = writeChains.get(collection) || Promise.resolve();
  const next = previous.then(async () => {
    const working = clone(cache.get(collection));
    const result = await mutator(working);
    cache.set(collection, clone(working));
    await flush(collection);
    return clone(result);
  });
  // Keep the chain alive even when a mutator throws.
  writeChains.set(collection, next.then(() => undefined, () => undefined));
  return next;
}

async function flush(collection) {
  await ensureDataDir();
  const target = fileFor(collection);
  // Unique per write: two flushes overlapping on one file would otherwise share
  // a temp path, and the second rename would fail on a file already moved.
  flushCounter += 1;
  const temp = `${target}.${process.pid}.${flushCounter}.tmp`;
  const body = JSON.stringify(cache.get(collection), null, 2);
  await fs.writeFile(temp, body, 'utf8');
  await fs.rename(temp, target);
}

/** Test/seed helper — drops the in-memory cache so files are re-read. */
export function resetCache() {
  cache.clear();
  loading.clear();
  writeChains.clear();
}

export default { read, write, mutate, load, ensureDataDir, resetCache };
