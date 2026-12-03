import type { District } from '../analysis/parse';
import { pct } from '../format';

/**
 * The paired district cards. The marriage figure is only put into the document
 * when `reveal` is true, so it cannot leak through accessible text beforehand.
 */
export default function Cards({ pair, reveal = false, folio = false }: { pair: District[]; reveal?: boolean; folio?: boolean }) {
  return (
    <div className={folio ? 'cards folio' : 'cards'}>
      {pair.map((d) => (
        <article className="card" key={d.key} aria-label={`${d.district}, ${d.state}`}>
          <h2 className="card-name">{d.district}</h2>
          <p className="card-state">{d.state} · 2019–20</p>
          <p className="card-figure">{pct(d.x)}</p>
          <p className="card-unit">of women aged 15–49 had 10+ years of schooling</p>
          {!folio && (
            <div className="outcome">
              {reveal ? (
                <>
                  <p className="card-figure observed">{pct(d.y)}</p>
                  <p className="card-unit">of women aged 20–24 were married before 18</p>
                  <div className="cover turning" aria-hidden="true" />
                </>
              ) : (
                <div className="cover">Marriage before 18: hidden until reveal</div>
              )}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
