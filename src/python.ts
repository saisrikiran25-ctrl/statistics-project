// Runs python/analysis.py in the browser. Every number in the Statistics Lab comes from here.
import { useEffect, useState } from 'react';
import source from '../python/analysis.py?raw';
import type { District } from './analysis/parse';
import type { Fit, FitPoint, Interval, Mode } from './analysis/stats';
import { ASSETS } from './format';

type Py = Awaited<ReturnType<typeof import('pyodide')['loadPyodide']>>;

export interface Summary { count: number; mean: number; median: number; sd: number | null; min: number; max: number }
export interface Table { a: number; b: number; c: number; d: number; q: number | null; shareHighRow: number | null; shareLowRow: number | null }
export interface Regression {
  fit: Fit | null;
  reason: string | null;
  interval: Interval | null;
  points: Pick<FitPoint, 'row' | 'px' | 'py'>[];
  descriptives: { x: Summary | null; y: Summary | null };
  csv: string | null;
}

/** Wrap a loaded interpreter; also used by the tests, so they exercise the same code path. */
export function createEngine(py: Py, program: string, csvText: string) {
  const globals = py.toPy({ __name__: 'analysis' });
  py.runPython(program, { globals });
  const call = <T,>(name: string, ...args: unknown[]): T => {
    const fn = globals.get(name);
    try {
      return fn(...args) as T;
    } finally {
      fn.destroy();
    }
  };
  const json = <T,>(name: string, ...args: unknown[]) => JSON.parse(call<string>(name, ...args)) as T;
  const count = call<number>('load', csvText);

  return {
    count,
    regression(rows: District[], state: string, mode: Mode): Regression {
      const byKey = new Map(rows.map((r) => [r.key, r]));
      const raw = json<any>('regression', state, mode === 'within');
      const points: FitPoint[] = raw.points.map(({ key, ...p }: any) => ({ ...p, row: byKey.get(key)! }));
      const m = raw.model;
      const fit: Fit | null = m.ok
        ? {
            mode, n: m.n, clusters: m.clusters, meanX: m.mx, meanY: m.my, sxx: m.sxx, sxy: m.sxy, syy: m.syy,
            slope: m.b, intercept: m.a, r: m.r, r2: m.r2, rmse: m.rmse, points,
          }
        : null;
      return { fit, reason: m.ok ? null : m.reason, interval: raw.interval, points, descriptives: raw.descriptives, csv: raw.csv };
    },
    medians: (state: string) => json<{ medianX: number; medianY: number }>('medians', state),
    table: (state: string, xCut: number, yCut: number) => json<Table>('counts', state, xCut, yCut),
    /** Run the program's own report now and capture what it prints. */
    run(): string {
      py.FS.writeFile('/NFHS5_Source_Extract.csv', csvText);
      let printed = '';
      const decoder = new TextDecoder();
      py.setStdout({ write: (bytes: Uint8Array) => { printed += decoder.decode(bytes, { stream: true }); return bytes.length; } });
      try {
        call('report', '/NFHS5_Source_Extract.csv');
        py.runPython('import sys; sys.stdout.flush()');
      } finally {
        py.setStdout();
      }
      return printed;
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;

const RUNTIME = ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];
let loading: Promise<Engine> | null = null;

function start(): Promise<Engine> {
  loading ??= (async () => {
    const { loadPyodide } = await import('pyodide');
    const indexURL = new URL('pyodide/', document.baseURI).href;
    // Fetch the runtime first: a missing file would otherwise leave Python loading for ever.
    const get = async (url: string) => {
      const response = await fetch(url).catch(() => null);
      if (!response?.ok) throw new Error(`Could not load ${url.split('/').pop()}.`);
      return response;
    };
    const [csv] = await Promise.all([
      get(ASSETS.csv),
      ...RUNTIME.map(async (f) => (await get(indexURL + f)).arrayBuffer()),
    ]) as [Response, ...ArrayBuffer[]];
    const py = await loadPyodide({ indexURL });
    return createEngine(py, source, await csv.text());
  })();
  loading.catch(() => { loading = null; }); // allow a retry
  return loading;
}

export function usePython() {
  const [state, setState] = useState<{ engine: Engine | null; error: string | null }>({ engine: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ engine: null, error: null });
    start().then(
      (engine) => live && setState({ engine, error: null }),
      (e: Error) => live && setState({ engine: null, error: e.message }),
    );
    return () => { live = false; };
  }, [attempt]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
