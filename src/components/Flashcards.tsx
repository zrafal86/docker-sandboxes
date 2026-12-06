import { useMemo, useState } from 'react';
import { L } from '../i18n';
import { dueCards, type Progress } from '../engine/progress';
import { correctText } from './QuestionCard';
import { Inline } from './Md';
import { content } from '../content';

interface Props {
  progress: Progress;
  onGrade: (id: string, ok: boolean) => void;
}

export function Flashcards({ progress, onGrade }: Props) {
  const { questions, lessons } = content();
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
          <h2>{L('Powtórki', 'Review')}</h2>
          <p className="muted">
            {L(
              'System Leitnera: dobra odpowiedź przesuwa kartę do następnego pudełka, a zła cofa ją do pierwszego. Pudełka wracają po 0, 1, 3, 7 i 14 dniach. Błędy z quizów trafiają tu automatycznie.',
              'Leitner system: a correct answer moves the card to the next box, a wrong one sends it back to the first. Boxes come back after 0, 1, 3, 7 and 14 days. Quiz mistakes land here automatically.',
            )}
          </p>
        </div>
        <div className="boxes" aria-label={L('Karty w pudełkach', 'Cards in boxes')}>
          {boxes.map((n, b) => (
            <div key={b} className="lbox">
              <div className="lstack" style={{ height: `${Math.min(100, 12 + n * 6)}%` }} />
              <span>{n}</span>
              <small>{L('pud.', 'box')} {b + 1}</small>
            </div>
          ))}
        </div>
      </div>

      {!card ? (
        <div className="empty">
          <p><b>{L('Na dziś koniec powtórek.', 'No more reviews for today.')}</b> {tally.ok + tally.bad > 0 && L(`Wynik sesji: ${tally.ok} umiem / ${tally.bad} do powtórki.`, `Session result: ${tally.ok} known / ${tally.bad} to review.`)}</p>
          <p className="muted">{L('Zalicz kolejne rozdziały, żeby odblokować nowe karty, albo wróć jutro.', 'Pass more chapters to unlock new cards, or come back tomorrow.')}</p>
          <button className="btn ghost" onClick={() => { setSession((s) => s + 1); setI(0); }}>{L('Odśwież talię', 'Refresh the deck')}</button>
        </div>
      ) : (
        <>
          <p className="muted">{L('Karta', 'Card')} {i + 1} {L('z', 'of')} {ids.length} · {L('rozdział', 'chapter')} {card.chapter}: {lessons[card.chapter - 1].title}</p>
          <button className={`fcard ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped(!flipped)} aria-live="polite">
            {!flipped ? (
              <>
                <span className="fside">{L('Pytanie', 'Question')}</span>
                <span className="fq"><Inline text={card.q} /></span>
                {'options' in card && (
                  <ul className="fopts">
                    {card.options.map((o, k) => <li key={k}><Inline text={o} /></li>)}
                  </ul>
                )}
                <span className="muted">{L('Odpowiedz w myślach, potem kliknij, aby odwrócić', 'Answer in your head, then click to flip')}</span>
              </>
            ) : (
              <>
                <span className="fside">{L('Odpowiedź', 'Answer')}</span>
                <span className="fq"><Inline text={correctText(card)} /></span>
                <span className="fexp"><Inline text={card.explain} /></span>
              </>
            )}
          </button>
          {flipped && (
            <div className="row center">
              <button className="btn bad" onClick={() => grade(false)}>{L('Nie wiedziałem', "Didn't know")}</button>
              <button className="btn good" onClick={() => grade(true)}>{L('Wiedziałem', 'Knew it')}</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
