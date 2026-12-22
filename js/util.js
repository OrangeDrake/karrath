'use strict';
// ---------------------------------------------------------------------------
// Matematika, náhoda, šum a drobné datové struktury
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hypot = (x, y) => Math.sqrt(x * x + y * y);
const dist = (a, b) => hypot(a.x - b.x, a.y - b.y);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const turnTo = (a, b, max) => { const d = angDiff(a, b); return Math.abs(d) <= max ? b : a + Math.sign(d) * max; };
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Hodnotový šum nad opakující se mřížkou 256x256
class Noise {
  constructor(seed) {
    const r = mulberry(seed);
    this.t = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) this.t[i] = r();
  }
  at(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) << 8, y1 = ((yi + 1) & 255) << 8, t = this.t;
    const a = t[y0 | x0], b = t[y0 | x1], c = t[y1 | x0], d = t[y1 | x1];
    const p = a + (b - a) * fx, q = c + (d - c) * fx;
    return p + (q - p) * fy;
  }
  fbm(x, y, o = 4) {
    let s = 0, a = 0.5, n = 0;
    for (let i = 0; i < o; i++) { s += this.at(x, y) * a; n += a; a *= 0.5; const q = x * 1.62 - y * 1.22 + 17.3; y = x * 1.22 + y * 1.62 + 9.1; x = q; }
    return s / n;
  }
  ridge(x, y, o = 4) {
    let s = 0, a = 0.5, n = 0;
    for (let i = 0; i < o; i++) { const v = 1 - Math.abs(this.at(x, y) * 2 - 1); s += v * v * a; n += a; a *= 0.5; const q = x * 1.66 - y * 1.24 + 5.2; y = x * 1.24 + y * 1.66 + 31.7; x = q; }
    return s / n;
  }
}

// Binární halda s klíči v typovaném poli (pro A*)
class Heap {
  constructor(cap) { this.k = new Float32Array(cap); this.v = new Int32Array(cap); this.n = 0; this.cap = cap; }
  clear() { this.n = 0; }
  push(key, val) {
    if (this.n >= this.cap) return;
    let i = this.n++;
    const k = this.k, v = this.v;
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], n = --this.n;
    if (n > 0) {
      const key = k[n], val = v[n];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = key; v[i] = val;
    }
    return top;
  }
}

const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
