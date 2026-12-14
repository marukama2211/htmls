export const COLS = 10;
export const ROWS = 20;

export const COLORS = {
  I: '#3fd8e8',
  O: '#f6c945',
  T: '#b46ef0',
  S: '#5fd068',
  Z: '#f25c54',
  J: '#4f7df9',
  L: '#f2913d',
};

const SHAPES = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

export function getShape(type) {
  return SHAPES[type].map((row) => [...row]);
}

export function emptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

export function makeBag() {
  const types = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
  for (let i = types.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [types[i], types[j]] = [types[j], types[i]];
  }
  return types;
}

export function spawnPiece(type) {
  const m = getShape(type);
  return {
    type,
    m,
    x: Math.floor((COLS - m[0].length) / 2),
    y: type === 'I' ? -1 : 0,
  };
}

export function rotateCW(m) {
  return m[0].map((_, c) => m.map((row) => row[c]).reverse());
}

export function rotateCCW(m) {
  return m[0].map((_, c) => m.map((row) => row[c])).reverse();
}

export function collides(board, p) {
  for (let r = 0; r < p.m.length; r++) {
    for (let c = 0; c < p.m[r].length; c++) {
      if (!p.m[r][c]) continue;
      const nx = p.x + c;
      const ny = p.y + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

export function mergePiece(board, p) {
  let over = false;
  for (let r = 0; r < p.m.length; r++) {
    for (let c = 0; c < p.m[r].length; c++) {
      if (!p.m[r][c]) continue;
      const ny = p.y + r;
      if (ny < 0) {
        over = true;
        continue;
      }
      board[ny][p.x + c] = p.type;
    }
  }
  return { over };
}

export function clearLines(board) {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every((cell) => cell)) {
      board.splice(r, 1);
      board.unshift(Array(COLS).fill(null));
      cleared++;
      r++;
    }
  }
  return cleared;
}

export function dropY(board, p) {
  let y = p.y;
  while (!collides(board, { ...p, y: y + 1 })) y++;
  return y;
}

export function scoreForLines(n) {
  return [0, 100, 300, 500, 800][n] || 0;
}
