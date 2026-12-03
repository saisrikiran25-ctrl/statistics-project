import { scaleLinear } from 'd3-scale';
import { useEffect, useRef, type FormEvent } from 'react';
import type { District } from '../analysis/parse';
import { fitModel, pairGaps, parseSigned } from '../analysis/stats';
import Cards from '../components/Cards';
import { useWidth } from '../components/common';
import { num, pct, signed } from '../format';

export const OPENING = ['Vizianagaram', 'Sri Potti Sriramulu Nellore'];

export interface ChallengeState {
  keys: [string, string] | null; // null = opening illustration
  guess: string;
  phase: 'predict' | 'locked' | 'revealed';
  choosing: boolean;
}
export const CHALLENGE_DEFAULT: ChallengeState = { keys: null, guess: '', phase: 'predict', choosing: false };

type SetCh = (p: Partial<ChallengeState>) => void;

export default function Challenge({ rows, opening, ch, set }: {
  rows: District[]; opening: District[]; ch: ChallengeState; set: SetCh;
}) {
  const reveal = useRef<HTMLButtonElement>(null);
  const resultHead = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const last = useRef(ch.phase);
  useEffect(() => {
    if (last.current === ch.phase) return;
    last.current = ch.phase;
    if (ch.phase === 'locked') reveal.current?.focus();
    else if (ch.phase === 'revealed') {
      resultHead.current?.focus({ preventScroll: true });
      resultHead.current?.scrollIntoView({ block: 'start' });
    }
    else input.current?.focus();
  }, [ch.phase]);

  const pair = ch.keys ? ch.keys.map((k) => rows.find((r) => r.key === k)!) : opening;
  const [a, b] = pair;
  const fit = fitModel(rows, 'pooled'); // always the full sample, never the lab filter
  if (!fit.ok) return <p role="alert">The pooled model cannot be fitted.</p>;
  const gaps = pairGaps(a, b, fit.fit.slope);
  const guess = parseSigned(ch.guess);
  const short = (d: District) => (d.district === 'Sri Potti Sriramulu Nellore' ? 'Nellore' : d.district);
  const revealed = ch.phase === 'revealed' && guess !== null;

  const lock = (e: FormEvent) => {
    e.preventDefault();
    if (ch.phase === 'predict' && guess !== null) set({ phase: 'locked' });
  };
  const flip = () =>
    set({ guess: /^\s*[-−]/.test(ch.guess) ? ch.guess.replace(/^\s*[-−]/, '') : '-' + ch.guess.replace(/^\s*\+/, '') });

  return (
    <div className="challenge">
      <h1 tabIndex={-1}>Challenge</h1>
      <p className="selection">
        {ch.keys
          ? <><strong>Your selected pair</strong> (chosen by you, not by the study’s rule) · {a.state}</>
          : <><strong>A deliberately selected contrasting pair.</strong> Among Andhra Pradesh district pairs whose schooling differs by at most 2 points, this one has the largest observed gap in marriage before 18.</>}
      </p>
      <p className="question">
        How many percentage points (pp) higher or lower do you think the early-marriage rate was in {short(a)} than in {short(b)}?
      </p>

      <Cards key={`${a.key}-${b.key}`} pair={pair} reveal={revealed} />

      {!revealed && (
        <form className="guess" onSubmit={lock} noValidate>
          <label htmlFor="guess">{short(a)} minus {short(b)}, in percentage points</label>
          <p id="guess-help" className="note">
            Positive: {short(a)} higher. Negative: {short(a)} lower. Zero: no difference. Decimals are fine.
          </p>
          <div className="row">
            <input
              id="guess" ref={input} type="text" autoComplete="off" value={ch.guess} readOnly={ch.phase === 'locked'}
              aria-describedby="guess-help" aria-invalid={ch.guess !== '' && guess === null}
              onChange={(e) => set({ guess: e.target.value })}
            />
            {ch.phase === 'predict' ? (
              <>
                <button key="sign" type="button" aria-label="Switch the sign of the estimate" onClick={flip}>+/−</button>
                <button key="lock" type="submit" className="primary" disabled={guess === null}>Lock my estimate</button>
              </>
            ) : (
              <>
                <button key="edit" type="button" onClick={() => set({ phase: 'predict' })}>Edit estimate</button>
                <button key="reveal" type="button" className="primary" ref={reveal} onClick={() => set({ phase: 'revealed' })}>Reveal the result</button>
              </>
            )}
          </div>
          <p className="status" aria-live="polite">
            {ch.phase === 'locked' && guess !== null && `Estimate locked at ${signed(guess)} pp.`}
            {ch.phase === 'predict' && ch.guess !== '' && guess === null && 'Enter a number between −100 and 100, such as -4.5 or 0.'}
          </p>
        </form>
      )}

      {revealed && (
        <section className="result" aria-labelledby="res-h">
          <h2 id="res-h" ref={resultHead} tabIndex={-1}>What did the model miss?</h2>
          <p aria-live="polite" className="finding">
            Observed gap, {short(a)} minus {short(b)}: <strong>{signed(gaps.observed)} pp</strong> ({pct(a.y)} − {pct(b.y)}).
            The pooled model implies {signed(gaps.model, 2)} pp from a schooling difference of {signed(gaps.schooling)} pp.
            Your estimate was {signed(guess)} pp.
          </p>
          <GapChart guess={guess} model={gaps.model} observed={gaps.observed} title={`${short(a)} minus ${short(b)} (pp)`} />
          <div className="table-scroll">
            <table>
              <thead><tr><th>Quantity</th><th className="n">Gap (pp)</th></tr></thead>
              <tbody>
                <tr><th scope="row">Professor’s guess</th><td className="n">{signed(guess)}</td></tr>
                <tr><th scope="row">Pooled-model gap</th><td className="n">{signed(gaps.model, 2)}</td></tr>
                <tr><th scope="row">Observed gap</th><td className="n">{signed(gaps.observed)}</td></tr>
              </tbody>
            </table>
          </div>
          <p className="equation mono">
            model gap = b × (x₁ − x₂) = {num(fit.fit.slope, 4)} × ({num(a.x)} − {num(b.x)}) · full-sample fit, n = {fit.fit.n}
          </p>
          <p className="discuss">
            {ch.keys
              ? 'What other evidence would you want before explaining why these districts differ?'
              : 'What additional evidence would help explain this difference?'}
          </p>
          {!ch.keys && <p className="note">This pair was selected for its large gap, so it is not typical of districts with similar schooling.</p>}
        </section>
      )}

      <div className="actions">
        <button aria-expanded={ch.choosing} onClick={() => set({ choosing: !ch.choosing })}>
          {revealed ? 'Choose another pair' : 'Compare another pair'}
        </button>
        <button onClick={() => set(CHALLENGE_DEFAULT)}>Reset challenge</button>
      </div>
      {ch.choosing && <Chooser rows={rows} pair={pair} set={set} />}
    </div>
  );
}

/** District selectors. Shows names only: no outcome values. */
function Chooser({ rows, pair, set }: { rows: District[]; pair: District[]; set: SetCh }) {
  const inStateOf = (s: string) => rows.filter((r) => r.state === s);
  const states = [...new Set(rows.map((r) => r.state))].sort().filter((s) => inStateOf(s).length > 1);
  const choose = (first: District, second: District) => set({ keys: [first.key, second.key], guess: '', phase: 'predict' });
  const pick = (i: 0 | 1, key: string) => {
    const d = rows.find((r) => r.key === key)!;
    choose(i === 0 ? d : pair[0], i === 1 ? d : pair[1]);
  };
  return (
    <fieldset className="chooser">
      <legend>Choose two districts in the same state</legend>
      <div className="field">
        <label htmlFor="c-state">State / UT</label>
        <select id="c-state" value={pair[0].state} onChange={(e) => { const s = inStateOf(e.target.value); choose(s[0], s[1]); }}>
          {states.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      {([0, 1] as const).map((i) => (
        <div className="field" key={i}>
          <label htmlFor={`c-${i}`}>{i === 0 ? 'First district' : 'Second district (subtracted)'}</label>
          <select id={`c-${i}`} value={pair[i].key} onChange={(e) => pick(i, e.target.value)}>
            {inStateOf(pair[0].state).filter((r) => r.key !== pair[1 - i].key).map((r) => <option key={r.key} value={r.key}>{r.district}</option>)}
          </select>
        </div>
      ))}
    </fieldset>
  );
}

function GapChart({ guess, model, observed, title }: { guess: number; model: number; observed: number; title: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const values = [guess, model, observed, 0];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.12, 1);
  const x = scaleLinear().domain([lo - pad, hi + pad]).nice().range([20, width - 20]);
  const marks = [
    { name: 'Professor’s guess', v: guess, kind: 'guess', d: 1 },
    { name: 'Pooled-model gap', v: model, kind: 'model', d: 2 },
    { name: 'Observed gap', v: observed, kind: 'observed', d: 1 },
  ];
  const H = 250;
  return (
    <div className="chart gap" ref={ref}>
      <svg
        viewBox={`0 0 ${width} ${H}`} style={{ width: '100%', height: H }} role="img"
        aria-label={marks.map((m) => `${m.name} ${signed(m.v, m.d)} points`).join('; ')}
      >
        {x.ticks(width < 500 ? 5 : 10).map((t) => (
          <g key={t}>
            <line className="grid" x1={x(t)} x2={x(t)} y1={0} y2={H - 46} />
            <text className="tick" x={x(t)} y={H - 28} textAnchor="middle">{num(t, 0)}</text>
          </g>
        ))}
        <line className="zero" x1={x(0)} x2={x(0)} y1={0} y2={H - 46} />
        {marks.map((m, i) => {
          const cx = x(m.v);
          const cy = i * 66 + 44;
          const anchor = cx > width * 0.6 ? 'end' : cx < width * 0.4 ? 'start' : 'middle';
          return (
            <g key={m.name}>
              <line className="stem" x1={x(0)} x2={cx} y1={cy} y2={cy} />
              <text className="axis-title halo" x={cx} y={cy - 18} textAnchor={anchor}>{`${m.name}: ${signed(m.v, m.d)}`}</text>
              {m.kind === 'guess' && <path className="g-guess" d={`M${cx} ${cy - 10}L${cx + 10} ${cy}L${cx} ${cy + 10}L${cx - 10} ${cy}Z`} />}
              {m.kind === 'model' && <line className="g-model" x1={cx} x2={cx} y1={cy - 11} y2={cy + 11} />}
              {m.kind === 'observed' && <circle className="g-observed" cx={cx} cy={cy} r={9} />}
            </g>
          );
        })}
        <text className="axis-title" x={width / 2} y={H - 4} textAnchor="middle">{title}</text>
      </svg>
    </div>
  );
}
