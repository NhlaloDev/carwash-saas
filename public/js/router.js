/**
 * router.js — hash routing. Hashes keep the app working from `file://`, behind
 * a sub-path, or on a shop laptop with no server rewrite rules configured.
 */
const routes = [];
let currentTeardown = null;
let notFoundHandler = null;

/** define('/job/:id', handler) */
export function define(pattern, handler, { teardown } = {}) {
  const keys = [];
  const regex = new RegExp(`^${pattern
    .replace(/\/$/, '')
    .replace(/:([\w]+)/g, (_, key) => { keys.push(key); return '([^/]+)'; })}/?$`);
  routes.push({ regex, keys, handler, teardown });
}

export function setNotFound(handler) { notFoundHandler = handler; }

export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) resolve();
  else location.hash = next;
}

export function currentPath() {
  return (location.hash || '#/').slice(1) || '/';
}

export async function resolve() {
  const path = currentPath();

  if (currentTeardown) { currentTeardown(); currentTeardown = null; }

  for (const route of routes) {
    const match = path.match(route.regex);
    if (!match) continue;
    const params = Object.fromEntries(route.keys.map((key, i) => [key, decodeURIComponent(match[i + 1])]));
    currentTeardown = route.teardown || null;
    await route.handler(params, path);
    return;
  }
  if (notFoundHandler) await notFoundHandler(path);
}

export function start() {
  window.addEventListener('hashchange', () => resolve());
  return resolve();
}

export default { define, go, start, resolve, currentPath, setNotFound };
