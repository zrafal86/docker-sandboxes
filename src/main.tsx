import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadProgress, type Progress } from './engine/progress';
import { detectLang, setLang } from './i18n';
import './styles.css';

setLang(detectLang());

let started = false;
function start(data: unknown) {
  if (started) return;
  started = true;
  const hot = (data as { progress?: Progress } | null)?.progress;
  const root = createRoot(document.getElementById('root')!);
  root.render(<App initial={hot ?? loadProgress()} />);
}

const hot = window.claude?.hot;
if (typeof hot?.ready === 'function') {
  hot.ready(start);
  // Fallback: outside the artifact host, nothing may ever call `start`.
  setTimeout(() => start({}), 1500);
} else start(hot?.data ?? {});
