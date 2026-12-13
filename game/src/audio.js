// Ashen Banner — hand-rolled WebAudio sounds: steps, steel hits, bow
// twangs, spell bursts, heals and the victory fanfare. No audio files;
// every sound is a few oscillators and a noise buffer. Created lazily
// on first user gesture so the page never autoplays.

let ctx = null;
let master = null;
let muted = false;

function ensure() {
  if (ctx) return true;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
    return true;
  } catch { return false; }
}

export function setMuted(v) { muted = v; }
export function isMuted() { return muted; }

function tone(freq, dur, { type = 'square', vol = 0.5, slide = 0, delay = 0 } = {}) {
  if (muted || !ensure()) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g); g.connect(master);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noise(dur, { vol = 0.4, freq = 1200, delay = 0 } = {}) {
  if (muted || !ensure()) return;
  const t = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filt = ctx.createBiquadFilter();
  filt.type = 'bandpass'; filt.frequency.value = freq; filt.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filt); filt.connect(g); g.connect(master);
  src.start(t);
}

export function sfx(name) {
  if (muted || !ensure()) return;
  if (ctx.state === 'suspended') ctx.resume();
  switch (name) {
    case 'step': noise(0.06, { vol: 0.16, freq: 500 }); break;
    case 'select': tone(660, 0.07, { type: 'sine', vol: 0.3 }); break;
    case 'hit': noise(0.12, { vol: 0.5, freq: 900 }); tone(180, 0.12, { type: 'square', vol: 0.3, slide: -80 }); break;
    case 'crit': noise(0.2, { vol: 0.6, freq: 1600 }); tone(880, 0.18, { type: 'square', vol: 0.35, slide: 400 }); break;
    case 'miss': noise(0.14, { vol: 0.22, freq: 2400 }); break;
    case 'bow': tone(300, 0.1, { type: 'triangle', vol: 0.3, slide: 500 }); noise(0.08, { vol: 0.15, freq: 3000, delay: 0.04 }); break;
    case 'blast': noise(0.4, { vol: 0.7, freq: 300 }); tone(90, 0.35, { type: 'sawtooth', vol: 0.4, slide: -40 }); break;
    case 'heal': tone(523, 0.16, { type: 'sine', vol: 0.3 }); tone(784, 0.22, { type: 'sine', vol: 0.3, delay: 0.09 }); break;
    case 'death': tone(220, 0.4, { type: 'sawtooth', vol: 0.3, slide: -160 }); break;
    case 'levelup': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, { type: 'triangle', vol: 0.32, delay: i * 0.08 })); break;
    case 'fanfare': [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.35, delay: i * 0.13 })); break;
    case 'defeat': [330, 262, 196, 147].forEach((f, i) => tone(f, 0.35, { type: 'triangle', vol: 0.32, delay: i * 0.16 })); break;
    case 'turn': tone(440, 0.08, { type: 'sine', vol: 0.2 }); tone(587, 0.1, { type: 'sine', vol: 0.2, delay: 0.07 }); break;
    default: break;
  }
}
