import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, BLACK, WHITE } from '../public/js/gomoku.js';

function playAll(g, moves) {
  for (const [x, y] of moves) assert.ok(g.play(x, y), `coup ${x},${y}`);
}

test('noir commence et les tours alternent', () => {
  const g = new Game();
  assert.equal(g.current, BLACK);
  g.play(7, 7);
  assert.equal(g.current, WHITE);
  assert.equal(g.play(7, 7), false, 'case occupée');
  assert.equal(g.play(-1, 0), false, 'hors plateau');
});

test('cinq en ligne horizontal gagne', () => {
  const g = new Game();
  playAll(g, [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0]]);
  assert.equal(g.winner, BLACK);
  assert.equal(g.winLine.length, 5);
  assert.equal(g.play(5, 5), false, 'plus de coup après la victoire');
});

test('diagonales dans les deux sens', () => {
  const g2 = new Game();
  playAll(g2, [[0, 0], [9, 0], [1, 1], [9, 2], [2, 2], [9, 4], [3, 3], [9, 6], [4, 4]]);
  assert.equal(g2.winner, BLACK);
  const g3 = new Game();
  playAll(g3, [[5, 0], [0, 0], [4, 1], [0, 2], [3, 2], [0, 4], [2, 3], [0, 6], [1, 4]]);
  assert.equal(g3.winner, BLACK);
});

test('six en ligne : gagne en libre, pas en « cinq exactement »', () => {
  const seq = [[0, 0], [0, 5], [1, 0], [1, 5], [2, 0], [2, 5], [4, 0], [4, 5], [5, 0], [6, 6], [3, 0]];
  const free = new Game();
  playAll(free, seq);
  assert.equal(free.winner, BLACK);
  assert.equal(free.winLine.length, 6);
  const exact = new Game({ exactFive: true });
  playAll(exact, seq);
  assert.equal(exact.winner, 0);
});

test('annulation et sérialisation', () => {
  const g = new Game({ size: 13 });
  playAll(g, [[6, 6], [7, 7], [8, 8]]);
  g.undo();
  assert.equal(g.moves.length, 2);
  assert.equal(g.current, BLACK);
  const copy = Game.fromJSON(JSON.parse(JSON.stringify(g)));
  assert.deepEqual(Array.from(copy.board), Array.from(g.board));
  assert.equal(copy.size, 13);
});
