import { useMemo, useState } from 'react';
import { L } from '../i18n';
import type { Puzzle } from '../content/types';
import { shuffle } from '../engine/progress';
import { Inline } from './Md';

interface Props {
  puzzle: Puzzle;
  done: boolean;
  onSolve: () => void;
}

type OrderP = Extract<Puzzle, { kind: 'order' }>;
type ZonesP = Extract<Puzzle, { kind: 'zones' }>;

export function PuzzleView({ puzzle, done, onSolve }: Props) {
  return puzzle.kind === 'order' ? (
    <OrderPuzzle puzzle={puzzle} done={done} onSolve={onSolve} />
  ) : (
    <ZonesPuzzle puzzle={puzzle} done={done} onSolve={onSolve} />
  );
}

function OrderPuzzle({ puzzle, done, onSolve }: { puzzle: OrderP; done: boolean; onSolve: () => void }) {
  const initial = useMemo(() => {
    let s = shuffle(puzzle.items.map((_, i) => i));
    while (s.every((v, i) => v === i)) s = shuffle(s);
    return s;
  }, [puzzle]);
  const [order, setOrder] = useState(initial);
  const [drag, setDrag] = useState<number | null>(null);
  const [checked, setChecked] = useState<boolean | null>(null);

  function move(from: number, to: number) {
    if (to < 0 || to >= order.length) return;
    const o = [...order];
    const [x] = o.splice(from, 1);
    o.splice(to, 0, x);
    setOrder(o);
    setChecked(null);
  }

  function check() {
    const ok = order.every((v, i) => puzzle.items[v] === puzzle.items[i]);
    setChecked(ok);
    if (ok) onSolve();
  }

  return (
    <div className="puzzle">
      <h3>{puzzle.title} {done && <span className="tag">{L('ułożone', 'solved')}</span>}</h3>
      <p>{puzzle.intro}</p>
      <ol className="order">
        {order.map((v, pos) => {
          const right = checked !== null && puzzle.items[v] === puzzle.items[pos];
          return (
            <li
              key={v}
              draggable
              onDragStart={() => setDrag(pos)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (drag !== null) move(drag, pos);
                setDrag(null);
              }}
              className={checked === null ? '' : right ? 'ok' : 'no'}
            >
              <span className="grip" aria-hidden>⋮⋮</span>
              <span className="otext"><Inline text={puzzle.items[v]} /></span>
              <span className="arrows">
                <button className="icon" aria-label={L('W górę', 'Up')} onClick={() => move(pos, pos - 1)} disabled={pos === 0}>↑</button>
                <button className="icon" aria-label={L('W dół', 'Down')} onClick={() => move(pos, pos + 1)} disabled={pos === order.length - 1}>↓</button>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="row">
        <button className="btn" onClick={check}>{L('Sprawdź kolejność', 'Check the order')}</button>
        {checked === false && <span className="muted">{L('Zielone pozycje są na swoim miejscu. Popraw pozostałe.', 'Green items are in place. Fix the rest.')}</span>}
      </div>
      {checked && (
        <div className="banner good"><b>{L('Brawo!', 'Well done!')}</b> {puzzle.explain}</div>
      )}
    </div>
  );
}

function ZonesPuzzle({ puzzle, done, onSolve }: { puzzle: ZonesP; done: boolean; onSolve: () => void }) {
  const items = useMemo(() => shuffle(puzzle.items.map((_, i) => i)), [puzzle]);
  const [place, setPlace] = useState<Record<number, number>>({});
  const [sel, setSel] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);

  function put(item: number, zone: number | undefined) {
    setPlace((p) => {
      const n = { ...p };
      if (zone === undefined) delete n[item];
      else n[item] = zone;
      return n;
    });
    setSel(null);
    setChecked(false);
  }

  const allPlaced = Object.keys(place).length === puzzle.items.length;
  const allOk = allPlaced && puzzle.items.every((it, i) => place[i] === it.zone);

  function check() {
    setChecked(true);
    if (allOk) onSolve();
  }

  const chip = (i: number) => {
    const ok = checked && place[i] !== undefined ? place[i] === puzzle.items[i].zone : null;
    return (
      <button
        key={i}
        draggable
        onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))}
        onClick={() => setSel(sel === i ? null : i)}
        className={`chip ${sel === i ? 'sel' : ''} ${ok === true ? 'ok' : ok === false ? 'no' : ''}`}
        aria-pressed={sel === i}
      >
        {puzzle.items[i].label}
      </button>
    );
  };

  return (
    <div className="puzzle">
      <h3>{puzzle.title} {done && <span className="tag">{L('ułożone', 'solved')}</span>}</h3>
      <p>{puzzle.intro} {L('Przeciągnij element albo kliknij go, a potem kliknij strefę.', 'Drag an item, or click it and then click a zone.')}</p>
      <div
        className="pool"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => put(Number(e.dataTransfer.getData('text/plain')), undefined)}
        onClick={(e) => e.target === e.currentTarget && sel !== null && put(sel, undefined)}
      >
        {items.filter((i) => place[i] === undefined).map(chip)}
        {items.every((i) => place[i] !== undefined) && <span className="muted">{L('Wszystko rozmieszczone', 'Everything placed')}</span>}
      </div>
      <div className="zones">
        {puzzle.zones.map((z, zi) => (
          <div
            key={zi}
            className={`zone z${zi} ${sel !== null ? 'target' : ''}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => put(Number(e.dataTransfer.getData('text/plain')), zi)}
            onClick={(e) => e.target === e.currentTarget && sel !== null && put(sel, zi)}
          >
            <h4 onClick={() => sel !== null && put(sel, zi)}>{z}</h4>
            {items.filter((i) => place[i] === zi).map(chip)}
          </div>
        ))}
      </div>
      <div className="row">
        <button className="btn" onClick={check} disabled={!allPlaced}>{L('Sprawdź', 'Check')}</button>
        {checked && !allOk && <span className="muted">{L('Czerwone elementy są w złej strefie.', 'Red items are in the wrong zone.')}</span>}
      </div>
      {checked && allOk && <div className="banner good"><b>{L('Brawo!', 'Well done!')}</b> {puzzle.explain}</div>}
    </div>
  );
}
