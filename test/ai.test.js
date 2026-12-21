import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, BLACK, WHITE } from '../public/js/gomoku.js';
import { chooseMove } from '../public/js/ai.js';

const stateOf = (g) => ({ size: g.size, board: g.board, current: g.current });

function setup(moves) {
  const g = new Game();
  for (const [x, y] of moves) assert.ok(g.play(x, y));
  return g;
}

for (const level of ['easy', 'medium', 'hard']) {
  test(`${level} : joue au centre puis termine un alignement de quatre`, () => {
    const g0 = new Game();
    const first = chooseMove(stateOf(g0), level);
    assert.ok(Math.abs(first.x - 7) <= 2 && Math.abs(first.y - 7) <= 2);
    // Noir : quatre pierres en (3..6, 7), Blanc éparpillé ; à Noir de jouer
    const g = setup([[3, 7], [0, 0], [4, 7], [0, 2], [5, 7], [0, 4], [6, 7], [14, 14]]);
    const m = chooseMove(stateOf(g), level, { timeMs: 300 });
    assert.ok((m.x === 2 || m.x === 7) && m.y === 7, JSON.stringify(m));
  });

  test(`${level} : bloque un quatre adverse`, () => {
    // Blanc à jouer, Noir menace (2..5, 3) avec une extrémité bloquée
    const g = setup([[2, 3], [1, 3], [3, 3], [10, 10], [4, 3], [10, 12], [5, 3]]);
    assert.equal(g.current, WHITE);
    const m = chooseMove(stateOf(g), level, { timeMs: 300 });
    assert.deepEqual(m, { x: 6, y: 3 });
  });
}

test('maître : bloque un trois ouvert', () => {
  const g = setup([[6, 7], [0, 0], [7, 7], [14, 0], [8, 7]]);
  const m = chooseMove(stateOf(g), 'hard', { timeMs: 500 });
  assert.equal(m.y, 7);
  assert.ok([4, 5, 9, 10].includes(m.x), JSON.stringify(m));
});

function duel(blackLevel, whiteLevel) {
  const g = new Game();
  while (!g.over) {
    const level = g.current === BLACK ? blackLevel : whiteLevel;
    const m = chooseMove(stateOf(g), level, { timeMs: 150 });
    assert.ok(g.play(m.x, m.y), 'coup légal');
  }
  return g.winner;
}

test('le maître bat l’apprenti', () => {
  let wins = 0;
  for (let i = 0; i < 4; i++) {
    if (duel('hard', 'easy') === BLACK) wins++;
    if (duel('easy', 'hard') === WHITE) wins++;
  }
  assert.ok(wins >= 7, `victoires du maître : ${wins}/8`);
});
