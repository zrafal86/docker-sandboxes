import { describe, expect, it } from 'vitest';
import { execute } from '../src/engine/sbxSim';
import { missions } from '../src/content/missions';
import { questions } from '../src/content/quiz';
import { lessons } from '../src/content/lessons';
import { defenderCards } from '../src/content/defender';
import { puzzles } from '../src/content/puzzles';

describe('missions', () => {
  for (const m of missions) {
    it(`${m.id}: solution satisfies all objectives`, () => {
      const s = m.setup();
      expect(m.objectives.every((o) => o.check(s))).toBe(false); // nie jest wygrana od startu
      for (const raw of m.solution) {
        const expectFail = raw.startsWith('!');
        const line = expectFail ? raw.slice(1) : raw;
        const r = execute(s, line);
        expect(!!r.error, `${line} → ${r.out}`).toBe(expectFail);
      }
      for (const o of m.objectives) expect(o.check(s), o.text).toBe(true);
      expect(m.failIf?.(s) ?? null).toBeNull();
    });
  }

  it('one mission per chapter 1..9', () => {
    expect(missions.map((m) => m.chapter).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('m9 fails when sbx reset is used', () => {
    const m = missions.find((x) => x.id === 'm9')!;
    const s = m.setup();
    execute(s, 'sbx reset');
    expect(m.failIf!(s)).toBeTruthy();
  });
});

describe('quiz', () => {
  it('unique ids', () => {
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
  });
  it('each chapter has >= 5 questions', () => {
    for (let c = 1; c <= 9; c++) expect(questions.filter((q) => q.chapter === c).length).toBeGreaterThanOrEqual(5);
  });
  for (const q of questions) {
    it(`${q.id} is well-formed`, () => {
      expect(q.source).toMatch(/^https:\/\//);
      expect(q.explain.length).toBeGreaterThan(10);
      if (q.type === 'single') expect(q.answer).toBeLessThan(q.options.length);
      if (q.type === 'multi') {
        expect(q.answer.length).toBeGreaterThan(0);
        q.answer.forEach((a) => expect(a).toBeLessThan(q.options.length));
      }
      if (q.type === 'fill') expect(q.answer.length).toBeGreaterThan(0);
    });
  }
});

describe('other content', () => {
  it('lessons cover chapters 1..9 with sources', () => {
    expect(lessons.map((l) => l.chapter)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    lessons.forEach((l) => expect(l.sources.length).toBeGreaterThan(0));
  });
  it('defender cards valid', () => {
    for (const d of defenderCards) {
      expect(d.risk).toBeLessThan(d.risks.length);
      expect(d.defense).toBeLessThan(d.defenses.length);
      expect(d.source).toMatch(/^https:\/\//);
    }
  });
  it('puzzles valid', () => {
    for (const p of puzzles) {
      expect(p.source).toMatch(/^https:\/\//);
      if (p.kind === 'zones') p.items.forEach((i) => expect(i.zone).toBeLessThan(p.zones.length));
    }
  });
});
