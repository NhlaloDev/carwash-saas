/**
 * dates.js — every "today" in this system means today at the car wash, not
 * today at UTC. All bucketing goes through here so the dashboard, My Work and
 * the reports can never disagree about where a day starts.
 */
import config from '../config.js';

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.timezone,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hour12: false
});

function parts(input) {
  const date = input instanceof Date ? input : new Date(input);
  const out = {};
  for (const p of partsFormatter.formatToParts(date)) out[p.type] = p.value;
  return out;
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(input = new Date()) {
  const p = parts(input);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Local hour of day, 0-23. */
export function hourOf(input) {
  return Number(parts(input).hour);
}

export function today() {
  return dayKey(new Date());
}

export function addDays(dayString, delta) {
  const date = new Date(`${dayString}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Inclusive list of day keys between two YYYY-MM-DD strings. */
export function daysBetween(from, to) {
  const out = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard < 800) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return out;
}

/** True when an ISO timestamp falls inside an inclusive day range. */
export function withinRange(iso, from, to) {
  if (!iso) return false;
  const key = dayKey(iso);
  if (from && key < from) return false;
  if (to && key > to) return false;
  return true;
}

export function minutesBetween(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const diff = new Date(endIso) - new Date(startIso);
  return diff >= 0 ? Math.round(diff / 60000) : null;
}

export default { dayKey, hourOf, today, addDays, daysBetween, withinRange, minutesBetween };
