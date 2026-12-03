import { scaleLinear } from 'd3-scale';
import { num } from '../format';
import { useWidth } from './common';

export interface Row { name: string; value: number; low: number; high: number }

export default function IntervalPlot({ rows }: { rows: Row[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const rowH = 72;
  const H = rows.length * rowH + 52;
  const x = scaleLinear()
    .domain([Math.min(0, ...rows.map((r) => r.low)) - 0.5, Math.max(0, ...rows.map((r) => r.high)) + 0.8]).nice()
    .range([12, width - 16]);
  const text = (r: Row) => `${r.name}: ${num(r.value, 2)} pp, 95% interval ${num(r.low, 2)} to ${num(r.high, 2)}`;
  return (
    <div className="chart" ref={ref}>
      <svg viewBox={`0 0 ${width} ${H}`} style={{ width: '100%', height: H }} role="img" aria-label={rows.map(text).join('. ')}>
        {x.ticks(width < 500 ? 5 : 9).map((t) => (
          <g key={t}>
            <line className="grid" x1={x(t)} x2={x(t)} y1={0} y2={H - 48} />
            <text className="tick" x={x(t)} y={H - 30} textAnchor="middle">{num(t, 0)}</text>
          </g>
        ))}
        <line className="zero dashed" x1={x(0)} x2={x(0)} y1={0} y2={H - 48} />
        {rows.map((r, i) => {
          const cy = i * rowH + 46;
          return (
            <g key={r.name}>
              <text className="axis-title" x={12} y={cy - 24}>
                {r.name}: <tspan className="mono">{num(r.value, 2)} [{num(r.low, 2)}, {num(r.high, 2)}]</tspan>
              </text>
              <line className="ci" x1={x(r.low)} x2={x(r.high)} y1={cy} y2={cy} />
              <line className="ci" x1={x(r.low)} x2={x(r.low)} y1={cy - 7} y2={cy + 7} />
              <line className="ci" x1={x(r.high)} x2={x(r.high)} y1={cy - 7} y2={cy + 7} />
              <circle className="est" cx={x(r.value)} cy={cy} r={6} />
            </g>
          );
        })}
        <text className="axis-title" x={width / 2} y={H - 6} textAnchor="middle">
          {width < 420 ? 'pp per 10 points of schooling' : 'Difference per 10 points of schooling (pp)'}
        </text>
      </svg>
    </div>
  );
}
