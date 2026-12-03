import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { beforeAll, describe as suite, expect, it } from 'vitest';
import { checkCoverage, parseExtract, X_INDICATOR, Y_INDICATOR, type District } from '../src/analysis/parse';
import {
  attributes, clusterInterval, describe, exportCsv, fitModel, histogram, leaveOneStateOut, median, pairGaps, parseSigned,
  quantile, tCritical, type Fit,
} from '../src/analysis/stats';

const asset = (f: string) => new URL(`../public/assets/${f}`, import.meta.url);
const text = readFileSync(asset('NFHS5_Source_Extract.csv'), 'utf8');
const rows = checkCoverage(parseExtract(text));
const fitOk = (r: District[], m: 'pooled' | 'within'): Fit => {
  const f = fitModel(r, m);
  if (!f.ok) throw new Error(f.reason);
  return f.fit;
};
const byName = (n: string) => rows.find((r) => r.district === n)!;

let book: ExcelJS.Workbook;
const cell = (sheet: string, ref: string): any => {
  const v: any = book.getWorksheet(sheet)!.getCell(ref).value;
  return v && typeof v === 'object' && 'result' in v ? v.result : v && typeof v === 'object' && 'formula' in v ? 0 : v;
};
beforeAll(async () => {
  book = new ExcelJS.Workbook();
  await book.xlsx.load(readFileSync(asset('Schooling_and_Early_Marriage_NFHS5.xlsx')) as any);
});

suite('source data', () => {
  it('yields 682 values, 341 districts, 21 states/UTs', () => {
    expect(rows.length * 2).toBe(682);
    expect(new Set(rows.map((r) => r.key)).size).toBe(341);
    expect(new Set(rows.map((r) => r.state)).size).toBe(21);
  });
  it('matches every district row in the workbook', () => {
    for (let i = 2; i <= 342; i++) {
      const r = rows.find((d) => d.state === cell('Districts', `A${i}`) && d.district === cell('Districts', `B${i}`));
      expect(r, `workbook row ${i}`).toBeDefined();
      expect(r!.x).toBe(cell('Districts', `C${i}`));
      expect(r!.y).toBe(cell('Districts', `D${i}`));
    }
  });
});

suite('workbook benchmarks', () => {
  it('pooled and within-state estimates and intervals', () => {
    const p = fitOk(rows, 'pooled');
    const w = fitOk(rows, 'within');
    const pi = clusterInterval(p);
    const wi = clusterInterval(w);
    if (!pi.ok || !wi.ok) throw new Error('interval');
    const pairs: [number, string][] = [
      [p.slope, 'B4'], [p.intercept, 'B5'], [p.r2!, 'B6'], [10 * p.slope, 'B7'], [p.r!, 'B8'],
      [w.slope, 'B9'], [10 * w.slope, 'B10'], [pi.se, 'B13'], [wi.se, 'B14'], [pi.t, 'B15'],
      [10 * pi.low, 'B16'], [10 * pi.high, 'B17'], [10 * wi.low, 'B18'], [10 * wi.high, 'B19'],
    ];
    for (const [value, ref] of pairs) expect(value, ref).toBeCloseTo(cell('Results', ref), 8);
    expect(p.intercept.toFixed(5)).toBe('49.55237');
    expect(p.slope.toFixed(6)).toBe('-0.645073');
    expect(p.rmse.toFixed(2)).toBe('10.51');
    expect([10 * p.slope, 10 * pi.low, 10 * pi.high].map((v) => v.toFixed(2))).toEqual(['-6.45', '-8.55', '-4.35']);
    expect([10 * w.slope, 10 * wi.low, 10 * wi.high].map((v) => v.toFixed(2))).toEqual(['-5.33', '-7.02', '-3.63']);
  });
  it('descriptives', () => {
    const x = describe(rows.map((r) => r.x))!;
    const y = describe(rows.map((r) => r.y))!;
    expect(x.mean).toBeCloseTo(cell('Results', 'B23'), 10);
    expect([x.median, x.min, x.max, y.median, y.min, y.max]).toEqual([40.3, 13.9, 85.8, 22.5, 0, 57.6]);
    expect(y.mean).toBeCloseTo(cell('Results', 'B27'), 10);
    expect([x.sd!.toFixed(2), y.sd!.toFixed(2)]).toEqual(['14.77', '14.20']);
  });
  it('median attribute table and Yule Q', () => {
    const t = attributes(rows, median(rows.map((r) => r.x)), median(rows.map((r) => r.y)));
    expect([t.a, t.b, t.c, t.d]).toEqual([45, 126, 126, 44]);
    expect(t.q).toBeCloseTo(cell('Attributes', 'B10'), 12);
    expect(t.q!.toFixed(4)).toBe('-0.7782');
  });
  it('t critical values', () => {
    expect(tCritical(20)).toBeCloseTo(2.0859634472658364, 9);
    expect(tCritical(1)).toBeCloseTo(12.7062047, 5);
  });
});

suite('challenge pair', () => {
  const v = () => byName('Vizianagaram');
  const n = () => byName('Sri Potti Sriramulu Nellore');
  it('signed gaps', () => {
    const g = pairGaps(v(), n(), fitOk(rows, 'pooled').slope);
    expect(g.schooling.toFixed(1)).toBe('-1.1');
    expect(g.observed.toFixed(1)).toBe('9.9');
    expect(g.model.toFixed(2)).toBe('0.71');
    expect(pairGaps(n(), v(), -0.645).observed.toFixed(1)).toBe('-9.9');
  });
  it('is the largest AP gap among pairs within two schooling points', () => {
    const ap = rows.filter((r) => r.state === 'Andhra Pradesh');
    let best = { gap: -1, names: [''] };
    for (let i = 0; i < ap.length; i++)
      for (let j = i + 1; j < ap.length; j++) {
        const gap = Math.abs(ap[i].y - ap[j].y);
        if (Math.abs(ap[i].x - ap[j].x) <= 2 + 1e-9 && gap > best.gap)
          best = { gap, names: [ap[i].district, ap[j].district].sort() };
      }
    expect(best.names).toEqual(['Sri Potti Sriramulu Nellore', 'Vizianagaram']);
  });
  it('accepts signed, zero and decimal guesses only', () => {
    expect(parseSigned('0')).toBe(0);
    expect(parseSigned('-3.5')).toBe(-3.5);
    expect(parseSigned('−3')).toBe(-3);
    expect(parseSigned('+.5')).toBe(0.5);
    for (const bad of ['', '-', 'abc', '1e3', '101', '3,5']) expect(parseSigned(bad)).toBeNull();
  });
});

suite('validation and edge cases', () => {
  const head = 'State,State-Code,District,Indicator,NFHS-5,NFHS-5-note,Source file\n';
  const line = (d: string, ind: string, v: string) => `S,SS,${d},${ind},${v},,u\n`;
  const pair = (d: string, x: string, y: string) => line(d, X_INDICATOR, x) + line(d, Y_INDICATOR, y);
  const mk = (x: number, y: number, state = 'S', district = `${x}-${y}`): District => ({
    key: `${state}|${district}`, state, district, x, y, source: 'u',
  });

  it('keeps a reported zero and quoted names', () => {
    const r = parseExtract(head + pair('"A, B"', '10', '0'));
    expect(r[0]).toMatchObject({ district: 'A, B', y: 0 });
  });
  it('rejects bad records, naming them', () => {
    expect(() => parseExtract(head + pair('Dup', '1', '2') + line('Dup', X_INDICATOR, '1'))).toThrow(/Duplicate.*Dup/s);
    expect(() => parseExtract(head + pair('Blank', '', '2'))).toThrow(/Blank NFHS-5.*Blank/);
    expect(() => parseExtract(head + pair('High', '101', '2'))).toThrow(/High/);
    expect(() => parseExtract(head + line('Lone', X_INDICATOR, '5'))).toThrow(/Missing early-marriage.*Lone/);
    expect(() => parseExtract(head + line('Odd', 'Other', '5'))).toThrow(/Unrecognised.*Odd/);
    expect(() => parseExtract('State,District\nA,B\n')).toThrow(/missing column/);
    expect(() => checkCoverage(parseExtract(head + pair('A', '1', '2')))).toThrow(/341/);
  });
  it('threshold ties count as high', () => {
    const t = attributes([mk(40, 20), mk(39, 19)], 40, 20);
    expect([t.a, t.b, t.c, t.d]).toEqual([1, 0, 0, 1]);
  });
  it('zero Q denominator is undefined, not zero', () => {
    expect(attributes([mk(50, 50), mk(60, 60)], 40, 20).q).toBeNull();
  });
  it('constant X cannot be fitted; constant Y has undefined r and R²', () => {
    expect(fitModel([mk(5, 1), mk(5, 2, 'S', 'b')], 'pooled').ok).toBe(false);
    expect(fitModel([mk(0.1, 1), mk(0.1, 2, 'S', 'b'), mk(0.1, 3, 'S', 'c')], 'within').ok).toBe(false);
    const f = fitOk([mk(1, 7), mk(2, 7), mk(3, 7)], 'pooled');
    expect(f.slope).toBe(0);
    expect(f.r).toBeNull();
    expect(f.r2).toBeNull();
    expect(fitModel([mk(1, 1)], 'pooled').ok).toBe(false);
    expect(fitModel([], 'pooled').ok).toBe(false);
  });
  it('single state: equal slopes, no interval, in every state', () => {
    for (const state of new Set(rows.map((r) => r.state))) {
      const sub = rows.filter((r) => r.state === state);
      const p = fitOk(sub, 'pooled');
      const w = fitOk(sub, 'within');
      expect(w.slope).toBeCloseTo(p.slope, 10);
      expect(clusterInterval(p).ok).toBe(false);
      expect(clusterInterval(w).ok).toBe(false);
    }
  });
  it('exports active rows with predictions and residuals', () => {
    const sub = rows.filter((r) => r.state === 'Goa');
    const csv = exportCsv(fitOk(sub, 'pooled')).trim().split('\r\n');
    expect(csv).toHaveLength(sub.length + 1);
    expect(csv[0]).toContain('Predicted married before 18 (%)');
    const within = exportCsv(fitOk(rows, 'within'));
    expect(within.trim().split('\r\n')).toHaveLength(342);
    expect(within).toContain('Schooling minus state mean (pp)');
  });
  it('uses both indicator names', () => expect(Y_INDICATOR).toContain('before age 18'));
});

suite('report figures', () => {
  it('quartiles match the report', () => {
    const q = (v: number[]) => [quantile(v, 0.25), quantile(v, 0.75)].map((a) => a.toFixed(1));
    expect(q(rows.map((r) => r.x))).toEqual(['30.0', '48.8']);
    expect(q(rows.map((r) => r.y))).toEqual(['11.1', '32.6']);
  });
  it('residual histogram counts every district once', () => {
    const bins = histogram(fitOk(rows, 'pooled').points.map((p) => p.residual), 5);
    expect(bins.reduce((n, b) => n + b.count, 0)).toBe(341);
  });
  it('leave-one-state-out range matches the report', () => {
    const l = leaveOneStateOut(rows);
    expect(l).toHaveLength(21);
    expect([l[0].state, l[0].value.toFixed(2)]).toEqual(['Kerala', '-7.00']);
    expect([l[20].state, l[20].value.toFixed(2)]).toEqual(['Bihar', '-5.60']);
  });
});
