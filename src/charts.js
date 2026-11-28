// SVG 차트 (라이브러리 없이 직접 그림)
import { formatId, LEVEL_LABELS, round } from './analyzer.js';

const COLORS = {
  point: '#1d4ed8', expected: '#475569', threshold: '#dc2626', timeout: '#dc2626',
  NORMAL: '#16a34a', CAUTION: '#f59e0b', WARNING: '#dc2626', grid: '#e2e8f0', axis: '#94a3b8',
};

export function niceTicks(min, max, count = 6) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(round(v, 6));
  return ticks;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function xAxis(ticks, sx, y, x0, x1) {
  let s = `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${COLORS.axis}"/>`;
  for (const t of ticks) {
    const x = sx(t);
    s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 4}" stroke="${COLORS.axis}"/>`;
    s += `<text x="${x}" y="${y + 16}" text-anchor="middle">${round(t / 1000, 3)}s</text>`;
  }
  return s;
}

/** 한 메시지 ID의 수신 간격 산점도 */
export function intervalChart(stat, timeouts, range) {
  const W = 900, H = 300, L = 56, R = 16, T = 16, B = 36;
  if (!stat || !stat.intervals.length) {
    return `<svg viewBox="0 0 ${W} 80"><text x="${W / 2}" y="44" text-anchor="middle">수신 간격을 계산하려면 프레임이 2개 이상 필요합니다.</text></svg>`;
  }
  const x0 = range.start, x1 = range.end > range.start ? range.end : range.start + 1;
  const yMax = Math.max(stat.max, stat.threshold) * 1.12;
  const sx = (t) => L + ((t - x0) / (x1 - x0)) * (W - L - R);
  const sy = (v) => T + (1 - v / yMax) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(formatId(stat.id))} 수신 간격 차트">`;
  for (const v of niceTicks(0, yMax, 5)) {
    const y = sy(v);
    s += `<line x1="${L}" y1="${y}" x2="${W - R}" y2="${y}" stroke="${COLORS.grid}"/>`;
    s += `<text x="${L - 6}" y="${y + 4}" text-anchor="end">${v}</text>`;
  }
  s += `<text x="14" y="${T + (H - T - B) / 2}" transform="rotate(-90 14 ${T + (H - T - B) / 2})" text-anchor="middle">간격 (ms)</text>`;
  for (const to of timeouts) {
    const a = sx(to.from), b = sx(to.to);
    s += `<rect x="${a}" y="${T}" width="${Math.max(b - a, 2)}" height="${H - T - B}" fill="${COLORS.timeout}" opacity="0.15"><title>타임아웃 ${round(to.gap, 2)} ms</title></rect>`;
  }
  const ye = sy(stat.expected), yt = sy(stat.threshold);
  s += `<line x1="${L}" y1="${ye}" x2="${W - R}" y2="${ye}" stroke="${COLORS.expected}" stroke-dasharray="6 4"/>`;
  s += `<line x1="${L}" y1="${yt}" x2="${W - R}" y2="${yt}" stroke="${COLORS.threshold}" stroke-dasharray="6 4"/>`;
  for (const iv of stat.intervals) {
    const bad = iv.value > stat.threshold;
    s += `<circle cx="${sx(iv.t).toFixed(1)}" cy="${sy(iv.value).toFixed(1)}" r="${bad ? 4 : 1.8}" fill="${bad ? COLORS.timeout : COLORS.point}"${bad ? `><title>${round(iv.t / 1000, 3)}s: ${round(iv.value, 2)} ms</title></circle>` : '/>'}`;
  }
  s += xAxis(niceTicks(x0, x1, 8), sx, H - B, L, W - R);
  return s + '</svg>';
}

/** 경고 단계 구간 + CAN 타임아웃 표시 */
export function timelineChart(ev, canTimeouts, range) {
  const W = 900, L = 96, R = 16, T = 12;
  const hasCan = canTimeouts && canTimeouts.length;
  const H = hasCan ? 150 : 100;
  const x0 = range.start, x1 = range.end > range.start ? range.end : range.start + 1;
  const sx = (t) => L + ((t - x0) / (x1 - x0)) * (W - L - R);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="경고 단계 타임라인">`;
  const bandY = T, bandH = 40;
  s += `<text x="${L - 8}" y="${bandY + 25}" text-anchor="end">경고 단계</text>`;
  for (const seg of ev.segments) {
    const a = sx(seg.from), b = sx(seg.to);
    s += `<rect x="${a}" y="${bandY}" width="${Math.max(b - a, 1)}" height="${bandH}" fill="${COLORS[seg.level]}"><title>${LEVEL_LABELS[seg.level]} ${round(seg.from / 1000, 3)}s ~ ${round(seg.to / 1000, 3)}s</title></rect>`;
    if (b - a > 40) s += `<text x="${(a + b) / 2}" y="${bandY + 25}" text-anchor="middle" style="fill:#fff;font-weight:600">${LEVEL_LABELS[seg.level]}</text>`;
  }
  let axisY = bandY + bandH + 12;
  if (hasCan) {
    const rowY = bandY + bandH + 14;
    s += `<text x="${L - 8}" y="${rowY + 16}" text-anchor="end">CAN 타임아웃</text>`;
    s += `<line x1="${L}" y1="${rowY + 12}" x2="${W - R}" y2="${rowY + 12}" stroke="${COLORS.grid}"/>`;
    for (const to of canTimeouts) {
      const a = sx(to.from), b = sx(to.to);
      s += `<rect x="${a}" y="${rowY}" width="${Math.max(b - a, 3)}" height="24" fill="${COLORS.timeout}" opacity="0.55"><title>${esc(formatId(to.id))} ${round(to.gap, 2)} ms</title></rect>`;
      s += `<text x="${a}" y="${rowY + 38}" text-anchor="middle">${esc(formatId(to.id))}</text>`;
    }
    axisY = rowY + 50;
  }
  s += xAxis(niceTicks(x0, x1, 8), sx, axisY, L, W - R);
  return s + '</svg>';
}
