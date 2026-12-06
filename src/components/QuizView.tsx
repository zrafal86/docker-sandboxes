import { useEffect, useState } from 'react';
import { L } from '../i18n';
import type { Question } from '../content/types';
import { QuestionCard, correctText } from './QuestionCard';
import { Inline } from './Md';
import { PASS } from '../engine/progress';

export interface QuizResult {
  answers: { q: Question; ok: boolean }[];
  score: number;
}

interface Props {
  questions: Question[];
  mode: 'practice' | 'exam';
  /** limit czasu w sekundach (egzamin) */
  timeLimit?: number;
  onFinish: (r: QuizResult) => void;
  onAnswer?: (q: Question, ok: boolean) => void;
  title: string;
}

export function QuizView({ questions, mode, timeLimit, onFinish, onAnswer, title }: Props) {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<{ q: Question; ok: boolean }[]>([]);
  const [left, setLeft] = useState(timeLimit ?? 0);
  const [finished, setFinished] = useState<QuizResult | null>(null);

  useEffect(() => {
    if (!timeLimit || finished) return;
    const t = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => clearInterval(t);
  }, [timeLimit, finished]);

  useEffect(() => {
    if (timeLimit && left <= 0 && !finished) {
      const rest = questions.slice(answers.length).map((q) => ({ q, ok: false }));
      finish([...answers, ...rest]);
    }
  });

  function finish(all: { q: Question; ok: boolean }[]) {
    const r = { answers: all, score: all.filter((a) => a.ok).length / Math.max(1, all.length) };
    setFinished(r);
    onFinish(r);
  }

  function done(ok: boolean) {
    const q = questions[idx];
    onAnswer?.(q, ok);
    const next = [...answers, { q, ok }];
    setAnswers(next);
    if (idx + 1 >= questions.length) finish(next);
    else setIdx(idx + 1);
  }

  if (finished) {
    const pct = Math.round(finished.score * 100);
    const wrong = finished.answers.filter((a) => !a.ok);
    return (
      <div className="quiz-result">
        <div className={`score ${finished.score >= PASS ? 'good' : 'bad'}`}>
          <span className="big">{pct}%</span>
          <span>{finished.answers.filter((a) => a.ok).length} / {finished.answers.length} {L('poprawnych', 'correct')} · {L('próg zaliczenia', 'pass mark')} {PASS * 100}%</span>
        </div>
        {wrong.length > 0 && (
          <>
            <h4>{L('Do powtórki (trafiły do fiszek):', 'To review (added to your flashcards):')}</h4>
            <ul className="review">
              {wrong.map(({ q }) => (
                <li key={q.id}>
                  <Inline text={q.q} />
                  <div className="muted">
                    {L('Odpowiedź', 'Answer')}: <Inline text={correctText(q)} />. <Inline text={q.explain} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  }

  const progress = (idx / questions.length) * 100;
  return (
    <div className="quiz">
      <div className="quiz-head">
        <span>{title}</span>
        {timeLimit ? (
          <span className={`timer ${left < 60 ? 'low' : ''}`}>
            {Math.floor(Math.max(0, left) / 60)}:{String(Math.max(0, left) % 60).padStart(2, '0')}
          </span>
        ) : null}
      </div>
      <div className="meter" aria-hidden>
        <i style={{ width: `${progress}%` }} />
      </div>
      <QuestionCard key={questions[idx].id} q={questions[idx]} mode={mode} onDone={done} index={L(`Pytanie ${idx + 1} z ${questions.length}`, `Question ${idx + 1} of ${questions.length}`)} />
    </div>
  );
}
