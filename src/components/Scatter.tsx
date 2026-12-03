import { scaleLinear } from 'd3-scale';
import { useState, type MouseEvent } from 'react';
import type { Fit, FitPoint, Mode } from '../analysis/stats';
import { num, pct, signed, X_LABEL, X_LABEL_W, Y_LABEL, Y_LABEL_W } from '../format';
import { useWidth } from './common';

interface Props {
  points: Pick<FitPoint, 'row' | 'px' | 'py'>[];
  fit: Fit | null;
  mode: Mode;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  height?: string;
}

export function describePoint(p: { row: FitPoint['row']; px: number; py: number }, fit: Fit | null, mode: Mode) {
  const w = mode === 'within';
  const f = fit ? fit.intercept + fit.slope * p.px : null;
  const show = (v: number) => (w ? `${signed(v)} pp` : pct(v));
  return (
    `${p.row.district}, ${p.row.state}: schooling ${show(p.px)}; observed marriage before 18 ${show(p.py)}` +
    (f === null ? '.' : `; fitted ${show(f)}; residual (observed − fitted) ${signed(p.py - f)} pp.`)
  );
}

export default function Scatter({ points, fit, mode, selectedKey, onSelect, height }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const w = mode === 'within';
  const narrow = width < 560;
  // The viewBox matches the rendered box, so axis text keeps its true pixel size.
  const [boxRef, setBoxRef] = useState<SVGSVGElement | null>(null);
  const H = boxRef && boxRef.clientHeight > 200 ? boxRef.clientHeight : narrow ? 380 : 470;
  const m = { top: 16, right: 18, bottom: narrow ? 74 : 56, left: narrow ? 52 : 66 };

  const xs = points.map((p) => p.px);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const line = fit && [xMin, xMax].map((v) => [v, fit.intercept + fit.slope * v]);
  const ys = [...points.map((p) => p.py), ...(line ? line.map((l) => l[1]) : []), 0];
  const pad = (a: number, b: number) => Math.max((b - a) * 0.05, 1);
  const x = scaleLinear()
    .domain([xMin - pad(xMin, xMax), xMax + pad(xMin, xMax)]).nice()
    .range([m.left, width - m.right]);
  const yLo = Math.min(...ys);
  const yHi = Math.max(...ys);
  const y = scaleLinear()
    .domain([yLo < 0 ? yLo - pad(yLo, yHi) : 0, yHi + pad(yLo, yHi)]).nice()
    .range([H - m.bottom, m.top]);

  const nearest = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - box.left) / box.width) * width;
    const my = ((e.clientY - box.top) / box.height) * H;
    let best: string | null = null;
    let d = 22 * 22;
    for (const p of points) {
      const dd = (x(p.px) - mx) ** 2 + (y(p.py) - my) ** 2;
      if (dd < d) { d = dd; best = p.row.key; }
    }
    return best;
  };

  const sel = points.find((p) => p.row.key === selectedKey) ?? null;
  const hov = points.find((p) => p.row.key === hover) ?? null;
  const belowZero = !w && line && Math.min(line[0][1], line[1][1]) < 0;
  const xTitle = w ? X_LABEL_W : X_LABEL;
  const yTitle = w ? Y_LABEL_W : Y_LABEL;

  const summary =
    `Scatterplot of ${points.length} districts. Horizontal: ${xTitle}, from ${num(xMin)} to ${num(xMax)}. Vertical: ${yTitle}.` +
    (fit ? ` Fitted line slope ${num(fit.slope, 3)} points per point of schooling.` : ' No line is fitted.');

  return (
    <div className="chart" ref={ref}>
      <div className="plot">
        <svg
          ref={setBoxRef}
          viewBox={`0 0 ${width} ${H}`}
          style={{ height: height ?? (narrow ? 380 : 470), width: '100%' }}
          role="img"
          aria-label={summary}
          onPointerMove={(e) => setHover(nearest(e))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => { const k = nearest(e); if (k) onSelect(k); }}
        >
          {y.ticks(6).map((t) => (
            <g key={t}>
              <line className="grid" x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} />
              <text className="tick" x={m.left - 8} y={y(t)} dy="0.35em" textAnchor="end">{num(t, 0)}</text>
            </g>
          ))}
          {x.ticks(narrow ? 5 : 8).map((t) => (
            <g key={t}>
              <line className="grid" y1={m.top} y2={H - m.bottom} x1={x(t)} x2={x(t)} />
              <text className="tick" y={H - m.bottom + 20} x={x(t)} textAnchor="middle">{num(t, 0)}</text>
            </g>
          ))}
          <line className="zero" x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} />
          {w && <line className="zero" y1={m.top} y2={H - m.bottom} x1={x(0)} x2={x(0)} />}
          {points.map((p) => <circle key={p.row.key} className="obs" cx={x(p.px)} cy={y(p.py)} r={narrow ? 3 : 4} />)}
          {line && <line key={mode} className="fit" pathLength={1} x1={x(line[0][0])} y1={y(line[0][1])} x2={x(line[1][0])} y2={y(line[1][1])} />}
          {belowZero && (
            <text className="model-note" x={width - m.right - 4} y={y(0) - 8} textAnchor="end">
              {narrow ? 'line dips below 0%' : 'line below 0%: a model limitation'}
            </text>
          )}
          {sel && (
            <g>
              {fit && (
                <>
                  <line className="resid" x1={x(sel.px)} x2={x(sel.px)} y1={y(sel.py)} y2={y(fit.intercept + fit.slope * sel.px)} />
                  <rect className="fit-mark" x={x(sel.px) - 4} y={y(fit.intercept + fit.slope * sel.px) - 4} width={8} height={8} />
                </>
              )}
              <circle className="selected" cx={x(sel.px)} cy={y(sel.py)} r={9} />
            </g>
          )}
          {hov && <circle className="hover" cx={x(hov.px)} cy={y(hov.py)} r={7} />}
          <text className="axis-title" x={narrow ? width / 2 : (m.left + width - m.right) / 2} y={H - (narrow ? 30 : 8)} textAnchor="middle">
            {!narrow ? xTitle : w ? 'Schooling − state mean (pp)' : (
              <>
                <tspan x={width / 2}>Women 15–49 with 10+ years</tspan>
                <tspan x={width / 2} dy="1.25em">of schooling (%)</tspan>
              </>
            )}
          </text>
          <text className="axis-title" transform={`translate(16 ${(m.top + H - m.bottom) / 2}) rotate(-90)`} textAnchor="middle">
            {narrow || H < 440 ? (w ? 'Marriage − state mean (pp)' : 'Women 20–24 married <18 (%)') : yTitle}
          </text>
        </svg>
        {hov && (
          <div className="tooltip" aria-hidden="true" style={{ left: Math.min(Math.max(x(hov.px), 120), width - 120), top: y(hov.py) }}>
            <b>{hov.row.district}</b>
            <br />
            {w ? `${signed(hov.px)} pp, ${signed(hov.py)} pp` : `${pct(hov.px)} schooling, ${pct(hov.py)} married <18`}
          </div>
        )}
      </div>
      <p className="readout" aria-live="polite">
        {sel ? describePoint(sel, fit, mode) : 'Select a point, or search for a district, to read its values.'}
        {sel && <> <a href={sel.row.source} target="_blank" rel="noreferrer">Source file</a></>}
      </p>
    </div>
  );
}

export function Key({ hasFit = true }: { hasFit?: boolean }) {
  return (
    <ul className="key">
      <li><span className="k-obs" /> Observed district</li>
      {hasFit && <li><span className="k-fit" /> Fitted line (model)</li>}
      <li><span className="k-sel" /> Selected district</li>
    </ul>
  );
}
