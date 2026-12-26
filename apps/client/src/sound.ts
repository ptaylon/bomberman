// Efeitos sonoros sintetizados na hora (sem arquivos de áudio).
let ac: AudioContext | null = null;
let muted = false;

export function unlockAudio() {
  try {
    ac ??= new AudioContext();
    if (ac.state === "suspended") void ac.resume();
  } catch {
    ac = null;
  }
}

export function toggleMute(): boolean {
  muted = !muted;
  return muted;
}

function noise(dur: number, vol: number, freq: number) {
  if (!ac || muted) return;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = freq;
  const g = ac.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ac.destination);
  src.start();
}

function tone(freq: number, dur: number, vol: number, type: OscillatorType = "square", slide = 0, delay = 0) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  boom(near: number) {
    noise(0.5, 0.35 * near, 900);
    tone(90, 0.3, 0.2 * near, "sine", -50);
  },
  carBoom() {
    noise(0.9, 0.5, 600);
    tone(70, 0.6, 0.3, "sine", -30);
  },
  coin() {
    tone(880, 0.08, 0.06);
    tone(1320, 0.12, 0.06, "square", 0, 0.07);
  },
  power() {
    tone(440, 0.25, 0.07, "triangle", 500);
  },
  equip() {
    tone(330, 0.1, 0.08, "triangle");
    tone(495, 0.1, 0.08, "triangle", 0, 0.09);
    tone(660, 0.2, 0.08, "triangle", 0, 0.18);
  },
  down() {
    tone(500, 0.4, 0.08, "sawtooth", -380);
  },
  honk() {
    tone(392, 0.18, 0.06, "square");
    tone(330, 0.22, 0.06, "square", 0, 0.12);
  },
  hook() {
    tone(1200, 0.2, 0.05, "sine", -900);
  },
  drop() {
    tone(180, 0.06, 0.08, "triangle");
  },
  mount() {
    tone(260, 0.12, 0.08, "triangle", 120);
    tone(390, 0.18, 0.08, "triangle", 160, 0.1);
  },
  dismount() {
    noise(0.25, 0.18, 1800);
    tone(420, 0.3, 0.07, "triangle", -260);
  },
  shout() {
    tone(1400, 0.08, 0.07, "square", 600);
    tone(1800, 0.14, 0.07, "square", -500, 0.08);
    tone(1500, 0.18, 0.05, "square", -700, 0.2);
  },
  roll() {
    noise(0.35, 0.12, 400);
    tone(140, 0.3, 0.06, "sine", 80);
  },
  net() {
    tone(700, 0.15, 0.05, "sine", -400);
    noise(0.12, 0.08, 3000);
  },
  shield() {
    tone(1000, 0.25, 0.06, "sine", 600);
    noise(0.2, 0.1, 2500);
  },
  build() {
    tone(220, 0.07, 0.08, "square");
    tone(160, 0.08, 0.08, "square", 0, 0.06);
  },
};
