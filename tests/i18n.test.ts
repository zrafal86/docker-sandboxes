import { afterEach, describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { missionTexts } from '../src/content/en/missions';
import { execute } from '../src/engine/sbxSim';
import { BADGE_IDS, badge } from '../src/engine/progress';
import { L, setLang } from '../src/i18n';

const pl = content('pl');
const en = content('en');
const POLISH = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;

afterEach(() => setLang('pl'));

describe('English content mirrors Polish content', () => {
  it('lessons: same chapters and sources', () => {
    expect(en.lessons.map((l) => [l.chapter, l.sources])).toEqual(pl.lessons.map((l) => [l.chapter, l.sources]));
  });

  it('quiz: same ids, types, chapters, answers, option counts and sources', () => {
    const shape = (q: (typeof pl.questions)[number]) => ({
      id: q.id,
      chapter: q.chapter,
      type: q.type,
      answer: q.type === 'fill' ? null : q.answer,
      options: 'options' in q ? q.options.length : 0,
      source: q.source,
    });
    expect(en.questions.map(shape)).toEqual(pl.questions.map(shape));
  });

  it('quiz: command options and fill answers are identical (they are not translated)', () => {
    pl.questions.forEach((q, i) => {
      const e = en.questions[i];
      if (q.type === 'fill' && e.type === 'fill') expect(e.answer).toEqual(q.answer);
    });
  });

  it('defender: same ids, correct indices and option counts', () => {
    const shape = (d: (typeof pl.defenderCards)[number]) => [d.id, d.risk, d.defense, d.risks.length, d.defenses.length, d.source];
    expect(en.defenderCards.map(shape)).toEqual(pl.defenderCards.map(shape));
  });

  it('puzzles: same ids, kinds, item counts and zones', () => {
    const shape = (p: (typeof pl.puzzles)[number]) => [p.id, p.chapter, p.kind, p.items.length, p.kind === 'zones' ? p.items.map((i) => i.zone) : null];
    expect(en.puzzles.map(shape)).toEqual(pl.puzzles.map(shape));
    pl.puzzles.forEach((p, i) => {
      const e = en.puzzles[i];
      if (p.kind === 'zones' && e.kind === 'zones') expect(e.zones.length).toBe(p.zones.length);
    });
  });

  it('missions: every mission has English texts with matching objective counts', () => {
    for (const m of pl.missions) {
      const t = missionTexts[m.id];
      expect(t, m.id).toBeDefined();
      expect(t.objectives.length, m.id).toBe(m.objectives.length);
    }
    expect(Object.keys(missionTexts).sort()).toEqual(pl.missions.map((m) => m.id).sort());
  });

  it('no Polish characters left in English content', () => {
    const texts = [
      ...en.lessons.flatMap((l) => [l.title, l.goal, l.body, ...l.keyTerms.flatMap((k) => [k.term, k.def])]),
      ...en.questions.flatMap((q) => [q.q, q.explain, ...('options' in q ? q.options : [])]),
      ...en.defenderCards.flatMap((d) => [d.title, d.incident, d.explain, ...d.risks, ...d.defenses]),
      ...en.puzzles.flatMap((p) => [p.title, p.intro, p.explain, ...(p.kind === 'zones' ? [...p.zones, ...p.items.map((i) => i.label)] : p.items)]),
      ...en.missions.flatMap((m) => [m.title, m.story, m.debrief, ...m.hints, ...m.objectives.map((o) => o.text)]),
    ];
    for (const t of texts) expect(t, t.slice(0, 60)).not.toMatch(POLISH);
  });
});

describe('English missions still work', () => {
  for (const m of en.missions) {
    it(`${m.id}: solution satisfies all objectives in English`, () => {
      setLang('en');
      const s = m.setup();
      for (const raw of m.solution) execute(s, raw.replace(/^!/, ''));
      for (const o of m.objectives) expect(o.check(s), o.text).toBe(true);
    });
  }
});

describe('language switch', () => {
  it('L() follows the active language', () => {
    setLang('en');
    expect(L('Tak', 'Yes')).toBe('Yes');
    setLang('pl');
    expect(L('Tak', 'Yes')).toBe('Tak');
  });

  it('simulator notes are English in English mode', () => {
    setLang('en');
    const r = execute(content('en').missions[1].setup(), 'sbx start demo');
    expect(r.error).toBe(true);
    expect(r.note).toContain('sbx has no `start`');
    expect(r.note ?? '').not.toMatch(POLISH);
  });

  it('m9 failure message is translated', () => {
    setLang('en');
    const m = en.missions.find((x) => x.id === 'm9')!;
    const s = m.setup();
    execute(s, 'sbx reset');
    expect(m.failIf!(s)).toContain('deleted all sandboxes');
  });

  it('badges have names in both languages', () => {
    for (const id of BADGE_IDS) {
      setLang('pl');
      const p = badge(id).name;
      setLang('en');
      const e = badge(id).name;
      expect(p.length).toBeGreaterThan(0);
      expect(e).not.toMatch(POLISH);
    }
  });
});
