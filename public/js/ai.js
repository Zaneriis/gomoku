// Intelligence artificielle du Gomoku.
//
// Évaluation par « fenêtres » : chaque segment de 5 cases alignées qui ne contient
// les pierres que d'un seul joueur rapporte des points à ce joueur, d'autant plus
// qu'il en contient. Le score est maintenu de façon incrémentale, ce qui permet
// une recherche négamax alpha-bêta rapide avec approfondissement itératif.

import { BLACK, WHITE, EMPTY, other } from './gomoku.js';

const WEIGHTS = [0, 1, 12, 160, 2400, 1e7];
const WIN = 1e9;

export const LEVELS = {
  easy: { label: 'Apprenti' },
  medium: { label: 'Artisan' },
  hard: { label: 'Maître horloger' },
};

const contribution = (b, w) => {
  if (b && w) return 0;
  if (b) return WEIGHTS[b];
  if (w) return -WEIGHTS[w];
  return 0;
};

export class Engine {
  constructor(size) {
    this.size = size;
    const n = size * size;
    const windows = [];
    const dirs = [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        for (const [dx, dy] of dirs) {
          const ex = x + dx * 4;
          const ey = y + dy * 4;
          if (ex < 0 || ey < 0 || ex >= size || ey >= size) continue;
          const cells = [];
          for (let k = 0; k < 5; k++) cells.push((y + dy * k) * size + (x + dx * k));
          windows.push(cells);
        }
      }
    }
    this.windowCount = windows.length;
    this.cellWindows = Array.from({ length: n }, () => []);
    windows.forEach((cells, w) => cells.forEach((c) => this.cellWindows[c].push(w)));
    this.cellWindows = this.cellWindows.map((list) => Int32Array.from(list));
    this.countB = new Uint8Array(windows.length);
    this.countW = new Uint8Array(windows.length);
    this.board = new Uint8Array(n);
    this.score = 0; // du point de vue de Noir
    this.stones = 0;
    this.fives = 0;

    // voisinage (distance de Tchebychev ≤ 2) pour générer les candidats
    this.neighbors = [];
    for (let i = 0; i < n; i++) {
      const x = i % size;
      const y = (i / size) | 0;
      const list = [];
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < size && ny < size) list.push(ny * size + nx);
        }
      }
      this.neighbors.push(Int32Array.from(list));
    }
    this.near = new Uint16Array(n); // nombre de pierres dans le voisinage
  }

  load(board) {
    for (let i = 0; i < board.length; i++) if (board[i] !== EMPTY) this.place(i, board[i]);
  }

  place(i, p) {
    this.board[i] = p;
    this.stones++;
    for (const w of this.cellWindows[i]) {
      const b = this.countB[w];
      const wh = this.countW[w];
      this.score -= contribution(b, wh);
      if (p === BLACK) this.countB[w] = b + 1;
      else this.countW[w] = wh + 1;
      const nb = this.countB[w];
      const nw = this.countW[w];
      if ((nb === 5 && !nw) || (nw === 5 && !nb)) this.fives++;
      this.score += contribution(nb, nw);
    }
    for (const j of this.neighbors[i]) this.near[j]++;
  }

  remove(i) {
    const p = this.board[i];
    this.board[i] = EMPTY;
    this.stones--;
    for (const w of this.cellWindows[i]) {
      const b = this.countB[w];
      const wh = this.countW[w];
      if ((b === 5 && !wh) || (wh === 5 && !b)) this.fives--;
      this.score -= contribution(b, wh);
      if (p === BLACK) this.countB[w] = b - 1;
      else this.countW[w] = wh - 1;
      this.score += contribution(this.countB[w], this.countW[w]);
    }
    for (const j of this.neighbors[i]) this.near[j]--;
  }

  /** Gain d'évaluation (du point de vue de p) si p jouait en i. */
  gain(i, p) {
    let g = 0;
    let five = false;
    for (const w of this.cellWindows[i]) {
      const own = p === BLACK ? this.countB[w] : this.countW[w];
      const opp = p === BLACK ? this.countW[w] : this.countB[w];
      if (opp) {
        // on bloque une fenêtre adverse
        if (!own) g += WEIGHTS[opp];
      } else {
        g += WEIGHTS[own + 1] - WEIGHTS[own];
        if (own === 4) five = true;
      }
    }
    return five ? WIN : g;
  }

  candidates() {
    const out = [];
    for (let i = 0; i < this.board.length; i++) {
      if (this.board[i] === EMPTY && this.near[i] > 0) out.push(i);
    }
    return out;
  }

  /** Candidats triés par intérêt pour le joueur p, avec gestion des coups forcés. */
  orderedMoves(p, limit) {
    const opp = other(p);
    const scored = [];
    const blocks = [];
    for (const i of this.candidates()) {
      const attack = this.gain(i, p);
      if (attack >= WIN) return { win: i, moves: [i] };
      const defense = this.gain(i, opp);
      if (defense >= WIN) blocks.push(i);
      scored.push({ i, s: attack + defense * 0.85 });
    }
    if (blocks.length) return { win: -1, moves: blocks, forced: true };
    scored.sort((a, b) => b.s - a.s);
    const moves = scored.slice(0, limit).map((m) => m.i);
    return { win: -1, moves, scored };
  }

  evaluate(p) {
    return p === BLACK ? this.score : -this.score;
  }
}

class Timeout extends Error {}

function negamax(engine, p, depth, alpha, beta, ply, ctx) {
  if ((++ctx.nodes & 1023) === 0 && performance.now() > ctx.deadline) throw new Timeout();
  const { win, moves } = engine.orderedMoves(p, ctx.width);
  if (win >= 0) return WIN - ply;
  if (!moves.length) return 0;
  if (depth === 0) return engine.evaluate(p);
  let best = -Infinity;
  for (const i of moves) {
    engine.place(i, p);
    const v = -negamax(engine, other(p), depth - 1, -beta, -alpha, ply + 1, ctx);
    engine.remove(i);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Choisit un coup.
 * @param {{size:number, board:ArrayLike<number>, current:number}} state
 * @param {'easy'|'medium'|'hard'} level
 * @param {{timeMs?:number}} [opts]
 * @returns {{x:number, y:number}}
 */
export function chooseMove(state, level = 'medium', opts = {}) {
  const { size, board, current } = state;
  const engine = new Engine(size);
  engine.load(board);
  const toXY = (i) => ({ x: i % size, y: (i / size) | 0 });
  const center = ((size / 2) | 0) * size + ((size / 2) | 0);

  if (engine.stones === 0) {
    if (level === 'easy') {
      const off = () => Math.floor(Math.random() * 5) - 2;
      const c = (size / 2) | 0;
      return { x: c + off(), y: c + off() };
    }
    return toXY(center);
  }

  const first = engine.orderedMoves(current, 30);
  if (first.win >= 0) return toXY(first.win);
  if (first.forced) return toXY(first.moves[0]);

  if (level === 'easy') {
    // Un apprenti : il voit les coups gagnants et les menaces directes,
    // mais choisit au hasard parmi ses meilleures idées et rate parfois une parade.
    const pool = first.scored.slice(0, 6);
    if (Math.random() < 0.35) return toXY(pool[0].i);
    return toXY(pickRandom(pool).i);
  }

  if (level === 'medium') {
    const top = first.scored;
    const best = top[0].s;
    const pool = top.filter((m) => m.s >= best * 0.92).slice(0, 3);
    return toXY(pickRandom(pool).i);
  }

  // Maître : approfondissement itératif avec limite de temps.
  const ctx = {
    nodes: 0,
    deadline: performance.now() + (opts.timeMs ?? 1500),
    width: 12,
  };
  let bestMove = first.moves[0];
  const rootMoves = first.moves.slice(0, 16);
  try {
    for (let depth = 1; depth <= 10; depth++) {
      let alpha = -Infinity;
      let localBest = rootMoves[0];
      const results = [];
      for (const i of rootMoves) {
        engine.place(i, current);
        const v = -negamax(engine, other(current), depth - 1, -Infinity, -alpha, 1, ctx);
        engine.remove(i);
        results.push({ i, v });
        if (v > alpha) {
          alpha = v;
          localBest = i;
        }
      }
      bestMove = localBest;
      // réordonne les coups racine pour la profondeur suivante
      results.sort((a, b) => b.v - a.v);
      rootMoves.splice(0, rootMoves.length, ...results.map((r) => r.i));
      if (alpha >= WIN - 100) break; // victoire forcée trouvée
    }
  } catch (e) {
    if (!(e instanceof Timeout)) throw e;
  }
  return toXY(bestMove);
}

export { BLACK, WHITE };
