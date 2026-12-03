import { useEffect, useMemo, useRef, useState } from 'react';
// The page shows the real program the Lab uses, and runs it when asked.
import source from '../../python/analysis.py?raw';
import scriptUrl from '../../python/analysis.py?url&no-inline';
import type { Engine } from '../python';

const STEPS = [
  { name: 'Read', goes: 'The source CSV file', comes: '682 indicator rows', lab: 'the data behind every Lab result',
    text: 'Python’s csv module reads by column heading, so quoted district names stay intact.' },
  { name: 'Validate & pair', goes: '682 rows', comes: '341 districts', lab: 'the district count and descriptives',
    text: 'The two indicators are matched by state and district. A blank, duplicate, unknown or out-of-range value stops the program.' },
  { name: 'Compare', goes: '341 districts', comes: 'Points to plot', lab: 'the pooled / within-state choice',
    text: 'Pooled keeps the raw percentages. Within-state subtracts each state’s average from its districts.' },
  { name: 'Fit line', goes: 'Points', comes: 'Slope, r, R², RMSE', lab: 'the fitted line and its figures',
    text: 'Least squares: the slope is Sxy divided by Sxx, and the line passes through the two means.' },
  { name: 'Uncertainty', goes: 'Residuals by state', comes: '95% interval', lab: 'the interval beside the slope',
    text: 'Errors from one state are added together first, so related districts are not treated as independent.' },
  { name: 'Attributes', goes: 'Cutoffs', comes: '2×2 table and Yule’s Q', lab: 'the Attributes tab',
    text: 'Each district is classed high or low on both measures, then the two diagonals are compared.' },
];

const program = source.replace(/\r/g, '');
const code = STEPS.map((_, i) =>
  program.split(`# [step:${i + 1}]`)[1].split('# [end]')[0].replace(/^.*\n/, '').trim());
const COMMAND = '$ python python/analysis.py';
const PROMPT_END = '$ ▌';

export default function How({ engine, back }: { engine: Engine; back: () => void }) {
  const [output, setOutput] = useState(() => engine.run());
  const [step, setStep] = useState(0);
  const [shownCount, setShownCount] = useState<number | null>(null); // null = not running
  const [took, setTook] = useState<number | null>(null);
  const terminal = useRef<HTMLPreElement>(null);
  const codeBox = useRef<HTMLPreElement>(null);
  const top = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => [COMMAND, ...output.trimEnd().split('\n')], [output]);
  // Line numbers where each step's output starts.
  const starts = useMemo(() => lines.flatMap((l, i) => (/^== \d\./.test(l) ? [i] : [])), [lines]);
  const running = shownCount !== null && shownCount < lines.length;
  const shown = running ? lines.slice(0, shownCount) : lines;

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => {
      const index = starts.indexOf(shownCount);
      if (index >= 0) setStep(index);
      setShownCount(shownCount + 1);
    }, starts.includes(shownCount) ? 700 : 230);
    return () => clearTimeout(timer);
  }, [running, shownCount, starts]);

  // Keep the newest output in view, and walk down the code alongside it.
  useEffect(() => {
    const term = terminal.current;
    const box = codeBox.current;
    if (!term || !box) return;
    if (running) {
      term.scrollTop = term.scrollHeight;
      const from = starts[step] ?? 0;
      const to = starts[step + 1] ?? lines.length;
      const done = Math.min(1, Math.max(0, (shownCount - from) / (to - from)));
      box.scrollTop = done * (box.scrollHeight - box.clientHeight);
    }
  }, [running, shownCount, step, starts, lines.length]);

  const showSection = (i: number) => {
    const term = terminal.current;
    const mark = term?.querySelector<HTMLElement>(`[data-step="${i}"]`);
    if (term && mark) term.scrollTop = mark.offsetTop - 12;
    if (codeBox.current) codeBox.current.scrollTop = 0;
  };

  const run = () => {
    const began = performance.now();
    setOutput(engine.run());
    setTook(performance.now() - began);
    top.current?.scrollIntoView({ block: 'start' });
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setStep(still ? STEPS.length - 1 : 0);
    setShownCount(still ? null : 1);
  };
  const pick = (i: number) => {
    setShownCount(null);
    setStep(i);
    requestAnimationFrame(() => showSection(i));
  };
  const skip = () => {
    setShownCount(null);
    setStep(STEPS.length - 1);
  };
  const s = STEPS[step];

  return (
    <div className="how" ref={top}>
      <div className="how-head">
        <button onClick={back}>← Back to Statistics Lab</button>
        <h1 tabIndex={-1}>How the Python program works</h1>
        <div className="how-actions">
          <button className="primary" onClick={run} disabled={running}>{running ? 'Running…' : '▶ Run the program'}</button>
          {running && <button onClick={skip}>Skip to the end</button>}
          <a href={scriptUrl} download="analysis.py">Download analysis.py</a>
        </div>
      </div>
      <p className="how-intro">
        Every number in the Statistics Lab comes from <code>analysis.py</code>, run by Python inside your browser with no
        server. Run it to watch each step, its code and its output together.
      </p>

      <ol className="flow">
        {STEPS.map((item, i) => (
          <li key={item.name} className={i < step ? 'done' : undefined}>
            <button aria-current={i === step ? 'step' : undefined} onClick={() => pick(i)}>
              <span className="mono">{i + 1}</span> <span className="name">{item.name}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="stage">
        <div className="box"><span>Goes in</span><strong>{s.goes}</strong></div>
        <span className="arrow" aria-hidden="true">→</span>
        <div className="box python"><span>Python step {step + 1}</span><strong>{s.name}</strong></div>
        <span className="arrow" aria-hidden="true">→</span>
        <div className="box"><span>Comes out</span><strong>{s.comes}</strong></div>
        <p>{s.text} <em>In the Lab: {s.lab}.</em></p>
      </div>

      <div className="panes">
        <section aria-label="Code for this step">
          <h3>Code · step {step + 1}</h3>
          <pre className="code" ref={codeBox} tabIndex={0}>{code[step]}</pre>
        </section>
        <section aria-label="Output of the program">
          <h3>
            Terminal
            <span role="status">{running ? ` · running step ${step + 1} of 6` : took !== null ? ` · Python ran it in ${Math.round(took)} ms` : ''}</span>
          </h3>
          <pre className="terminal" ref={terminal} tabIndex={0} aria-label="Terminal output of the program">
            {shown.map((line, i) => {
              const at = starts.filter((n) => n <= i).length - 1;
              return (
                <span key={i} data-step={starts[at] === i ? at : undefined} className={at === step ? 'now' : at >= 0 ? 'other' : undefined}>
                  {line + '\n'}
                </span>
              );
            })}
            <span className="cursor" aria-hidden="true">{running ? '▌' : PROMPT_END}</span>
          </pre>
        </section>
      </div>
    </div>
  );
}
