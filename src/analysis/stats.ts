import type { District } from './parse';

export type Mode = 'pooled' | 'within';
const EPS = 1e-9;

export const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
export const mean = (v: number[]) => sum(v) / v.length;
export function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function describe(v: number[]) {
  if (!v.length) return null;
  const m = mean(v);
  return {
    count: v.length,
    mean: m,
    median: median(v),
    sd: v.length > 1 ? Math.sqrt(sum(v.map((a) => (a - m) ** 2)) / (v.length - 1)) : null,
    min: Math.min(...v),
    max: Math.max(...v),
  };
}

export interface FitPoint {
  row: District;
  px: number; // plotted coordinates (raw, or state-centred)
  py: number;
  fitted: number;
  residual: number;
}

export interface Fit {
  mode: Mode;
  n: number;
  clusters: number;
  meanX: number;
  meanY: number;
  sxx: number;
  sxy: number;
  syy: number;
  slope: number;
  intercept: number;
  r: number | null;
  r2: number | null;
  rmse: number;
  points: FitPoint[];
}

export type FitResult = { ok: true; fit: Fit } | { ok: false; reason: string };

export function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    const g = m.get(k);
    if (g) g.push(it);
    else m.set(k, [it]);
  }
  return m;
}

export function coordinates(rows: District[], mode: Mode) {
  if (mode === 'pooled') return rows.map((row) => ({ row, px: row.x, py: row.y }));
  const means = new Map(
    [...groupBy(rows, (r) => r.state)].map(([s, g]) => [s, { x: mean(g.map((r) => r.x)), y: mean(g.map((r) => r.y)) }]),
  );
  return rows.map((row) => ({ row, px: row.x - means.get(row.state)!.x, py: row.y - means.get(row.state)!.y }));
}

export function fitModel(rows: District[], mode: Mode): FitResult {
  if (rows.length < 2) return { ok: false, reason: 'A line needs at least two districts.' };
  const pts = coordinates(rows, mode);
  // Centred data have mean zero by construction; use exactly zero.
  const meanX = mode === 'pooled' ? mean(pts.map((p) => p.px)) : 0;
  const meanY = mode === 'pooled' ? mean(pts.map((p) => p.py)) : 0;
  const sxx = sum(pts.map((p) => (p.px - meanX) ** 2));
  const sxy = sum(pts.map((p) => (p.px - meanX) * (p.py - meanY)));
  const syy = sum(pts.map((p) => (p.py - meanY) ** 2));
  if (sxx < EPS)
    return {
      ok: false,
      reason:
        mode === 'pooled'
          ? 'Schooling is the same in every selected district, so no slope can be estimated.'
          : 'Schooling does not vary within any selected state, so no within-state slope can be estimated.',
    };
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const points: FitPoint[] = pts.map((p) => {
    const fitted = intercept + slope * p.px;
    return { ...p, fitted, residual: p.py - fitted };
  });
  const sse = sum(points.map((p) => p.residual ** 2));
  const hasY = syy >= EPS;
  return {
    ok: true,
    fit: {
      mode,
      n: rows.length,
      clusters: new Set(rows.map((r) => r.state)).size,
      meanX,
      meanY,
      sxx,
      sxy,
      syy,
      slope,
      intercept,
      r: hasY ? sxy / Math.sqrt(sxx * syy) : null,
      r2: hasY ? 1 - sse / syy : null,
      rmse: Math.sqrt(sse / rows.length),
      points,
    },
  };
}

/* ---------- Student t quantile (regularised incomplete beta + bisection) ---------- */
function lnGamma(z: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953];
  let y = z;
  const t = z + 5.5 - (z + 0.5) * Math.log(z + 5.5);
  let s = 1.000000000190015;
  for (const k of c) s += k / ++y;
  return -t + Math.log((2.5066282746310005 * s) / z);
}
function betaCf(a: number, b: number, x: number): number {
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const terms = [
      (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)),
      (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)),
    ];
    let del = 1;
    for (const t of terms) {
      d = 1 + t * d;
      if (Math.abs(d) < tiny) d = tiny;
      c = 1 + t / c;
      if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d;
      del = d * c;
      h *= del;
    }
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return h;
}
function incompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (front * betaCf(a, b, x)) / a : 1 - (front * betaCf(b, a, 1 - x)) / b;
}
/** Two-sided critical value, e.g. tCritical(20) = 2.086 for 95%. */
export function tCritical(df: number, alpha = 0.05): number {
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const p = incompleteBeta(df / 2, 0.5, df / (df + mid * mid)); // two-sided tail
    if (p > alpha) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export type Interval =
  | { ok: true; se: number; low: number; high: number; t: number; g: number; k: number }
  | { ok: false; reason: string };

/** State-clustered SE and 95% interval for the slope (per 1 point of schooling). */
export function clusterInterval(fit: Fit): Interval {
  const g = fit.clusters;
  const n = fit.n;
  const k = fit.mode === 'pooled' ? 2 : g + 1;
  if (g < 2)
    return {
      ok: false,
      reason: 'No interval: state-clustered uncertainty needs at least two states/UTs, and this selection has one.',
    };
  if (n <= k) return { ok: false, reason: 'No interval: too few districts for the number of fitted parameters.' };
  const scores = [...groupBy(fit.points, (p) => p.row.state).values()].map((grp) =>
    sum(grp.map((p) => (p.px - fit.meanX) * p.residual)),
  );
  const correction = (g / (g - 1)) * ((n - 1) / (n - k));
  const se = Math.sqrt(correction * sum(scores.map((s) => s * s))) / fit.sxx;
  const t = tCritical(g - 1);
  return { ok: true, se, t, g, k, low: fit.slope - t * se, high: fit.slope + t * se };
}

export function attributes(rows: District[], xCut: number, yCut: number) {
  let a = 0, b = 0, c = 0, d = 0;
  for (const r of rows) {
    const hx = r.x >= xCut; // "high" includes equality
    const hy = r.y >= yCut;
    if (hx && hy) a++;
    else if (hx) b++;
    else if (hy) c++;
    else d++;
  }
  const denom = a * d + b * c;
  return {
    a, b, c, d,
    q: denom === 0 ? null : (a * d - b * c) / denom,
    shareHighRow: a + b ? (100 * a) / (a + b) : null,
    shareLowRow: c + d ? (100 * c) / (c + d) : null,
  };
}

/** Signed gaps, always first minus second. */
export function pairGaps(first: District, second: District, pooledSlope: number) {
  return {
    schooling: first.x - second.x,
    observed: first.y - second.y,
    model: pooledSlope * (first.x - second.x),
  };
}

export function parseSigned(input: string): number | null {
  const t = input.trim().replace(/−/g, '-');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  const v = Number(t);
  return Math.abs(v) <= 100 ? v : null;
}

export function exportCsv(fit: Fit): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const within = fit.mode === 'within';
  const head = [
    'State / UT', 'District', 'Comparison', 'Schooling 10+ years (%)', 'Married before 18 (%)',
    ...(within ? ['Schooling minus state mean (pp)', 'Marriage minus state mean (pp)'] : []),
    'Predicted married before 18 (%)', 'Residual (pp)', 'Source file',
  ];
  const lines = fit.points.map((p) => [
    p.row.state, p.row.district, within ? 'within-state' : 'pooled', p.row.x, p.row.y,
    ...(within ? [p.px, p.py] : []),
    // In within-state mode the prediction is shown back on the original scale.
    p.row.y - p.residual, p.residual, p.row.source,
  ]);
  return [head, ...lines].map((l) => l.map(esc).join(',')).join('\r\n') + '\r\n';
}

/** Linear-interpolation quantile (the spreadsheet QUARTILE convention). */
export function quantile(v: number[], p: number): number {
  const s = [...v].sort((a, b) => a - b);
  const h = (s.length - 1) * p;
  const lo = Math.floor(h);
  return s[lo] + (h - lo) * ((s[lo + 1] ?? s[lo]) - s[lo]);
}

/** Counts in equal-width bins [from, from + width), covering all values. */
export function histogram(v: number[], width: number) {
  const first = Math.floor(Math.min(...v) / width);
  const bins = Array.from({ length: Math.floor(Math.max(...v) / width) - first + 1 }, (_, i) => ({
    from: (first + i) * width,
    to: (first + i + 1) * width,
    count: 0,
  }));
  for (const a of v) bins[Math.floor(a / width) - first].count++;
  return bins;
}

/** Pooled ten-point contrast after omitting each state/UT in turn. */
export function leaveOneStateOut(rows: District[]) {
  return [...new Set(rows.map((r) => r.state))]
    .flatMap((state) => {
      const f = fitModel(rows.filter((r) => r.state !== state), 'pooled');
      return f.ok ? [{ state, value: 10 * f.fit.slope }] : [];
    })
    .sort((a, b) => a.value - b.value);
}
