import { getLang } from '../i18n';
import { questions } from '../content/quiz';

export interface ChapterProgress {
  lessonRead: boolean;
  missionDone: boolean;
  hintsUsed: number;
  quizBest: number; // 0..1
  puzzlesDone: string[];
}

export interface SrsEntry {
  box: number; // 1..5
  due: number; // timestamp ms
}

export interface ExamResult {
  at: number;
  score: number; // 0..1
  perChapter: Record<number, [number, number]>; // [poprawne, wszystkie]
}

export interface Progress {
  version: 1;
  xp: number;
  chapters: Record<number, ChapterProgress>;
  srs: Record<string, SrsEntry>;
  stats: Record<string, { ok: number; bad: number }>;
  defenderBest: number;
  exams: ExamResult[];
  badges: string[];
}

export const PASS = 0.8;
export const CHAPTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const KEY = 'sandbox-academy-progress-v1';
const DAY = 86_400_000;
const INTERVALS = [0, 1, 3, 7, 14]; // dni dla pudełek 1..5

export function emptyProgress(): Progress {
  return {
    version: 1,
    xp: 0,
    chapters: Object.fromEntries(CHAPTERS.map((c) => [c, { lessonRead: false, missionDone: false, hintsUsed: 0, quizBest: 0, puzzlesDone: [] }])),
    srs: {},
    stats: {},
    defenderBest: 0,
    exams: [],
    badges: [],
  };
}

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...emptyProgress(), ...JSON.parse(raw) };
  } catch {
    /* brak localStorage — działa bez zapisu */
  }
  return emptyProgress();
}

export function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignoruj */
  }
}

export const chapterPassed = (p: Progress, c: number) => p.chapters[c].missionDone && p.chapters[c].quizBest >= PASS;
export const chapterUnlocked = (p: Progress, c: number) => c === 1 || chapterPassed(p, c - 1);

/** Zapis odpowiedzi do statystyk i systemu Leitnera. */
export function recordAnswer(p: Progress, id: string, ok: boolean, now = Date.now()): void {
  const st = (p.stats[id] ??= { ok: 0, bad: 0 });
  if (ok) st.ok++;
  else st.bad++;
  const cur = p.srs[id]?.box ?? 0;
  const box = ok ? Math.min(5, Math.max(1, cur + 1)) : 1;
  p.srs[id] = { box, due: now + INTERVALS[box - 1] * DAY };
}

/** Karty do powtórki: zaległe z SRS + nowe z odblokowanych rozdziałów. */
export function dueCards(p: Progress, now = Date.now(), maxNew = 8): string[] {
  const due = Object.entries(p.srs)
    .filter(([, e]) => e.due <= now)
    .sort((a, b) => a[1].box - b[1].box || a[1].due - b[1].due)
    .map(([id]) => id);
  const fresh = questions
    .filter((q) => chapterUnlocked(p, q.chapter) && !p.srs[q.id])
    .slice(0, maxNew)
    .map((q) => q.id);
  return [...due, ...fresh];
}

/** Opanowanie rozdziału 0..1: wynik quizu + średnie pudełko SRS + misja. */
export function mastery(p: Progress, c: number): number {
  const qs = questions.filter((q) => q.chapter === c);
  const srsAvg = qs.reduce((a, q) => a + (p.srs[q.id]?.box ?? 0), 0) / (qs.length * 5);
  const ch = p.chapters[c];
  return Math.min(1, 0.4 * ch.quizBest + 0.35 * srsAvg + (ch.missionDone ? 0.25 : 0));
}

const BADGE_TEXT: Record<string, { pl: [string, string]; en: [string, string] }> = {
  'first-sandbox': { pl: ['Pierwszy sandbox', 'Ukończ misję o cyklu życia.'], en: ['First sandbox', 'Complete the lifecycle mission.'] },
  'net-guardian': { pl: ['Strażnik sieci', 'Ukończ misję z polityką sieciową.'], en: ['Network guardian', 'Complete the network policy mission.'] },
  'secret-keeper': { pl: ['Strażnik sekretów', 'Ukończ misję z sentinelem.'], en: ['Secret keeper', 'Complete the sentinel mission.'] },
  'no-hints': { pl: ['Bez podpowiedzi', 'Ukończ 3 misje bez żadnej podpowiedzi.'], en: ['No hints', 'Complete 3 missions without a single hint.'] },
  architect: { pl: ['Architekt', 'Ułóż wszystkie układanki.'], en: ['Architect', 'Solve all the puzzles.'] },
  defender: { pl: ['Obrońca', 'Zdobądź min. 14 pkt w Security Defender.'], en: ['Defender', 'Score at least 14 points in Security Defender.'] },
  'all-chapters': { pl: ['Kampania ukończona', 'Zalicz wszystkie 9 rozdziałów.'], en: ['Campaign complete', 'Pass all 9 chapters.'] },
  certified: { pl: ['Certyfikat', 'Zdaj egzamin końcowy na min. 80%.'], en: ['Certified', 'Pass the final exam with at least 80%.'] },
};

export const BADGE_IDS = Object.keys(BADGE_TEXT);

/** Badge name and description in the active language. */
export function badge(id: string): { name: string; desc: string } {
  const [name, desc] = BADGE_TEXT[id][getLang()];
  return { name, desc };
}

export function updateBadges(p: Progress, totalPuzzles: number): string[] {
  const has = new Set(p.badges);
  const earn = (id: string, cond: boolean) => {
    if (cond && !has.has(id)) {
      p.badges.push(id);
      has.add(id);
      return [id];
    }
    return [];
  };
  const ch = p.chapters;
  return [
    ...earn('first-sandbox', ch[2].missionDone),
    ...earn('net-guardian', ch[4].missionDone),
    ...earn('secret-keeper', ch[5].missionDone),
    ...earn('no-hints', CHAPTERS.filter((c) => ch[c].missionDone && ch[c].hintsUsed === 0).length >= 3),
    ...earn('architect', CHAPTERS.reduce((a, c) => a + ch[c].puzzlesDone.length, 0) >= totalPuzzles),
    ...earn('defender', p.defenderBest >= 14),
    ...earn('all-chapters', CHAPTERS.every((c) => chapterPassed(p, c))),
    ...earn('certified', p.exams.some((e) => e.score >= PASS)),
  ];
}

export function level(xp: number): { lvl: number; into: number; need: number } {
  let lvl = 1;
  let need = 150;
  let rest = xp;
  while (rest >= need) {
    rest -= need;
    lvl++;
    need = Math.round(need * 1.25);
  }
  return { lvl, into: rest, need };
}

/** Porównanie odpowiedzi tekstowych: bez wielkości liter, cudzysłowów i nadmiarowych spacji. */
export function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/["'`]/g, '').replace(/\s+/g, ' ');
}

export function shuffle<T>(arr: T[], rnd = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** JSON-safe deep copy; structuredClone is missing on older mobile browsers (iOS < 15.4). */
export function deepClone<T>(v: T): T {
  return typeof structuredClone === 'function' ? structuredClone(v) : (JSON.parse(JSON.stringify(v)) as T);
}
