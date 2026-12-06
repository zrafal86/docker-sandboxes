import { useMemo, useState } from 'react';
import { L } from '../i18n';
import { content } from '../content';
import { shuffle } from '../engine/progress';
import { Inline } from './Md';

interface Props {
  best: number;
  onFinish: (score: number) => void;
}

type Phase = 'risk' | 'defense' | 'explain';
const LIVES = 3;

export function DefenderView({ best, onFinish }: Props) {
  const { defenderCards } = content();
  const [game, setGame] = useState(0);
  const deck = useMemo(() => shuffle(defenderCards), [game]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<Phase>('risk');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(LIVES);
  const [picked, setPicked] = useState<number | null>(null);
  const [over, setOver] = useState(false);

  const card = deck[i];
  const opts = useMemo(() => {
    if (!card) return [];
    const list = phase === 'defense' ? card.defenses : card.risks;
    return shuffle(list.map((_, k) => k));
  }, [card, phase]);

  const max = defenderCards.length * 2;

  function restart() {
    setGame((g) => g + 1);
    setI(0);
    setPhase('risk');
    setScore(0);
    setLives(LIVES);
    setPicked(null);
    setOver(false);
  }

  function choose(k: number) {
    if (picked !== null) return;
    setPicked(k);
    const ok = k === (phase === 'risk' ? card.risk : card.defense);
    const nextLives = ok ? lives : lives - 1;
    if (ok) setScore((s) => s + 1);
    else setLives(nextLives);
    if (nextLives <= 0) {
      setOver(true);
      onFinish(score + (ok ? 1 : 0));
    }
  }

  function next() {
    setPicked(null);
    if (phase === 'risk') return setPhase('defense');
    if (phase === 'defense') return setPhase('explain');
    if (i + 1 >= deck.length) {
      setOver(true);
      onFinish(score);
      return;
    }
    setI(i + 1);
    setPhase('risk');
  }

  const hud = (
    <div className="hud">
      <span>{L('Incydent', 'Incident')} {Math.min(i + 1, deck.length)} / {deck.length}</span>
      <span aria-label={`${L('Życia', 'Lives')}: ${lives}`}>
        {Array.from({ length: LIVES }, (_, k) => (
          <span key={k} className={`shield ${k < lives ? 'on' : ''}`} aria-hidden />
        ))}
      </span>
      <span>{L('Punkty', 'Points')}: <b>{score}</b> / {max}</span>
      <span className="muted">{L('Rekord', 'Best')}: {best}</span>
    </div>
  );

  if (over)
    return (
      <section className="defender">
        <h2>Security Defender</h2>
        {hud}
        <div className={`banner ${lives > 0 ? 'good' : 'bad'}`}>
          <b>{lives > 0 ? L('Wszystkie incydenty obsłużone!', 'All incidents handled!') : L('Tarcze padły.', 'Your shields are down.')}</b> {L('Wynik', 'Score')}: {score} / {max}.{' '}
          {score >= 14 ? L('Świetna robota: odznaka Obrońcy jest Twoja.', 'Great job: the Defender badge is yours.') : L('Powtórz rozdział 8 i spróbuj ponownie.', 'Review chapter 8 and try again.')}
        </div>
        <button className="btn" onClick={restart}>{L('Zagraj ponownie', 'Play again')}</button>
      </section>
    );

  const correct = phase === 'risk' ? card.risk : card.defense;
  return (
    <section className="defender">
      <h2>Security Defender</h2>
      <p className="muted">{L('Każdy incydent ma dwa kroki: nazwij ryzyko i wybierz najlepszą obronę. Błąd kosztuje tarczę.', 'Each incident has two steps: name the risk and pick the best defense. A mistake costs a shield.')}</p>
      {hud}
      <article className="incident">
        <header>
          <span className="sev">{L('Incydent', 'Incident')}</span>
          <h3>{card.title}</h3>
        </header>
        <p><Inline text={card.incident} /></p>
      </article>

      {phase !== 'explain' ? (
        <>
          <h4>{phase === 'risk' ? L('Krok 1: Na czym polega ryzyko?', 'Step 1: What is the risk?') : L('Krok 2: Najlepsza obrona?', 'Step 2: The best defense?')}</h4>
          <div className="opts">
            {opts.map((k) => {
              const list = phase === 'risk' ? card.risks : card.defenses;
              const st = picked === null ? '' : k === correct ? 'ans' : k === picked ? 'wrong' : '';
              return (
                <button key={k} className={`opt ${st}`} disabled={picked !== null} onClick={() => choose(k)}>
                  <span className="box" aria-hidden />
                  <Inline text={list[k]} />
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <button className="btn" autoFocus onClick={next}>{L('Dalej', 'Next')}</button>
          )}
        </>
      ) : (
        <div className="feedback good">
          <p><Inline text={card.explain} /></p>
          <p className="src">{L('Źródło', 'Source')}: <a href={card.source} target="_blank" rel="noreferrer">{card.source.replace('https://', '')}</a></p>
          <button className="btn" autoFocus onClick={next}>{L('Następny incydent', 'Next incident')}</button>
        </div>
      )}
    </section>
  );
}
