import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Intro from './components/Intro';
import './styles.css';

// State starts fresh on every load, so the intro plays on each visit and reload, not on in-app navigation.
function Root() {
  const [intro, setIntro] = useState(true);
  const [ready, setReady] = useState(false);
  const reveal = useCallback(() => setReady(true), []);
  const done = useCallback(() => setIntro(false), []);
  return (
    <>
      {ready && <App />}
      {intro && <Intro reveal={reveal} done={done} />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
