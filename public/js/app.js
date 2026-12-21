// Point d'entrée de l'interface : menus, modes de jeu et liaison avec le plateau.

import { Game, BLACK, WHITE } from './gomoku.js';
import { BoardView } from './board.js';
import { OnlineClient } from './online.js';
import { sounds, setSoundEnabled } from './sound.js';
import { THEMES, DEFAULT_THEME, applyTheme } from './themes.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const colorOf = (name) => (name === 'black' ? BLACK : WHITE);
const nameOf = (c) => (c === BLACK ? 'black' : 'white');
const COLOR_LABEL = { [BLACK]: 'Noir', [WHITE]: 'Blanc' };
const AI_LABEL = { easy: 'Apprenti', medium: 'Artisan', hard: 'Maître horloger' };

const prefs = (() => {
  try {
    return JSON.parse(localStorage.getItem('gomoku-prefs')) || {};
  } catch {
    return {};
  }
})();
const savePrefs = () => localStorage.setItem('gomoku-prefs', JSON.stringify(prefs));

const state = {
  mode: null, // 'local' | 'ai' | 'online'
  game: null,
  names: { [BLACK]: 'Noir', [WHITE]: 'Blanc' },
  scores: { [BLACK]: 0, [WHITE]: 0 },
  ai: { level: 'medium', human: BLACK, thinking: false, requestId: 0 },
  online: { code: null, color: null, room: null, connected: true },
  announced: false,
};

const board = new BoardView($('#board'), (x, y) => play(x, y));

/* ------------------------------------------------------------------ */
/* Réglages                                                            */
/* ------------------------------------------------------------------ */

function settings() {
  return {
    size: Number($('input[name="board-size"]:checked').value),
    exactFive: $('#exact-five').checked,
  };
}

/* Thèmes */
function buildThemePicker() {
  const picker = $('#theme-picker');
  for (const theme of THEMES) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'theme';
    input.value = theme.id;
    input.addEventListener('change', () => setTheme(theme.id));
    const span = document.createElement('span');
    span.textContent = theme.label;
    label.append(input, span);
    picker.append(label);
  }
}

function setTheme(id) {
  const theme = applyTheme(id);
  prefs.theme = theme.id;
  savePrefs();
  const input = $(`input[name="theme"][value="${theme.id}"]`);
  if (input) input.checked = true;
  $('#theme-switch').title = `Thème : ${theme.label} (cliquer pour changer)`;
}

function nextTheme() {
  const i = THEMES.findIndex((t) => t.id === document.documentElement.dataset.theme);
  setTheme(THEMES[(i + 1) % THEMES.length].id);
  toast(`Thème : ${THEMES[(i + 1) % THEMES.length].label}`, 1500);
}

function restorePrefs() {
  buildThemePicker();
  setTheme(prefs.theme || DEFAULT_THEME);
  if (prefs.size) {
    const r = $(`input[name="board-size"][value="${prefs.size}"]`);
    if (r) r.checked = true;
  }
  $('#exact-five').checked = !!prefs.exactFive;
  $('#sound-on').checked = prefs.sound !== false;
  setSoundEnabled(prefs.sound !== false);
  if (prefs.level) {
    const r = $(`input[name="ai-level"][value="${prefs.level}"]`);
    if (r) r.checked = true;
  }
  if (prefs.blackName) $('#local-black').value = prefs.blackName;
  if (prefs.whiteName) $('#local-white').value = prefs.whiteName;
  if (prefs.onlineName) $('#online-name').value = prefs.onlineName;
}

$$('input[name="board-size"]').forEach((r) =>
  r.addEventListener('change', () => {
    prefs.size = Number(r.value);
    savePrefs();
  }),
);
$('#exact-five').addEventListener('change', (e) => {
  prefs.exactFive = e.target.checked;
  savePrefs();
});
$('#sound-on').addEventListener('change', (e) => {
  prefs.sound = e.target.checked;
  setSoundEnabled(e.target.checked);
  savePrefs();
});

/* ------------------------------------------------------------------ */
/* Navigation                                                          */
/* ------------------------------------------------------------------ */

function showScreen(id) {
  $$('.screen').forEach((s) => s.classList.toggle('is-active', s.id === id));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goHome() {
  if (state.mode === 'online') {
    online.leave();
    history.replaceState(null, '', location.pathname);
  }
  state.mode = null;
  state.ai.requestId++;
  closeResult();
  showScreen('screen-menu');
}

let toastTimer = null;
function toast(text, ms = 3200) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

/* ------------------------------------------------------------------ */
/* Démarrage des modes                                                 */
/* ------------------------------------------------------------------ */

function startGame(mode) {
  state.mode = mode;
  state.announced = false;
  closeResult();
  $('#room-box').hidden = mode !== 'online';
  $('#btn-undo').hidden = mode === 'online';
  showScreen('screen-game');
  board.build(state.game.size);
  update();
  $('#board').focus({ preventScroll: true });
}

function startLocal() {
  const { size, exactFive } = settings();
  const b = $('#local-black').value.trim();
  const w = $('#local-white').value.trim();
  prefs.blackName = b;
  prefs.whiteName = w;
  savePrefs();
  state.names = { [BLACK]: b || 'Noir', [WHITE]: w || 'Blanc' };
  state.scores = { [BLACK]: 0, [WHITE]: 0 };
  state.game = new Game({ size, exactFive });
  startGame('local');
}

function startAI() {
  const { size, exactFive } = settings();
  const level = $('input[name="ai-level"]:checked').value;
  const human = colorOf($('input[name="ai-color"]:checked').value);
  prefs.level = level;
  savePrefs();
  state.ai.level = level;
  state.ai.human = human;
  state.names = {
    [human]: 'Vous',
    [human === BLACK ? WHITE : BLACK]: 'Automate',
  };
  state.scores = { [BLACK]: 0, [WHITE]: 0 };
  state.game = new Game({ size, exactFive });
  startGame('ai');
  maybeAI();
}

function restart() {
  closeResult();
  if (state.mode === 'online') {
    online.send({ type: 'rematch' });
    return;
  }
  const { size, exactFive } = state.game;
  state.game = new Game({ size, exactFive });
  if (state.mode === 'ai') {
    // l'humain change de couleur à chaque manche
    const h = state.ai.human === BLACK ? WHITE : BLACK;
    state.ai.human = h;
    const sb = state.scores[BLACK];
    state.scores = { [BLACK]: state.scores[WHITE], [WHITE]: sb };
    const nb = state.names[BLACK];
    state.names = { [BLACK]: state.names[WHITE], [WHITE]: nb };
  } else if (state.mode === 'local') {
    const sb = state.scores[BLACK];
    state.scores = { [BLACK]: state.scores[WHITE], [WHITE]: sb };
    const nb = state.names[BLACK];
    state.names = { [BLACK]: state.names[WHITE], [WHITE]: nb };
  }
  state.announced = false;
  state.ai.requestId++;
  state.ai.thinking = false;
  board.build(state.game.size);
  update();
  if (state.mode === 'ai') maybeAI();
}

function undo() {
  if (state.mode === 'online' || !state.game.moves.length) return;
  state.ai.requestId++;
  state.ai.thinking = false;
  const wasOver = state.game.over;
  if (wasOver && state.game.winner) state.scores[state.game.winner]--;
  state.game.undo();
  // contre l'automate, on revient au tour du joueur humain
  if (state.mode === 'ai') {
    while (state.game.moves.length && state.game.current !== state.ai.human) state.game.undo();
  }
  state.announced = false;
  closeResult();
  update();
  maybeAI();
}

/* ------------------------------------------------------------------ */
/* Coups                                                               */
/* ------------------------------------------------------------------ */

function canHumanPlay() {
  const g = state.game;
  if (!g || g.over) return false;
  if (state.mode === 'ai') return !state.ai.thinking && g.current === state.ai.human;
  if (state.mode === 'online') {
    const r = state.online.room;
    return !!r && !!r.players.black && !!r.players.white && g.current === state.online.color;
  }
  return true;
}

function play(x, y) {
  if (!canHumanPlay()) return;
  if (state.mode === 'online') {
    if (!state.game.canPlay(x, y)) return;
    // affichage immédiat, le serveur confirme ensuite
    state.game.play(x, y);
    sounds.stone(state.game.moves.at(-1).player);
    online.send({ type: 'move', x, y });
    update();
    return;
  }
  if (!state.game.play(x, y)) return;
  sounds.stone(state.game.moves.at(-1).player);
  update();
  maybeAI();
}

/* Automate dans un Web Worker (repli sur le fil principal si indisponible) */
let worker = null;
let workerFailed = false;
function getWorker() {
  if (worker || workerFailed) return worker;
  try {
    worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => onAIMove(e.data);
    worker.onerror = () => {
      workerFailed = true;
      worker = null;
    };
  } catch {
    workerFailed = true;
  }
  return worker;
}

function maybeAI() {
  const g = state.game;
  if (state.mode !== 'ai' || g.over || g.current === state.ai.human) return;
  state.ai.thinking = true;
  const id = ++state.ai.requestId;
  update();
  const payload = {
    id,
    level: state.ai.level,
    state: { size: g.size, board: Array.from(g.board), current: g.current },
  };
  const started = performance.now();
  const w = getWorker();
  const minDelay = 450; // laisse le temps de voir l'automate « réfléchir »
  if (w) {
    w.postMessage(payload);
  } else {
    import('./ai.js').then(({ chooseMove }) => {
      setTimeout(() => onAIMove({ id, move: chooseMove(payload.state, payload.level) }), 30);
    });
  }
  state.ai.started = started;
  state.ai.minDelay = minDelay;
}

function onAIMove({ id, move }) {
  if (id !== state.ai.requestId || state.mode !== 'ai') return;
  const wait = Math.max(0, state.ai.minDelay - (performance.now() - state.ai.started));
  setTimeout(() => {
    if (id !== state.ai.requestId) return;
    state.ai.thinking = false;
    if (state.game.play(move.x, move.y)) sounds.stone(state.game.moves.at(-1).player);
    update();
  }, wait);
}

/* ------------------------------------------------------------------ */
/* Affichage                                                           */
/* ------------------------------------------------------------------ */

function update() {
  const g = state.game;
  if (!g) return;
  board.render(g.moves, { winLine: g.winLine });
  board.setEnabled(canHumanPlay(), g.current);
  board.setWaiting(state.mode === 'ai' && state.ai.thinking);

  for (const c of [BLACK, WHITE]) {
    const card = $(`#player-${nameOf(c)}`);
    card.classList.toggle('is-turn', !g.over && g.current === c);
    card.querySelector('.player-name').textContent = state.names[c];
    card.querySelector('.player-score').textContent = state.scores[c];
    const meta = card.querySelector('.player-meta');
    meta.classList.remove('offline');
    let text = COLOR_LABEL[c];
    if (state.mode === 'ai' && c !== state.ai.human) text = `${COLOR_LABEL[c]} · ${AI_LABEL[state.ai.level]}`;
    if (state.mode === 'online') {
      const p = state.online.room?.players[nameOf(c)];
      if (!p) text = 'En attente…';
      else if (!p.connected) {
        text = 'Déconnecté';
        meta.classList.add('offline');
      } else if (c === state.online.color) text = `${COLOR_LABEL[c]} · vous`;
    }
    meta.textContent = text;
  }

  $('#move-count').textContent = g.moves.length;
  $('#btn-undo').disabled = !g.moves.length || (state.mode === 'ai' && state.ai.thinking);

  const status = $('.status');
  status.classList.toggle('is-thinking', state.mode === 'ai' && state.ai.thinking);
  status.classList.toggle('is-over', g.over);
  $('#status-text').textContent = statusText();

  const restartBtn = $('#btn-restart');
  if (state.mode === 'online') {
    const r = state.online.room;
    const asked = r?.rematch?.includes(nameOf(state.online.color));
    restartBtn.textContent = asked ? 'Revanche demandée…' : 'Revanche';
    restartBtn.disabled = !g.over || asked;
  } else {
    restartBtn.textContent = 'Nouvelle partie';
    restartBtn.disabled = false;
  }

  if (g.over && !state.announced) {
    state.announced = true;
    announce();
  }
}

function statusText() {
  const g = state.game;
  if (state.mode === 'online') {
    const r = state.online.room;
    if (!state.online.connected) return 'Connexion perdue, reconnexion…';
    if (!r) return 'Connexion au salon…';
    if (!r.players.black || !r.players.white) return `En attente d’un adversaire · code ${r.code}`;
    const opp = r.players[nameOf(state.online.color === BLACK ? WHITE : BLACK)];
    if (g.over) {
      if (g.draw) return 'Match nul : le plateau est plein';
      return g.winner === state.online.color ? 'Victoire !' : `${state.names[g.winner]} l’emporte`;
    }
    if (!opp.connected) return 'Votre adversaire s’est déconnecté…';
    return g.current === state.online.color ? 'À vous de jouer' : `${state.names[g.current]} réfléchit…`;
  }
  if (g.draw) return 'Match nul : le plateau est plein';
  if (g.winner) return `${state.names[g.winner]} l’emporte !`;
  if (state.mode === 'ai') return state.ai.thinking ? 'L’automate actionne ses rouages…' : 'À vous de jouer';
  return `À ${state.names[g.current]} de jouer (${COLOR_LABEL[g.current].toLowerCase()})`;
}

function announce() {
  const g = state.game;
  let title;
  let text;
  let won = true;
  if (g.draw) {
    title = 'Match nul';
    text = 'Le plateau est plein, aucun alignement de cinq.';
  } else {
    if (state.mode !== 'online') state.scores[g.winner]++;
    const who = state.names[g.winner];
    if (state.mode === 'ai') {
      won = g.winner === state.ai.human;
      title = won ? 'Victoire !' : 'L’automate triomphe';
      text = won ? 'Vos engrenages tournent plus vite que les siens.' : 'Ses rouages ont vu plus loin. Prenez votre revanche !';
    } else if (state.mode === 'online') {
      won = g.winner === state.online.color;
      title = won ? 'Victoire !' : 'Défaite';
      text = won ? `Vous battez ${state.names[g.winner === BLACK ? WHITE : BLACK]}.` : `${who} aligne cinq pierres.`;
    } else {
      title = `${who} l’emporte`;
      text = `Cinq pierres ${COLOR_LABEL[g.winner].toLowerCase()}es alignées en ${g.moves.length} coups.`;
    }
  }
  update();
  if (won) sounds.win();
  else sounds.lose();
  $('#result-title').textContent = title;
  $('#result-text').textContent = text;
  $('#result-again').textContent = state.mode === 'online' ? 'Revanche' : 'Rejouer';
  const moves = g.moves.length;
  setTimeout(() => {
    const dlg = $('#result-dialog');
    const cur = state.game;
    if (state.mode && cur.over && cur.moves.length === moves && !dlg.open) dlg.showModal();
  }, 1100);
}

function closeResult() {
  const dlg = $('#result-dialog');
  if (dlg.open) dlg.close();
}

/* ------------------------------------------------------------------ */
/* En ligne                                                            */
/* ------------------------------------------------------------------ */

const online = new OnlineClient();

function onlineName() {
  const name = $('#online-name').value.trim();
  prefs.onlineName = name;
  savePrefs();
  return name || 'Voyageur';
}

function enterOnline() {
  state.mode = 'online';
  state.online.room = null;
  state.online.color = null;
  state.names = { [BLACK]: '…', [WHITE]: '…' };
  state.scores = { [BLACK]: 0, [WHITE]: 0 };
  state.game = new Game(settings());
  $('#chat-log').replaceChildren();
  startGame('online');
}

function createRoom() {
  const { size, exactFive } = settings();
  online.saveSession(null);
  enterOnline();
  online.send({ type: 'create', name: onlineName(), size, exactFive, color: 'random' });
}

function joinRoom(code) {
  code = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) {
    toast('Le code d’une session contient 5 caractères.');
    return;
  }
  online.saveSession(null);
  enterOnline();
  online.send({ type: 'join', code, name: onlineName() });
}

online.addEventListener('joined', ({ detail }) => {
  state.online.code = detail.code;
  state.online.color = colorOf(detail.color);
  $('#room-code').textContent = detail.code;
  const url = new URL(location.href);
  url.search = `?session=${detail.code}`;
  history.replaceState(null, '', url);
});

online.addEventListener('state', ({ detail }) => {
  if (state.mode !== 'online') return;
  const r = detail.room;
  const prev = state.online.room;
  state.online.room = r;
  const game = Game.fromJSON(r);
  const newRound = !prev || r.moves.length < state.game.moves.length;
  const opponentMoved = r.moves.length > state.game.moves.length;
  state.game = game;
  state.names = {
    [BLACK]: r.players.black?.name || 'En attente…',
    [WHITE]: r.players.white?.name || 'En attente…',
  };
  state.scores = { [BLACK]: r.score.black, [WHITE]: r.score.white };
  if (newRound) {
    state.announced = game.over;
    closeResult();
    if (game.size !== board.size) board.build(game.size);
  }
  if (opponentMoved) sounds.stone(game.moves.at(-1).player);
  const bothHere = r.players.black && r.players.white;
  const wereBothHere = prev && prev.players.black && prev.players.white;
  if (bothHere && !wereBothHere) {
    sounds.notify();
    systemChat('Votre adversaire est arrivé. Noir commence.');
  }
  if (detail.left) systemChat('Votre adversaire a quitté la session. Partagez le code pour inviter quelqu’un d’autre.');
  update();
});

online.addEventListener('chat', ({ detail }) => {
  const li = document.createElement('li');
  const who = document.createElement('span');
  who.className = `who ${detail.color}`;
  who.textContent = detail.from;
  li.append(who, document.createTextNode(detail.text));
  appendChat(li);
  if (detail.color !== nameOf(state.online.color)) sounds.notify();
});

online.addEventListener('error', ({ detail }) => {
  toast(detail.message);
  // si la session n'existe pas, on revient au menu
  if (state.mode === 'online' && !state.online.room) {
    online.leave();
    history.replaceState(null, '', location.pathname);
    state.mode = null;
    showScreen('screen-menu');
  } else if (state.online.room) {
    // resynchronise l'affichage avec le dernier état connu du serveur
    state.game = Game.fromJSON(state.online.room);
    update();
  }
});

online.addEventListener('resume-failed', () => {
  if (state.mode === 'online' && !state.online.room) {
    toast('Cette session a expiré.');
    goHome();
  }
});

online.addEventListener('connection', ({ detail }) => {
  state.online.connected = detail.online;
  if (state.mode === 'online') update();
});

function systemChat(text) {
  const li = document.createElement('li');
  li.className = 'sys';
  li.textContent = text;
  appendChat(li);
}

function appendChat(li) {
  const log = $('#chat-log');
  log.appendChild(li);
  while (log.children.length > 100) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}

async function copy(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast(text, 6000);
  }
}

/* ------------------------------------------------------------------ */
/* Événements                                                          */
/* ------------------------------------------------------------------ */

const actions = {
  home: goHome,
  'start-local': startLocal,
  'start-ai': startAI,
  'create-room': createRoom,
  restart,
  undo,
  'close-result': closeResult,
  'next-theme': nextTheme,
  'copy-link': () => copy(`${location.origin}${location.pathname}?session=${state.online.code}`, 'Lien copié : envoyez-le à votre adversaire.'),
  'copy-code': () => copy(state.online.code, 'Code copié.'),
};

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (btn && actions[btn.dataset.action]) actions[btn.dataset.action]();
});

$('#join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  joinRoom($('#join-code').value);
});

$('#chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#chat-input');
  const text = input.value.trim();
  if (!text) return;
  online.send({ type: 'chat', text });
  input.value = '';
});

$('#result-dialog').addEventListener('click', (e) => {
  // clic hors de la boîte : fermeture
  if (e.target === e.currentTarget) {
    const r = e.currentTarget.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) closeResult();
  }
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && state.mode && state.mode !== 'online') {
    e.preventDefault();
    undo();
  }
});

/* ------------------------------------------------------------------ */
/* Lancement                                                           */
/* ------------------------------------------------------------------ */

restorePrefs();

const params = new URLSearchParams(location.search);
const sessionCode = (params.get('session') || '').toUpperCase();
if (sessionCode) {
  if (online.session && online.session.code === sessionCode) {
    // reprise après un rechargement de la page
    enterOnline();
    $('#room-code').textContent = sessionCode;
    online.connect();
  } else {
    $('#join-code').value = sessionCode;
    joinRoom(sessionCode);
  }
}
