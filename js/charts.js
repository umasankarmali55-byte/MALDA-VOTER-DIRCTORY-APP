// Pure-SVG Responsive Chart Renderers (Zero External Libraries, 100% Offline)

import { escapeHtml } from './utils.js';

/**
 * Render an SVG Donut Chart with legend.
 * @param {Array<{label: string, value: number, color: string}>} items
 * @param {string} centerLabel
 */
export function renderDonutChart(items, centerLabel = 'Total') {
  const total = items.reduce((a, b) => a + b.value, 0);
  if (!total) {
    return '<div class="text-muted text-sm">No data available</div>';
  }
  const size = 190;
  const cx = size / 2;
  const cy = size / 2;
  const r = 68;
  const stroke = 26;
  const circ = 2 * Math.PI * r;

  let offset = 0;
  const arcs = items
    .filter((i) => i.value > 0)
    .map((item) => {
      const frac = item.value / total;
      const dash = frac * circ;
      const svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${item.color}" stroke-width="${stroke}"
        stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})"><title>${escapeHtml(item.label)}: ${item.value} (${(frac * 100).toFixed(1)}%)</title></circle>`;
      offset += dash;
      return svg;
    })
    .join('');

  const legend = items
    .map((item) => {
      const pct = total ? ((item.value / total) * 100).toFixed(1) : '0.0';
      return `<span class="legend-item"><span class="legend-swatch" style="background:${item.color}"></span>${escapeHtml(item.label)}: <strong>${item.value}</strong> (${pct}%)</span>`;
    })
    .join('');

  return `
    <div style="width:100%;display:flex;flex-direction:column;align-items:center;">
      <svg viewBox="0 0 ${size} ${size}" style="width:186px;height:186px;max-width:100%;">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--bg)" stroke-width="${stroke}"/>
        ${arcs}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="22" font-weight="800" fill="var(--text)">${total}</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-muted)">${escapeHtml(centerLabel)}</text>
      </svg>
      <div class="chart-legend">${legend}</div>
    </div>
  `;
}

/**
 * Render an SVG Vertical Bar Chart.
 * @param {Array<{label: string, value: number, color?: string}>} items
 */
export function renderBarChart(items, defaultColor = '#2563eb') {
  if (!items.length) return '<div class="text-muted text-sm">No data available</div>';
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  const w = 420;
  const h = 210;
  const padL = 38;
  const padR = 14;
  const padT = 24;
  const padB = 34;
  const chartW = w - padL - padR;
  const chartH = h - padT - padB;
  const step = chartW / items.length;
  const barW = Math.min(44, step * 0.58);

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = padT + chartH * (1 - f);
      const val = Math.round(maxVal * f);
      return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="${f === 0 ? '' : '3 3'}"/>
        <text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">${val}</text>`;
    })
    .join('');

  const bars = items
    .map((item, i) => {
      const bh = (item.value / maxVal) * chartH;
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + chartH - bh;
      const color = item.color || defaultColor;
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="5" fill="${color}">
          <title>${escapeHtml(item.label)}: ${item.value}</title>
        </rect>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--text)">${item.value}</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--text-muted)">${escapeHtml(item.label)}</text>
      `;
    })
    .join('');

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-height:220px;">${grid}${bars}</svg>`;
}

/**
 * Render Horizontal Progress Bars (great for Ward breakdown & Family size distribution).
 */
export function renderHorizontalBars(items, defaultColor = '#1d4ed8') {
  if (!items.length) return '<div class="text-muted text-sm">No data available</div>';
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  return `
    <div style="width:100%;display:flex;flex-direction:column;gap:11px;">
      ${items.map((it) => {
        const pct = Math.max(2, Math.round((it.value / maxVal) * 100));
        return `
          <div>
            <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px;">
              <span style="font-weight:600;">${escapeHtml(it.label)}</span>
              <span style="color:var(--text-muted);font-weight:600;">${escapeHtml(it.rightText ?? String(it.value))}</span>
            </div>
            <div style="height:10px;background:var(--bg);border-radius:999px;overflow:hidden;">
              <div style="height:100%;width:${pct}%;background:${it.color || defaultColor};border-radius:999px;transition:width 240ms ease;"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
