import { scaleLinear } from 'd3-scale';
import type { ReactNode } from 'react';
import type { District } from '../analysis/parse';
import { histogram, median, quantile } from '../analysis/stats';
import { num, pct } from '../format';
import { useWidth } from './common';

export function Figure({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <figure>
      <figcaption>
        <h3>{title}</h3>
      </figcaption>
      {children}
      <p className="note">{note}</p>
    </figure>
  );
}

function Frame({ height, label, children }: { height: number; label: string; children: (width: number) => ReactNode }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  return (
    <div className="chart" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height }} role="img" aria-label={label}>
        {children(width)}
      </svg>
    </div>
  );
}

function XAxis({ x, height, ticks, title, width }: {
  x: ReturnType<typeof scaleLinear<number, number>>; height: number; ticks: number; title: string; width: number;
}) {
  return (
    <>
      {x.ticks(ticks).map((t) => (
        <g key={t}>
          <line className="grid" x1={x(t)} x2={x(t)} y1={0} y2={height - 48} />
          <text className="tick" x={x(t)} y={height - 30} textAnchor="middle">{num(t, Number.isInteger(t) ? 0 : 1)}</text>
        </g>
      ))}
      <text className="axis-title" x={width / 2} y={height - 8} textAnchor="middle">{title}</text>
    </>
  );
}

/** Middle half (thick), median (circle) and full range (thin). */
export function RangePlot({ rows }: { rows: District[] }) {
  const series = ([['Schooling', rows.map((r) => r.x), 'a'], ['Early marriage', rows.map((r) => r.y), 'b']] as const).map(
    ([name, v, cls]) => ({
      name, cls, min: Math.min(...v), q1: quantile(v, 0.25), med: median(v), q3: quantile(v, 0.75), max: Math.max(...v),
    }),
  );
  const label = series
    .map((s) => `${s.name}: minimum ${num(s.min)}, lower quartile ${num(s.q1)}, median ${num(s.med)}, upper quartile ${num(s.q3)}, maximum ${num(s.max)} per cent`)
    .join('. ');
  const H = 200;
  return (
    <Frame height={H} label={label}>
      {(width) => {
        const x = scaleLinear().domain([0, Math.max(...series.map((s) => s.max))]).nice().range([20, width - 20]);
        return (
          <>
            <XAxis x={x} height={H} ticks={width < 500 ? 5 : 9} title="District estimate (%)" width={width} />
            {series.map((s, i) => {
              const cy = i * 64 + 46;
              return (
                <g key={s.name} className={`series-${s.cls}`}>
                  <text className="axis-title halo" x={20} y={cy - 20}>{`${s.name}: median ${pct(s.med)}`}</text>
                  <line className="whisker" x1={x(s.min)} x2={x(s.max)} y1={cy} y2={cy} />
                  <line className="whisker" x1={x(s.min)} x2={x(s.min)} y1={cy - 7} y2={cy + 7} />
                  <line className="whisker" x1={x(s.max)} x2={x(s.max)} y1={cy - 7} y2={cy + 7} />
                  <rect className="box" x={x(s.q1)} y={cy - 7} width={x(s.q3) - x(s.q1)} height={14} />
                  <circle className="median" cx={x(s.med)} cy={cy} r={5} />
                </g>
              );
            })}
          </>
        );
      }}
    </Frame>
  );
}

export function ResidualHistogram({ residuals }: { residuals: number[] }) {
  const bins = histogram(residuals, 5);
  const top = Math.max(...bins.map((b) => b.count));
  const H = 300;
  const label = `Histogram of residuals in 5-point bins. ${bins.map((b) => `${num(b.from, 0)} to ${num(b.to, 0)}: ${b.count}`).join('; ')} districts.`;
  return (
    <Frame height={H} label={label}>
      {(width) => {
        const x = scaleLinear().domain([bins[0].from, bins[bins.length - 1].to]).range([52, width - 16]);
        const y = scaleLinear().domain([0, top * 1.12]).range([H - 48, 8]);
        return (
          <>
            <XAxis x={x} height={H} ticks={width < 500 ? 5 : 10} width={width}
              title={width < 500 ? 'Observed − fitted (pp)' : 'Observed minus fitted early-marriage rate (pp)'} />
            {y.ticks(5).map((t) => <text className="tick" key={t} x={44} y={y(t)} dy="0.35em" textAnchor="end">{t}</text>)}
            <text className="axis-title" transform={`translate(14 ${(H - 48) / 2}) rotate(-90)`} textAnchor="middle">Districts</text>
            {bins.map((b) => (
              <g key={b.from}>
                <rect className="hist" x={x(b.from) + 1} width={Math.max(0, x(b.to) - x(b.from) - 2)} y={y(b.count)} height={y(0) - y(b.count)} />
                {width >= 600 && <text className="tick" x={x(b.from + 2.5)} y={y(b.count) - 5} textAnchor="middle">{b.count}</text>}
              </g>
            ))}
            <line className="model-ref" x1={x(0)} x2={x(0)} y1={0} y2={H - 48} />
          </>
        );
      }}
    </Frame>
  );
}

/** One dot per refit; stacking only separates nearby values. */
export function OmissionPlot({ values, full }: { values: { state: string; value: number }[]; full: number }) {
  const H = 240;
  const first = values[0];
  const last = values[values.length - 1];
  const label = `Ten-point contrast after omitting each state or UT. ${values.map((v) => `Without ${v.state}: ${num(v.value, 2)}`).join('; ')}. Full sample ${num(full, 2)}.`;
  return (
    <Frame height={H} label={label}>
      {(width) => {
        const x = scaleLinear().domain([first.value - 0.1, last.value + 0.1]).range([24, width - 24]);
        const placed: { cx: number; level: number }[] = [];
        const dots = values.map((v) => {
          const cx = x(v.value);
          let level = 0;
          while (placed.some((p) => p.level === level && Math.abs(p.cx - cx) < 11)) level++;
          placed.push({ cx, level });
          return { ...v, cx, cy: H - 78 - level * 12 };
        });
        return (
          <>
            <XAxis x={x} height={H} ticks={width < 500 ? 4 : 8} width={width}
              title={width < 500 ? 'pp per 10 points' : 'Pooled difference after omitting one state/UT (pp per 10 points)'} />
            <line className="model-ref" x1={x(full)} x2={x(full)} y1={18} y2={H - 48} />
            <text className="model-note" x={x(full) + 6} y={22}>{`Full sample ${num(full, 2)}`}</text>
            {dots.map((d) => (
              <circle className="est-obs" key={d.state} cx={d.cx} cy={d.cy} r={5}>
                <title>Without {d.state}: {num(d.value, 2)}</title>
              </circle>
            ))}
            <text className="axis-title" x={24} y={H - 94}>Omit {first.state}</text>
            <text className="axis-title" x={width - 24} y={H - 94} textAnchor="end">Omit {last.state}</text>
          </>
        );
      }}
    </Frame>
  );
}

export function PairBars({ pair }: { pair: District[] }) {
  return (
    <div className="bars">
      {pair.map((d) => (
        <div key={d.key}>
          <p className="bars-title">{d.district}</p>
          {([['10+ years of schooling', d.x, 'bar'], ['Married before 18', d.y, 'bar rust']] as const).map(([name, v, cls]) => (
            <div className="bar-row" key={name}>
              <span>{name}</span>
              <span className="bar-track"><span className={cls} style={{ width: `${v}%` }} /></span>
              <span className="mono">{pct(v)}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
