import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { District } from '../analysis/parse';
import { ASSETS, pct } from '../format';

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Renders children only once opened, so closed tables add nothing to the page. */
export function Disclosure({ summary, children }: { summary: string; children: () => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="disclosure" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>{summary}</summary>
      {open && <div className="disclosure-body">{children()}</div>}
    </details>
  );
}

export const label = (d: District) => `${d.district} — ${d.state}`;

export function DistrictSearch({ rows, selected, onSelect, id }: {
  rows: District[]; selected: District | null; onSelect: (key: string | null) => void; id: string;
}) {
  const [text, setText] = useState(selected ? label(selected) : '');
  useEffect(() => setText(selected ? label(selected) : ''), [selected]);
  return (
    <div className="field search">
      <label htmlFor={id}>Find a district</label>
      <div className="row">
        <input
          id={id}
          list={`${id}-list`}
          value={text}
          placeholder="Type a district name"
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setText(e.target.value);
            const hit = rows.find((r) => label(r) === e.target.value);
            if (hit) onSelect(hit.key);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            const q = text.trim().toLowerCase();
            const hit = rows.find((r) => label(r).toLowerCase().includes(q));
            if (q && hit) onSelect(hit.key);
          }}
        />
        {selected && <button type="button" className="quiet" onClick={() => onSelect(null)}>Clear</button>}
      </div>
      <datalist id={`${id}-list`}>
        {rows.map((r) => <option key={r.key} value={label(r)} />)}
      </datalist>
    </div>
  );
}

export function DistrictTable({ rows }: { rows: District[] }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="District data table">
      <table>
        <thead>
          <tr><th>District</th><th>State / UT</th><th className="n">Schooling 10+ years</th><th className="n">Married before 18</th><th>Source</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.district}</th><td>{r.state}</td>
              <td className="n">{pct(r.x)}</td><td className="n">{pct(r.y)}</td>
              <td><a href={r.source} target="_blank" rel="noreferrer">file<span className="sr"> for {r.district}</span></a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Downloads() {
  return (
    <ul className="downloads">
      <li><a href={ASSETS.pdf} download>Illustrated report (PDF)</a></li>
      <li><a href={ASSETS.xlsx} download>Data workbook (XLSX)</a></li>
      <li><a href={ASSETS.csv} download>Source extract (CSV)</a></li>
    </ul>
  );
}
