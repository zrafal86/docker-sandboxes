import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { content } from './content';
import type { Question } from './content/types';
import { L, LANGS, getLang, setLang, type Lang } from './i18n';
import {
  BADGE_IDS, badge, CHAPTERS, PASS, chapterPassed, chapterUnlocked, deepClone, emptyProgress, level, mastery, recordAnswer,
  saveProgress, shuffle, updateBadges, type Progress,
} from './engine/progress';
import { Md } from './components/Md';
import { MissionView } from './components/MissionView';
import { QuizView, type QuizResult } from './components/QuizView';
import { Flashcards } from './components/Flashcards';
import { DefenderView } from './components/DefenderView';
import { PuzzleView } from './components/PuzzleView';

type View = { name: 'map' } | { name: 'chapter'; ch: number } | { name: 'review' } | { name: 'defender' } | { name: 'exam' } | { name: 'progress' };

function parseHash(): View {
  const h = location.hash.replace('#', '');
  const m = h.match(/^ch-(\d)$/);
  if (m) return { name: 'chapter', ch: Number(m[1]) };
  if (['review', 'defender', 'exam', 'progress'].includes(h)) return { name: h as 'review' };
  return { name: 'map' };
}

function hashOf(v: View) {
  return v.name === 'chapter' ? `#ch-${v.ch}` : v.name === 'map' ? '#map' : `#${v.name}`;
}

interface Toast {
  id: number;
  text: string;
}

declare global {
  interface Window {
    claude?: { hot?: { snapshot?: (fn: () => unknown) => void; ready?: (fn: (d: unknown) => void) => void; data?: unknown } };
  }
}

export function App({ initial }: { initial: Progress }) {
  const [p, setP] = useState<Progress>(initial);
  const [view, setView] = useState<View>(parseHash);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lang, setLangState] = useState<Lang>(getLang());
  const switchLang = (l: Lang) => {
    setLang(l);
    setLangState(l);
  };
  const pRef = useRef(p);
  pRef.current = p;

  useEffect(() => {
    window.claude?.hot?.snapshot?.(() => ({ progress: pRef.current }));
    const on = () => setView(parseHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);

  const go = (v: View) => {
    setView(v);
    if (location.hash !== hashOf(v)) history.replaceState(null, '', hashOf(v));
    scrollTo({ top: 0 });
  };

  const toast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  /** Mutacja postępu + zapis + XP + odznaki */
  const update = useCallback(
    (fn: (d: Progress) => number | void) => {
      setP((prev) => {
        const d: Progress = deepClone(prev);
        const xp = fn(d) || 0;
        d.xp += xp;
        const badges = updateBadges(d, content().puzzles.length);
        saveProgress(d);
        setTimeout(() => {
          if (xp > 0) toast(`+${xp} XP`);
          badges.forEach((b) => toast(`${L('Nowa odznaka', 'New badge')}: ${badge(b).name}`));
        });
        return d;
      });
    },
    [toast],
  );

  const lv = level(p.xp);
  const nextCh = CHAPTERS.find((c) => !chapterPassed(p, c));

  return (
    <div className="app">
      <header className="top">
        <button className="brand" onClick={() => go({ name: 'map' })} aria-label={L('Mapa kampanii', 'Campaign map')}>
          <Logo />
          <span>Sandbox Academy</span>
        </button>
        <nav className="nav" aria-label={L('Sekcje', 'Sections')}>
          {([
            ['map', L('Kampania', 'Campaign')],
            ['review', L('Powtórki', 'Review')],
            ['defender', 'Defender'],
            ['exam', L('Egzamin', 'Exam')],
            ['progress', L('Postępy', 'Progress')],
          ] as const).map(([n, label]) => (
            <button key={n} className={view.name === n || (n === 'map' && view.name === 'chapter') ? 'on' : ''} onClick={() => go({ name: n } as View)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="xp" title={`${p.xp} XP ${L('łącznie', 'total')}`}>
          <span>{L('Poziom', 'Level')} {lv.lvl}</span>
          <span className="meter small" aria-label={L(`${lv.into} z ${lv.need} XP do następnego poziomu`, `${lv.into} of ${lv.need} XP to the next level`)}>
            <i style={{ width: `${(lv.into / lv.need) * 100}%` }} />
          </span>
        </div>
        <div className="lang" role="group" aria-label={L('Język', 'Language')}>
          {LANGS.map((l) => (
            <button key={l} className={l === lang ? 'on' : ''} aria-pressed={l === lang} onClick={() => switchLang(l)} lang={l} title={l === 'pl' ? 'Polski' : 'English'}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      <main key={lang}>
        {view.name === 'map' && <MapView p={p} next={nextCh} open={(ch) => go({ name: 'chapter', ch })} go={go} />}
        {view.name === 'chapter' && chapterUnlocked(p, view.ch) && <ChapterView key={view.ch} ch={view.ch} p={p} update={update} go={go} />}
        {view.name === 'chapter' && !chapterUnlocked(p, view.ch) && (
          <section className="band"><p>{L(`Ten rozdział jest jeszcze zablokowany. Zalicz rozdział ${view.ch - 1}.`, `This chapter is still locked. Pass chapter ${view.ch - 1}.`)}</p><button className="btn" onClick={() => go({ name: 'map' })}>{L('Wróć do mapy', 'Back to the map')}</button></section>
        )}
        {view.name === 'review' && (
          <section className="band">
            <Flashcards progress={p} onGrade={(id, ok) => update((d) => { recordAnswer(d, id, ok); return ok ? 2 : 0; })} />
          </section>
        )}
        {view.name === 'defender' && (
          <section className="band">
            <DefenderView best={p.defenderBest} onFinish={(score) => update((d) => { const gain = Math.max(0, score - d.defenderBest) * 5; d.defenderBest = Math.max(d.defenderBest, score); return gain; })} />
          </section>
        )}
        {view.name === 'exam' && <ExamView p={p} update={update} />}
        {view.name === 'progress' && <ProgressView p={p} go={go} reset={() => update((d) => { Object.assign(d, emptyProgress()); return 0; })} />}
      </main>

      <footer className="foot">
        {L(
          'Gra edukacyjna oparta na publicznej dokumentacji Docker Sandboxes (stan: grudzień 2026). Terminal jest symulacją, a nie prawdziwym ',
          'An educational game based on the public Docker Sandboxes documentation (as of December 2026). The terminal is a simulation, not the real ',
        )}
        <code>sbx</code>
        {L(': komunikaty i domyślne listy hostów są uproszczone. Sprawdzaj szczegóły w', ': messages and default host lists are simplified. Check the details at')}{' '}
        <a href="https://docs.docker.com/ai/sandboxes/" target="_blank" rel="noreferrer">docs.docker.com/ai/sandboxes</a>.
      </footer>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}
      </div>
    </div>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
      <rect x="3" y="7" width="26" height="20" rx="4" fill="var(--ink)" />
      <rect x="7" y="11" width="18" height="12" rx="2" fill="var(--accent)" />
      <path d="M11 15l3 2-3 2M16 20h5" stroke="var(--ink)" strokeWidth="2" fill="none" strokeLinecap="round" />
      <rect x="10" y="4" width="12" height="3" rx="1.5" fill="var(--ink)" />
    </svg>
  );
}

/* ---------------------------------------------------------------- */

function MapView({ p, next, open, go }: { p: Progress; next?: number; open: (c: number) => void; go: (v: View) => void }) {
  const { lessons, puzzles } = content();
  const passed = CHAPTERS.filter((c) => chapterPassed(p, c)).length;
  return (
    <>
      <section className="band hero">
        <div className="hero-text">
          <h1>{L('Naucz się Docker Sandboxes, grając w terminalu', 'Learn Docker Sandboxes by playing in a terminal')}</h1>
          <p>
            {L('Dziewięć rozdziałów: od pierwszego ', 'Nine chapters: from your first ')}<code>sbx run</code>
            {L(
              ` po obronę przed incydentami. W każdym jest krótka lekcja, misja w symulowanym terminalu i quiz. Rozdział zaliczasz misją i wynikiem quizu co najmniej ${PASS * 100}%.`,
              ` to defending against incidents. Each has a short lesson, a mission in a simulated terminal and a quiz. You pass a chapter with the mission and a quiz score of at least ${PASS * 100}%.`,
            )}
          </p>
          <div className="row">
            {next ? (
              <button className="btn big" onClick={() => open(next)}>
                {passed === 0 && !p.chapters[1].lessonRead ? L('Zacznij od rozdziału 1', 'Start with chapter 1') : L(`Kontynuuj: rozdział ${next}`, `Continue: chapter ${next}`)}
              </button>
            ) : (
              <button className="btn big" onClick={() => go({ name: 'exam' })}>{L('Podejdź do egzaminu', 'Take the exam')}</button>
            )}
            <button className="btn ghost" onClick={() => go({ name: 'review' })}>{L('Powtórki', 'Review')}</button>
          </div>
        </div>
        <Route p={p} open={open} />
      </section>

      <section className="band">
        <h2>{L('Kampania', 'Campaign')} · {passed} / 9 {L('zaliczonych', 'passed')}</h2>
        <div className="stations">
          {lessons.map((l) => {
            const c = l.chapter;
            const ch = p.chapters[c];
            const unlocked = chapterUnlocked(p, c);
            const ok = chapterPassed(p, c);
            const hasPuzzle = puzzles.some((x) => x.chapter === c);
            return (
              <button key={c} className={`station ${ok ? 'passed' : unlocked ? 'open' : 'locked'}`} disabled={!unlocked} onClick={() => open(c)}>
                <span className="node">{ok ? '✓' : c}</span>
                <span className="st-title">{l.title}</span>
                <span className="st-goal">{unlocked ? l.goal : L(`Zalicz rozdział ${c - 1}, aby odblokować`, `Pass chapter ${c - 1} to unlock`)}</span>
                <span className="pips">
                  <Pip on={ch.lessonRead} label={L('Lekcja', 'Lesson')} />
                  <Pip on={ch.missionDone} label={L('Misja', 'Mission')} />
                  <Pip on={ch.quizBest >= PASS} label={`Quiz ${Math.round(ch.quizBest * 100)}%`} />
                  {hasPuzzle && <Pip on={ch.puzzlesDone.length >= puzzles.filter((x) => x.chapter === c).length} label={L('Układanka', 'Puzzle')} />}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}

function Pip({ on, label }: { on: boolean; label: string }) {
  return <span className={`pip ${on ? 'on' : ''}`}>{label}</span>;
}

/** Obraz kampanii: trasa przez 9 stacji, token = agent na bieżącym rozdziale */
function Route({ p, open }: { p: Progress; open: (c: number) => void }) {
  const { lessons } = content();
  const cur = CHAPTERS.find((c) => !chapterPassed(p, c)) ?? 10;
  return (
    <div className="route" aria-label={L('Trasa kampanii', 'Campaign route')}>
      <div className="vm">
        <div className="vm-label">microVM</div>
        <ol className="track">
          {CHAPTERS.map((c) => {
            const st = chapterPassed(p, c) ? 'passed' : chapterUnlocked(p, c) ? 'open' : 'locked';
            return (
              <li key={c} className={`stop ${st} ${c === cur ? 'cur' : ''}`}>
                <button disabled={st === 'locked'} onClick={() => open(c)} aria-label={`${L('Rozdział', 'Chapter')} ${c}: ${lessons[c - 1].title}`}>
                  {c === cur ? <Agent /> : <span>{c}</span>}
                </button>
                <span className="stop-name">{lessons[c - 1].title.replace(/[:?].*$/, '')}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="host-row">
        <span className="host-box">host · proxy</span>
        <span className="host-box">{L('sekrety', 'secrets')}</span>
        <span className="host-box">{L('polityka', 'policy')}</span>
      </div>
    </div>
  );
}

function Agent() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden>
      <rect x="4" y="6" width="16" height="13" rx="4" fill="var(--accent)" />
      <circle cx="9.5" cy="12" r="1.8" fill="var(--ink)" />
      <circle cx="14.5" cy="12" r="1.8" fill="var(--ink)" />
      <path d="M12 6V3" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="2.5" r="1.5" fill="var(--accent)" />
    </svg>
  );
}

/* ---------------------------------------------------------------- */

type Tab = 'lesson' | 'mission' | 'quiz' | 'puzzle';

function ChapterView({ ch, p, update, go }: { ch: number; p: Progress; update: (fn: (d: Progress) => number | void) => void; go: (v: View) => void }) {
  const { lessons, missions, questions, puzzles } = content();
  const lesson = lessons[ch - 1];
  const mission = missions.find((m) => m.chapter === ch)!;
  const chPuzzles = puzzles.filter((x) => x.chapter === ch);
  const cp = p.chapters[ch];
  const [tab, setTab] = useState<Tab>(cp.lessonRead ? (cp.missionDone ? 'quiz' : 'mission') : 'lesson');
  const [quizRun, setQuizRun] = useState(0);
  const qs = useMemo(() => shuffle(questions.filter((q) => q.chapter === ch)), [ch, quizRun]);
  const [quizDone, setQuizDone] = useState<QuizResult | null>(null);

  const tabs: [Tab, string, boolean][] = [
    ['lesson', L('Lekcja', 'Lesson'), cp.lessonRead],
    ['mission', L('Misja', 'Mission'), cp.missionDone],
    ['quiz', `Quiz (${Math.round(cp.quizBest * 100)}%)`, cp.quizBest >= PASS],
    ...(chPuzzles.length ? ([['puzzle', L('Układanka', 'Puzzle'), cp.puzzlesDone.length >= chPuzzles.length]] as [Tab, string, boolean][]) : []),
  ];

  const passed = chapterPassed(p, ch);

  return (
    <section className="band chapter">
      <div className="ch-head">
        <button className="link" onClick={() => go({ name: 'map' })}>← {L('Mapa', 'Map')}</button>
        <h1><span className="chno">{L('Rozdział', 'Chapter')} {ch}</span> {lesson.title}</h1>
        <p className="muted">{lesson.goal}</p>
      </div>
      <div className="tabs" role="tablist">
        {tabs.map(([t, label, done]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={`${tab === t ? 'on' : ''} ${done ? 'done' : ''}`} onClick={() => setTab(t)}>
            {done && <span aria-hidden>✓ </span>}
            {label}
          </button>
        ))}
      </div>

      {passed && (
        <div className="banner good">
          <b>{L('Rozdział zaliczony.', 'Chapter passed.')}</b>{' '}
          {ch < 9 ? <button className="btn" onClick={() => go({ name: 'chapter', ch: ch + 1 })}>{L(`Przejdź do rozdziału ${ch + 1}`, `Go to chapter ${ch + 1}`)}</button> : <button className="btn" onClick={() => go({ name: 'exam' })}>{L('Egzamin końcowy', 'Final exam')}</button>}
        </div>
      )}

      {tab === 'lesson' && (
        <div className="lesson">
          <article>
            <Md text={lesson.body} />
          </article>
          <aside>
            <h4>{L('Kluczowe pojęcia', 'Key terms')}</h4>
            <dl>
              {lesson.keyTerms.map((k) => (
                <div key={k.term}>
                  <dt>{k.term}</dt>
                  <dd>{k.def}</dd>
                </div>
              ))}
            </dl>
            <h4>{L('Źródła', 'Sources')}</h4>
            <ul className="sources">
              {lesson.sources.map((s) => (
                <li key={s}><a href={s} target="_blank" rel="noreferrer">{s.replace('https://', '').replace(/\/$/, '')}</a></li>
              ))}
            </ul>
            <button
              className="btn big"
              onClick={() => {
                if (!cp.lessonRead) update((d) => { d.chapters[ch].lessonRead = true; return 20; });
                setTab('mission');
              }}
            >
              {L('Przeczytane, czas na misję', 'Done reading, on to the mission')}
            </button>
          </aside>
        </div>
      )}

      {tab === 'mission' && (
        <MissionView
          mission={mission}
          done={cp.missionDone}
          onComplete={(hints) =>
            update((d) => {
              if (d.chapters[ch].missionDone) return 0;
              d.chapters[ch].missionDone = true;
              d.chapters[ch].hintsUsed = hints;
              return Math.max(40, 100 - hints * 20);
            })
          }
        />
      )}

      {tab === 'quiz' && (
        <div>
          <QuizView
            key={quizRun}
            title={L(`Quiz: rozdział ${ch}`, `Quiz: chapter ${ch}`)}
            questions={qs}
            mode="practice"
            onAnswer={(q: Question, ok) => update((d) => { recordAnswer(d, q.id, ok); })}
            onFinish={(r) => {
              setQuizDone(r);
              update((d) => {
                const prev = d.chapters[ch].quizBest;
                d.chapters[ch].quizBest = Math.max(prev, r.score);
                return Math.max(0, Math.round((r.score - prev) * qs.length)) * 10;
              });
            }}
          />
          {quizDone && (
            <div className="row">
              <button className="btn" onClick={() => { setQuizDone(null); setQuizRun((x) => x + 1); }}>{L('Powtórz quiz', 'Retake the quiz')}</button>
              {!cp.missionDone && <button className="btn ghost" onClick={() => setTab('mission')}>{L('Do misji', 'To the mission')}</button>}
            </div>
          )}
        </div>
      )}

      {tab === 'puzzle' &&
        chPuzzles.map((pz) => (
          <PuzzleView
            key={pz.id}
            puzzle={pz}
            done={cp.puzzlesDone.includes(pz.id)}
            onSolve={() => update((d) => { if (d.chapters[ch].puzzlesDone.includes(pz.id)) return 0; d.chapters[ch].puzzlesDone.push(pz.id); return 50; })}
          />
        ))}
    </section>
  );
}

/* ---------------------------------------------------------------- */

function ExamView({ p, update }: { p: Progress; update: (fn: (d: Progress) => number | void) => void }) {
  const [run, setRun] = useState(0);
  const [started, setStarted] = useState(false);
  const [res, setRes] = useState<QuizResult | null>(null);
  const { lessons, questions } = content();
  const qs = useMemo(() => shuffle(questions).slice(0, 30), [run]); // eslint-disable-line react-hooks/exhaustive-deps
  const allPassed = CHAPTERS.every((c) => chapterPassed(p, c));
  const best = p.exams.reduce((a, e) => Math.max(a, e.score), 0);

  if (!started)
    return (
      <section className="band exam">
        <h1>{L('Egzamin końcowy', 'Final exam')}</h1>
        <p>
          {L(
            `30 losowych pytań ze wszystkich rozdziałów i 20 minut. Odpowiedzi sprawdzimy dopiero na końcu, a wynik zobaczysz w podziale na rozdziały. Wynik od ${PASS * 100}% daje odznakę Certyfikat.`,
            `30 random questions from all chapters and 20 minutes. Answers are checked only at the end, and you'll see your score per chapter. ${PASS * 100}% or more earns the Certified badge.`,
          )}
        </p>
        {!allPassed && <p className="muted">{L('Możesz podejść w każdej chwili, ale najlepiej po zaliczeniu wszystkich rozdziałów.', 'You can take it any time, but it works best after passing all chapters.')}</p>}
        {p.exams.length > 0 && <p>{L('Najlepszy wynik', 'Best score')}: <b>{Math.round(best * 100)}%</b> ({p.exams.length} {L('podejść', 'attempts')})</p>}
        <button className="btn big" onClick={() => { setStarted(true); setRes(null); setRun((r) => r + 1); }}>{L('Rozpocznij egzamin', 'Start the exam')}</button>
      </section>
    );

  if (res) {
    const per: Record<number, [number, number]> = {};
    res.answers.forEach(({ q, ok }) => {
      per[q.chapter] ??= [0, 0];
      per[q.chapter][1]++;
      if (ok) per[q.chapter][0]++;
    });
    return (
      <section className="band exam">
        <h1>{res.score >= PASS ? L('Zdane!', 'Passed!') : L('Jeszcze nie tym razem', 'Not this time')}: {Math.round(res.score * 100)}%</h1>
        <div className="bars">
          {Object.entries(per).sort((a, b) => Number(a[0]) - Number(b[0])).map(([c, [ok, all]]) => (
            <div key={c} className="bar-row">
              <span className="bl">{c}. {lessons[Number(c) - 1].title}</span>
              <span className="bt"><i className={ok / all >= PASS ? 'good' : 'bad'} style={{ width: `${(ok / all) * 100}%` }} /></span>
              <span className="bv">{ok}/{all}</span>
            </div>
          ))}
        </div>
        <ExamReview r={res} />
        <button className="btn" onClick={() => setStarted(false)}>{L('Zakończ', 'Finish')}</button>
      </section>
    );
  }

  return (
    <section className="band exam">
      <QuizView
        key={run}
        title={L('Egzamin końcowy', 'Final exam')}
        questions={qs}
        mode="exam"
        timeLimit={20 * 60}
        onFinish={(r) => {
          setRes(r);
          update((d) => {
            const per: Record<number, [number, number]> = {};
            r.answers.forEach(({ q, ok }) => {
              recordAnswer(d, q.id, ok);
              per[q.chapter] ??= [0, 0];
              per[q.chapter][1]++;
              if (ok) per[q.chapter][0]++;
            });
            const prevBest = d.exams.reduce((a, e) => Math.max(a, e.score), 0);
            d.exams.push({ at: Date.now(), score: r.score, perChapter: per });
            return Math.max(0, Math.round((r.score - prevBest) * 30)) * 10;
          });
        }}
      />
    </section>
  );
}

function ExamReview({ r }: { r: QuizResult }) {
  const wrong = r.answers.filter((a) => !a.ok);
  if (!wrong.length) return <p>{L('Bezbłędnie!', 'Flawless!')}</p>;
  return (
    <details className="review-box" open>
      <summary>{L(`Błędne odpowiedzi (${wrong.length}). Trafiły do powtórek.`, `Wrong answers (${wrong.length}). They were added to your review deck.`)}</summary>
      <ul className="review">
        {wrong.map(({ q }) => (
          <li key={q.id}>
            <Md text={q.q} />
            <div className="muted"><Md text={q.explain} /></div>
          </li>
        ))}
      </ul>
    </details>
  );
}

/* ---------------------------------------------------------------- */

function ProgressView({ p, go, reset }: { p: Progress; go: (v: View) => void; reset: () => void }) {
  const { lessons } = content();
  const [confirm, setConfirm] = useState(false);
  const lv = level(p.xp);
  const ms = CHAPTERS.map((c) => ({ c, m: mastery(p, c) }));
  const weakest = ms.filter(({ c }) => chapterUnlocked(p, c)).sort((a, b) => a.m - b.m)[0];
  const answered = Object.values(p.stats).reduce((a, s) => a + s.ok + s.bad, 0);
  const correct = Object.values(p.stats).reduce((a, s) => a + s.ok, 0);

  return (
    <section className="band progress">
      <h1>{L('Twoje postępy', 'Your progress')}</h1>
      <div className="figs">
        <div><span className="big">{lv.lvl}</span><span>{L('poziom', 'level')} · {p.xp} XP</span></div>
        <div><span className="big">{CHAPTERS.filter((c) => chapterPassed(p, c)).length}/9</span><span>{L('rozdziałów zaliczonych', 'chapters passed')}</span></div>
        <div><span className="big">{answered ? Math.round((correct / answered) * 100) : 0}%</span><span>{L('trafność', 'accuracy')} ({answered} {L('odpowiedzi', 'answers')})</span></div>
        <div><span className="big">{p.exams.length ? Math.round(Math.max(...p.exams.map((e) => e.score)) * 100) + '%' : '–'}</span><span>{L('najlepszy egzamin', 'best exam')}</span></div>
      </div>

      <div className="two">
        <div>
          <h2>{L('Opanowanie tematów', 'Topic mastery')}</h2>
          <p className="muted">{L('Składa się z wyniku quizu, pudełek powtórek i misji.', 'Made up of the quiz score, review boxes and the mission.')}</p>
          <div className="bars">
            {ms.map(({ c, m }) => (
              <div key={c} className="bar-row">
                <span className="bl">{c}. {lessons[c - 1].title}</span>
                <span className="bt"><i className={m >= 0.8 ? 'good' : m >= 0.5 ? 'mid' : 'bad'} style={{ width: `${Math.max(2, m * 100)}%` }} /></span>
                <span className="bv">{Math.round(m * 100)}%</span>
              </div>
            ))}
          </div>
          {weakest && weakest.m < 0.8 && (
            <div className="banner">
              {L('Najsłabszy obszar', 'Weakest area')}: <b>{L('rozdział', 'chapter')} {weakest.c}, {lessons[weakest.c - 1].title}</b>.{' '}
              <button className="btn" onClick={() => go({ name: 'chapter', ch: weakest.c })}>{L('Powtórz', 'Review it')}</button>
            </div>
          )}
        </div>
        <div>
          <h2>{L('Odznaki', 'Badges')}</h2>
          <ul className="badges">
            {BADGE_IDS.map((id) => [id, badge(id)] as const).map(([id, b]) => (
              <li key={id} className={p.badges.includes(id) ? 'on' : ''}>
                <span className="medal" aria-hidden />
                <span><b>{b.name}</b><small>{b.desc}</small></span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="row">
        {!confirm ? (
          <button className="btn ghost" onClick={() => setConfirm(true)}>{L('Wyzeruj postęp', 'Reset progress')}</button>
        ) : (
          <>
            <span>{L('Na pewno? Tego nie da się cofnąć (jak ', 'Are you sure? This cannot be undone (like ')}<code>sbx reset</code>).</span>
            <button className="btn bad" onClick={() => { reset(); setConfirm(false); }}>{L('Tak, wyzeruj', 'Yes, reset')}</button>
            <button className="btn ghost" onClick={() => setConfirm(false)}>{L('Anuluj', 'Cancel')}</button>
          </>
        )}
      </div>
    </section>
  );
}
