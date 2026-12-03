import { useEffect, useRef, useState } from 'react';
import { checkCoverage, parseExtract, type District } from './analysis/parse';
import { Downloads } from './components/common';
import PythonGate from './components/PythonGate';
import { ASSETS } from './format';
import Challenge, { CHALLENGE_DEFAULT, OPENING, type ChallengeState } from './pages/Challenge';
import Lab, { LAB_DEFAULT, type LabState } from './pages/Lab';
import How from './pages/How';
import Study from './pages/Study';

const ROUTES = [
  ['study', 'Study'],
  ['lab', 'Statistics Lab'],
  ['challenge', 'Challenge'],
] as const;
// 'how' is not in the navigation: it is reached only from the button in the Lab.
type Route = (typeof ROUTES)[number][0] | 'how';

let howOpened = false; // set by the Lab button; a typed or reloaded #/how goes to the Lab instead

const routeFromHash = (): Route => {
  if (window.location.hash === '#/how') {
    if (howOpened) return 'how';
    window.history.replaceState(null, '', '#/lab');
  }
  return ROUTES.find(([r]) => window.location.hash === `#/${r}`)?.[0] ?? 'study';
};

type Data = { status: 'loading' } | { status: 'ready'; rows: District[]; opening: District[] } | { status: 'error'; message: string };

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash);
  const [data, setData] = useState<Data>({ status: 'loading' });
  const [studySelected, setStudySelected] = useState<string | null>(null);
  const [lab, setLab] = useState<LabState>(LAB_DEFAULT);
  const [challenge, setChallenge] = useState<ChallengeState>(CHALLENGE_DEFAULT);
  const main = useRef<HTMLElement>(null);
  const navigated = useRef(false);

  useEffect(() => {
    fetch(ASSETS.csv, { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(`Could not load NFHS5_Source_Extract.csv (HTTP ${r.status}).`);
        return r.text();
      })
      .then((text) => {
        const rows = checkCoverage(parseExtract(text));
        const opening = OPENING.map((n) => {
          const d = rows.find((r) => r.state === 'Andhra Pradesh' && r.district === n);
          if (!d) throw new Error(`NFHS5_Source_Extract.csv has no Andhra Pradesh record for ${n}.`);
          return d;
        });
        setData({ status: 'ready', rows, opening });
      })
      .catch((e: Error) => setData({ status: 'error', message: e.message }));
  }, []);

  useEffect(() => {
    const onHash = () => {
      navigated.current = true;
      setRoute(routeFromHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const name = ROUTES.find(([r]) => r === route)?.[1] ?? 'How it works';
    document.title = `${name} · Schooling and Marriage Before 18`;
    if (!navigated.current) return;
    window.scrollTo({ top: 0, behavior: 'instant' }); // a new page starts at the top, without gliding
    main.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [route]);

  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      <header>
        <a className="wordmark" href="#/study">Schooling &amp; Marriage <span>before 18</span></a>
        <nav aria-label="Primary">
          {ROUTES.map(([r, name]) => (
            <a key={r} href={`#/${r}`} aria-current={route === r || (route === 'how' && r === 'lab') ? 'page' : undefined}>{name}</a>
          ))}
        </nav>
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        {data.status === 'loading' && <div className="skeleton" role="status">Loading the district file…</div>}
        {data.status === 'error' && (
          <div role="alert">
            <h1>The data could not be validated</h1>
            <p>{data.message}</p>
            <p>No estimates are shown. The original files remain available:</p>
            <Downloads />
          </div>
        )}
        {data.status === 'ready' && (
          <div className={navigated.current ? 'route' : undefined} key={route}>
            {route === 'study' && (
              <Study
                rows={data.rows} pair={data.opening} selectedKey={studySelected} onSelect={setStudySelected}
                goChallenge={() => { window.location.hash = '#/challenge'; }}
              />
            )}
            {route === 'lab' && (
              <PythonGate title="Statistics Lab">
                {(engine) => (
                  <Lab
                    engine={engine}
                    rows={data.rows} lab={lab} set={(p) => setLab((s) => ({ ...s, ...p }))}
                    reset={() => setLab((s) => ({ ...LAB_DEFAULT, tab: s.tab }))}
                    howItWorks={() => { howOpened = true; window.location.hash = '#/how'; }}
                  />
                )}
              </PythonGate>
            )}
            {route === 'how' && (
              <PythonGate title="How the Python program works">
                {(engine) => <How engine={engine} back={() => { window.location.hash = '#/lab'; }} />}
              </PythonGate>
            )}
            {route === 'challenge' && (
              <Challenge rows={data.rows} opening={data.opening} ch={challenge} set={(p) => setChallenge((s) => ({ ...s, ...p }))} />
            )}
          </div>
        )}
      </main>
    </>
  );
}
