// Rendu SVG du plateau et gestion des interactions (souris, tactile, clavier).

import { BLACK, WHITE } from './gomoku.js';

const NS = 'http://www.w3.org/2000/svg';
const LETTERS = 'ABCDEFGHJKLMNOPQRST';

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

function starPoints(size) {
  const c = (size - 1) / 2;
  const e = size >= 15 ? 3 : 2;
  const pts = [[c, c]];
  if (size >= 13) pts.push([e, e], [size - 1 - e, e], [e, size - 1 - e], [size - 1 - e, size - 1 - e]);
  if (size >= 19) pts.push([c, e], [c, size - 1 - e], [e, c], [size - 1 - e, c]);
  return pts;
}

export class BoardView {
  /**
   * @param {SVGSVGElement} svg
   * @param {(x:number, y:number) => void} onPlay
   */
  constructor(svg, onPlay) {
    this.svg = svg;
    this.onPlay = onPlay;
    this.size = 0;
    this.rendered = [];
    this.enabled = false;
    this.ghostColor = BLACK;
    this.focus = null;

    svg.setAttribute('tabindex', '0');
    svg.addEventListener('pointermove', (e) => this.onMove(e));
    svg.addEventListener('pointerleave', () => this.hideGhost());
    svg.addEventListener('click', (e) => this.onClick(e));
    svg.addEventListener('keydown', (e) => this.onKey(e));
    svg.addEventListener('blur', () => this.setFocus(null));
  }

  build(size) {
    this.size = size;
    this.rendered = [];
    const svg = this.svg;
    svg.replaceChildren();
    const m = 0.9;
    svg.setAttribute('viewBox', `${-m} ${-m} ${size - 1 + 2 * m} ${size - 1 + 2 * m}`);
    svg.setAttribute('aria-label', `Plateau de ${size} par ${size}`);

    const defs = el('defs', {}, svg);
    // bois sombre
    const wood = el('linearGradient', { id: 'wood', x1: '0', y1: '0', x2: '1', y2: '1' }, defs);
    el('stop', { offset: '0', style: 'stop-color: var(--board-1)' }, wood);
    el('stop', { offset: '.5', style: 'stop-color: var(--board-2)' }, wood);
    el('stop', { offset: '1', style: 'stop-color: var(--board-3)' }, wood);
    const glow = el('radialGradient', { id: 'board-glow', cx: '.5', cy: '.45', r: '.65' }, defs);
    el('stop', { offset: '0', style: 'stop-color: var(--board-glow); stop-opacity: .16' }, glow);
    el('stop', { offset: '1', style: 'stop-color: var(--board-glow); stop-opacity: 0' }, glow);
    // pierre noire : obsidienne cerclée de cuivre
    const gb = el('radialGradient', { id: 'stone-black', cx: '.36', cy: '.3', r: '.75' }, defs);
    el('stop', { offset: '0', style: 'stop-color: var(--stone-black-1)' }, gb);
    el('stop', { offset: '.25', style: 'stop-color: var(--stone-black-2)' }, gb);
    el('stop', { offset: '.8', style: 'stop-color: var(--stone-black-3)' }, gb);
    el('stop', { offset: '1', style: 'stop-color: var(--stone-black-4)' }, gb);
    // pierre blanche : ivoire nacré
    const gw = el('radialGradient', { id: 'stone-white', cx: '.36', cy: '.3', r: '.8' }, defs);
    el('stop', { offset: '0', style: 'stop-color: var(--stone-white-1)' }, gw);
    el('stop', { offset: '.45', style: 'stop-color: var(--stone-white-2)' }, gw);
    el('stop', { offset: '.85', style: 'stop-color: var(--stone-white-3)' }, gw);
    el('stop', { offset: '1', style: 'stop-color: var(--stone-white-4)' }, gw);
    const shadow = el('filter', { id: 'stone-shadow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    el('feDropShadow', { dx: '.05', dy: '.08', stdDeviation: '.06', 'flood-color': '#000', 'flood-opacity': '.75' }, shadow);
    // motif floral discret sur le plateau
    const pat = el('pattern', { id: 'floral', width: '2', height: '2', patternUnits: 'userSpaceOnUse', x: '-.5', y: '-.5' }, defs);
    const flower = el('g', { style: 'fill: var(--board-flower); opacity: var(--board-flower-opacity)' }, pat);
    for (let k = 0; k < 5; k++) {
      el('ellipse', { cx: '1', cy: '.72', rx: '.12', ry: '.24', transform: `rotate(${k * 72} 1 1)` }, flower);
    }
    el('circle', { cx: '1', cy: '1', r: '.08', style: 'fill: var(--board-grid)', opacity: '.25' }, pat);

    const bg = -m;
    const full = size - 1 + 2 * m;
    el('rect', { x: bg, y: bg, width: full, height: full, fill: 'url(#wood)' }, svg);
    el('rect', { x: bg, y: bg, width: full, height: full, fill: 'url(#floral)' }, svg);
    el('rect', { x: bg, y: bg, width: full, height: full, fill: 'url(#board-glow)' }, svg);

    const grid = el('g', { 'aria-hidden': 'true' }, svg);
    for (let i = 0; i < size; i++) {
      el('line', { class: 'grid-line', x1: 0, y1: i, x2: size - 1, y2: i }, grid);
      el('line', { class: 'grid-line', x1: i, y1: 0, x2: i, y2: size - 1 }, grid);
    }
    el('rect', { class: 'grid-border', x: 0, y: 0, width: size - 1, height: size - 1 }, grid);
    for (const [x, y] of starPoints(size)) el('circle', { class: 'star', cx: x, cy: y, r: 0.11 }, grid);

    const coords = el('g', { 'aria-hidden': 'true' }, svg);
    for (let i = 0; i < size; i++) {
      el('text', { class: 'coord', x: i, y: -0.55, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, coords).textContent = LETTERS[i];
      el('text', { class: 'coord', x: -0.58, y: i, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, coords).textContent = String(size - i);
    }

    this.stoneLayer = el('g', {}, svg);
    this.markLayer = el('g', {}, svg);
    this.ghost = el('circle', { class: 'ghost', r: 0.44, visibility: 'hidden' }, svg);
    this.focusRing = el('circle', { class: 'focus-ring', r: 0.55, visibility: 'hidden' }, svg);
    this.fxLayer = el('g', {}, svg);
  }

  /** Synchronise l'affichage avec la liste des coups ({x, y, player}). */
  render(moves, { winLine = null } = {}) {
    const same =
      this.rendered.length <= moves.length &&
      this.rendered.every((m, i) => m.x === moves[i].x && m.y === moves[i].y);
    if (!same) {
      this.stoneLayer.replaceChildren();
      this.rendered = [];
    }
    const animate = same;
    for (let i = this.rendered.length; i < moves.length; i++) {
      const { x, y, player } = moves[i];
      const g = el('g', { class: 'stone' + (animate ? ' placed' : ''), 'data-x': x, 'data-y': y }, this.stoneLayer);
      el('circle', {
        cx: x,
        cy: y,
        r: 0.45,
        fill: player === BLACK ? 'url(#stone-black)' : 'url(#stone-white)',
        style: `stroke: var(${player === BLACK ? '--stone-black-rim' : '--stone-white-rim'})`,
        'stroke-width': 0.05,
        filter: 'url(#stone-shadow)',
      }, g);
      // petit engrenage gravé sur chaque pierre
      el('circle', {
        cx: x,
        cy: y,
        r: 0.17,
        fill: 'none',
        style: `stroke: var(${player === BLACK ? '--stone-black-rim' : '--stone-white-mark'})`,
        'stroke-width': 0.035,
        'stroke-dasharray': '.045 .045',
        opacity: 0.55,
      }, g);
      this.rendered.push({ x, y, player });
    }

    this.markLayer.replaceChildren();
    const last = moves[moves.length - 1];
    if (last && !winLine) {
      el('circle', {
        class: 'last-mark' + (last.player === WHITE ? ' on-white' : ''),
        cx: last.x,
        cy: last.y,
        r: 0.25,
      }, this.markLayer);
    }
    this.fxLayer.replaceChildren();
    if (winLine) this.showWin(winLine);
    this.hideGhost();
  }

  showWin(line) {
    const a = line[0];
    const b = line[line.length - 1];
    for (const p of line) {
      const g = this.stoneLayer.querySelector(`[data-x="${p.x}"][data-y="${p.y}"]`);
      if (g) g.classList.add('win-stone');
    }
    el('line', { class: 'win-line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, pathLength: 30 }, this.fxLayer);
    // pluie de pétales
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let k = 0; k < 26; k++) {
      const p = line[k % line.length];
      const petal = el('ellipse', {
        class: 'petal',
        cx: p.x,
        cy: p.y,
        rx: 0.12,
        ry: 0.22,
      }, this.fxLayer);
      petal.style.setProperty('--dx', `${(Math.random() - 0.5) * 5}px`);
      petal.style.setProperty('--dy', `${(Math.random() - 0.2) * 5}px`);
      petal.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
      petal.style.animationDelay = `${0.4 + Math.random() * 0.6}s`;
      petal.style.opacity = '0';
      petal.style.animationFillMode = 'both';
      petal.style.transformBox = 'fill-box';
      petal.style.transformOrigin = 'center';
      if (k % 3 === 0) petal.style.fill = 'var(--rose-soft)';
    }
  }

  setEnabled(enabled, color) {
    this.enabled = enabled;
    if (color) this.ghostColor = color;
    this.svg.classList.toggle('is-playable', enabled);
    if (!enabled) this.hideGhost();
  }

  setWaiting(waiting) {
    this.svg.classList.toggle('is-waiting', waiting);
  }

  pointToCell(event) {
    const pt = this.svg.createSVGPoint();
    pt.x = event.clientX;
    pt.y = event.clientY;
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return null;
    const p = pt.matrixTransform(ctm.inverse());
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return null;
    if (Math.hypot(p.x - x, p.y - y) > 0.62) return null;
    return { x, y };
  }

  occupied(x, y) {
    return this.rendered.some((m) => m.x === x && m.y === y);
  }

  onMove(event) {
    if (!this.enabled || event.pointerType !== 'mouse') return;
    const cell = this.pointToCell(event);
    if (!cell || this.occupied(cell.x, cell.y)) return this.hideGhost();
    this.ghost.setAttribute('cx', cell.x);
    this.ghost.setAttribute('cy', cell.y);
    this.ghost.setAttribute('fill', this.ghostColor === BLACK ? 'url(#stone-black)' : 'url(#stone-white)');
    this.ghost.setAttribute('visibility', 'visible');
  }

  hideGhost() {
    if (this.ghost) this.ghost.setAttribute('visibility', 'hidden');
  }

  onClick(event) {
    if (!this.enabled) return;
    const cell = this.pointToCell(event);
    if (cell && !this.occupied(cell.x, cell.y)) this.onPlay(cell.x, cell.y);
  }

  setFocus(cell) {
    this.focus = cell;
    if (!this.focusRing) return;
    if (!cell) {
      this.focusRing.setAttribute('visibility', 'hidden');
      return;
    }
    this.focusRing.setAttribute('cx', cell.x);
    this.focusRing.setAttribute('cy', cell.y);
    this.focusRing.setAttribute('visibility', 'visible');
    const label = `${LETTERS[cell.x]}${this.size - cell.y}`;
    this.svg.setAttribute('aria-label', `Plateau, case ${label}${this.occupied(cell.x, cell.y) ? ' occupée' : ''}`);
  }

  onKey(event) {
    const moves = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    };
    const c = (this.size - 1) / 2;
    if (moves[event.key]) {
      event.preventDefault();
      const cur = this.focus || { x: c, y: c };
      const [dx, dy] = moves[event.key];
      this.setFocus({
        x: Math.min(this.size - 1, Math.max(0, cur.x + dx)),
        y: Math.min(this.size - 1, Math.max(0, cur.y + dy)),
      });
    } else if ((event.key === 'Enter' || event.key === ' ') && this.focus) {
      event.preventDefault();
      if (this.enabled && !this.occupied(this.focus.x, this.focus.y)) this.onPlay(this.focus.x, this.focus.y);
    }
  }
}

export { LETTERS };
