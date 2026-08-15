/**
 * charts.js — small SVG chart set.
 *
 * Written by hand rather than pulled from a CDN: the wash needs to work when
 * the line is down, and hand-drawn SVG scales to a 360px phone without the
 * layout thrash a canvas library brings.
 */
import { escapeHtml, money, number } from './ui.js';

export const PALETTE = ['#1682d4', '#0b3d6b', '#ffc400', '#0f9c76', '#cf3f3a', '#7c4dff', '#e07b39'];

const niceMax = (value) => {
  if (value <= 0) return 10;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const scaled = value / magnitude;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return step * magnitude;
};

/**
 * Charts scale uniformly, so labels never squash. Instead of stretching one
 * fixed viewBox, the drawing area itself narrows on a phone — a 380-unit box
 * rendered at ~340px keeps 11px text legible, which a 720-unit box would not.
 */
const canvasWidth = () => (window.innerWidth < 700 ? 380 : 720);

const svgOpen = (w, h) =>
  `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" style="width:100%;height:auto">`;

/**
 * Daily revenue as columns with a jobs-count line over the top. One chart
 * answers both "how much did we take" and "how busy were we".
 */
export function trendChart(points, { height = 220 } = {}) {
  if (!points.length) return '<p class="empty">Nothing to chart yet.</p>';

  const W = canvasWidth();
  const H = height;
  const pad = { top: 16, right: 34, bottom: 30, left: 46 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;

  const maxRevenue = niceMax(Math.max(...points.map((p) => p.revenue), 1));
  const maxJobs = niceMax(Math.max(...points.map((p) => p.jobs), 1));
  const slot = innerW / points.length;
  const barW = Math.max(4, Math.min(30, slot * 0.56));

  const y = (value, max) => pad.top + innerH - (value / max) * innerH;
  const x = (i) => pad.left + slot * i + slot / 2;

  const gridlines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const yy = pad.top + innerH - t * innerH;
    return `<line class="grid-line" x1="${pad.left}" x2="${W - pad.right}" y1="${yy}" y2="${yy}"/>
            <text x="${pad.left - 7}" y="${yy + 4}" text-anchor="end">${Math.round(maxRevenue * t)}</text>`;
  }).join('');

  const bars = points.map((p, i) => `
    <rect class="bar" x="${x(i) - barW / 2}" y="${y(p.revenue, maxRevenue)}"
          width="${barW}" height="${Math.max(0, pad.top + innerH - y(p.revenue, maxRevenue))}"
          rx="3" opacity=".85">
      <title>${escapeHtml(p.date)} — ${money(p.revenue)} from ${p.jobs} jobs</title>
    </rect>`).join('');

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(p.jobs, maxJobs)}`).join(' ');
  const dots = points.map((p, i) =>
    `<circle class="dot" cx="${x(i)}" cy="${y(p.jobs, maxJobs)}" r="3"><title>${p.jobs} jobs</title></circle>`).join('');

  const every = Math.ceil(points.length / 7);
  const labels = points.map((p, i) => (i % every === 0 || i === points.length - 1)
    ? `<text x="${x(i)}" y="${H - 9}" text-anchor="middle">${p.date.slice(5).replace('-', '/')}</text>`
    : '').join('');

  return `${svgOpen(W, H)}
    ${gridlines}
    ${bars}
    <path class="line" style="stroke:#0b3d6b" d="${linePath}"/>
    ${dots}
    <line class="axis-line" x1="${pad.left}" x2="${W - pad.right}" y1="${pad.top + innerH}" y2="${pad.top + innerH}"/>
    ${labels}
  </svg>
  <div class="legend">
    <span class="legend__item"><span class="legend__swatch" style="background:#1682d4"></span>Revenue per day</span>
    <span class="legend__item"><span class="legend__swatch" style="background:#0b3d6b"></span>Jobs per day</span>
  </div>`;
}

/** Arrivals by hour — tells the owner when to put extra washers on. */
export function hourChart(hours, { from = 6, to = 20, height = 150 } = {}) {
  const slice = hours.filter((h) => h.hour >= from && h.hour <= to);
  const max = Math.max(...slice.map((h) => h.jobs), 1);
  const W = canvasWidth();
  const H = height;
  const pad = { top: 12, right: 8, bottom: 26, left: 8 };
  const innerH = H - pad.top - pad.bottom;
  const slot = (W - pad.left - pad.right) / slice.length;
  const barW = Math.max(6, slot * 0.62);
  const busiest = Math.max(...slice.map((h) => h.jobs));

  const bars = slice.map((h, i) => {
    const barH = (h.jobs / max) * innerH;
    const bx = pad.left + slot * i + (slot - barW) / 2;
    return `<rect class="bar ${h.jobs === busiest && busiest > 0 ? '' : 'bar--muted'}"
              x="${bx}" y="${pad.top + innerH - barH}" width="${barW}" height="${Math.max(1, barH)}" rx="3">
              <title>${String(h.hour).padStart(2, '0')}:00 — ${h.jobs} arrivals</title>
            </rect>
            <text x="${bx + barW / 2}" y="${H - 8}" text-anchor="middle">${h.hour}</text>`;
  }).join('');

  return `${svgOpen(W, H)}${bars}
    <line class="axis-line" x1="${pad.left}" x2="${W - pad.right}" y1="${pad.top + innerH}" y2="${pad.top + innerH}"/>
  </svg>`;
}

/** Share of revenue — used for the service mix and the vehicle mix. */
export function donutChart(slices, { valueKey = 'revenue', labelKey = 'label', formatter = money } = {}) {
  const data = slices.filter((s) => Number(s[valueKey]) > 0);
  const total = data.reduce((sum, s) => sum + Number(s[valueKey]), 0);
  if (!total) return '<p class="empty">No revenue in this period.</p>';

  const size = 190;
  const r = 74;
  const stroke = 26;
  const c = size / 2;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  const rings = data.map((slice, i) => {
    const fraction = Number(slice[valueKey]) / total;
    const length = fraction * circumference;
    const segment = `
      <circle cx="${c}" cy="${c}" r="${r}" fill="none"
              stroke="${PALETTE[i % PALETTE.length]}" stroke-width="${stroke}"
              stroke-dasharray="${length} ${circumference - length}"
              stroke-dashoffset="${-offset}"
              transform="rotate(-90 ${c} ${c})">
        <title>${escapeHtml(slice[labelKey])} — ${formatter(slice[valueKey])} (${Math.round(fraction * 100)}%)</title>
      </circle>`;
    offset += length;
    return segment;
  }).join('');

  const legend = data.map((slice, i) => `
    <span class="legend__item">
      <span class="legend__swatch" style="background:${PALETTE[i % PALETTE.length]}"></span>
      ${escapeHtml(slice[labelKey])}
      <span class="legend__value">${formatter(slice[valueKey])}</span>
    </span>`).join('');

  return `
    <div class="row" style="gap:18px;align-items:center;justify-content:center">
      <svg viewBox="0 0 ${size} ${size}" class="chart" style="width:${size}px;height:${size}px;flex:0 0 auto">
        ${rings}
        <text x="${c}" y="${c - 4}" text-anchor="middle" style="font-size:12px">Total</text>
        <text x="${c}" y="${c + 16}" text-anchor="middle"
              style="font-size:19px;font-weight:700;fill:var(--ink)">${formatter(total)}</text>
      </svg>
    </div>
    <div class="legend">${legend}</div>`;
}

/** Ranked horizontal bars — the washer leaderboard. */
export function rankChart(rows, { labelKey = 'label', valueKey = 'jobs', formatter = number, max: forcedMax } = {}) {
  if (!rows.length) return '<p class="empty">Nothing recorded yet.</p>';
  const max = forcedMax || Math.max(...rows.map((r) => Number(r[valueKey])), 1);

  return `<div class="stack" style="gap:11px">${rows.map((row, i) => {
    const value = Number(row[valueKey]);
    const pct = Math.max(2, (value / max) * 100);
    return `
      <div>
        <div class="row" style="justify-content:space-between;gap:8px;margin-bottom:4px">
          <span style="font-size:13.5px;font-weight:600">${escapeHtml(row[labelKey])}</span>
          <span style="font-family:var(--mono);font-size:13.5px;font-weight:700">${formatter(value)}</span>
        </div>
        <div style="height:9px;border-radius:5px;background:var(--surface-3);overflow:hidden">
          <div style="height:100%;width:${pct}%;border-radius:5px;background:${PALETTE[i % PALETTE.length]}"></div>
        </div>
      </div>`;
  }).join('')}</div>`;
}

export default { trendChart, hourChart, donutChart, rankChart, PALETTE };
