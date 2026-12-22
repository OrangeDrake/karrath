'use strict';
// ---------------------------------------------------------------------------
// Malý softwarový 3D renderer. Modely z primitiv vykreslí do 2D spritů
// se slunečním světlem, vlastními stíny, okluzí, lesklými hranami a prachem.
// Osy modelu: x = vpřed, y = vpravo, z = nahoru. Obrazovka: sx = x, sy = y - KZ*z.
// ---------------------------------------------------------------------------
const KZ = 0.8;                                   // výškové zkosení
const SUN = (() => { const v = [-0.62, 0.32, 0.72], l = Math.hypot(...v); return v.map(a => a / l); })();
const SHX = -SUN[0] / SUN[2], SHY = -SUN[1] / SUN[2]; // posun stínu na jednotku výšky
const MAT = { matte: 0, team: 1, metal: 2, glow: 3, glass: 4, panel: 5, cloth: 6 };

class Mesh {
  constructor() { this.v = []; this.col = [150, 150, 150]; this.mat = 0; this.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; this.st = []; }
  c(col, mat = 0) { this.col = col; this.mat = mat; return this; }
  push() { this.st.push(this.m.slice()); return this; }
  pop() { this.m = this.st.pop(); return this; }
  mul(b) { const a = this.m, r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r.push(a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0)); this.m = r; return this; }
  move(x, y, z) { return this.mul([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]); }
  rz(a) { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]); }
  ry(a) { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0]); } // kladný úhel zvedá příď
  rx(a) { const c = Math.cos(a), s = Math.sin(a); return this.mul([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]); }
  scale(x, y = x, z = x) { return this.mul([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]); }
  tp(p) { const m = this.m; return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]]; }
  tn(n) { const m = this.m, r = [m[0] * n[0] + m[1] * n[1] + m[2] * n[2], m[4] * n[0] + m[5] * n[1] + m[6] * n[2], m[8] * n[0] + m[9] * n[1] + m[10] * n[2]], l = Math.hypot(...r) || 1; return [r[0] / l, r[1] / l, r[2] / l]; }
  tri(a, b, c, na, nb, nc) {
    this.v.push({ p: [this.tp(a), this.tp(b), this.tp(c)], n: [this.tn(na), this.tn(nb || na), this.tn(nc || na)], c: this.col, m: this.mat });
  }
  // rovinný konvexní mnohoúhelník, normála ven od bodu o
  face(pts, o) {
    const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n);
    if (l < 1e-9) { if (pts.length > 3) this.face(pts.slice(1), o); return; } n = n.map(q => q / l);
    if (o && (a[0] - o[0]) * n[0] + (a[1] - o[1]) * n[1] + (a[2] - o[2]) * n[2] < 0) n = n.map(q => -q);
    for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], n);
  }
  // kvádr; ins = zúžení horní podstavy
  box(x0, y0, z0, x1, y1, z1, ins = 0, insY = ins) {
    const b = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], t = [[x0 + ins, y0 + insY, z1], [x1 - ins, y0 + insY, z1], [x1 - ins, y1 - insY, z1], [x0 + ins, y1 - insY, z1]];
    const o = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]; this.face(t, o); this.face(b, o);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.face([b[i], b[j], t[j], t[i]], o); }
    return this;
  }
  // kvádr daný středem
  cbox(cx, cy, z0, lx, ly, h, ins = 0, insY = ins) { return this.box(cx - lx / 2, cy - ly / 2, z0, cx + lx / 2, cy + ly / 2, z0 + h, ins, insY); }
  // profil v rovině XZ vytažený podél Y (korby vozidel); side = zkosení boků nahoře
  hull(pts, y0, y1, side = 0) {
    const zs = pts.map(p => p[1]), zl = Math.min(...zs), zh = Math.max(...zs), k = z => (zh > zl ? ((z - zl) / (zh - zl)) * side : 0);
    const A = pts.map(p => [p[0], y0 + k(p[1]), p[1]]), B = pts.map(p => [p[0], y1 - k(p[1]), p[1]]);
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = zs.reduce((s, z) => s + z, 0) / pts.length, o = [cx, (y0 + y1) / 2, cz];
    this.face(A, o); this.face(B, o); for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; this.face([A[i], A[j], B[j], B[i]], o); }
    return this;
  }
  // mnohoúhelník v XY vytažený do výšky; s = měřítko horní podstavy
  prism(pts, z0, z1, s = 1) {
    const cx = pts.reduce((q, p) => q + p[0], 0) / pts.length, cy = pts.reduce((q, p) => q + p[1], 0) / pts.length, o = [cx, cy, (z0 + z1) / 2];
    const A = pts.map(p => [p[0], p[1], z0]), B = pts.map(p => [cx + (p[0] - cx) * s, cy + (p[1] - cy) * s, z1]);
    this.face(B, o); this.face(A, o); for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; this.face([A[i], A[j], B[j], B[i]], o); }
    return this;
  }
  ngon(cx, cy, r, n, z0, z1, s = 1, rot = 0) { const p = []; for (let i = 0; i < n; i++) { const a = rot + (i / n) * TAU; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return this.prism(p, z0, z1, s); }
  // válec/kužel od bodu a ve směru osy 'x','y','z'
  cyl(ax, x, y, z, len, r0, r1 = r0, seg = 12, caps = true, inner = false) {
    const P = (t, a, r) => { const c = Math.cos(a) * r, s = Math.sin(a) * r; return ax === 'x' ? [x + t, y + c, z + s] : ax === 'y' ? [x + c, y + t, z + s] : [x + c, y + s, z + t]; };
    const N = a => { const c = Math.cos(a), s = Math.sin(a), k = (r0 - r1) / (len || 1); const g = inner ? -1 : 1; return ax === 'x' ? [k * g, c * g, s * g] : ax === 'y' ? [c * g, k * g, s * g] : [c * g, s * g, k * g]; };
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU, p = P(0, a, r0), q = P(0, b, r0), u = P(len, a, r1), v = P(len, b, r1), na = N(a), nb = N(b);
      this.tri(p, q, v, na, nb, nb); this.tri(p, v, u, na, nb, na);
    }
    if (caps) { const s = Math.sign(len), D = d => ax === 'x' ? [d, 0, 0] : ax === 'y' ? [0, d, 0] : [0, 0, d]; const c0 = P(0, 0, 0), c1 = P(len, 0, 0); for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU; if (r0 > 0) this.tri(c0, P(0, a, r0), P(0, b, r0), D(-s)); if (r1 > 0) this.tri(c1, P(len, a, r1), P(len, b, r1), D(s)); } }
    return this;
  }
  // elipsoid / kopule (from: 0 = půlkoule nahoru, -1 = celá koule)
  dome(x, y, z, rx, ry = rx, rz = rx, from = 0, seg = 14, rings = 6) {
    const P = (a, e) => [x + Math.cos(a) * Math.cos(e) * rx, y + Math.sin(a) * Math.cos(e) * ry, z + Math.sin(e) * rz], N = (a, e) => [Math.cos(a) * Math.cos(e) / rx, Math.sin(a) * Math.cos(e) / ry, Math.sin(e) / rz];
    const e0 = from * Math.PI / 2;
    for (let j = 0; j < rings; j++) { const e = lerp(e0, Math.PI / 2, j / rings), f = lerp(e0, Math.PI / 2, (j + 1) / rings);
      for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU; this.tri(P(a, e), P(b, e), P(b, f), N(a, e), N(b, e), N(b, f)); this.tri(P(a, e), P(b, f), P(a, f), N(a, e), N(b, f), N(a, f)); } }
    return this;
  }
  ball(x, y, z, r, seg = 10) { return this.dome(x, y, z, r, r, r, -1, seg, 7); }
  // tenká deska viditelná z obou stran (křídla, plachty)
  sheet(pts, th = 0.012) { const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l);
    const up = pts.map(p => [p[0] + n[0] * th, p[1] + n[1] * th, p[2] + n[2] * th]), dn = pts.map(p => [p[0] - n[0] * th, p[1] - n[1] * th, p[2] - n[2] * th]), m = n.map(q => -q);
    for (let i = 1; i < pts.length - 1; i++) { this.tri(up[0], up[i], up[i + 1], n); this.tri(dn[0], dn[i], dn[i + 1], m); } return this; }
}

function makeRaster() {
  let cap = 0, zb, nx, ny, nz, cr, cg, cb, mt, ox, oy, oz, sm, smCap = 0;
  const need = n => { if (n <= cap) return; cap = n; zb = new Float32Array(n); nx = new Float32Array(n); ny = new Float32Array(n); nz = new Float32Array(n); cr = new Float32Array(n); cg = new Float32Array(n); cb = new Float32Array(n); mt = new Uint8Array(n); ox = new Float32Array(n); oy = new Float32Array(n); oz = new Float32Array(n); };
  const grain = new Noise(777);
  // o: {w,h (tile rozsah), ax, ay (kotva v dílcích), px (px/dílec), ang, team:[r,g,b], dust:[r,g,b], noShadow}
  function pixels(mesh, o) {
    const SS = o.ss || 2, S = o.px * SS, W = Math.ceil(o.w * o.px) * SS, H = Math.ceil(o.h * o.px) * SS, N = W * H;
    need(N); zb.fill(-1e9, 0, N);
    if (N > smCap) { smCap = N; sm = new Float32Array(N); } sm.fill(-1e9, 0, N);
    const ca = Math.cos(o.ang || 0), sa = Math.sin(o.ang || 0), AX = o.ax * S, AY = o.ay * S, team = o.team || [200, 60, 60];
    const T = mesh.v;
    // předtransformace
    const V = T.map(t => { const P = t.p.map(p => [p[0] * ca - p[1] * sa, p[0] * sa + p[1] * ca, p[2]]), Q = t.n.map(n => [n[0] * ca - n[1] * sa, n[0] * sa + n[1] * ca, n[2]]); return { P, Q, t }; });
    // mapa stínů
    const tri2 = (ax, ay, bx, by, cx, cy, fn) => {
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-6) return;
      const i00 = (by - cy) / d, i01 = (cx - bx) / d, i10 = (cy - ay) / d, i11 = (ax - cx) / d;
      for (let y = y0; y <= y1; y++) { const py = y + 0.5 - cy; for (let x = x0; x <= x1; x++) { const px = x + 0.5 - cx, a = i00 * px + i01 * py, b = i10 * px + i11 * py, c = 1 - a - b; if (a >= -0.001 && b >= -0.001 && c >= -0.001) fn(y * W + x, a, b, c); } }
    };
    const sx = p => AX + (p[0] + p[2] * SHX) * S, sy = p => AY + (p[1] + p[2] * SHY) * S;
    for (const { P } of V) tri2(sx(P[0]), sy(P[0]), sx(P[1]), sy(P[1]), sx(P[2]), sy(P[2]), (i, a, b, c) => { const z = a * P[0][2] + b * P[1][2] + c * P[2][2]; if (z > sm[i]) sm[i] = z; });
    // geometrie
    for (const { P, Q, t } of V) {
      if ((Q[0][1] * KZ + Q[0][2] + Q[1][1] * KZ + Q[1][2] + Q[2][1] * KZ + Q[2][2]) <= -0.02) continue;
      const col = t.m === 1 ? team : t.c, L = t.p;
      tri2(AX + P[0][0] * S, AY + (P[0][1] - KZ * P[0][2]) * S, AX + P[1][0] * S, AY + (P[1][1] - KZ * P[1][2]) * S, AX + P[2][0] * S, AY + (P[2][1] - KZ * P[2][2]) * S, (i, a, b, c) => {
        const z = a * P[0][2] + b * P[1][2] + c * P[2][2]; if (z <= zb[i]) return;
        zb[i] = z; nx[i] = a * Q[0][0] + b * Q[1][0] + c * Q[2][0]; ny[i] = a * Q[0][1] + b * Q[1][1] + c * Q[2][1]; nz[i] = a * Q[0][2] + b * Q[1][2] + c * Q[2][2];
        cr[i] = col[0]; cg[i] = col[1]; cb[i] = col[2]; mt[i] = t.m;
        ox[i] = a * L[0][0] + b * L[1][0] + c * L[2][0]; oy[i] = a * L[0][1] + b * L[1][1] + c * L[2][1]; oz[i] = z;
      });
    }
    // osvětlení
    const oW = W / SS, oH = H / SS, D = new Uint8ClampedArray(oW * oH * 4), dust = o.dust || [190, 150, 100], R = Math.max(2, Math.round(S * 0.05)), hv = Math.hypot(0, KZ, 1);
    for (let Y = 0; Y < oH; Y++) for (let X = 0; X < oW; X++) {
      let r = 0, gg = 0, b = 0, al = 0;
      for (let q = 0; q < SS * SS; q++) {
        const x = X * SS + (q % SS), y = Y * SS + ((q / SS) | 0), i = y * W + x; if (zb[i] < -1e8) continue;
        al++; const z = zb[i], l = Math.hypot(nx[i], ny[i], nz[i]) || 1, Nx = nx[i] / l, Ny = ny[i] / l, Nz = nz[i] / l, m = mt[i];
        let R0 = cr[i], G0 = cg[i], B0 = cb[i];
        if (m === 3) { r += R0; gg += G0; b += B0; continue; }
        // textura: zrno, spáry panelů, prach při zemi
        const gx = ox[i], gy = oy[i], gz = oz[i], ax = Math.abs(Nx), ay = Math.abs(Ny);
        let k = 0.9 + 0.2 * grain.at(gx * 26 + gz * 13, gy * 26 + gz * 19) + 0.12 * (grain.at(gx * 5 + 9, gy * 5 + gz * 6) - 0.5);
        if (m === 5) {
          const u = Nz > 0.6 ? gx : ay > ax ? gx : gy, v = Nz > 0.6 ? gy : gz * 1.4, f = (q, w) => { const t = q / w - Math.floor(q / w); return t < 0.05 || t > 0.985; };
          if (f(u + 0.11, 0.42) || f(v + 0.07, 0.36)) k *= 0.72; else k *= 0.95 + 0.1 * grain.t[((Math.floor((u + 0.11) / 0.42) * 37 + Math.floor((v + 0.07) / 0.36) * 91) & 65535)];
        }
        // smyté odstíny světla
        const px = (x + 0.5 - AX) / S, py = (y + 0.5 - AY) / S + KZ * z; let lit = 0;
        const lx = AX + (px + z * SHX) * S, ly = AY + (py + z * SHY) * S, bias = 0.035;
        for (let e = 0; e < 4; e++) { const sxi = (lx + (e & 1 ? 1.2 : -1.2)) | 0, syi = (ly + (e & 2 ? 1.2 : -1.2)) | 0; if (sxi < 0 || syi < 0 || sxi >= W || syi >= H || sm[syi * W + sxi] <= z + bias) lit += 0.25; }
        const nl = Math.max(0, Nx * SUN[0] + Ny * SUN[1] + Nz * SUN[2]) * lit;
        // zastínění okolím
        let ao = 0; for (let e = 0; e < 8; e++) { const rr = e < 4 ? R : R * 2.4, dx = [rr, -rr, 0, 0, rr, -rr, rr, -rr][e] | 0, dy = [0, 0, rr, -rr, rr, rr, -rr, -rr][e] | 0, xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const h = zb[yy * W + xx] - z - (dy < 0 ? 0 : dy / S / KZ); if (h > 0.02) ao += Math.min(1, h * 7); }
        const occ = 1 - ao * 0.062, low = clamp(1 - z / 0.16, 0, 1);
        const du = low * 0.42 * grain.at(gx * 9, gy * 9) + (Nz > 0.8 ? 0.06 : 0); R0 = lerp(R0, dust[0], du); G0 = lerp(G0, dust[1], du); B0 = lerp(B0, dust[2], du);
        const amb = (0.36 + 0.2 * Math.max(0, Nz) + 0.08 * Math.max(0, Ny)) * occ * (1 - low * 0.18);
        let Lr = (amb * 1.02 + nl * 1.08) * k, Lg = (amb * 1.04 + nl * 0.99) * k, Lb = (amb * 1.2 + nl * 0.82) * k;
        // lesk
        const vz = 1 / hv, vy = KZ / hv, hx = SUN[0], hy = SUN[1] + vy, hz = SUN[2] + vz, hl = Math.hypot(hx, hy, hz), nh = Math.max(0, (Nx * hx + Ny * hy + Nz * hz) / hl);
        const sp = m === 2 ? Math.pow(nh, 22) * 0.75 : m === 4 ? Math.pow(nh, 40) * 1.6 : m === 1 ? Math.pow(nh, 14) * 0.24 : m === 6 ? 0 : Math.pow(nh, 12) * 0.12;
        // zvýrazněné hrany
        let ed = 0; if (x > 0 && y > 0) { const a = i - 1, c = i - W; if (zb[a] > -1e8 && zb[a] < z + 0.02 && (nx[a] * Nx + ny[a] * Ny + nz[a] * Nz) / (Math.hypot(nx[a], ny[a], nz[a]) || 1) < 0.86) ed = 1; else if (zb[c] > -1e8 && zb[c] < z + 0.02 && (nx[c] * Nx + ny[c] * Ny + nz[c] * Nz) / (Math.hypot(nx[c], ny[c], nz[c]) || 1) < 0.86) ed = 1; }
        const E = 1 + ed * 0.22; Lr *= E; Lg *= E; Lb *= E;
        const add = sp * lit * 215; r += R0 * Lr + add; gg += G0 * Lg + add * 0.95; b += B0 * Lb + add * 0.85;
      }
      if (al) { const p = (Y * oW + X) * 4; D[p] = Math.min(255, r / al); D[p + 1] = Math.min(255, gg / al); D[p + 2] = Math.min(255, b / al); D[p + 3] = (al / (SS * SS)) * 255; }
    }
    let sd = null;
    if (!o.noShadow) {
      sd = new Uint8ClampedArray(oW * oH * 4);
      for (let Y = 0; Y < oH; Y++) for (let X = 0; X < oW; X++) { let a = 0; for (let q = 0; q < SS * SS; q++) if (sm[(Y * SS + ((q / SS) | 0)) * W + X * SS + (q % SS)] > 0.01) a++; const p = (Y * oW + X) * 4; sd[p] = 24; sd[p + 1] = 12; sd[p + 2] = 22; sd[p + 3] = (a / (SS * SS)) * 255; }
    }
    return { D, S: sd, w: oW, h: oH };
  }
  const canvas = (d, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(d, w, h), 0, 0); return c; };
  const wrap = (r, o) => ({ c: canvas(r.D, r.w, r.h), s: r.S ? canvas(r.S, r.w, r.h) : null, ax: o.ax * o.px, ay: o.ay * o.px });
  return { pixels, wrap, render: (mesh, o) => wrap(pixels(mesh, o), o) };
}
const Raster = makeRaster();
