import { useEffect, useState } from 'react';
import type { District } from '../analysis/parse';
import type { Mode } from '../analysis/stats';
import { Disclosure, DistrictSearch, DistrictTable } from '../components/common';
import Scatter, { Key } from '../components/Scatter';
import { num, pct, signed } from '../format';
import type { Engine, Regression as Result } from '../python';

export interface LabState {
  state: string; // 'All' or a state/UT
  mode: Mode;
  cut: { x: string; y: string } | null; // null = active-sample medians
  tab: 'regression' | 'attributes';
  selected: string | null;
}
export const LAB_DEFAULT: LabState = { state: 'All', mode: 'pooled', cut: null, tab: 'regression', selected: null };

type SetLab = (patch: Partial<LabState>) => void;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Fade the old plot out before its axes change meaning. */
function useFadedMode(mode: Mode) {
  const [shown, setShown] = useState(mode);
  useEffect(() => {
    if (mode === shown) return;
    const t = setTimeout(() => setShown(mode), reducedMotion() ? 0 : 150);
    return () => clearTimeout(t);
  }, [mode, shown]);
  return [shown, shown !== mode] as const;
}

export default function Lab({ engine, rows, lab, set, reset, howItWorks }: {
  engine: Engine; rows: District[]; lab: LabState; set: SetLab; reset: () => void; howItWorks: () => void;
}) {
  const [drawer, setDrawer] = useState(false);
  const [mode, fading] = useFadedMode(lab.mode);
  const states = [...new Set(rows.map((r) => r.state))].sort();
  const active = lab.state === 'All' ? rows : rows.filter((r) => r.state === lab.state);
  const scope = lab.state === 'All' ? 'All states and UTs' : lab.state;
  const comparison = lab.mode === 'pooled' ? 'pooled comparison' : 'within-state comparison';
  const tabs = ['regression', 'attributes'] as const;

  return (
    <div className="lab">
      <aside className="rail" aria-label="Filters">
        <button className="drawer-toggle" aria-expanded={drawer} aria-controls="filters" onClick={() => setDrawer(!drawer)}>
          Filters: {scope}, {comparison}
        </button>
        <div id="filters" className={drawer ? 'filters open' : 'filters'}>
          <div className="field">
            <label htmlFor="state">State / UT</label>
            <select id="state" value={lab.state} onChange={(e) => set({ state: e.target.value, selected: null })}>
              <option value="All">All ({states.length})</option>
              {states.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <fieldset className="field">
            <legend>Comparison</legend>
            <label className="choice">
              <input type="radio" name="mode" checked={lab.mode === 'pooled'} onChange={() => set({ mode: 'pooled' })} />
              Pool all districts
            </label>
            <label className="choice">
              <input type="radio" name="mode" checked={lab.mode === 'within'} onChange={() => set({ mode: 'within' })} />
              Compare within states
            </label>
          </fieldset>
          <button onClick={reset}>Reset</button>
          <p className="note">Cutoffs on the Attributes tab change only that table.</p>
        </div>
      </aside>

      <div className="lab-main">
        <div className="lab-title">
          <h1 tabIndex={-1}>Statistics Lab</h1>
          <p className="active" aria-live="polite">
            {scope} · {comparison} · <strong>n = {active.length} districts</strong>
          </p>
          <button className="how-link" onClick={howItWorks}>How it works</button>
        </div>
        <div className="tabs" role="tablist" aria-label="Analysis">
          {tabs.map((t) => (
            <button
              key={t} role="tab" id={`tab-${t}`} aria-controls="panel" aria-selected={lab.tab === t}
              tabIndex={lab.tab === t ? 0 : -1}
              onClick={() => set({ tab: t })}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                const other = t === 'regression' ? 'attributes' : 'regression';
                set({ tab: other });
                document.getElementById(`tab-${other}`)?.focus();
              }}
            >
              {t === 'regression' ? 'Regression' : 'Attributes'}
            </button>
          ))}
        </div>
        <div id="panel" role="tabpanel" aria-labelledby={`tab-${lab.tab}`}>
          {lab.tab === 'regression' ? (
            <div className={fading ? 'fade out' : 'fade'}>
              <Regression active={active} result={engine.regression(rows, lab.state, mode)} mode={mode} lab={lab} set={set} />
            </div>
          ) : (
            <Attributes engine={engine} lab={lab} set={set} result={engine.regression(rows, lab.state, lab.mode)} />
          )}
        </div>
      </div>
    </div>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportButton({ result, lab }: { result: Result; lab: LabState }) {
  const { fit, csv } = result;
  if (!fit || csv === null) return <p className="note">Export is unavailable because no predictions can be estimated for this selection.</p>;
  return (
    <button onClick={() => download(`districts_${lab.state.replace(/\W+/g, '-')}_${fit.mode}.csv`, csv)}>
      Export these {fit.n} rows (CSV)
    </button>
  );
}

function Regression({ active, result, mode, lab, set }: {
  active: District[]; result: Result; mode: Mode; lab: LabState; set: SetLab;
}) {
  const w = mode === 'within';
  const { fit, points, interval: ci } = result;
  const selected = active.find((r) => r.key === lab.selected) ?? null;
  const { x: dx, y: dy } = result.descriptives;
  const ten = fit ? 10 * fit.slope : 0;
  const dir = Number(ten.toFixed(2)) === 0 ? 'no different' : `${num(Math.abs(ten), 2)} pp ${ten < 0 ? 'lower' : 'higher'}`;

  return (
    <>
      <h2>{w ? 'Each district relative to its own state' : 'Schooling and marriage before 18'}</h2>
      {fit ? (
        <p className="headline">
          <span className="big mono">{signed(ten, 2)} pp</span> per 10 points of schooling
          {ci?.ok && <span className="mono ci-text">95% interval [{num(10 * ci.low, 2)}, {num(10 * ci.high, 2)}]</span>}
        </p>
      ) : (
        <p className="warn" role="status">{result.reason}</p>
      )}
      {ci && !ci.ok && <p className="warn">{ci.reason}</p>}
      <div className="toolbar">
        <DistrictSearch id="lab-search" rows={active} selected={selected} onSelect={(k) => set({ selected: k })} />
        <Key hasFit={!!fit} />
      </div>
      <Scatter
        points={points} fit={fit} mode={mode} selectedKey={lab.selected}
        onSelect={(k) => set({ selected: k })} height="clamp(320px, calc(100vh - 440px), 520px)"
      />
      {fit && (
        <p className="finding">
          {w ? 'Comparing districts within the same state, a' : 'Comparing districts, a'} 10-point higher schooling rate goes
          with an early-marriage rate that is <strong>{dir}</strong>.
          {w && ' Zero on either axis means “equal to that state’s district average”.'}
          {lab.state !== 'All' && ' With one state selected, the pooled and within-state slopes are the same.'}
        </p>
      )}
      {fit && (
        <dl className="stats">
          <div><dt>Pearson r{w ? ' (centred values)' : ''}</dt><dd>{fit.r === null ? 'undefined' : num(fit.r, 4)}</dd></div>
          <div><dt>{w ? 'Within-state R²' : 'R²'}</dt><dd>{fit.r2 === null ? 'undefined' : num(fit.r2, 4)}</dd></div>
          <div><dt>In-sample RMSE</dt><dd>{num(fit.rmse, 2)} pp</dd></div>
          <div><dt>Slope (pp per point)</dt><dd>{num(fit.slope, 6)}</dd></div>
        </dl>
      )}
      {fit && fit.r === null && <p className="note">r and R² are undefined because marriage rates do not vary in this selection.</p>}
      {fit && (
        <p className="equation mono">
          {w
            ? `fitted (y − state mean) = ${num(fit.slope, 4)} × (x − state mean)`
            : `fitted y = ${num(fit.intercept, 5)} + (${num(fit.slope, 6)}) × x`}
        </p>
      )}
      {fit && (
        <Disclosure summary="Show calculation">
          {() => (
            <div className="calc">
              <p>n = {fit.n}{w && `; states/UTs = ${fit.clusters}`}</p>
              <p>
                {w
                  ? 'Both variables are centred on their state means, so the centred means are 0 and the line passes through zero.'
                  : `x̄ = ${num(fit.meanX, 4)}; ȳ = ${num(fit.meanY, 4)}`}
              </p>
              <p>Sxx = {num(fit.sxx, 4)}; Sxy = {num(fit.sxy, 4)}</p>
              <p>b = Sxy / Sxx = {num(fit.sxy, 4)} / {num(fit.sxx, 4)} = {num(fit.slope, 6)}</p>
              {!w && <p>a = ȳ − b·x̄ = {num(fit.meanY, 4)} − ({num(fit.slope, 6)} × {num(fit.meanX, 4)}) = {num(fit.intercept, 5)}</p>}
              <p>Per 10 points: 10 × b = {num(ten, 4)} pp</p>
              {ci?.ok && <p>State-clustered SE(b) = {num(ci.se, 5)}; G = {ci.g}, K = {ci.k}; t({ci.g - 1}) = {num(ci.t, 4)}</p>}
              <p>Residual = observed − fitted; RMSE = √(SSE / n)</p>
            </div>
          )}
        </Disclosure>
      )}
      <h3 className="block">Descriptives for the selected districts</h3>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Variable (%)</th><th className="n">Count</th><th className="n">Mean</th><th className="n">Median</th><th className="n">Sample SD</th><th className="n">Min</th><th className="n">Max</th></tr></thead>
          <tbody>
            {([['Schooling', dx], ['Married before 18', dy]] as const).map(([name, d]) => d && (
              <tr key={name}>
                <th scope="row">{name}</th><td className="n">{d.count}</td><td className="n">{num(d.mean, 2)}</td>
                <td className="n">{num(d.median, 2)}</td><td className="n">{d.sd === null ? 'undefined' : num(d.sd, 2)}</td>
                <td className="n">{num(d.min)}</td><td className="n">{num(d.max)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Disclosure summary="View the selected districts as a table">{() => <DistrictTable rows={active} />}</Disclosure>
      <ExportButton result={result} lab={lab} />
    </>
  );
}

function Attributes({ engine, lab, set, result }: { engine: Engine; lab: LabState; set: SetLab; result: Result }) {
  const { medianX: medX, medianY: medY } = engine.medians(lab.state);
  const parse = (s: string) => {
    const v = Number(s);
    return s.trim() !== '' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
  };
  const xCut = lab.cut ? parse(lab.cut.x) : medX;
  const yCut = lab.cut ? parse(lab.cut.y) : medY;
  const t = xCut === null || yCut === null ? null : engine.table(lab.state, xCut, yCut);
  const show = (v: number) => String(Number(v.toFixed(3)));
  const text = { x: lab.cut?.x ?? show(medX), y: lab.cut?.y ?? show(medY) };
  // Keep the untouched cutoff at its exact median rather than a rounded display value.
  const edit = (k: 'x' | 'y', v: string) => set({ cut: { x: lab.cut?.x ?? String(medX), y: lab.cut?.y ?? String(medY), [k]: v } });

  return (
    <>
      <h2>Association of attributes</h2>
      <div className="thresholds">
        {(['x', 'y'] as const).map((k) => (
          <div className="field" key={k}>
            <label htmlFor={`cut-${k}`}>{k === 'x' ? 'High schooling: at or above (%)' : 'High early marriage: at or above (%)'}</label>
            <input id={`cut-${k}`} type="number" min={0} max={100} step={0.1} value={text[k]} onChange={(e) => edit(k, e.target.value)} />
          </div>
        ))}
        <button onClick={() => set({ cut: null })} disabled={!lab.cut}>Restore medians</button>
      </div>
      <p className="note">
        {lab.cut ? 'Custom cutoffs.' : 'Cutoffs are the medians of the selected districts.'} “High” includes equality.
        {' '}The table uses raw district percentages, so the comparison choice does not change it.
        {lab.cut && ` Sample medians: schooling ${show(medX)}%, marriage ${show(medY)}%.`}
      </p>
      {!t ? (
        <p className="warn" role="status">Enter both cutoffs as numbers from 0 to 100 to build the table.</p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="two-by-two">
              <caption>Counts of districts, with row percentages</caption>
              <thead>
                <tr><th>District group</th><th className="n">Early marriage high (≥ {show(yCut!)}%)</th><th className="n">Early marriage low (&lt; {show(yCut!)}%)</th><th className="n">Row total</th></tr>
              </thead>
              <tbody>
                {([
                  [`Schooling high (≥ ${show(xCut!)}%)`, t.a, t.b],
                  [`Schooling low (< ${show(xCut!)}%)`, t.c, t.d],
                ] as const).map(([name, p, q]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    {[p, q].map((v, i) => (
                      <td className="n" key={i}>
                        <span className="count">{v}</span>
                        <span className="share">{p + q ? `${pct((100 * v) / (p + q))} of ${p + q}` : 'no districts in row'}</span>
                      </td>
                    ))}
                    <td className="n">{p + q}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bars" role="group" aria-label="Share of districts with high early marriage, by schooling group">
            <p className="bars-title">Share of districts with high early marriage</p>
            {([
              ['High-schooling districts', t.shareHighRow, t.a, t.a + t.b],
              ['Low-schooling districts', t.shareLowRow, t.c, t.c + t.d],
            ] as const).map(([name, share, k, n]) => (
              <div className="bar-row" key={name}>
                <span>{name}</span>
                <span className="bar-track"><span className="bar" style={{ width: `${share ?? 0}%` }} /></span>
                <span className="mono">{share === null ? 'no districts' : `${pct(share)} (${k} of ${n})`}</span>
              </div>
            ))}
          </div>
          <h3>Yule’s Q</h3>
          {t.q === null ? (
            <p className="warn" role="status">
              Q is undefined for this table: ad + bc = 0, so there is nothing to divide by. This is not the same as Q = 0.
            </p>
          ) : (
            <p className="headline"><span className="big mono">Q = {num(t.q, 4)}</span></p>
          )}
          <p className="equation mono">
            Q = (ad − bc) / (ad + bc) = ({t.a}×{t.d} − {t.b}×{t.c}) / ({t.a}×{t.d} + {t.b}×{t.c})
          </p>
          <p className="note">These percentages count districts. They are not the chance that any girl or woman married early.</p>
        </>
      )}
      <ExportButton result={result} lab={lab} />
    </>
  );
}
