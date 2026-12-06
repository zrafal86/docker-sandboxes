import { useMemo, useState } from 'react';
import { defenderCards } from '../content/defender';
import { shuffle } from '../engine/progress';
import { Inline } from './Md';

interface Props {
  best: number;
  onFinish: (score: number) => void;
}

type Phase = 'risk' | 'defense' | 'explain';
const LIVES = 3;

export function DefenderView({ best, onFinish }: Props) {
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
      <span>Incydent {Math.min(i + 1, deck.length)} / {deck.length}</span>
      <span aria-label={`Życia: ${lives}`}>
        {Array.from({ length: LIVES }, (_, k) => (
          <span key={k} className={`shield ${k < lives ? 'on' : ''}`} aria-hidden />
        ))}
      </span>
      <span>Punkty: <b>{score}</b> / {max}</span>
      <span className="muted">Rekord: {best}</span>
    </div>
  );

  if (over)
    return (
      <section className="defender">
        <h2>Security Defender</h2>
        {hud}
        <div className={`banner ${lives > 0 ? 'good' : 'bad'}`}>
          <b>{lives > 0 ? 'Wszystkie incydenty obsłużone!' : 'Tarcze padły.'}</b> Wynik: {score} / {max}.{' '}
          {score >= 14 ? 'Świetna robota: odznaka Obrońcy jest Twoja.' : 'Powtórz rozdział 8 i spróbuj ponownie.'}
        </div>
        <button className="btn" onClick={restart}>Zagraj ponownie</button>
      </section>
    );

  const correct = phase === 'risk' ? card.risk : card.defense;
  return (
    <section className="defender">
      <h2>Security Defender</h2>
      <p className="muted">Każdy incydent ma dwa kroki: nazwij ryzyko i wybierz najlepszą obronę. Błąd kosztuje tarczę.</p>
      {hud}
      <article className="incident">
        <header>
          <span className="sev">Incydent</span>
          <h3>{card.title}</h3>
        </header>
        <p><Inline text={card.incident} /></p>
      </article>

      {phase !== 'explain' ? (
        <>
          <h4>{phase === 'risk' ? 'Krok 1: Na czym polega ryzyko?' : 'Krok 2: Najlepsza obrona?'}</h4>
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
            <button className="btn" autoFocus onClick={next}>Dalej</button>
          )}
        </>
      ) : (
        <div className="feedback good">
          <p><Inline text={card.explain} /></p>
          <p className="src">Źródło: <a href={card.source} target="_blank" rel="noreferrer">{card.source.replace('https://', '')}</a></p>
          <button className="btn" autoFocus onClick={next}>Następny incydent</button>
        </div>
      )}
    </section>
  );
}
