// SPDX-License-Identifier: MIT
// Emberfall Protocol — all sound is synthesized with WebAudio: no audio files.
// A soft pentatonic music loop under the storm, and one-shot effects for
// moves, shots, hits, misses, shields, heals and victory.

let ctx = null;
let muted = false;
let musicTimer = null;
let step = 0;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type, gain, slideTo) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
  g.gain.setValueAtTime(gain, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
  osc.connect(g).connect(ac.destination);
  osc.start();
  osc.stop(ac.currentTime + dur);
}

function noise(dur, gain, filterFreq) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const len = Math.floor(ac.sampleRate * dur);
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(ac.destination);
  src.start();
}

export const sfx = {
  select() { tone(660, 0.07, 'sine', 0.05); },
  move() { tone(220, 0.12, 'triangle', 0.04, 330); },
  shoot() { noise(0.14, 0.12, 2400); tone(880, 0.1, 'sawtooth', 0.03, 220); },
  lob() { tone(300, 0.35, 'sine', 0.06, 90); },
  hit() { noise(0.18, 0.16, 900); tone(140, 0.18, 'square', 0.05, 70); },
  crit() { noise(0.25, 0.2, 1400); tone(1200, 0.2, 'sawtooth', 0.05, 300); },
  miss() { noise(0.12, 0.05, 3200); },
  heal() { tone(523, 0.18, 'sine', 0.05); setTimeout(() => tone(784, 0.22, 'sine', 0.05), 90); },
  shield() { tone(392, 0.25, 'triangle', 0.06, 587); },
  death() { noise(0.45, 0.2, 600); tone(220, 0.45, 'sawtooth', 0.05, 40); },
  turn() { tone(440, 0.12, 'triangle', 0.05); setTimeout(() => tone(659, 0.14, 'triangle', 0.05), 110); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'triangle', 0.07), i * 140)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.07), i * 170)); },
};

// Gentle plucked pentatonic loop; starts on first user gesture.
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659];
const PATTERN = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 7, 5, 4, 2, 1];
export function startMusic() {
  if (musicTimer) return;
  ensure();
  musicTimer = setInterval(() => {
    if (muted || !ctx) return;
    const note = SCALE[PATTERN[step % PATTERN.length]];
    tone(note, 0.5, 'triangle', 0.022);
    if (step % 8 === 0) tone(note / 2, 1.4, 'sine', 0.03);
    step++;
  }, 420);
}
