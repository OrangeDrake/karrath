'use strict';
// ---------------------------------------------------------------------------
// Zvuk: všechno se syntetizuje přes WebAudio, bez souborů
// ---------------------------------------------------------------------------
const Snd = {
  ctx: null, vol: { sfx: 0.7, music: 0.4, voice: 0.8 }, last: {}, active: 0, heat: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC()); this.master = c.createDynamicsCompressor(); this.master.threshold.value = -16; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master); this.mus = c.createGain(); this.mus.connect(this.master);
    const L = c.sampleRate * 2; this.noise = c.createBuffer(1, L, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < L; i++) d[i] = Math.random() * 2 - 1;
    // dozvuk
    const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3); }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.35; this.rev.connect(rg); rg.connect(this.mus);
    this.setVol(); this.music();
  },
  setVol() { if (!this.ctx) return; this.sfx.gain.value = this.vol.sfx * 0.9; this.mus.gain.value = this.vol.music * 0.8; },
  out(v, pan) { const c = this.ctx, g = c.createGain(); g.gain.value = v; if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -0.8, 0.8); g.connect(p); p.connect(this.sfx); } else g.connect(this.sfx); return g; },
  nz(o, t, dur, v, f0, f1, type = 'lowpass', q = 0.8, atk = 0.002) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(o); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02); },
  osc(o, t, dur, v, f0, f1, type = 'sine', atk = 0.003) { const c = this.ctx, s = c.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(g); g.connect(o); s.start(t); s.stop(t + dur + 0.02); },
  LIB: {
    rifle: [0.05, (S, o, t) => { S.nz(o, t, 0.09, 0.4, 3800, 700, 'bandpass'); }], mg: [0.05, (S, o, t) => { S.nz(o, t, 0.07, 0.45, 2600, 500, 'bandpass'); S.osc(o, t, 0.05, 0.16, 190, 70, 'square'); }],
    shotgun: [0.06, (S, o, t) => { S.nz(o, t, 0.2, 0.6, 2400, 200); S.osc(o, t, 0.1, 0.3, 140, 50); }], silenced: [0.05, (S, o, t) => S.nz(o, t, 0.06, 0.22, 1500, 500, 'bandpass')],
    snipe: [0.1, (S, o, t) => { S.nz(o, t, 0.32, 0.6, 6000, 300); S.osc(o, t, 0.12, 0.3, 700, 80, 'triangle'); }], pulse: [0.05, (S, o, t) => S.osc(o, t, 0.12, 0.2, 1500, 380, 'triangle')],
    cannon: [0.06, (S, o, t) => { S.nz(o, t, 0.3, 0.75, 1500, 90); S.osc(o, t, 0.24, 0.65, 135, 34); }], howitzer: [0.08, (S, o, t) => { S.nz(o, t, 0.5, 0.85, 1000, 60); S.osc(o, t, 0.4, 0.8, 95, 26); }],
    rocket: [0.06, (S, o, t) => S.nz(o, t, 0.5, 0.4, 700, 3000, 'bandpass', 0.8, 0.04)], sonic: [0.12, (S, o, t) => { S.osc(o, t, 0.6, 0.34, 90, 620, 'sawtooth', 0.05); S.osc(o, t, 0.65, 0.34, 95, 640, 'sawtooth', 0.05); }],
    plasma: [0.08, (S, o, t) => { S.osc(o, t, 0.35, 0.34, 820, 80, 'sawtooth'); S.osc(o, t, 0.3, 0.4, 190, 40); }], flame: [0.18, (S, o, t) => S.nz(o, t, 0.36, 0.3, 500, 1100, 'bandpass', 0.6, 0.06)], drain: [0.22, (S, o, t) => S.osc(o, t, 0.28, 0.1, 230, 320, 'sawtooth', 0.05)],
    grind: [0.1, (S, o, t) => S.nz(o, t, 0.18, 0.35, 900, 300, 'bandpass', 4)], boomS: [0.05, (S, o, t) => { S.nz(o, t, 0.55, 0.85, 1100, 50); S.osc(o, t, 0.4, 0.7, 100, 26); }],
    boomL: [0.1, (S, o, t) => { S.nz(o, t, 1.4, 1, 900, 36); S.osc(o, t, 1, 1, 78, 20); S.nz(o, t + 0.12, 1, 0.5, 2500, 100); }], nuke: [1, (S, o, t) => { S.nz(o, t, 4.5, 1.4, 700, 28); S.osc(o, t, 3.5, 1.3, 62, 16); }], hit: [0.05, (S, o, t) => S.nz(o, t, 0.12, 0.3, 1700, 250)],
    scream: [0.12, (S, o, t) => S.osc(o, t, 0.28, 0.12, rnd(330, 480), 140, 'sawtooth')], worm: [1, (S, o, t) => { S.osc(o, t, 1.8, 0.9, 62, 28, 'sawtooth', 0.25); S.nz(o, t, 1.8, 0.8, 200, 700, 'lowpass', 2, 0.35); }],
    shield: [0.3, (S, o, t) => { S.osc(o, t, 0.7, 0.24, 300, 900, 'sine', 0.05); S.osc(o, t, 0.7, 0.15, 450, 1350, 'sine', 0.05); }], zap: [0.1, (S, o, t) => { S.nz(o, t, 0.4, 0.4, 5000, 900, 'highpass'); S.osc(o, t, 0.35, 0.18, 1200, 60, 'square'); }],
    blink: [0.2, (S, o, t) => S.osc(o, t, 0.4, 0.26, 180, 1700, 'sine', 0.02)], stim: [0.2, (S, o, t) => S.osc(o, t, 0.3, 0.16, 140, 420, 'sawtooth', 0.02)], ram: [0.2, (S, o, t) => S.nz(o, t, 0.7, 0.55, 200, 1400, 'bandpass', 1, 0.15)], alarm: [0.4, (S, o, t) => { for (let i = 0; i < 6; i++) S.osc(o, t + i * 0.45, 0.22, 0.22, 880, 640, 'square'); }],
    hiss: [0.2, (S, o, t) => S.nz(o, t, 0.9, 0.32, 5200, 1300, 'highpass', 0.7, 0.05)], dig: [0.2, (S, o, t) => S.nz(o, t, 0.8, 0.5, 420, 160, 'lowpass', 2, 0.1)], clank: [0.1, (S, o, t) => { S.osc(o, t, 0.12, 0.2, 520, 380, 'square'); S.nz(o, t + 0.12, 0.2, 0.3, 700, 200); }],
    storm: [1, (S, o, t) => S.nz(o, t, 4, 0.55, 300, 900, 'bandpass', 1.2, 1)], drum: [0.3, (S, o, t) => { S.osc(o, t, 0.4, 0.55, 92, 40); S.nz(o, t, 0.06, 0.16, 700, 200); }],
    click: [0.03, (S, o, t) => S.osc(o, t, 0.05, 0.12, 1100, 800, 'triangle')], order: [0.08, (S, o, t) => { S.osc(o, t, 0.05, 0.09, 620, 600, 'triangle'); S.osc(o, t + 0.055, 0.07, 0.09, 830, 800, 'triangle'); }], select: [0.06, (S, o, t) => S.osc(o, t, 0.06, 0.1, 760, 980, 'triangle')], bad: [0.15, (S, o, t) => S.osc(o, t, 0.18, 0.14, 190, 140, 'square')],
    build: [0.2, (S, o, t) => { S.nz(o, t, 0.4, 0.4, 500, 90); S.osc(o, t + 0.05, 0.3, 0.4, 75, 45); S.nz(o, t + 0.32, 0.12, 0.25, 2500, 800, 'bandpass', 3); }], ready: [0.2, (S, o, t) => { S.osc(o, t, 0.16, 0.14, 660, 660, 'triangle'); S.osc(o, t + 0.13, 0.28, 0.14, 990, 990, 'triangle'); }],
    warn: [0.5, (S, o, t) => { for (let i = 0; i < 2; i++) { S.osc(o, t + i * 0.24, 0.18, 0.16, 520, 400, 'sawtooth'); } }], cash: [0.1, (S, o, t) => S.osc(o, t, 0.08, 0.07, 1500, 1900, 'triangle')], win: [2, (S, o, t) => [220, 277, 330, 440, 554].forEach((f, i) => S.osc(o, t + i * 0.16, 1.4, 0.2, f, f, 'triangle', 0.02))], lose: [2, (S, o, t) => [330, 294, 247, 196].forEach((f, i) => S.osc(o, t + i * 0.3, 1.3, 0.2, f, f * 0.97, 'sawtooth', 0.05))],
  },
  // v: hlasitost 0..1 podle vzdálenosti od kamery
  play(n, v = 1, pan = 0) {
    if (!this.ctx || !this.LIB[n] || this.vol.sfx <= 0 || v < 0.03) return; const [gap, fn] = this.LIB[n], t = this.ctx.currentTime;
    if (t - (this.last[n] || -9) < gap) return; this.last[n] = t; fn(this, this.out(v, pan), t);
  },
  // generativní pouštní hudba: dron, buben a melodie ve frygické dominantě
  music() {
    const c = this.ctx, sc = [0, 1, 4, 5, 7, 8, 10], root = 73.4, F = d => root * Math.pow(2, (sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7)) / 12); let step = 0, next = c.currentTime + 0.3, mel = 7, phrase = [];
    const bus = c.createGain(); bus.connect(this.mus); bus.connect(this.rev); const tone = (t, f, d, v, type, lp, atk) => { const o = c.createOscillator(), g = c.createGain(), q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = lp; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(q); q.connect(g); g.connect(bus); o.start(t); o.stop(t + d + 0.05); return o; };
    const hit = (t, f, v, d) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.45, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(bus); o.start(t); o.stop(t + d + 0.02); };
    const tick = (t, v) => { const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); s.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 6000; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + 0.07); };
    setInterval(() => {
      if (c.state !== 'running') return; this.heat = Math.max(0, this.heat - 0.004); if (next < c.currentTime) next = c.currentTime + 0.05;
      while (next < c.currentTime + 0.35) {
        const s = step % 16, bar = (step / 16) | 0, H = this.heat, sp = 0.2 - H * 0.035, t = next;
        if (step % 32 === 0) { const d = [0, 0, -2, 1][(bar / 2) % 4 | 0]; tone(t, F(d), sp * 34, 0.13, 'sawtooth', 210, 1.2); tone(t, F(d + 4) * 1.003, sp * 34, 0.075, 'sawtooth', 320, 1.6); tone(t, F(d) / 2, sp * 34, 0.16, 'sine', 200, 0.8); }
        const DR = [1, 0, 0, 0.35, 0, 0, 0.7, 0, 0.9, 0, 0.35, 0, 0.6, 0, 0.3, 0.3][s]; if (bar % 8 > 1 || H > 0.2) if (DR) hit(t, s % 8 ? 125 : 82, DR * (0.15 + H * 0.25), 0.22); if (H > 0.25 && s % 2 === 0) tick(t, 0.03 + H * 0.05); if (bar % 4 === 3 && s > 11) tick(t, 0.05);
        if (s === 0 && bar % 2 === 0) { phrase = []; if (Math.random() < 0.72) { let k = 0; while (k < 26) { phrase.push([k, (mel = clamp(mel + ((Math.random() * 5) | 0) - 2, 4, 16))]); k += pick([2, 2, 3, 4, 6]); } } }
        for (const [k, n] of phrase) if (k === step % 32) { tone(t, F(n + 7), sp * 5, 0.05, 'triangle', 2200, 0.02); if (Math.random() < 0.3) tone(t + sp * 0.5, F(n + 8), sp * 2, 0.03, 'triangle', 2000, 0.01); }
        step++; next += sp;
      }
    }, 90);
  },
  say(txt) {
    if (this.vol.voice <= 0 || !window.speechSynthesis) return; const S = speechSynthesis, v = S.getVoices().find(v => v.lang.toLowerCase().startsWith('cs')); if (!v || S.pending) return;
    const u = new SpeechSynthesisUtterance(txt); u.voice = v; u.lang = v.lang; u.volume = this.vol.voice; u.rate = 1.12; u.pitch = 0.85; S.speak(u);
  },
};
