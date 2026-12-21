import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createServer } from '../server.js';

async function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const i = waiters.findIndex((w) => w.pred(msg));
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else inbox.push(msg);
  });
  await once(ws, 'open');
  return {
    ws,
    send: (m) => ws.send(JSON.stringify(m)),
    next(pred) {
      const i = inbox.findIndex(pred);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve) => waiters.push({ pred, resolve }));
    },
    drain() {
      inbox.length = 0;
    },
  };
}

const isType = (t) => (m) => m.type === t;

test('session en ligne complète', async (t) => {
  const server = createServer();
  server.listen(0);
  await once(server, 'listening');
  const { port } = server.address();
  t.after(() => server.close());

  // fichiers statiques
  const res = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Gomoku/);
  assert.equal((await fetch(`http://127.0.0.1:${port}/../package.json`)).status, 404);

  const a = await client(port);
  a.send({ type: 'create', name: 'Alice', size: 15, color: 'black' });
  const joinedA = await a.next(isType('joined'));
  assert.equal(joinedA.color, 'black');
  assert.match(joinedA.code, /^[A-Z2-9]{5}$/);

  const bad = await client(port);
  bad.send({ type: 'join', code: 'ZZZZZ', name: 'X' });
  assert.match((await bad.next(isType('error'))).message, /introuvable/);
  bad.ws.close();

  const b = await client(port);
  b.send({ type: 'join', code: joinedA.code.toLowerCase(), name: 'Bob' });
  const joinedB = await b.next(isType('joined'));
  assert.equal(joinedB.color, 'white');
  const st = await b.next((m) => m.type === 'state' && m.room.players.white);
  assert.equal(st.room.players.black.name, 'Alice');

  // tour de Blanc refusé
  b.send({ type: 'move', x: 7, y: 7 });
  assert.match((await b.next(isType('error'))).message, /tour/);

  // Noir gagne
  const seq = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0]];
  for (const [i, [x, y]] of seq.entries()) {
    (i % 2 ? b : a).send({ type: 'move', x, y });
    if (i < seq.length - 1) await a.next((m) => m.type === 'state' && m.room.moves.length === i + 1);
  }
  const end = await a.next((m) => m.type === 'state' && m.room.winner);
  assert.equal(end.room.winner, 'black');
  assert.equal(end.room.score.black, 1);

  // reconnexion de Bob avec son jeton
  b.ws.close();
  await a.next((m) => m.type === 'state' && m.room.players.white && !m.room.players.white.connected);
  const b2 = await client(port);
  b2.send({ type: 'resume', code: joinedB.code, token: joinedB.token });
  assert.equal((await b2.next(isType('joined'))).color, 'white');

  // revanche : les couleurs s'échangent
  a.drain();
  a.send({ type: 'rematch' });
  b2.send({ type: 'rematch' });
  const swapped = await a.next(isType('joined'));
  assert.equal(swapped.color, 'white');
  const fresh = await a.next((m) => m.type === 'state' && m.room.moves.length === 0);
  assert.equal(fresh.room.players.black.name, 'Bob');
  assert.equal(fresh.room.score.white, 1);

  // discussion
  b2.send({ type: 'chat', text: 'Bien joué !' });
  const chat = await a.next(isType('chat'));
  assert.equal(chat.text, 'Bien joué !');
  assert.equal(chat.from, 'Bob');

  // salon complet
  const c = await client(port);
  c.send({ type: 'join', code: joinedA.code, name: 'Carol' });
  assert.match((await c.next(isType('error'))).message, /complet/);

  for (const x of [a, b2, c]) x.ws.close();
});
