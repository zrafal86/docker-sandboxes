import { useMemo, useState } from 'react';
import type { Question } from '../content/types';
import { normalize, shuffle } from '../engine/progress';
import { Inline } from './Md';

interface Props {
  q: Question;
  /** practice: natychmiastowa informacja zwrotna; exam: bez informacji zwrotnej */
  mode: 'practice' | 'exam';
  onDone: (ok: boolean) => void;
  index?: string;
}

export function correctText(q: Question): string {
  if (q.type === 'single') return q.options[q.answer];
  if (q.type === 'multi') return q.answer.map((i) => q.options[i]).join(' · ');
  if (q.type === 'tf') return q.answer ? 'Prawda' : 'Fałsz';
  return q.answer[0];
}

export function QuestionCard({ q, mode, onDone, index }: Props) {
  const order = useMemo(() => ('options' in q ? shuffle(q.options.map((_, i) => i)) : []), [q]);
  const [sel, setSel] = useState<number[]>([]);
  const [tf, setTf] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<boolean | null>(null);

  const ready = q.type === 'fill' ? text.trim() !== '' : q.type === 'tf' ? tf !== null : sel.length > 0;

  function grade(): boolean {
    switch (q.type) {
      case 'single':
        return sel[0] === q.answer;
      case 'multi':
        return sel.length === q.answer.length && q.answer.every((a) => sel.includes(a));
      case 'tf':
        return tf === q.answer;
      case 'fill':
        return q.answer.some((a) => normalize(a) === normalize(text));
    }
  }

  function submit() {
    if (!ready || result !== null) return;
    const ok = grade();
    if (mode === 'exam') onDone(ok);
    else setResult(ok);
  }

  const locked = result !== null;

  return (
    <div className="qcard">
      <div className="qmeta">
        {index && <span>{index}</span>}
        <span>{q.type === 'multi' ? 'Wielokrotny wybór' : q.type === 'tf' ? 'Prawda czy fałsz' : q.type === 'fill' ? 'Uzupełnij' : 'Jedna odpowiedź'}</span>
      </div>
      <h3 className="qtext"><Inline text={q.q} /></h3>

      {(q.type === 'single' || q.type === 'multi') && (
        <div className="opts" role={q.type === 'single' ? 'radiogroup' : 'group'}>
          {order.map((i) => {
            const on = sel.includes(i);
            const isAns = locked && (q.type === 'single' ? q.answer === i : q.answer.includes(i));
            return (
              <button
                key={i}
                role={q.type === 'single' ? 'radio' : 'checkbox'}
                aria-checked={on}
                disabled={locked}
                className={`opt ${on ? 'on' : ''} ${isAns ? 'ans' : ''} ${locked && on && !isAns ? 'wrong' : ''}`}
                onClick={() => setSel(q.type === 'single' ? [i] : on ? sel.filter((x) => x !== i) : [...sel, i])}
              >
                <span className="box" aria-hidden />
                <Inline text={q.options[i]} />
              </button>
            );
          })}
        </div>
      )}

      {q.type === 'tf' && (
        <div className="opts tf">
          {[true, false].map((v) => (
            <button
              key={String(v)}
              role="radio"
              aria-checked={tf === v}
              disabled={locked}
              className={`opt ${tf === v ? 'on' : ''} ${locked && q.answer === v ? 'ans' : ''} ${locked && tf === v && q.answer !== v ? 'wrong' : ''}`}
              onClick={() => setTf(v)}
            >
              <span className="box" aria-hidden />
              {v ? 'Prawda' : 'Fałsz'}
            </button>
          ))}
        </div>
      )}

      {q.type === 'fill' && (
        <input
          id={`fill-${q.id}`}
          className="fill"
          value={text}
          disabled={locked}
          placeholder={q.placeholder ?? 'wpisz odpowiedź'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Twoja odpowiedź"
        />
      )}

      {!locked && (
        <div className="row">
          <button className="btn" disabled={!ready} onClick={submit}>
            {mode === 'exam' ? 'Zatwierdź i dalej' : 'Sprawdź'}
          </button>
        </div>
      )}

      {locked && (
        <div className={`feedback ${result ? 'good' : 'bad'}`} role="status">
          <b>{result ? 'Dobrze!' : 'Nie tym razem.'}</b>
          {!result && (
            <p>
              Poprawna odpowiedź: <Inline text={correctText(q)} />
            </p>
          )}
          <p><Inline text={q.explain} /></p>
          <p className="src">
            Źródło: <a href={q.source} target="_blank" rel="noreferrer">{q.source.replace('https://', '')}</a>
          </p>
          <button className="btn" autoFocus onClick={() => onDone(!!result)}>Dalej</button>
        </div>
      )}
    </div>
  );
}
