import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadProgress, type Progress } from './engine/progress';
import './styles.css';

function start(data: unknown) {
  const hot = (data as { progress?: Progress } | null)?.progress;
  const root = createRoot(document.getElementById('root')!);
  root.render(<App initial={hot ?? loadProgress()} />);
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});
