import { afterEach, describe, expect, it, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { App } from '../src/App';
import { emptyProgress, recordAnswer } from '../src/engine/progress';
import { missions } from '../src/content/missions';
import { puzzles } from '../src/content/puzzles';
import { MissionView } from '../src/components/MissionView';
import { PuzzleView } from '../src/components/PuzzleView';
import { Flashcards } from '../src/components/Flashcards';
import { DefenderView } from '../src/components/DefenderView';
import { setLang } from '../src/i18n';

const g = globalThis as unknown as { location: { hash: string } };

describe('render smoke tests', () => {
  beforeEach(() => {
    g.location = { hash: '' };
  });
  for (const hash of ['', '#map', '#ch-1', '#ch-5', '#review', '#defender', '#exam', '#progress']) {
    it(`App renders ${hash || '(default)'}`, () => {
      g.location.hash = hash;
      const p = emptyProgress();
      recordAnswer(p, 'q1-1', false);
      const html = renderToString(<App initial={p} />);
      expect(html).toContain('Sandbox Academy');
    });
  }
  it('fully progressed app renders', () => {
    const p = emptyProgress();
    for (const c of Object.keys(p.chapters)) Object.assign(p.chapters[Number(c)], { lessonRead: true, missionDone: true, quizBest: 1 });
    g.location.hash = '#ch-9';
    expect(renderToString(<App initial={p} />)).toContain('Troubleshooting');
  });
  for (const m of missions) it(`mission ${m.id} renders`, () => {
    expect(renderToString(<MissionView mission={m} done={false} onComplete={() => {}} />)).toContain(m.title);
  });
  for (const pz of puzzles) it(`puzzle ${pz.id} renders`, () => {
    expect(renderToString(<PuzzleView puzzle={pz} done={false} onSolve={() => {}} />)).toContain(pz.title);
  });
  it('flashcards + defender render', () => {
    expect(renderToString(<Flashcards progress={emptyProgress()} onGrade={() => {}} />)).toContain('Powtórki');
    expect(renderToString(<DefenderView best={0} onFinish={() => {}} />)).toContain('Security Defender');
  });
});

describe('render in English', () => {
  beforeEach(() => {
    g.location = { hash: '' };
    setLang('en');
  });
  afterEach(() => setLang('pl'));
  for (const hash of ['#map', '#ch-1', '#review', '#defender', '#exam', '#progress']) {
    it(`App renders ${hash} in English`, () => {
      g.location.hash = hash;
      const html = renderToString(<App initial={emptyProgress()} />);
      expect(html).toContain('Campaign');
      expect(html).not.toMatch(/[ąćęłńóśźż]/);
    });
  }
});
