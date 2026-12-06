import { useMemo, useState } from 'react';
import { questions } from '../content/quiz';
import { dueCards, type Progress } from '../engine/progress';
import { correctText } from './QuestionCard';
import { Inline } from './Md';
import { lessons } from '../content/lessons';

interface Props {
  progress: Progress;
  onGrade: (id: string, ok: boolean) => void;
}

export function Flashcards({ progress, onGrade }: Props) {
  const [session, setSession] = useState(0);
  const ids = useMemo(() => dueCards(progress), [session]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tally, setTally] = useState({ ok: 0, bad: 0 });

  const boxes = [1, 2, 3, 4, 5].map((b) => Object.values(progress.srs).filter((e) => e.box === b).length);

  const card = questions.find((q) => q.id === ids[i]);

  function grade(ok: boolean) {
    onGrade(ids[i], ok);
    setTally((t) => ({ ok: t.ok + (ok ? 1 : 0), bad: t.bad + (ok ? 0 : 1) }));
    setFlipped(false);
    setI(i + 1);
  }

  return (
    <section className="flash">
      <div className="flash-head">
        <div>
          <h2>Powtórki</h2>
          <p className="muted">
            System Leitnera: dobra odpowiedź przesuwa kartę do następnego pudełka, a zła cofa ją do pierwszego. Pudełka wracają po 0, 1, 3, 7 i 14 dniach. Błędy z quizów trafiają tu automatycznie.
          </p>
        </div>
        <div className="boxes" aria-label="Karty w pudełkach">
          {boxes.map((n, b) => (
            <div key={b} className="lbox">
              <div className="lstack" style={{ height: `${Math.min(100, 12 + n * 6)}%` }} />
              <span>{n}</span>
              <small>pud. {b + 1}</small>
            </div>
          ))}
        </div>
      </div>

      {!card ? (
        <div className="empty">
          <p><b>Na dziś koniec powtórek.</b> {tally.ok + tally.bad > 0 && `Wynik sesji: ${tally.ok} umiem / ${tally.bad} do powtórki.`}</p>
          <p className="muted">Zalicz kolejne rozdziały, żeby odblokować nowe karty, albo wróć jutro.</p>
          <button className="btn ghost" onClick={() => { setSession((s) => s + 1); setI(0); }}>Odśwież talię</button>
        </div>
      ) : (
        <>
          <p className="muted">Karta {i + 1} z {ids.length} · rozdział {card.chapter}: {lessons[card.chapter - 1].title}</p>
          <button className={`fcard ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped(!flipped)} aria-live="polite">
            {!flipped ? (
              <>
                <span className="fside">Pytanie</span>
                <span className="fq"><Inline text={card.q} /></span>
                {'options' in card && (
                  <ul className="fopts">
                    {card.options.map((o, k) => <li key={k}><Inline text={o} /></li>)}
                  </ul>
                )}
                <span className="muted">Odpowiedz w myślach, potem kliknij, aby odwrócić</span>
              </>
            ) : (
              <>
                <span className="fside">Odpowiedź</span>
                <span className="fq"><Inline text={correctText(card)} /></span>
                <span className="fexp"><Inline text={card.explain} /></span>
              </>
            )}
          </button>
          {flipped && (
            <div className="row center">
              <button className="btn bad" onClick={() => grade(false)}>Nie wiedziałem</button>
              <button className="btn good" onClick={() => grade(true)}>Wiedziałem</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
