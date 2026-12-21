// Moteur de règles du Gomoku, partagé entre le navigateur et le serveur.
// Pierres : 0 = vide, 1 = noir (commence), 2 = blanc.

export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;

export const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

export const other = (player) => (player === BLACK ? WHITE : BLACK);

export class Game {
  /**
   * @param {object} [opts]
   * @param {number} [opts.size=15] taille du plateau (9 à 19)
   * @param {boolean} [opts.exactFive=false] si vrai, un alignement de 6+ ne gagne pas
   */
  constructor({ size = 15, exactFive = false } = {}) {
    if (!Number.isInteger(size) || size < 9 || size > 19) {
      throw new Error('La taille du plateau doit être comprise entre 9 et 19');
    }
    this.size = size;
    this.exactFive = !!exactFive;
    this.reset();
  }

  reset() {
    this.board = new Uint8Array(this.size * this.size);
    this.current = BLACK;
    this.moves = [];
    this.winner = EMPTY;
    this.winLine = null;
    this.draw = false;
  }

  get over() {
    return this.winner !== EMPTY || this.draw;
  }

  idx(x, y) {
    return y * this.size + x;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  at(x, y) {
    return this.inside(x, y) ? this.board[this.idx(x, y)] : -1;
  }

  canPlay(x, y) {
    return (
      !this.over &&
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      this.inside(x, y) &&
      this.board[this.idx(x, y)] === EMPTY
    );
  }

  /** Joue un coup pour le joueur courant. Retourne false si le coup est illégal. */
  play(x, y) {
    if (!this.canPlay(x, y)) return false;
    const player = this.current;
    this.board[this.idx(x, y)] = player;
    this.moves.push({ x, y, player });
    const line = this.findWin(x, y, player);
    if (line) {
      this.winner = player;
      this.winLine = line;
    } else if (this.moves.length === this.size * this.size) {
      this.draw = true;
    }
    this.current = other(player);
    return true;
  }

  /** Annule le dernier coup. */
  undo() {
    const last = this.moves.pop();
    if (!last) return null;
    this.board[this.idx(last.x, last.y)] = EMPTY;
    this.current = last.player;
    this.winner = EMPTY;
    this.winLine = null;
    this.draw = false;
    return last;
  }

  /** Cherche un alignement gagnant passant par (x, y). */
  findWin(x, y, player) {
    for (const [dx, dy] of DIRECTIONS) {
      const line = [{ x, y }];
      let cx = x + dx;
      let cy = y + dy;
      while (this.at(cx, cy) === player) {
        line.push({ x: cx, y: cy });
        cx += dx;
        cy += dy;
      }
      cx = x - dx;
      cy = y - dy;
      while (this.at(cx, cy) === player) {
        line.unshift({ x: cx, y: cy });
        cx -= dx;
        cy -= dy;
      }
      if (this.exactFive ? line.length === 5 : line.length >= 5) return line;
    }
    return null;
  }

  toJSON() {
    return {
      size: this.size,
      exactFive: this.exactFive,
      moves: this.moves.map(({ x, y }) => [x, y]),
    };
  }

  static fromJSON(data) {
    const g = new Game({ size: data.size, exactFive: data.exactFive });
    for (const [x, y] of data.moves || []) {
      if (!g.play(x, y)) throw new Error('Partie invalide');
    }
    return g;
  }
}
