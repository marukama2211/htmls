import { useEffect, useReducer, useRef, useState } from 'react';
import {
  COLS,
  ROWS,
  COLORS,
  getShape,
  emptyBoard,
  makeBag,
  spawnPiece,
  collides,
  mergePiece,
  clearLines,
  dropY,
  rotateCW,
  rotateCCW,
  scoreForLines,
} from './game.js';

const BEST_KEY = 'react-tris-best';
const KICKS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [-2, 0],
  [2, 0],
];
const NEXT_COUNT = 3;

export default function App() {
  const boardRef = useRef(emptyBoard());
  const pieceRef = useRef(null);
  const queueRef = useRef([]);
  const holdRef = useRef(null);
  const canHoldRef = useRef(true);
  const scoreRef = useRef(0);
  const linesRef = useRef(0);
  const levelRef = useRef(1);
  const [ui, setUi] = useState({ score: 0, lines: 0, level: 1, hold: null, queue: [] });
  const [status, setStatus] = useState('menu'); // menu | playing | paused | over
  const [best, setBest] = useState(() => Number(localStorage.getItem(BEST_KEY) || 0));
  const [, force] = useReducer((x) => x + 1, 0);

  const syncUi = () => {
    setUi({
      score: scoreRef.current,
      lines: linesRef.current,
      level: levelRef.current,
      hold: holdRef.current,
      queue: queueRef.current.slice(0, NEXT_COUNT),
    });
  };

  const finish = () => {
    setStatus('over');
    setBest((b) => {
      const next = Math.max(b, scoreRef.current);
      localStorage.setItem(BEST_KEY, String(next));
      return next;
    });
  };

  const spawn = () => {
    const q = queueRef.current;
    while (q.length < NEXT_COUNT + 1) q.push(...makeBag());
    const p = spawnPiece(q.shift());
    pieceRef.current = p;
    if (collides(boardRef.current, p)) finish();
  };

  const lock = () => {
    const p = pieceRef.current;
    if (!p) return;
    const { over } = mergePiece(boardRef.current, p);
    pieceRef.current = null;
    if (over) {
      force();
      finish();
      return;
    }
    const cleared = clearLines(boardRef.current);
    if (cleared > 0) {
      scoreRef.current += scoreForLines(cleared) * levelRef.current;
      linesRef.current += cleared;
      levelRef.current = Math.floor(linesRef.current / 10) + 1;
    }
    canHoldRef.current = true;
    spawn();
    syncUi();
    force();
  };

  const actions = {
    move(dx) {
      const p = pieceRef.current;
      if (p && !collides(boardRef.current, { ...p, x: p.x + dx })) {
        p.x += dx;
        force();
      }
    },
    stepDown() {
      const p = pieceRef.current;
      if (!p) return;
      if (!collides(boardRef.current, { ...p, y: p.y + 1 })) {
        p.y++;
        force();
      } else {
        lock();
      }
    },
    softDrop() {
      const p = pieceRef.current;
      if (!p) return;
      if (!collides(boardRef.current, { ...p, y: p.y + 1 })) {
        p.y++;
        scoreRef.current += 1;
        syncUi();
        force();
      } else {
        lock();
      }
    },
    hardDrop() {
      const p = pieceRef.current;
      if (!p) return;
      const gy = dropY(boardRef.current, p);
      scoreRef.current += 2 * (gy - p.y);
      p.y = gy;
      lock();
    },
    rotate(dir) {
      const p = pieceRef.current;
      if (!p) return;
      const m = dir > 0 ? rotateCW(p.m) : rotateCCW(p.m);
      for (const [kx, ky] of KICKS) {
        if (!collides(boardRef.current, { ...p, m, x: p.x + kx, y: p.y + ky })) {
          pieceRef.current = { ...p, m, x: p.x + kx, y: p.y + ky };
          force();
          return;
        }
      }
    },
    holdSwap() {
      if (!canHoldRef.current) return;
      const p = pieceRef.current;
      if (!p) return;
      const prev = holdRef.current;
      holdRef.current = p.type;
      if (prev) {
        const np = spawnPiece(prev);
        if (collides(boardRef.current, np)) {
          pieceRef.current = np;
          force();
          finish();
          return;
        }
        pieceRef.current = np;
      } else {
        spawn();
      }
      canHoldRef.current = false;
      syncUi();
      force();
    },
  };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const start = () => {
    boardRef.current = emptyBoard();
    queueRef.current = [];
    holdRef.current = null;
    canHoldRef.current = true;
    scoreRef.current = 0;
    linesRef.current = 0;
    levelRef.current = 1;
    pieceRef.current = null;
    spawn();
    syncUi();
    setStatus('playing');
    force();
  };

  const togglePause = () =>
    setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));

  useEffect(() => {
    if (status !== 'playing') return undefined;
    const id = setInterval(() => actionsRef.current.stepDown(), Math.max(80, 1000 - (ui.level - 1) * 85));
    return () => clearInterval(id);
  }, [status, ui.level]);

  useEffect(() => {
    const onKey = (e) => {
      const k = e.code;
      if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'].includes(k)) e.preventDefault();
      if (status === 'menu') {
        if (k === 'Enter' || k === 'Space') start();
        return;
      }
      if (status === 'over') {
        if (k === 'KeyR' || k === 'Enter') start();
        return;
      }
      if (k === 'KeyP' || k === 'Escape') {
        togglePause();
        return;
      }
      if (status !== 'playing') return;
      const a = actionsRef.current;
      if (k === 'ArrowLeft') a.move(-1);
      else if (k === 'ArrowRight') a.move(1);
      else if (k === 'ArrowDown') a.softDrop();
      else if (k === 'ArrowUp' || k === 'KeyX') a.rotate(1);
      else if (k === 'KeyZ') a.rotate(-1);
      else if (k === 'Space') a.hardDrop();
      else if (k === 'KeyC' || k === 'ShiftLeft' || k === 'ShiftRight') a.holdSwap();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status]);

  const view = () => {
    const cells = boardRef.current.map((row) => [...row]);
    const p = pieceRef.current;
    const ghosts = [];
    if (p && (status === 'playing' || status === 'paused')) {
      const gy = dropY(boardRef.current, p);
      for (let r = 0; r < p.m.length; r++) {
        for (let c = 0; c < p.m[r].length; c++) {
          if (!p.m[r][c]) continue;
          const gx = p.x + c;
          const gyy = gy + r;
          if (gyy >= 0 && !cells[gyy][gx]) ghosts.push([gyy, gx]);
          const py = p.y + r;
          if (py >= 0) cells[py][gx] = p.type;
        }
      }
    }
    return { cells, ghosts };
  };

  const { cells, ghosts } = view();
  const ghostSet = new Set(ghosts.map(([r, c]) => r * COLS + c));

  return (
    <div className="app">
      <header className="header">
        <h1>REACT TRIS</h1>
        <p className="subtitle">React 18 + Vite — CI auto-build edition</p>
      </header>
      <div className="layout">
        <aside className="panel side">
          <section className="box">
            <h2>HOLD</h2>
            <MiniGrid type={ui.hold} />
          </section>
          <section className="box">
            <h2>NEXT</h2>
            {ui.queue.map((t, i) => (
              <MiniGrid key={`${t}-${i}`} type={t} small={i > 0} />
            ))}
          </section>
        </aside>
        <div className="board-wrap">
          <div className="board">
            {cells.flatMap((row, r) =>
              row.map((type, c) => {
                const idx = r * COLS + c;
                const isGhost = ghostSet.has(idx);
                return (
                  <div
                    key={idx}
                    className={'cell' + (type ? ' filled' : '') + (isGhost ? ' ghost' : '')}
                    style={type || isGhost ? { '--c': COLORS[type] } : undefined}
                  />
                );
              }),
            )}
          </div>
          {status !== 'playing' && (
            <div className="overlay">
              {status === 'menu' && (
                <div className="panel">
                  <h2>REACT TRIS</h2>
                  <p>7種バッグ・ホールド・ゴースト表示付きテトリス</p>
                  <button type="button" onClick={start}>ゲームスタート</button>
                  <p className="hint">Enter / Space でも開始</p>
                </div>
              )}
              {status === 'paused' && (
                <div className="panel">
                  <h2>PAUSE</h2>
                  <button type="button" onClick={togglePause}>つづける</button>
                  <button type="button" className="ghost-btn" onClick={start}>はじめから</button>
                </div>
              )}
              {status === 'over' && (
                <div className="panel">
                  <h2>GAME OVER</h2>
                  <p className="big-score">{ui.score.toLocaleString()} pts</p>
                  <p>ベスト: {best.toLocaleString()} pts</p>
                  <button type="button" onClick={start}>もう一度 (R)</button>
                </div>
              )}
            </div>
          )}
        </div>
        <aside className="panel stats">
          <section className="box">
            <h2>SCORE</h2>
            <p className="big-score">{ui.score.toLocaleString()}</p>
          </section>
          <section className="box">
            <h2>BEST</h2>
            <p className="big-score">{best.toLocaleString()}</p>
          </section>
          <section className="box row2">
            <div>
              <h2>LEVEL</h2>
              <p className="big-score">{ui.level}</p>
            </div>
            <div>
              <h2>LINES</h2>
              <p className="big-score">{ui.lines}</p>
            </div>
          </section>
          <section className="box keys">
            <h2>操作</h2>
            <p>← → 移動 / ↓ ソフトドロップ</p>
            <p>↑ X 回転 CW / Z CCW</p>
            <p>Space ハードドロップ / C ホールド</p>
            <p>P ポーズ</p>
          </section>
        </aside>
      </div>
      <div className="touch" aria-label="タッチ操作">
        <button type="button" onClick={() => actionsRef.current.move(-1)}>←</button>
        <button type="button" onClick={() => actionsRef.current.rotate(1)}>⟳</button>
        <button type="button" onClick={() => actionsRef.current.move(1)}>→</button>
        <button type="button" onClick={() => actionsRef.current.softDrop()}>↓</button>
        <button type="button" onClick={() => actionsRef.current.hardDrop()}>⤓</button>
        <button type="button" onClick={() => actionsRef.current.holdSwap()}>HOLD</button>
        {status === 'menu' || status === 'over' ? (
          <button type="button" className="start-btn" onClick={start}>START</button>
        ) : (
          <button type="button" className="start-btn" onClick={togglePause}>❚❚</button>
        )}
      </div>
      <footer className="footer">
        <p>React 18 · Vite 5 · GitHub Actions で自動ビルドされた成果物</p>
      </footer>
    </div>
  );
}

function MiniGrid({ type, small }) {
  if (!type) {
    return <div className={'mini' + (small ? ' small' : '')} aria-hidden="true" />;
  }
  const m = getShape(type);
  return (
    <div className={'mini' + (small ? ' small' : '')}>
      {m.flatMap((row, r) =>
        row.map((v, c) => (
          <div key={`${r}-${c}`} className={'cell' + (v ? ' filled' : '')} style={v ? { '--c': COLORS[type] } : undefined} />
        )),
      )}
    </div>
  );
}
