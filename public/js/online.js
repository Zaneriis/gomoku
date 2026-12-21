// Client WebSocket pour les parties à distance, avec reconnexion automatique.

const STORAGE_KEY = 'gomoku-session';

export class OnlineClient extends EventTarget {
  constructor() {
    super();
    this.ws = null;
    this.queue = [];
    this.session = this.loadSession();
    this.retry = 0;
    this.closedByUser = false;
    this.retryTimer = null;
  }

  loadSession() {
    try {
      return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || null;
    } catch {
      return null;
    }
  }

  saveSession(session) {
    this.session = session;
    if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(STORAGE_KEY);
  }

  get connected() {
    return this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  connect() {
    this.closedByUser = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.addEventListener('open', () => {
      this.retry = 0;
      this.emit('connection', { online: true });
      if (this.session) ws.send(JSON.stringify({ type: 'resume', ...this.session }));
      for (const msg of this.queue.splice(0)) ws.send(JSON.stringify(msg));
    });
    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === 'joined') this.saveSession({ code: msg.code, token: msg.token });
      if (msg.type === 'resume-failed') this.saveSession(null);
      this.emit(msg.type, msg);
    });
    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.emit('connection', { online: false });
      if (this.closedByUser) return;
      const delay = Math.min(10000, 500 * 2 ** this.retry++);
      this.retryTimer = setTimeout(() => this.connect(), delay);
    });
  }

  send(msg) {
    if (this.connected) this.ws.send(JSON.stringify(msg));
    else {
      this.queue.push(msg);
      this.connect();
    }
  }

  leave() {
    if (this.connected) this.ws.send(JSON.stringify({ type: 'leave' }));
    this.saveSession(null);
    this.closedByUser = true;
    clearTimeout(this.retryTimer);
    if (this.ws) this.ws.close();
    this.ws = null;
    this.queue = [];
  }

  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}
