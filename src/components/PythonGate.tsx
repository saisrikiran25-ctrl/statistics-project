import { useEffect, useRef, type ReactNode } from 'react';
import { usePython, type Engine } from '../python';
import { Downloads } from './common';

/** Shows a loading or failure state until Python is ready. No stale or substitute numbers. */
export default function PythonGate({ title, children }: { title: string; children: (engine: Engine) => ReactNode }) {
  const { engine, error, retry } = usePython();
  const waited = useRef(!engine);
  // The loading heading held focus; hand it to the real one.
  useEffect(() => {
    if (engine && waited.current && document.activeElement === document.body)
      document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [engine]);
  if (engine) return <>{children(engine)}</>;
  return (
    <div>
      <h1 tabIndex={-1}>{title}</h1>
      {error ? (
        <div role="alert">
          <p className="warn">Python could not start, so no results are shown. {error}</p>
          <p><button onClick={retry}>Try again</button></p>
          <p>The original files remain available:</p>
          <Downloads />
        </div>
      ) : (
        <div className="skeleton" role="status">Starting Python…</div>
      )}
    </div>
  );
}
