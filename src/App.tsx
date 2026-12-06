import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { lessons } from './content/lessons';
import { missions } from './content/missions';
import { questions } from './content/quiz';
import { puzzles } from './content/puzzles';
import type { Question } from './content/types';
import {
  BADGES, CHAPTERS, PASS, chapterPassed, chapterUnlocked, deepClone, emptyProgress, level, mastery, recordAnswer,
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
        const badges = updateBadges(d, puzzles.length);
        saveProgress(d);
        setTimeout(() => {
          if (xp > 0) toast(`+${xp} XP`);
          badges.forEach((b) => toast(`Nowa odznaka: ${BADGES[b].name}`));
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
        <button className="brand" onClick={() => go({ name: 'map' })} aria-label="Mapa kampanii">
          <Logo />
          <span>Sandbox Academy</span>
        </button>
        <nav className="nav" aria-label="Sekcje">
          {([
            ['map', 'Kampania'],
            ['review', 'Powtórki'],
            ['defender', 'Defender'],
            ['exam', 'Egzamin'],
            ['progress', 'Postępy'],
          ] as const).map(([n, label]) => (
            <button key={n} className={view.name === n || (n === 'map' && view.name === 'chapter') ? 'on' : ''} onClick={() => go({ name: n } as View)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="xp" title={`${p.xp} XP łącznie`}>
          <span>Poziom {lv.lvl}</span>
          <span className="meter small" aria-label={`${lv.into} z ${lv.need} XP do następnego poziomu`}>
            <i style={{ width: `${(lv.into / lv.need) * 100}%` }} />
          </span>
        </div>
      </header>

      <main>
        {view.name === 'map' && <MapView p={p} next={nextCh} open={(ch) => go({ name: 'chapter', ch })} go={go} />}
        {view.name === 'chapter' && chapterUnlocked(p, view.ch) && <ChapterView key={view.ch} ch={view.ch} p={p} update={update} go={go} />}
        {view.name === 'chapter' && !chapterUnlocked(p, view.ch) && (
          <section className="band"><p>Ten rozdział jest jeszcze zablokowany. Zalicz rozdział {view.ch - 1}.</p><button className="btn" onClick={() => go({ name: 'map' })}>Wróć do mapy</button></section>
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
        Gra edukacyjna oparta na publicznej dokumentacji Docker Sandboxes (stan: grudzień 2026). Terminal jest symulacją, a nie prawdziwym <code>sbx</code>: komunikaty i domyślne listy hostów są uproszczone. Sprawdzaj szczegóły w{' '}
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
  const passed = CHAPTERS.filter((c) => chapterPassed(p, c)).length;
  return (
    <>
      <section className="band hero">
        <div className="hero-text">
          <h1>Naucz się Docker Sandboxes, grając w terminalu</h1>
          <p>
            Dziewięć rozdziałów: od pierwszego <code>sbx run</code> po obronę przed incydentami. W każdym jest krótka lekcja, misja w symulowanym terminalu i quiz. Rozdział zaliczasz misją i wynikiem quizu co najmniej {PASS * 100}%.
          </p>
          <div className="row">
            {next ? (
              <button className="btn big" onClick={() => open(next)}>
                {passed === 0 && !p.chapters[1].lessonRead ? 'Zacznij od rozdziału 1' : `Kontynuuj: rozdział ${next}`}
              </button>
            ) : (
              <button className="btn big" onClick={() => go({ name: 'exam' })}>Podejdź do egzaminu</button>
            )}
            <button className="btn ghost" onClick={() => go({ name: 'review' })}>Powtórki</button>
          </div>
        </div>
        <Route p={p} open={open} />
      </section>

      <section className="band">
        <h2>Kampania · {passed} / 9 zaliczonych</h2>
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
                <span className="st-goal">{unlocked ? l.goal : `Zalicz rozdział ${c - 1}, aby odblokować`}</span>
                <span className="pips">
                  <Pip on={ch.lessonRead} label="Lekcja" />
                  <Pip on={ch.missionDone} label="Misja" />
                  <Pip on={ch.quizBest >= PASS} label={`Quiz ${Math.round(ch.quizBest * 100)}%`} />
                  {hasPuzzle && <Pip on={ch.puzzlesDone.length >= puzzles.filter((x) => x.chapter === c).length} label="Układanka" />}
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
  const cur = CHAPTERS.find((c) => !chapterPassed(p, c)) ?? 10;
  return (
    <div className="route" aria-label="Trasa kampanii">
      <div className="vm">
        <div className="vm-label">microVM</div>
        <ol className="track">
          {CHAPTERS.map((c) => {
            const st = chapterPassed(p, c) ? 'passed' : chapterUnlocked(p, c) ? 'open' : 'locked';
            return (
              <li key={c} className={`stop ${st} ${c === cur ? 'cur' : ''}`}>
                <button disabled={st === 'locked'} onClick={() => open(c)} aria-label={`Rozdział ${c}: ${lessons[c - 1].title}`}>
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
        <span className="host-box">sekrety</span>
        <span className="host-box">polityka</span>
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
  const lesson = lessons[ch - 1];
  const mission = missions.find((m) => m.chapter === ch)!;
  const chPuzzles = puzzles.filter((x) => x.chapter === ch);
  const cp = p.chapters[ch];
  const [tab, setTab] = useState<Tab>(cp.lessonRead ? (cp.missionDone ? 'quiz' : 'mission') : 'lesson');
  const [quizRun, setQuizRun] = useState(0);
  const qs = useMemo(() => shuffle(questions.filter((q) => q.chapter === ch)), [ch, quizRun]);
  const [quizDone, setQuizDone] = useState<QuizResult | null>(null);

  const tabs: [Tab, string, boolean][] = [
    ['lesson', 'Lekcja', cp.lessonRead],
    ['mission', 'Misja', cp.missionDone],
    ['quiz', `Quiz (${Math.round(cp.quizBest * 100)}%)`, cp.quizBest >= PASS],
    ...(chPuzzles.length ? ([['puzzle', 'Układanka', cp.puzzlesDone.length >= chPuzzles.length]] as [Tab, string, boolean][]) : []),
  ];

  const passed = chapterPassed(p, ch);

  return (
    <section className="band chapter">
      <div className="ch-head">
        <button className="link" onClick={() => go({ name: 'map' })}>← Mapa</button>
        <h1><span className="chno">Rozdział {ch}</span> {lesson.title}</h1>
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
          <b>Rozdział zaliczony.</b>{' '}
          {ch < 9 ? <button className="btn" onClick={() => go({ name: 'chapter', ch: ch + 1 })}>Przejdź do rozdziału {ch + 1}</button> : <button className="btn" onClick={() => go({ name: 'exam' })}>Egzamin końcowy</button>}
        </div>
      )}

      {tab === 'lesson' && (
        <div className="lesson">
          <article>
            <Md text={lesson.body} />
          </article>
          <aside>
            <h4>Kluczowe pojęcia</h4>
            <dl>
              {lesson.keyTerms.map((k) => (
                <div key={k.term}>
                  <dt>{k.term}</dt>
                  <dd>{k.def}</dd>
                </div>
              ))}
            </dl>
            <h4>Źródła</h4>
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
              Przeczytane, czas na misję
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
            title={`Quiz: rozdział ${ch}`}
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
              <button className="btn" onClick={() => { setQuizDone(null); setQuizRun((x) => x + 1); }}>Powtórz quiz</button>
              {!cp.missionDone && <button className="btn ghost" onClick={() => setTab('mission')}>Do misji</button>}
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
  const qs = useMemo(() => shuffle(questions).slice(0, 30), [run]);
  const allPassed = CHAPTERS.every((c) => chapterPassed(p, c));
  const best = p.exams.reduce((a, e) => Math.max(a, e.score), 0);

  if (!started)
    return (
      <section className="band exam">
        <h1>Egzamin końcowy</h1>
        <p>30 losowych pytań ze wszystkich rozdziałów i 20 minut. Odpowiedzi sprawdzimy dopiero na końcu, a wynik zobaczysz w podziale na rozdziały. Wynik od {PASS * 100}% daje odznakę Certyfikat.</p>
        {!allPassed && <p className="muted">Możesz podejść w każdej chwili, ale najlepiej po zaliczeniu wszystkich rozdziałów.</p>}
        {p.exams.length > 0 && <p>Najlepszy wynik: <b>{Math.round(best * 100)}%</b> ({p.exams.length} podejść)</p>}
        <button className="btn big" onClick={() => { setStarted(true); setRes(null); setRun((r) => r + 1); }}>Rozpocznij egzamin</button>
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
        <h1>{res.score >= PASS ? 'Zdane!' : 'Jeszcze nie tym razem'}: {Math.round(res.score * 100)}%</h1>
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
        <button className="btn" onClick={() => setStarted(false)}>Zakończ</button>
      </section>
    );
  }

  return (
    <section className="band exam">
      <QuizView
        key={run}
        title="Egzamin końcowy"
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
  if (!wrong.length) return <p>Bezbłędnie!</p>;
  return (
    <details className="review-box" open>
      <summary>Błędne odpowiedzi ({wrong.length}). Trafiły do powtórek.</summary>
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
  const [confirm, setConfirm] = useState(false);
  const lv = level(p.xp);
  const ms = CHAPTERS.map((c) => ({ c, m: mastery(p, c) }));
  const weakest = ms.filter(({ c }) => chapterUnlocked(p, c)).sort((a, b) => a.m - b.m)[0];
  const answered = Object.values(p.stats).reduce((a, s) => a + s.ok + s.bad, 0);
  const correct = Object.values(p.stats).reduce((a, s) => a + s.ok, 0);

  return (
    <section className="band progress">
      <h1>Twoje postępy</h1>
      <div className="figs">
        <div><span className="big">{lv.lvl}</span><span>poziom · {p.xp} XP</span></div>
        <div><span className="big">{CHAPTERS.filter((c) => chapterPassed(p, c)).length}/9</span><span>rozdziałów zaliczonych</span></div>
        <div><span className="big">{answered ? Math.round((correct / answered) * 100) : 0}%</span><span>trafność ({answered} odpowiedzi)</span></div>
        <div><span className="big">{p.exams.length ? Math.round(Math.max(...p.exams.map((e) => e.score)) * 100) + '%' : '–'}</span><span>najlepszy egzamin</span></div>
      </div>

      <div className="two">
        <div>
          <h2>Opanowanie tematów</h2>
          <p className="muted">Składa się z wyniku quizu, pudełek powtórek i misji.</p>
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
              Najsłabszy obszar: <b>rozdział {weakest.c}, {lessons[weakest.c - 1].title}</b>.{' '}
              <button className="btn" onClick={() => go({ name: 'chapter', ch: weakest.c })}>Powtórz</button>
            </div>
          )}
        </div>
        <div>
          <h2>Odznaki</h2>
          <ul className="badges">
            {Object.entries(BADGES).map(([id, b]) => (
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
          <button className="btn ghost" onClick={() => setConfirm(true)}>Wyzeruj postęp</button>
        ) : (
          <>
            <span>Na pewno? Tego nie da się cofnąć (jak <code>sbx reset</code>).</span>
            <button className="btn bad" onClick={() => { reset(); setConfirm(false); }}>Tak, wyzeruj</button>
            <button className="btn ghost" onClick={() => setConfirm(false)}>Anuluj</button>
          </>
        )}
      </div>
    </section>
  );
}
