import { useEffect, useRef, useState } from 'react';
import { L } from '../i18n';
import { execute } from '../engine/sbxSim';
import type { SimState } from '../engine/types';

interface Line {
  kind: 'cmd' | 'out' | 'err' | 'note' | 'sys';
  text: string;
  prompt?: string;
}

const COMPLETIONS = [
  'sbx run ', 'sbx create ', 'sbx ls', 'sbx stop ', 'sbx rm ', 'sbx prune', 'sbx exec ', 'sbx cp ', 'sbx inspect ',
  'sbx policy init ', 'sbx policy allow network ', 'sbx policy deny network ', 'sbx policy ls', 'sbx policy rm network ',
  'sbx policy log', 'sbx policy reset', 'sbx secret set ', 'sbx secret ls', 'sbx secret rm ', 'sbx settings get ',
  'sbx settings set ', 'sbx mcp add ', 'sbx mcp ls', 'sbx diagnose', 'sbx daemon logs', 'sbx daemon restart',
  'sbx reset', 'sbx login', 'sbx logout', 'sbx version', 'sbx --help',
];

interface Props {
  state: SimState;
  onCommand: () => void;
  intro: string;
  disabled?: boolean;
}

export function Terminal({ state, onCommand, intro, disabled }: Props) {
  const [lines, setLines] = useState<Line[]>([{ kind: 'sys', text: intro }]);
  const [input, setInput] = useState('');
  const [hist, setHist] = useState<string[]>([]);
  const [hIdx, setHIdx] = useState(-1);
  const endRef = useRef<HTMLDivElement>(null);
  const inRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLines([{ kind: 'sys', text: intro }]);
  }, [intro, state]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [lines]);

  const prompt = `dev@host:${state.cwd.replace(state.home, '~')}$`;

  function submit() {
    const cmd = input;
    setInput('');
    setHIdx(-1);
    if (!cmd.trim()) {
      setLines((l) => [...l, { kind: 'cmd', text: '', prompt }]);
      return;
    }
    setHist((h) => [...h, cmd]);
    const r = execute(state, cmd);
    if (r.clear) {
      setLines([]);
      onCommand();
      return;
    }
    const add: Line[] = [{ kind: 'cmd', text: cmd, prompt }];
    if (r.out) add.push({ kind: r.error ? 'err' : 'out', text: r.out });
    if (r.note) add.push({ kind: 'note', text: r.note });
    setLines((l) => [...l, ...add]);
    onCommand();
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') submit();
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!hist.length) return;
      const i = hIdx < 0 ? hist.length - 1 : Math.max(0, hIdx - 1);
      setHIdx(i);
      setInput(hist[i]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (hIdx < 0) return;
      const i = hIdx + 1;
      if (i >= hist.length) {
        setHIdx(-1);
        setInput('');
      } else {
        setHIdx(i);
        setInput(hist[i]);
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const opts = COMPLETIONS.filter((c) => c.startsWith(input) && c !== input);
      if (opts.length === 1) setInput(opts[0]);
      else if (opts.length > 1) {
        let p = opts[0];
        for (const o of opts) while (!o.startsWith(p)) p = p.slice(0, -1);
        if (p.length > input.length) setInput(p);
        else setLines((l) => [...l, { kind: 'sys', text: opts.map((o) => o.trim()).join('   ') }]);
      }
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault();
      setLines([]);
    }
  }

  return (
    <div className="term" onClick={() => inRef.current?.focus()}>
      <div className="term-bar">
        <span className="dot" />
        <span className="dot" />
        <span className="dot" />
        <span className="term-title">{L('symulowany terminal · sbx', 'simulated terminal · sbx')}</span>
      </div>
      <div className="term-body" role="log" aria-live="polite">
        {lines.map((l, i) => (
          <div key={i} className={`tl tl-${l.kind}`}>
            {l.kind === 'cmd' && <span className="tp">{l.prompt} </span>}
            {l.kind === 'note' && <span className="tn">{L('wskazówka', 'tip')} </span>}
            {l.text}
          </div>
        ))}
        <div className="tl tl-in">
          <label htmlFor="term-input" className="tp">{prompt} </label>
          <input
            id="term-input"
            ref={inRef}
            value={input}
            disabled={disabled}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label={L('Wpisz komendę', 'Type a command')}
          />
        </div>
        <div ref={endRef} />
      </div>
    </div>
  );
}
