import { getLang, type Lang } from '../i18n';
import type { DefenderCard, Lesson, Mission, Puzzle, Question } from './types';
import { lessons as lessonsPl } from './lessons';
import { missions as missionsPl } from './missions';
import { questions as questionsPl } from './quiz';
import { defenderCards as defenderPl } from './defender';
import { puzzles as puzzlesPl } from './puzzles';
import { lessons as lessonsEn } from './en/lessons';
import { missionTexts } from './en/missions';
import { questions as questionsEn } from './en/quiz';
import { defenderCards as defenderEn } from './en/defender';
import { puzzles as puzzlesEn } from './en/puzzles';

export interface Content {
  lessons: Lesson[];
  missions: Mission[];
  questions: Question[];
  defenderCards: DefenderCard[];
  puzzles: Puzzle[];
}

/** Missions keep their logic in one place; only the texts are swapped. */
const missionsEn: Mission[] = missionsPl.map((m) => {
  const t = missionTexts[m.id];
  return {
    ...m,
    title: t.title,
    story: t.story,
    hints: t.hints,
    debrief: t.debrief,
    objectives: m.objectives.map((o, i) => ({ ...o, text: t.objectives[i] })),
  };
});

const BY_LANG: Record<Lang, Content> = {
  pl: { lessons: lessonsPl, missions: missionsPl, questions: questionsPl, defenderCards: defenderPl, puzzles: puzzlesPl },
  en: { lessons: lessonsEn, missions: missionsEn, questions: questionsEn, defenderCards: defenderEn, puzzles: puzzlesEn },
};

/** All learning content in the given (default: active) language. */
export const content = (lang: Lang = getLang()): Content => BY_LANG[lang];
