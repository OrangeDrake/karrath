'use strict';
// ---------------------------------------------------------------------------
// Vykreslení terénu: každý pixel se počítá z výškového pole a osvětlí sluncem.
// Mapa je rozdělená na bloky 8x8 dílců, změny koření překreslí jen své okolí.
// ---------------------------------------------------------------------------
const THEMES = {
  gold: { sand: [221, 173, 108], sand2: [196, 144, 86], rock: [138, 114, 94], rock2: [104, 84, 72], mount: [122, 98, 80], spice: [206, 84, 26], spice2: [255, 150, 60], dust: [205, 160, 102], tint: 'rgba(255,190,110,0.05)', haze: '232,186,120', night: 0 },
  red:  { sand: [205, 122, 76], sand2: [172, 92, 56], rock: [126, 82, 68], rock2: [92, 58, 52], mount: [112, 70, 58], spice: [236, 150, 40], spice2: [255, 210, 90], dust: [184, 108, 68], tint: 'rgba(255,120,60,0.06)', haze: '214,130,84', night: 0 },
  ash:  { sand: [186, 176, 160], sand2: [150, 141, 130], rock: [104, 103, 108], rock2: [74, 74, 82], mount: [90, 90, 98], spice: [214, 98, 34], spice2: [255, 160, 74], dust: [168, 158, 144], tint: 'rgba(170,190,220,0.07)', haze: '190,186,180', night: 0 },
  dusk: { sand: [176, 140, 134], sand2: [138, 102, 112], rock: [100, 84, 106], rock2: [70, 58, 80], mount: [86, 72, 96], spice: [232, 104, 60], spice2: [255, 170, 100], dust: [150, 118, 122], tint: 'rgba(70,50,130,0.16)', haze: '156,120,150', night: 1 },
};
// Opakovatelné textury 16x16 dílců (768 px): skalní desky, zvlnění hran, zrna koření
let terrainTexCache = null;
// Textury upečené v Blenderu: osvětlená skála, písek, koření a maska navátého písku (4 čtverce 768x768)
let terrainBake = null;
async function loadTerrainBake() {
  if (terrainBake || typeof TERRAIN_IMG === 'undefined') return; try { const i = new Image(); i.src = TERRAIN_IMG; await i.decode(); const S = 768, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }), L = []; for (let k = 0; k < 4; k++) { g.drawImage(i, -(k % 2) * S, -(k >> 1) * S); const d = g.getImageData(0, 0, S, S).data, a = new Uint8Array(S * S); for (let j = 0; j < a.length; j++) a[j] = d[j * 4 + 1]; L.push(a); } terrainBake = { rock: L[0], sand: L[1], spice: L[2], dust: L[3] }; } catch (e) { console.warn('Textury terénu se nenačetly: ' + e.message); }
}
function TerrainTex() {
    if (terrainTexCache) return terrainTexCache; const S = 768, U = 16, r = mulberry(99), lat = new Float32Array(65536); for (let i = 0; i < 65536; i++) lat[i] = r();
    const at = (x, y, p, o) => { const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const w = v => ((v % p) + p) % p, q = (a, b) => lat[(w(b) * 256 + w(a) + o * 5381) & 65535]; const a = q(xi, yi), b = q(xi + 1, yi), c = q(xi, yi + 1), d = q(xi + 1, yi + 1); return lerp(lerp(a, b, fx), lerp(c, d, fx), fy); };
    const rock = new Float32Array(S * S), tone = new Float32Array(S * S), wx = new Float32Array(S * S), wy = new Float32Array(S * S), cl = new Float32Array(S * S), dust = new Float32Array(S * S);
    const vor = (x, y, n, o) => { // vzdálenost k hranici buněk + id buňky
      const cx = Math.floor(x), cy = Math.floor(y); let d1 = 9, d2 = 9, id = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = (((cx + i) % n) + n) % n, b = (((cy + j) % n) + n) % n, k = (b * 256 + a + o * 977) & 65535, px = cx + i + 0.12 + lat[k] * 0.76, py = cy + j + 0.12 + lat[(k + 31337) & 65535] * 0.76, d = Math.hypot(px - x, py - y); if (d < d1) { d2 = d1; d1 = d; id = k; } else if (d < d2) d2 = d; } return [d2 - d1, id]; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, u = (x / S) * U, v = (y / S) * U;
      wx[i] = (at(u * 1.75, v * 1.75, 28, 1) - 0.5) * 0.9 + (at(u * 5, v * 5, 80, 2) - 0.5) * 0.3; wy[i] = (at(u * 1.75, v * 1.75, 28, 3) - 0.5) * 0.9 + (at(u * 5, v * 5, 80, 4) - 0.5) * 0.3;
      cl[i] = at(u * 7, v * 7, 112, 5) * 0.6 + at(u * 19, v * 19, 256, 6) * 0.4;
      const qx = u + (at(u * 3, v * 3, 48, 7) - 0.5) * 0.45, qy = v + (at(u * 3, v * 3, 48, 8) - 0.5) * 0.45;
      const [e, id] = vor(qx * 0.75, qy * 0.75, 12, 1), [e2, id2] = vor(qx * 2.25, qy * 2.25, 36, 2), big = lat[(id * 7) & 65535], sm = lat[(id2 * 13) & 65535];
      const c = smooth(0, 0.07, e), c2 = smooth(0, 0.1, e2); const hasSm = big > 0.45 ? 1 : 0;
      rock[i] = big * 3.4 + c * 3 + hasSm * (c2 * 1.3 + sm * 1.1) + at(u * 9, v * 9, 144, 9) * 1.7 + at(u * 22, v * 22, 256, 10) * 0.9;
      tone[i] = big * 0.55 + sm * hasSm * 0.2 + at(u * 1.5, v * 1.5, 24, 11) * 0.4 + (1 - c) * 0.22;
      dust[i] = (1 - c) * 0.5 + at(u * 0.75, v * 0.75, 12, 12) * 0.75 + at(u * 2.5, v * 2.5, 40, 13) * 0.4 + at(u * 6, v * 6, 96, 14) * 0.18;
    }
    return (terrainTexCache = { S, rock, tone, wx, wy, cl, dust });
}

class Terrain {
  constructor(world, theme, T) {
    this.w = world; this.T = T || THEMES[theme] || THEMES.gold; this.A = 48; this.C = 8;
    this.n = new Noise(4242); this.n2 = new Noise(987);
    this.cw = Math.ceil(world.W / this.C); this.ch = Math.ceil(world.H / this.C);
    this.chunks = new Array(this.cw * this.ch); this.built = 0; this.dirty = new Set();
    const W = world.W, H = world.H; this.rk = new Float32Array(W * H); this.mt = new Float32Array(W * H); this.dn = new Float32Array(W * H);
    const t = world.map.terrain; for (let i = 0; i < W * H; i++) { this.rk[i] = t[i] === T_ROCK || t[i] === T_MOUNT ? 1 : 0; this.mt[i] = t[i] === T_MOUNT ? 1 : 0; this.dn[i] = t[i] === T_DUNE ? 1 : 0; }
  }
  // hladký odběr z pole dílců (středy dílců)
  samp(f, x, y) {
    const { W, H } = this.w; x -= 0.5; y -= 0.5; let xi = Math.floor(x), yi = Math.floor(y); const fx = x - xi, fy = y - yi;
    const x0 = xi < 0 ? 0 : xi >= W ? W - 1 : xi, x1 = xi + 1 < 0 ? 0 : xi + 1 >= W ? W - 1 : xi + 1, y0 = (yi < 0 ? 0 : yi >= H ? H - 1 : yi) * W, y1 = (yi + 1 < 0 ? 0 : yi + 1 >= H ? H - 1 : yi + 1) * W;
    const a = f[y0 + x0], b = f[y0 + x1], c = f[y1 + x0], d = f[y1 + x1]; const p = a + (b - a) * fx, q = c + (d - c) * fx; return p + (q - p) * fy;
  }
  // Bloky počítají souběžně pracovní vlákna; co nestihnou nebo neumí, dopočítá hlavní vlákno.
  async buildAll(onProgress) {
    const w = this.w, total = this.chunks.length; let done = 0; await loadTerrainBake(); Pool.setWorld({ bake: terrainBake, theme: this.T, world: { W: w.W, H: w.H, map: { terrain: w.map.terrain }, spice: w.spice } });
    const one = async i => { try { const b = await Pool.run({ k: 'chunk', i }); const c = document.createElement('canvas'); c.width = c.height = this.C * this.A; const g = c.getContext('2d'); g.putImageData(new ImageData(b, c.width, c.height), 0, 0); this.chunks[i] = { c, g, d: [] }; } catch { await new Promise(r => setTimeout(r, 0)); this.chunk(i); } onProgress(++done / total); };
    await Promise.all(this.chunks.fill(null).map((_, i) => one(i)));
  }
  chunk(i) {
    const c = document.createElement('canvas'); c.width = c.height = this.C * this.A; const g = c.getContext('2d'); this.chunks[i] = { c, g, d: [] };
    const cx = i % this.cw, cy = (i / this.cw) | 0; this.paint(g, cx * this.C, cy * this.C, this.C, this.C, cx * this.C, cy * this.C);
  }
  // vykreslí výřez dílců (tx,ty,tw,th) do kontextu s počátkem (ox,oy)
  paint(g, tx, ty, tw, th, ox, oy) { g.putImageData(new ImageData(this.pixels(tx, ty, tw, th), tw * this.A, th * this.A), (tx - ox) * this.A, (ty - oy) * this.A); }
  // spočítá barvy pixelů výřezu (běží i ve vlákně bez DOM)
  pixels(tx, ty, tw, th) {
    const A = this.A, M = 26, W = tw * A, H = th * A, bw = W + M + 2, bh = H + M + 2, X0 = tx * A - M, Y0 = ty * A - 1; // okraj vlevo kvůli stínům
    const h = new Float32Array(bw * bh), rf = new Float32Array(bw * bh), mf = new Float32Array(bw * bh);
    const { n, n2, rk, mt, dn } = this, X = TerrainTex(), S = X.S, BK = terrainBake; let hasM = false, hasR = false, hasD = false;
    const w = this.w; for (let y = ty - 2; y < ty + th + 2; y++) for (let x = tx - 2; x < tx + tw + 2; x++) { if (x < 0 || y < 0 || x >= w.W || y >= w.H) continue; const i = y * w.W + x; if (mt[i]) hasM = true; if (rk[i]) hasR = true; if (dn[i]) hasD = true; }
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const wx = (X0 + x) / A, wy = (Y0 + y) / A, i = y * bw + x, k = ((Y0 + y + S) % S) * S + ((X0 + x + S) % S), qx = wx + X.wx[k], qy = wy + X.wy[k]; let r = 0, m = 0, e = 0;
      if (hasR) { r = this.samp(rk, qx, qy); if (hasM) m = this.samp(mt, qx, qy); }
      const rs = smooth(0.42, 0.56, r);
      // písek: velké vlny + drobné čeřiny
      const sw = n.at(wx * 0.42, wy * 0.42), sand = (1 - rs) * (sw * 9 + n.at(wx * 1.3, wy * 1.3) * 3.2 + (BK ? 0 : Math.sin((wx * 0.55 + wy * 1.0 + sw * 2.4 + n.at(wx * 0.9, wy * 0.9) * 0.8) * 17) * 0.55));
      if (hasD && rs < 1) { const d = smooth(0.05, 0.95, this.samp(dn, wx + X.wx[k] * 0.8, wy + X.wy[k] * 0.8)); if (d > 0) { const ph = (wx * 0.62 + wy * 0.42 + n.at(wx * 0.5 + 7, wy * 0.5) * 1.7) * 1.25, f = ph - Math.floor(ph); e += d * (1 - rs) * (f < 0.66 ? smooth(0, 0.66, f) : smooth(1, 0.66, f)) * 7.5; } }
      if (rs > 0) e += rs * (BK ? 14 : 12 + X.rock[k] * 0.55);
      if (m > 0.25) { const ms = smooth(0.3, 0.95, m); const q = n.ridge(wx * 0.55 + X.wx[k] * 0.3, wy * 0.55 + X.wy[k] * 0.3, 4); e += ms * (16 + Math.pow(q, 1.3) * (BK ? 40 : 92) * ms); }
      h[i] = sand + e; rf[i] = rs; mf[i] = m;
    }
    const D = new Uint8ClampedArray(W * H * 4), T = this.T, sp = w.spice, L = SUN;
    let hasS = false; for (let y = ty - 1; y <= ty + th && !hasS; y++) for (let x = tx - 1; x <= tx + tw; x++) if (x >= 0 && y >= 0 && x < w.W && y < w.H && sp[y * w.W + x] > 0) { hasS = true; break; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y + 1) * bw + x + M, hh = h[i], dx = h[i + 1] - h[i - 1], dy = h[i + bw] - h[i - bw], rs = rf[i], m = mf[i];
      let nx = -dx * 0.5, ny = -dy * 0.5; const l = 1 / Math.sqrt(nx * nx + ny * ny + 1); let li = (nx * L[0] + ny * L[1] + L[2]) * l;
      // vržený stín směrem od slunce (zleva)
      let sh = 0; if (hasR) for (let k = 1; k <= 6; k++) { const q = i - k * 4 + Math.round(k * 4 * 0.5) * bw; if (q >= 0 && q < h.length) { const o = h[q] - hh - k * 4 * 0.82; if (o > sh) sh = o; } } sh = clamp(sh * 0.16, 0, 0.62);
      const wx = (X0 + x + M) / A, wy = (Y0 + y + 1) / A, v = n2.fbm(wx * 0.35, wy * 0.35, 2), k0 = ((Y0 + y + 1 + S) % S) * S + ((X0 + x + M + S) % S), gr = n2.t[((x * 73856093) ^ ((y + ty * A) * 19349663) ^ (tx * 83492791)) & 65535];
      let r = lerp(T.sand[0], T.sand2[0], v), gg = lerp(T.sand[1], T.sand2[1], v), b = lerp(T.sand[2], T.sand2[2], v);
      if (rs > 0) { const t = BK ? 0.32 : X.tone[k0], k = rs, st = BK ? 1.1 : 1.04; let R = lerp(T.rock[0], T.rock2[0], t) * st, G = lerp(T.rock[1], T.rock2[1], t) * st, B = lerp(T.rock[2], T.rock2[2], t) * st;
        const sd = BK ? (BK.dust[k0] / 255) * 0.8 * (1 - smooth(0.3, 0.6, m)) : smooth(0.74, 1.15, X.dust[k0] + (v - 0.5) * 0.7) * 0.6 * (1 - smooth(0.3, 0.6, m)); R = lerp(R, T.sand[0], sd); G = lerp(G, T.sand[1], sd); B = lerp(B, T.sand[2], sd);
        if (m > 0.3) { const mk = smooth(0.3, 0.7, m), hi = smooth(38, 92, hh); R = lerp(R, lerp(T.mount[0], T.sand[0], hi * 0.5), mk); G = lerp(G, lerp(T.mount[1], T.sand[1], hi * 0.5), mk); B = lerp(B, lerp(T.mount[2], T.sand[2], hi * 0.5), mk); }
        r = lerp(r, R, k); gg = lerp(gg, G, k); b = lerp(b, B, k); }
      let glint = 0, tx3 = BK ? lerp(1 + (BK.sand[k0] / 127.5 - 1) * 2.3, 1 + (BK.rock[k0] / 127.5 - 1) * 1.2, rs) : 1;
      if (hasS && rs < 0.6) { const s = this.samp(sp, wx + X.wx[k0] * 0.9, wy + X.wy[k0] * 0.9); if (s > 4) { const d = clamp(s / 330, 0, 1), cl = X.cl[k0], k = smooth(0.62 - d * 0.62, 0.86 - d * 0.55, cl + 0.04) * (0.5 + d * 0.42) * (1 - rs); r = lerp(r, lerp(T.spice[0], T.spice2[0], cl * 0.7), k); gg = lerp(gg, lerp(T.spice[1], T.spice2[1], cl * 0.55), k); b = lerp(b, lerp(T.spice[2], T.spice2[2], cl * 0.5), k); if (gr > 0.986 - d * 0.012 && k > 0.35) glint = 78; li += (cl - 0.5) * 0.5 * k; if (BK) tx3 = lerp(tx3, 1 + (BK.spice[k0] / 127.5 - 1) * 2.6, k); } }
      li = (0.4 + li * 0.92) * (1 - sh) * (0.965 + gr * 0.07) * tx3; const cool = sh * 14;
      const p = (y * W + x) * 4; D[p] = r * li + glint; D[p + 1] = gg * li + glint * 0.7; D[p + 2] = b * (li * 0.97 + 0.02) + cool + glint * 0.35; D[p + 3] = 255;
    }
    return D;
  }
  // Skály na horách (řadí se podle hloubky s jednotkami) a drobnosti zapečené do bloků
  propKeys() { const m = this.T.mount.map(v => Math.min(255, v * 1.42) | 0), c = `rgb(${m.join()})`; return ['crag', 'mesa', 'rubble', 'bones', 'bush', 'hulk'].map(k => ['land/' + k, c]).filter(q => Sheets.has(q[0])); }
  async props() {
    this.crags = []; const L = this.propKeys(); if (L.length < 6) return; const Q = {}; for (const [k, c] of L) { const s = Sheets.get(k, c); await s.p; if (s.st !== 1) return; Q[k.slice(5)] = s; }
    const w = this.w, W = w.W, H = w.H, t = w.map.terrain, r = mulberry(W * 7919 + (t[5] + 1) * 31 + H), mt = (x, y) => x < 0 || y < 0 || x >= W || y >= H || t[y * W + x] === T_MOUNT;
    const D = (x, y) => { for (let d = 1; d < 4; d++) for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) if (Math.max(Math.abs(i), Math.abs(j)) === d && !mt(x + i, y + j)) return d; return 4; };
    const C = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (t[y * W + x] === T_MOUNT) C.push([x + 0.5, y + 0.5, D(x, y), r()]);
    C.sort((a, b) => Math.min(b[2], 3) - Math.min(a[2], 3) || a[3] - b[3]);
    for (const [x, y, d] of C) { const big = d >= 3 || (d === 2 && r() < 0.45), R = big ? 1.05 : d === 2 ? 0.7 : 0.5; if (this.crags.some(q => hypot(q.x - x, q.y - y) < (q.R + R) * 0.72)) continue; const s = big ? Q.mesa : Q.crag, k = big ? (d > 2 ? 1.05 : 0.88) + r() * 0.2 : d === 2 ? 1.1 + r() * 0.25 : 0.72 + r() * r() * 0.5, j = d > 1 ? 0.5 : 0.3; this.crags.push({ prop: 1, x: x + (r() - 0.5) * j, y: y + (r() - 0.5) * j, R, k, s: Sheets.cell(s, 0, (r() * s.m.f) | 0) }); }
    this.crags.sort((a, b) => a.y - b.y);
    const put = (n, x, y, k) => { const s = Q[n], p = { p: 1, k, s: Sheets.cell(s, 0, (r() * s.m.f) | 0) }, R = 1.1 * k; for (let cy = Math.floor((y - R) / this.C); cy <= Math.floor((y + R) / this.C); cy++) for (let cx = Math.floor((x - R) / this.C); cx <= Math.floor((x + R) / this.C); cx++) { const c = cx >= 0 && cy >= 0 && cx < this.cw && cy < this.ch && this.chunks[cy * this.cw + cx]; if (!c) continue; c.d.push([x, y, R, p]); this.stamp(c.g, (x - cx * this.C) * this.A, (y - cy * this.C) * this.A, 0, p); } };
    const free = (x, y) => !w.blds.some(b => x > b.tx - 1 && y > b.ty - 1 && x < b.tx + b.def.w + 1 && y < b.ty + b.def.h + 1);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, q = t[i], a = r(), X = x + r(), Y = y + r(); if (q === T_MOUNT || !free(X, Y)) continue; const nr = [t[i - 1], t[i + 1], t[i - W], t[i + W]], edge = nr.some(v => (v === T_ROCK || v === T_MOUNT) !== (q === T_ROCK)), hill = nr.includes(T_MOUNT);
      if (q === T_ROCK) { if (a < (hill ? 0.5 : edge ? 0.2 : 0.045)) put('rubble', X, Y, 0.45 + r() * 0.5); else if (a > 0.975) put('bush', X, Y, 0.8 + r() * 0.5); } else if (w.spice[i] <= 0) { if (a < (edge ? 0.2 : 0.012)) put('rubble', X, Y, 0.35 + r() * 0.6); else if (a > (edge ? 0.93 : 0.988)) put('bush', X, Y, 0.8 + r() * 0.6); else if (!edge && a > 0.9845) put('bones', X, Y, 0.8 + r() * 0.45); else if (!edge && a > 0.9832) put('hulk', X, Y, 1); } }
  }
  // překreslení dílců, kde se změnilo koření (pár za snímek)
  update(max = 5) {
    const w = this.w; if (w.dirtySpice.size) { for (const i of w.dirtySpice) { const x = i % w.W, y = (i / w.W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < w.W && b < w.H) this.dirty.add(b * w.W + a); } } w.dirtySpice.clear(); }
    for (const i of this.dirty) { if (max-- <= 0) break; this.dirty.delete(i); const x = i % w.W, y = (i / w.W) | 0, cx = (x / this.C) | 0, cy = (y / this.C) | 0, c = this.chunks[cy * this.cw + cx]; if (!c) continue; this.paint(c.g, x, y, 1, 1, cx * this.C, cy * this.C);
      // obnovit krátery, které překreslení smazalo
      const A = this.A, l = c.d.filter(q => q[0] + q[2] > x && q[0] - q[2] < x + 1 && q[1] + q[2] > y && q[1] - q[2] < y + 1); if (l.length) { c.g.save(); c.g.beginPath(); c.g.rect((x - cx * this.C) * A, (y - cy * this.C) * A, A, A); c.g.clip(); for (const q of l) this.stamp(c.g, (q[0] - cx * this.C) * A, (q[1] - cy * this.C) * A, q[2] * A, q[3]); c.g.restore(); } }
  }
  // trvalá stopa (kráter, spálenina) do terénu
  decal(x, y, r, kind = 0) {
    const A = this.A, R = r + 0.1; for (let cy = Math.floor((y - R) / this.C); cy <= Math.floor((y + R) / this.C); cy++) for (let cx = Math.floor((x - R) / this.C); cx <= Math.floor((x + R) / this.C); cx++) {
      if (cx < 0 || cy < 0 || cx >= this.cw || cy >= this.ch) continue; const c = this.chunks[cy * this.cw + cx]; if (!c) continue;
      if (c.d.filter(q => hypot(q[0] - x, q[1] - y) < 0.5).length > 3) continue; // jedno místo nezčerná donekonečna
      c.d.push([x, y, r, kind]); this.stamp(c.g, (x - cx * this.C) * A, (y - cy * this.C) * A, r * A, kind);
    }
  }
  stamp(g, px, py, q, kind) {
    if (kind && kind.p) { const s = kind.s, k = (this.A / 64) * kind.k; if (s.s) { g.globalAlpha = 0.42; g.drawImage(s.s.c, s.s.x, s.s.y, s.s.w, s.s.h, px - s.s.ax * k, py - s.s.ay * k, s.s.W * k, s.s.H * k); g.globalAlpha = 1; } g.drawImage(s.c, s.x, s.y, s.w, s.h, px - s.ax * k, py - s.ay * k, s.W * k, s.H * k); return; }
    const cr = Sheets.has('land/crater') && Sheets.get('land/crater', ''); if (cr && cr.st === 1) { const s = Sheets.cell(cr, 0, Math.abs((px * 7 + py * 13) | 0) % 6), R = q * (kind ? 1.35 : 1); g.save(); g.globalCompositeOperation = 'hard-light'; g.globalAlpha = kind ? 0.95 : 0.6; g.drawImage(s.c, s.x, s.y, s.w, s.h, px - R, py - R, R * 2, R * 2); g.restore(); return; }
    const gr = g.createRadialGradient(px, py, 0, px, py, q); gr.addColorStop(0, kind ? 'rgba(30,18,12,.5)' : 'rgba(34,20,12,.34)'); gr.addColorStop(0.5, 'rgba(38,24,15,.2)'); gr.addColorStop(1, 'rgba(40,24,14,0)'); g.fillStyle = gr; g.beginPath(); g.arc(px, py, q, 0, TAU); g.fill();
    if (kind) { const c = g.createRadialGradient(px + q * 0.07, py - q * 0.04, q * 0.1, px, py, q * 0.5); c.addColorStop(0, 'rgba(18,10,6,.34)'); c.addColorStop(0.72, 'rgba(18,10,6,.18)'); c.addColorStop(0.86, 'rgba(255,224,176,.16)'); c.addColorStop(1, 'rgba(255,224,176,0)'); g.fillStyle = c; g.beginPath(); g.arc(px, py, q * 0.5, 0, TAU); g.fill(); }
  }
}
