// Gestion des salons de jeu en ligne. Le serveur fait autorité : il valide
// chaque coup avec le moteur de règles partagé avec le navigateur.

import { randomBytes, randomInt } from 'node:crypto';
import { Game, BLACK, WHITE } from '../public/js/gomoku.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 30 * 60 * 1000; // salon vide conservé 30 min
const MAX_ROOMS = 2000;

const colorName = (c) => (c === BLACK ? 'black' : 'white');

function cleanName(name, fallback) {
  const s = typeof name === 'string' ? name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) : '';
  return s || fallback;
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.sockets = new Map(); // ws -> { room, color }
  }

  newCode() {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 5; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Impossible de générer un code');
  }

  handle(ws, msg) {
    try {
      switch (msg.type) {
        case 'create':
          return this.create(ws, msg);
        case 'join':
          return this.join(ws, msg);
        case 'resume':
          return this.resume(ws, msg);
        case 'move':
          return this.move(ws, msg);
        case 'rematch':
          return this.rematch(ws);
        case 'chat':
          return this.chat(ws, msg);
        case 'leave':
          return this.leave(ws);
        default:
          return undefined;
      }
    } catch (err) {
      send(ws, { type: 'error', message: err.message || 'Erreur' });
    }
  }

  create(ws, msg) {
    this.leave(ws);
    if (this.rooms.size >= MAX_ROOMS) throw new Error('Trop de salons ouverts, réessayez plus tard');
    const size = [13, 15, 19].includes(msg.size) ? msg.size : 15;
    const code = this.newCode();
    let color = msg.color === 'white' ? WHITE : msg.color === 'black' ? BLACK : randomInt(2) ? BLACK : WHITE;
    const room = {
      code,
      game: new Game({ size, exactFive: !!msg.exactFive }),
      seats: {
        [BLACK]: null,
        [WHITE]: null,
      },
      score: { [BLACK]: 0, [WHITE]: 0 },
      rematch: new Set(),
      emptySince: null,
    };
    room.seats[color] = this.seat(ws, room, color, cleanName(msg.name, 'Joueur 1'));
    this.rooms.set(code, room);
    send(ws, { type: 'joined', code, token: room.seats[color].token, color: colorName(color) });
    this.broadcast(room);
  }

  seat(ws, room, color, name) {
    this.sockets.set(ws, { room, color });
    return { name, token: randomBytes(16).toString('hex'), ws };
  }

  join(ws, msg) {
    const code = String(msg.code || '').toUpperCase().trim();
    const room = this.rooms.get(code);
    if (!room) throw new Error('Salon introuvable. Vérifiez le code.');
    const current = this.sockets.get(ws);
    if (current && current.room === room) return;
    const free = [BLACK, WHITE].find((c) => !room.seats[c]);
    if (!free) throw new Error('Ce salon est déjà complet.');
    this.leave(ws);
    room.seats[free] = this.seat(ws, room, free, cleanName(msg.name, 'Joueur 2'));
    room.emptySince = null;
    send(ws, { type: 'joined', code, token: room.seats[free].token, color: colorName(free) });
    this.broadcast(room);
  }

  resume(ws, msg) {
    const room = this.rooms.get(String(msg.code || '').toUpperCase());
    const color = room && [BLACK, WHITE].find((c) => room.seats[c] && room.seats[c].token === msg.token);
    if (!color) {
      send(ws, { type: 'resume-failed' });
      return;
    }
    const seat = room.seats[color];
    if (seat.ws && seat.ws !== ws) {
      this.sockets.delete(seat.ws);
      send(seat.ws, { type: 'error', message: 'Session reprise depuis un autre onglet.' });
    }
    seat.ws = ws;
    room.emptySince = null;
    this.sockets.set(ws, { room, color });
    send(ws, { type: 'joined', code: room.code, token: seat.token, color: colorName(color) });
    this.broadcast(room);
  }

  move(ws, msg) {
    const info = this.sockets.get(ws);
    if (!info) throw new Error('Vous n’êtes dans aucun salon.');
    const { room, color } = info;
    if (!room.seats[BLACK] || !room.seats[WHITE]) throw new Error('En attente d’un adversaire.');
    if (room.game.over) throw new Error('La partie est terminée.');
    if (room.game.current !== color) throw new Error('Ce n’est pas votre tour.');
    if (!room.game.play(msg.x, msg.y)) throw new Error('Coup impossible.');
    if (room.game.winner) room.score[room.game.winner]++;
    this.broadcast(room);
  }

  rematch(ws) {
    const info = this.sockets.get(ws);
    if (!info || !info.room.game.over) return;
    const { room, color } = info;
    room.rematch.add(color);
    if (room.rematch.size === 2) {
      // on échange les couleurs pour que chacun commence à son tour
      const b = room.seats[BLACK];
      room.seats[BLACK] = room.seats[WHITE];
      room.seats[WHITE] = b;
      const sb = room.score[BLACK];
      room.score[BLACK] = room.score[WHITE];
      room.score[WHITE] = sb;
      for (const c of [BLACK, WHITE]) {
        const seat = room.seats[c];
        if (seat && seat.ws) {
          this.sockets.set(seat.ws, { room, color: c });
          send(seat.ws, { type: 'joined', code: room.code, token: seat.token, color: colorName(c) });
        }
      }
      room.game.reset();
      room.rematch.clear();
    }
    this.broadcast(room);
  }

  chat(ws, msg) {
    const info = this.sockets.get(ws);
    if (!info) return;
    const text = typeof msg.text === 'string' ? msg.text.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200) : '';
    if (!text) return;
    const now = Date.now();
    if (info.lastChat && now - info.lastChat < 400) return; // anti-flood
    info.lastChat = now;
    const from = info.room.seats[info.color]?.name || '?';
    for (const c of [BLACK, WHITE]) {
      send(info.room.seats[c]?.ws, { type: 'chat', from, color: colorName(info.color), text });
    }
  }

  leave(ws) {
    const info = this.sockets.get(ws);
    if (!info) return;
    this.sockets.delete(ws);
    const { room, color } = info;
    room.seats[color] = null;
    room.rematch.clear();
    if (!room.seats[BLACK] && !room.seats[WHITE]) {
      this.rooms.delete(room.code);
      return;
    }
    // l'adversaire restant récupère une partie neuve en attendant un nouveau joueur
    room.game.reset();
    room.score = { [BLACK]: 0, [WHITE]: 0 };
    this.broadcast(room, { left: true });
  }

  disconnect(ws) {
    const info = this.sockets.get(ws);
    if (!info) return;
    this.sockets.delete(ws);
    const seat = info.room.seats[info.color];
    if (seat && seat.ws === ws) seat.ws = null;
    const room = info.room;
    if (![BLACK, WHITE].some((c) => room.seats[c]?.ws)) room.emptySince = Date.now();
    this.broadcast(room);
  }

  sweep(now = Date.now()) {
    for (const [code, room] of this.rooms) {
      if (room.emptySince && now - room.emptySince > ROOM_TTL_MS) this.rooms.delete(code);
    }
  }

  dispose() {
    this.rooms.clear();
    this.sockets.clear();
  }

  snapshot(room) {
    const g = room.game;
    const player = (c) =>
      room.seats[c] ? { name: room.seats[c].name, connected: !!room.seats[c].ws } : null;
    return {
      code: room.code,
      size: g.size,
      exactFive: g.exactFive,
      moves: g.moves.map(({ x, y }) => [x, y]),
      current: colorName(g.current),
      winner: g.winner ? colorName(g.winner) : null,
      winLine: g.winLine,
      draw: g.draw,
      players: { black: player(BLACK), white: player(WHITE) },
      score: { black: room.score[BLACK], white: room.score[WHITE] },
      rematch: [...room.rematch].map(colorName),
    };
  }

  broadcast(room, extra = {}) {
    const state = this.snapshot(room);
    for (const c of [BLACK, WHITE]) {
      send(room.seats[c]?.ws, { type: 'state', room: state, ...extra });
    }
  }
}
