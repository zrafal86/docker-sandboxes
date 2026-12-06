import { useEffect, useMemo, useState } from 'react';
import { L } from '../i18n';
import type { Mission } from '../content/types';
import { Terminal } from './Terminal';
import { Inline } from './Md';

interface Props {
  mission: Mission;
  done: boolean;
  onComplete: (hintsUsed: number) => void;
}

export function MissionView({ mission, done, onComplete }: Props) {
  const [run, setRun] = useState(0);
  const state = useMemo(() => mission.setup(), [mission, run]);
  const [, setTick] = useState(0);
  const [hints, setHints] = useState(0);
  const [reported, setReported] = useState(false);

  const checks = mission.objectives.map((o) => o.check(state));
  const allOk = checks.every(Boolean);
  const failed = mission.failIf?.(state) ?? null;

  useEffect(() => {
    if (allOk && !failed && !reported) {
      setReported(true);
      onComplete(hints);
    }
  });

  function restart() {
    setRun((r) => r + 1);
    setHints(0);
    setReported(false);
  }

  const solution = mission.solution.map((l) => l.replace(/^!/, '')).join('\n');

  return (
    <div className="mission">
      <div className="mission-brief">
        <h3>{mission.title}</h3>
        <p><Inline text={mission.story} /></p>
        <ol className="objectives">
          {mission.objectives.map((o, i) => (
            <li key={i} className={checks[i] ? 'ok' : ''}>
              <span className="chk" aria-hidden>{checks[i] ? '✓' : ''}</span>
              <span><Inline text={o.text} /></span>
              <span className="sr-only">{checks[i] ? L(' (zrobione)', ' (done)') : L(' (do zrobienia)', ' (to do)')}</span>
            </li>
          ))}
        </ol>
        <div className="row">
          <button
            className="btn ghost"
            onClick={() => setHints((h) => Math.min(3, h + 1))}
            disabled={hints >= 3}
          >
            {L('Podpowiedź', 'Hint')} ({hints}/3)
          </button>
          <button className="btn ghost" onClick={restart}>{L('Zacznij od nowa', 'Start over')}</button>
          {done && !allOk && <span className="muted">{L('Misja już zaliczona. Możesz ćwiczyć dalej.', 'Mission already passed. Feel free to keep practicing.')}</span>}
        </div>
        {hints > 0 && (
          <div className="hints">
            {mission.hints.slice(0, hints).map((h, i) => (
              <p key={i}><b>{L('Podpowiedź', 'Hint')} {i + 1}.</b> <Inline text={h} /></p>
            ))}
            {hints >= 3 && <pre className="code"><code>{solution}</code></pre>}
          </div>
        )}
      </div>

      <Terminal
        state={state}
        intro={L(`Misja: ${mission.title}. Wpisz komendy (Tab = uzupełnianie, ↑↓ = historia, help = pomoc).`, `Mission: ${mission.title}. Type commands (Tab = completion, ↑↓ = history, help = help).`)}
        onCommand={() => setTick((t) => t + 1)}
        disabled={!!failed}
      />

      {failed && (
        <div className="banner bad" role="alert">
          <b>{L('Misja nieudana.', 'Mission failed.')}</b> <Inline text={failed} />{' '}
          <button className="btn" onClick={restart}>{L('Spróbuj ponownie', 'Try again')}</button>
        </div>
      )}
      {allOk && !failed && (
        <div className="banner good" role="status">
          <b>{L('Misja wykonana!', 'Mission complete!')}</b> <Inline text={mission.debrief} />
        </div>
      )}
    </div>
  );
}
