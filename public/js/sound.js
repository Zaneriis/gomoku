// Petits sons mécaniques synthétisés (aucun fichier audio à charger).

let ctx = null;
let enabled = true;

export function setSoundEnabled(on) {
  enabled = on;
}

function audio() {
  if (!enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, duration, { type = 'sine', gain = 0.15, delay = 0 } = {}) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

function click(delay = 0, pitch = 1) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delay;
  const len = Math.floor(ac.sampleRate * 0.03);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = pitch;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 2400 * pitch;
  const g = ac.createGain();
  g.gain.value = 0.5;
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t);
}

export const sounds = {
  stone(player) {
    click(0, player === 1 ? 0.8 : 1.1);
    tone(player === 1 ? 180 : 240, 0.09, { type: 'triangle', gain: 0.12 });
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.1, delay: i * 0.12 }));
    for (let i = 0; i < 6; i++) click(0.05 + i * 0.08, 1.4);
  },
  lose() {
    [392, 330, 262].forEach((f, i) => tone(f, 0.45, { type: 'sine', gain: 0.1, delay: i * 0.16 }));
  },
  notify() {
    tone(880, 0.12, { gain: 0.08 });
    tone(1320, 0.18, { gain: 0.06, delay: 0.1 });
  },
};
