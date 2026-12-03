// The Lab computes with Python; the TypeScript functions are an independent second implementation to check it against.
import { readFileSync } from 'node:fs';
import { loadPyodide } from 'pyodide';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkCoverage, parseExtract, X_INDICATOR, Y_INDICATOR } from '../src/analysis/parse';
import * as ts from '../src/analysis/stats';
import { createEngine, type Engine } from '../src/python';

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const text = read('../public/assets/NFHS5_Source_Extract.csv');
const program = read('../python/analysis.py').replace(/\r/g, '');
const rows = checkCoverage(parseExtract(text));
const states = ['All', ...new Set(rows.map((r) => r.state))];
const inState = (s: string) => (s === 'All' ? rows : rows.filter((r) => r.state === s));

/** Same structure, with numbers equal to rounding error. */
function same(a: unknown, b: unknown, where = 'value'): void {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) > 1e-7 * Math.max(1, Math.abs(b))) throw new Error(`${where}: ${a} != ${b}`);
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    expect(Object.keys(a).sort(), where).toEqual(Object.keys(b).sort());
    for (const k of Object.keys(a)) same((a as any)[k], (b as any)[k], `${where}.${k}`);
  } else expect(a, where).toBe(b);
}

let py: Awaited<ReturnType<typeof loadPyodide>>;
let engine: Engine;
beforeAll(async () => {
  py = await loadPyodide();
  engine = createEngine(py, program, text);
}, 60_000);

describe('Python core of the Statistics Lab', () => {
  it('reads the same districts', () => expect(engine.count).toBe(341));

  it.each(['pooled', 'within'] as const)('matches the check implementation for every state (%s)', (mode) => {
    for (const state of states) {
      const active = inState(state);
      const got = engine.regression(rows, state, mode);
      const want = ts.fitModel(active, mode);
      const at = `${state}/${mode}`;
      same(got.descriptives, { x: ts.describe(active.map((r) => r.x)), y: ts.describe(active.map((r) => r.y)) }, at);
      same(got.points.map((p) => [p.row.key, p.px, p.py]), ts.coordinates(active, mode).map((p) => [p.row.key, p.px, p.py]), at);
      if (!want.ok) {
        expect(got.fit, at).toBeNull();
        expect(got.reason, at).toBe(want.reason);
        expect(got.csv).toBeNull();
        continue;
      }
      same(got.fit, want.fit, at);
      same(got.interval, ts.clusterInterval(want.fit), at);
      const cells = (csv: string) => csv.split('\r\n').map((l) => l.split(',').map((c) => (c !== '' && !Number.isNaN(+c) ? +c : c)));
      same(cells(got.csv!), cells(ts.exportCsv(want.fit)), at);
    }
  });

  it('matches medians and 2×2 tables, including custom and empty-diagonal cutoffs', () => {
    for (const state of states) {
      const active = inState(state);
      const m = engine.medians(state);
      same(m, { medianX: ts.median(active.map((r) => r.x)), medianY: ts.median(active.map((r) => r.y)) }, state);
      for (const [x, y] of [[m.medianX, m.medianY], [30, 20], [0, 0], [100, 100]])
        same(engine.table(state, x, y), ts.attributes(active, x, y), `${state} ${x}/${y}`);
    }
  });

  it('matches Student t values for odd and even degrees of freedom', () => {
    const g = py.toPy({ __name__: 'check' });
    py.runPython(program, { globals: g });
    for (let df = 1; df <= 40; df++)
      expect(py.runPython(`t_critical(${df})`, { globals: g })).toBeCloseTo(ts.tCritical(df), 6);
  });

  it('prints the report for the whole file', () => {
    const out = engine.run();
    expect(out).toContain('682 indicator rows');
    expect(out).toContain('341 districts in 21 states/UTs');
    expect(out).toContain('pooled:  per 10 points -6.45 pp  95% CI [-8.55, -4.35]');
    expect(out).toContain('within:  per 10 points -5.33 pp  95% CI [-7.02, -3.63]');
    expect(out).toContain("Yule's Q = -0.7782");
    expect(engine.run()).toBe(out);
  });

  it('stops on bad input and names the record', () => {
    const head = 'State,State-Code,District,Indicator,NFHS-5,NFHS-5-note,Source file';
    const line = (indicator: string, value: string) => `S,1,Somewhere,"${indicator}",${value},,u`;
    const bad = (...lines: string[]) => () => createEngine(py, program, [head, ...lines].join('\n'));
    expect(bad(line(X_INDICATOR, ''))).toThrow(/Blank or non-numeric.*Somewhere/);
    expect(bad(line(X_INDICATOR, '140'))).toThrow(/between 0 and 100.*Somewhere/);
    expect(bad(line('other', '4'))).toThrow(/Unrecognised indicator.*Somewhere/);
    expect(bad(line(X_INDICATOR, '4'), line(X_INDICATOR, '4'))).toThrow(/Duplicate.*Somewhere/);
    expect(bad(line(Y_INDICATOR, '4'))).toThrow(/Missing indicator row for Somewhere/);
  });
});
