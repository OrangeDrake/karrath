'use strict';
// ---------------------------------------------------------------------------
// Vykreslení scény na plátno
// ---------------------------------------------------------------------------
class Renderer {
  constructor(game, cv) {
    this.g = game; this.cv = cv; this.x = cv.getContext('2d', { alpha: false }); this.resize();
    const w = game.world; this.fogA = new Float32Array(w.W * w.H).fill(255);
    const mk = (a, b) => { const c = document.createElement('canvas'); c.width = a; c.height = b; return c; };
    this.f0 = mk(w.W + 2, w.H + 2); this.f1 = mk((w.W + 2) * 4, (w.H + 2) * 4); this.fogT = 0; this.fogIm = this.f0.getContext('2d').createImageData(w.W + 2, w.H + 2);
    // velký tileovatelný šum pro stíny oblaků a zvířený písek
    this.cloud = mk(512, 512); { const g = this.cloud.getContext('2d'), im = g.createImageData(512, 512), n = new Noise(61), per = (x, y) => { let s = 0, a = 0.5; for (let f = 4; f <= 32; f *= 2) { const gx = (x / 512) * f, gy = (y / 512) * f; const X = gx % f, Y = gy % f; const at = (i, j) => n.t[(((j % f) + f) % f) * 256 + (((i % f) + f) % f) + f * 7]; const i = Math.floor(X), j = Math.floor(Y); let u = X - i, v = Y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); s += a * lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v); a *= 0.5; } return s; }; for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const v = smooth(0.46, 0.72, per(x, y)), i = (y * 512 + x) * 4; im.data[i] = 40; im.data[i + 1] = 22; im.data[i + 2] = 34; im.data[i + 3] = v * 74; } g.putImageData(im, 0, 0); }
    this.vig = null; this.sand = []; for (let i = 0; i < 70; i++) this.sand.push({ x: Math.random(), y: Math.random(), s: rnd(0.5, 1.4), l: rnd(10, 34) });
  }
  resize() { this.dpr = Math.min(window.devicePixelRatio || 1, 1.5); this.w = innerWidth; this.h = innerHeight; this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr); this.vig = null; }
  // převody (CSS pixely <-> dílce); herní výřez je vlevo od panelu
  get vw() { return this.w - UI.sideW; }
  sx(x) { return (x - this.g.cam.x) * this.g.cam.z + this.vw / 2 + this.ox; }
  sy(y, z = 0) { return (y - this.g.cam.y - z * KZ) * this.g.cam.z + this.h / 2 + this.oy; }
  wx(px) { return (px - this.vw / 2) / this.g.cam.z + this.g.cam.x; }
  wy(py) { return (py - this.h / 2) / this.g.cam.z + this.g.cam.y; }
  onScreen(x, y, m = 1) { const c = this.g.cam; return Math.abs(x - c.x) < this.vw / 2 / c.z + m && Math.abs(y - c.y) < this.h / 2 / c.z + m + 1; }

  spr(s, x, y, k, alpha = 1) { const g = this.x; if (alpha !== 1) g.globalAlpha = alpha; if (s.w) g.drawImage(s.c, s.x, s.y, s.w, s.h, x - s.ax * k, y - s.ay * k, s.W * k, s.H * k); else g.drawImage(s.c, x - s.ax * k, y - s.ay * k, s.c.width * k, s.c.height * k); if (alpha !== 1) g.globalAlpha = 1; }
  shad(s, x, y, k) { const q = s.s; if (!q) return; if (q.w) this.x.drawImage(q.c, q.x, q.y, q.w, q.h, x - q.ax * k, y - q.ay * k, q.W * k, q.H * k); else this.x.drawImage(s.s, x - s.ax * k, y - s.ay * k, s.s.width * k, s.s.height * k); }

  frame(alpha, dt) {
    const { g: G } = this, g = this.x, w = G.world, c = G.cam, Z = c.z, fx = G.fx, T = G.team, t = w.time, K = Z / Sprites.PX, now = performance.now() / 1000;
    this.ox = fx.shake ? rnd(-1, 1) * fx.shake * 0.7 : 0; this.oy = fx.shake ? rnd(-1, 1) * fx.shake * 0.7 : 0;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = '#0b0807'; g.fillRect(0, 0, this.w, this.h); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium';
    g.save(); g.beginPath(); g.rect(0, 0, this.vw, this.h); g.clip();
    const x0 = this.wx(0), x1 = this.wx(this.vw), y0 = this.wy(0), y1 = this.wy(this.h);
    // --- terén ---
    const ter = G.terrain, C = ter.C; ter.update();
    for (let cy = Math.max(0, Math.floor(y0 / C)); cy <= Math.min(ter.ch - 1, Math.floor(y1 / C)); cy++) for (let cx = Math.max(0, Math.floor(x0 / C)); cx <= Math.min(ter.cw - 1, Math.floor(x1 / C)); cx++) {
      const q = ter.chunks[cy * ter.cw + cx]; if (!q) continue; const a = Math.round(this.sx(cx * C) * this.dpr) / this.dpr, b = Math.round(this.sy(cy * C) * this.dpr) / this.dpr, a2 = Math.round(this.sx((cx + 1) * C) * this.dpr) / this.dpr, b2 = Math.round(this.sy((cy + 1) * C) * this.dpr) / this.dpr; g.drawImage(q.c, a, b, a2 - a, b2 - b);
    }
    // stopy
    for (const k of fx.tracks) { const age = t - k.t; if (age > 22 || !this.onScreen(k.x, k.y)) continue; const cs = Math.cos(k.a), sn = Math.sin(k.a), px = this.sx(k.x), py = this.sy(k.y); g.globalAlpha = 0.26 * (1 - age / 22); g.fillStyle = '#3a2412'; for (const s of [-1, 1]) { g.setTransform(this.dpr * cs, this.dpr * sn, -this.dpr * sn, this.dpr * cs, (px - sn * s * k.w * Z) * this.dpr, (py + cs * s * k.w * Z) * this.dpr); g.fillRect(-0.05 * Z, -0.055 * Z, 0.1 * Z, 0.11 * Z); } }
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.globalAlpha = 1;
    // kořenné výrony a miny
    for (const b of w.blooms) if (!b.dead && this.onScreen(b.x, b.y)) { const s = 1 + Math.sin(now * 2 + b.x) * 0.05, r = 0.62 * Z * s, X = this.sx(b.x), Y = this.sy(b.y); const q = g.createRadialGradient(X - r * 0.25, Y - r * 0.2, r * 0.05, X, Y, r); q.addColorStop(0, `rgba(${G.spiceCol},.95)`); q.addColorStop(0.5, `rgba(${G.spiceCol},.6)`); q.addColorStop(0.8, 'rgba(70,24,10,.35)'); q.addColorStop(1, 'rgba(60,20,8,0)'); g.fillStyle = q; g.beginPath(); g.ellipse(X, Y, r, r * 0.86, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(40,12,6,.55)'; g.beginPath(); g.ellipse(X, Y, r * 0.2, r * 0.13, 0, 0, TAU); g.fill(); }
    for (const m of w.mines) if (w.teamOf(m.owner) === T && this.onScreen(m.x, m.y)) { const X = this.sx(m.x), Y = this.sy(m.y); const mp = w.players[m.owner], s = mp && Sheets.has(mp.faction + '/mine_body') && Sprites.unit('mine', 'body', mp.faction, mp.color, 0); if (s) { g.globalAlpha = 0.42; this.shad(s, X, Y, K); g.globalAlpha = 1; this.spr(s, X, Y, K); } else { g.fillStyle = '#2a2622'; g.beginPath(); g.ellipse(X, Y, Z * 0.15, Z * 0.12, 0, 0, TAU); g.fill(); } g.fillStyle = (now * 1.5 + m.x) % 1 < 0.5 ? '#ff5a3a' : '#5a2018'; g.beginPath(); g.arc(X, Y - Z * 0.05, Z * 0.035, 0, TAU); g.fill(); }
    // vraky
    for (const k of fx.wreck) { const age = t - k.t; if (age > 16 || !this.onScreen(k.x, k.y)) continue; const s = Sprites.wreck(k.e.type, this.fac(k.e), this.col(k.e), k.ang + 0.2); g.globalAlpha = age > 11 ? 1 - (age - 11) / 5 : 1; this.spr(s, this.sx(k.x), this.sy(k.y), K * 0.98, 1); g.globalAlpha = 1; if (age < 8 && Math.random() < 0.1) fx.smoke(k.x, k.y, 0.2, 0.6, 1, '40,36,36', 0.55); }

    // --- sběr viditelných objektů ---
    const lx = u => lerp(u.px, u.x, alpha), ly = u => lerp(u.py, u.y, alpha), blds = [], gnd = [], air = [], prey = new Set(); // prey: kořist v tlamě kreslí červ
    for (const b of w.blds) { if (b.dead) continue; if (w.canSee(T, b)) b.seen = true; if (b.seen && this.onScreen(b.x, b.y, 4)) blds.push(b); }
    for (const u of w.units) { if (u.dead || u.carried) continue; const X = lx(u), Y = ly(u); if (!this.onScreen(X, Y, u.def.worm ? 5 : 2)) continue; if (u.def.worm) { if (u.ws === 'eat' && u.prey && this.wormSheet('breach')) { const e = w.get(u.prey); if (e) prey.add(e); } if (w.visibleTo(T, u.x, u.y) || w.teamOf(u.owner) === T) gnd.push(u); continue; } if (!w.canSee(T, u)) continue; (u.def.air ? air : gnd).push(u); }
    // výběr pod jednotkami
    for (const u of G.sel) if (!u.dead && !u.carried) { if (u.isB) { this.selBox(u); continue; } this.ellipse(lx(u), ly(u), u.r + 0.2, u.owner === G.me.id ? 'rgba(170,255,150,.95)' : 'rgba(255,120,90,.95)', 1.6); }
    // --- stíny ---
    g.globalAlpha = 0.42; const crags = (ter.crags || []).filter(q => this.onScreen(q.x, q.y, 2)); for (const q of crags) this.shad(q.s, this.sx(q.x), this.sy(q.y), K * q.k);
    for (const b of blds) if (b.build >= 1) { this.shad(Sprites.bld(b.type, this.fac(b), this.col(b)), this.sx(b.tx), this.sy(b.ty), K); const B = BM[b.type]; if (B.top) this.shad(this.top(b), this.sx(b.tx + (B.spin ? B.spin[0] : 0.5)), this.sy(b.ty + (B.spin ? B.spin[1] : 0.5)), K); }
    for (const u of gnd) { if (u.def.worm || prey.has(u) || u.burrowed || u.cloaked) continue; this.unitParts(u, alpha, (s, dx, dy) => this.shad(s, this.sx(lx(u) + dx), this.sy(ly(u) + dy), K)); }
    g.globalAlpha = 0.3; for (const u of air) { const h = 1.25 * u.z; this.unitParts(u, alpha, (s, dx, dy) => this.shad(s, this.sx(lx(u) + dx + h * SHX), this.sy(ly(u) + dy + h * SHY), K)); if (u.task && u.task.ph) { const q = w.get(u.task.h); if (q) this.shad(Sprites.unit(q.type, 'body', this.fac(q), this.col(q), u.ang, 0), this.sx(lx(u) + h * SHX), this.sy(ly(u) + h * SHY), K); } }
    g.globalAlpha = 1;
    // --- budovy a pozemní jednotky podle hloubky ---
    const list = blds.filter(b => !b.def.walk).concat(gnd, crags); list.sort((a, b) => (a.prop ? a.y + 0.15 : a.isB ? a.ty + a.def.h - 0.45 : a.y + (a.ws === 'eat' ? 1.2 : a.def.worm ? -2 : 0)) - (b.prop ? b.y + 0.15 : b.isB ? b.ty + b.def.h - 0.45 : b.y + (b.ws === 'eat' ? 1.2 : b.def.worm ? -2 : 0)));
    for (const b of blds) if (b.def.walk) this.building(b, K, now);
    for (const e of list) prey.has(e) ? 0 : e.prop ? this.spr(e.s, this.sx(e.x), this.sy(e.y), K * e.k) : e.isB ? this.building(e, K, now) : e.def.worm ? this.worm(e, lx(e), ly(e), K, now, alpha) : this.unit(e, lx(e), ly(e), 0, K, alpha, now);
    // --- projektily ---
    for (const p of w.projs) { const X = lerp(p.px, p.x, alpha), Y = lerp(p.py, p.y, alpha); if (!w.visibleTo(T, p.x, p.y) || !this.onScreen(X, Y)) continue; this.proj(p, X, Y, Z, now); }
    this.particles(false);
    // --- letectvo ---
    for (const u of air) { const X = lx(u), Y = ly(u), h = 1.25 * u.z + Math.sin(now * 2.2 + u.id) * 0.05; if (u.task && u.task.ph) { const q = w.get(u.task.h); if (q) this.spr(Sprites.unit(q.type, 'body', this.fac(q), this.col(q), u.ang, 0), this.sx(X), this.sy(Y, h - 0.42), K); } this.unit(u, X, Y, h, K, alpha, now); }
    for (const f of w.flybys) { const X = lerp(f.px, f.x, alpha), Y = lerp(f.py, f.y, alpha), s = Sprites.unit(f.type, 'body', w.players[f.owner].faction, w.players[f.owner].color, f.ang, 0); g.globalAlpha = 0.3; this.shad(s, this.sx(X + 1.7 * SHX), this.sy(Y + 1.7 * SHY), K * 1.1); g.globalAlpha = 1; this.spr(s, this.sx(X), this.sy(Y, 1.7), K * 1.1); }
    this.nukeFx(Z, t);
    this.beamsFx(Z, alpha, now);
    this.particles(true);
    for (const z of w.zones) if (z.kind === 'storm' && this.onScreen(z.x, z.y, z.r)) this.storm(z, now, t, Z);
    // stíny oblaků
    { const S = 26 * Z, ofx = ((-c.x * Z + now * 9) % S + S) % S - S, ofy = ((-c.y * Z + now * 3.5) % S + S) % S - S; g.globalAlpha = 0.85; for (let y = ofy; y < this.h; y += S) for (let x = ofx; x < this.vw; x += S) g.drawImage(this.cloud, x, y, S, S); g.globalAlpha = 1; }
    this.fog(dt);
    g.fillStyle = ter.T.tint; g.fillRect(0, 0, this.vw, this.h);
    // vítr s pískem
    g.strokeStyle = `rgba(${ter.T.haze},.2)`; g.lineWidth = 1; g.beginPath(); for (const s of this.sand) { const X = ((s.x * this.vw + now * 230 * s.s - c.x * Z) % (this.vw + 80) + this.vw + 80) % (this.vw + 80) - 40, Y = ((s.y * this.h + now * 46 * s.s + Math.sin(now * 2 + s.x * 40) * 8 - c.y * Z) % this.h + this.h) % this.h; g.moveTo(X, Y); g.lineTo(X + s.l, Y + s.l * 0.19); } g.stroke();
    // --- ovládací prvky v mapě ---
    this.overlay(blds, gnd, air, alpha, Z, now, lx, ly);
    if (!this.vig) { const q = g.createRadialGradient(this.vw / 2, this.h / 2, Math.min(this.vw, this.h) * 0.5, this.vw / 2, this.h / 2, Math.hypot(this.vw, this.h) * 0.6); q.addColorStop(0, 'rgba(20,8,4,0)'); q.addColorStop(1, 'rgba(20,8,4,.42)'); this.vig = q; } g.fillStyle = this.vig; g.fillRect(0, 0, this.vw, this.h);
    if (fx.flash > 0) { g.fillStyle = `rgba(255,244,224,${Math.min(0.95, fx.flash)})`; g.fillRect(0, 0, this.vw, this.h); }
    g.restore();
  }
  fac(e) { return e.origOwner !== undefined ? this.g.world.players[e.origOwner].faction : e.owner < 0 ? 'zahir' : e.def.fac || this.g.world.players[e.owner].faction; }
  col(e) { return e.owner < 0 ? '#886644' : this.g.world.players[e.owner].color; }
  ellipse(x, y, r, col, lw = 1.5, dash) { const g = this.x, Z = this.g.cam.z; g.strokeStyle = col; g.lineWidth = lw; if (dash) g.setLineDash(dash); g.beginPath(); g.ellipse(this.sx(x), this.sy(y), r * Z, r * Z * 0.86, 0, 0, TAU); g.stroke(); if (dash) g.setLineDash([]); }
  selBox(b) { const g = this.x, Z = this.g.cam.z, x = this.sx(b.tx), y = this.sy(b.ty), W = b.def.w * Z, H = b.def.h * Z, L = Math.min(W, H) * 0.26; g.strokeStyle = b.owner === this.g.me.id ? 'rgba(190,255,170,.95)' : 'rgba(255,120,90,.95)'; g.lineWidth = 2; g.beginPath(); for (const [a, c, dx, dy] of [[x, y, 1, 1], [x + W, y, -1, 1], [x, y + H, 1, -1], [x + W, y + H, -1, -1]]) { g.moveTo(a + dx * L, c); g.lineTo(a, c); g.lineTo(a, c + dy * L); } g.stroke(); }
  top(b) { const f = this.fac(b), c = this.col(b); return Sprites.bldTop(b.type, f, c, BM[b.type].spin ? (this.g.world.players[b.owner].lowPower ? 0.6 : this.g.world.time * (b.type === 'radar' ? 0.9 : 0.25) + b.id) : b.tAng); }

  building(b, K, now) {
    const g = this.x, f = this.fac(b), c = this.col(b), s = Sprites.bld(b.type, f, c), X = this.sx(b.tx), Y = this.sy(b.ty), B = BM[b.type], Z = this.g.cam.z;
    if (b.build < 1) { // stavba vyrůstá ze země
      const full = (s.H || s.c.height) * K, base = Y + b.def.h * Z, topY = Y - s.ay * K, vis = (base - topY) * b.build; g.save(); g.beginPath(); g.rect(X - Z, base - vis, b.def.w * Z + 3 * Z, vis + full); g.clip(); this.spr(s, X, Y, K); g.restore();
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.7 * (1 - b.build); g.drawImage(FxTex.glow('255,210,130'), X - Z * 0.3, base - vis - Z * 0.35, (b.def.w + 0.6) * Z, Z * 0.7); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; return;
    }
    this.spr(s, X, Y, K);
    if (B.top) { let ox = B.spin ? B.spin[0] : 0.5, oy = B.spin ? B.spin[1] : 0.5; if (b.recoil && this.g.world.time - b.recoil < 0.18) { const r = 0.07 * (1 - (this.g.world.time - b.recoil) / 0.18); ox -= Math.cos(b.tAng) * r; oy -= Math.sin(b.tAng) * r; } this.spr(this.top(b), this.sx(b.tx + ox), this.sy(b.ty + oy), K); }
    const hit = this.g.world.time - b.hitT; if (hit < 0.09) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.22; this.spr(s, X, Y, K, 0.22); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
    if (b.doorT > this.g.world.time - 1.2) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.6 * (1 - (this.g.world.time - b.doorT) / 1.2); const r = Z * 1.2; g.drawImage(FxTex.glow('255,190,100'), X + (b.def.w * Z) / 2 - r, Y + b.def.h * Z - r * 1.3, r * 2, r * 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  }
  // zavolá fn(sprite, dx, dy) pro každou část jednotky
  unitParts(u, alpha, fn) {
    const f = this.fac(u), c = this.col(u), m = MEN[u.type], a = u.pAng + angDiff(u.pAng, u.ang) * alpha;
    if (m) { const tot = u.def.men, n = Math.max(1, Math.ceil((u.hp / u.maxHp) * tot)), P = tot === 1 ? [[0, 0]] : tot === 2 ? [[0.02, -0.15], [-0.02, 0.15]] : [[0.15, 0], [-0.1, -0.16], [-0.1, 0.16]], cs = Math.cos(a), sn = Math.sin(a); const L = []; for (let i = 0; i < n; i++) L.push([P[i][0] * cs - P[i][1] * sn, P[i][0] * sn + P[i][1] * cs, i]); L.sort((p, q) => p[1] - q[1]); for (const q of L) { const fr = u.moving ? 1 + (((u.walk * 16 + q[2] * 2.7) | 0) % 8) : 0; fn(Sprites.unit(u.type, 'body', f, c, a, fr), q[0], q[1]); } return; }
    const D = UM[u.type]; let fr = 0; if (D.frames) fr = u.def.air ? ((u.walk * (u.type === 'orni' ? 18 : 9)) | 0) % 4 : u.type === 'drummer' ? (this.g.world.time % 1.5 < 0.3 ? 1 : 0) : (u.type === 'harv' && u.digT > this.g.world.time - 0.2 ? (this.g.world.time * 12) | 0 : (u.walk * 9) | 0) % D.frames;
    fn(Sprites.unit(u.type, 'body', f, c, a, fr), 0, 0);
    if (D.turret) { const ta = u.pT + angDiff(u.pT, u.tAng) * alpha, mo = Sprites.mount(u.type, a); let r = 0; const rc = this.g.world.time - (u.recoil || -9); if (rc < 0.22) r = 0.1 * (1 - rc / 0.22); fn(Sprites.unit(u.type, 'turret', f, c, ta, 0), mo.x - Math.cos(ta) * r, mo.y - Math.sin(ta) * r); }
  }
  unit(u, X, Y, h, K, alpha, now) {
    const g = this.x, t = this.g.world.time, own = this.g.world.teamOf(u.owner) === this.g.team; let a = 1; const bob = u.def.hover ? Math.sin(now * 3 + u.id) * 0.025 : 0;
    if (u.burrowed) { const Z = this.g.cam.z; g.globalAlpha = 0.75; const r = Z * 0.5; g.drawImage(FxTex.puff(this.g.dustCol, 1), this.sx(X) - r, this.sy(Y) - r * 0.8, r * 2, r * 1.7); g.globalAlpha = 1; g.save(); g.beginPath(); g.rect(this.sx(X) - Z, this.sy(Y) - Z * 1.4, Z * 2, Z * 1.15); g.clip(); this.unitParts(u, alpha, (s, dx, dy) => this.spr(s, this.sx(X + dx), this.sy(Y + dy, -0.3), K, 0.55)); g.restore(); return; }
    if (u.cloaked) a = own ? 0.42 + Math.sin(now * 4 + u.id) * 0.07 : 0.5;
    if (u.sieged || u.dug) { const Z = this.g.cam.z, r = Z * (u.dug ? 0.46 : 0.62); g.globalAlpha = 0.6; g.strokeStyle = '#4a3220'; g.lineWidth = Z * 0.09; g.beginPath(); g.ellipse(this.sx(X), this.sy(Y) + 2, r, r * 0.8, 0, 0, TAU); g.stroke(); g.globalAlpha = 0.5; g.strokeStyle = '#d8b07a'; g.lineWidth = Z * 0.035; g.beginPath(); g.ellipse(this.sx(X) - 1, this.sy(Y), r * 1.06, r * 0.85, 0, 2.4, 5); g.stroke(); g.globalAlpha = 1; }
    this.unitParts(u, alpha, (s, dx, dy) => this.spr(s, this.sx(X + dx), this.sy(Y + dy, h + bob), K, a));
    const hit = t - u.hitT; if (hit < 0.07 && a === 1) { g.globalCompositeOperation = 'lighter'; this.unitParts(u, alpha, (s, dx, dy) => this.spr(s, this.sx(X + dx), this.sy(Y + dy, h + bob), K, 0.4)); g.globalCompositeOperation = 'source-over'; }
    if (u.convT > t) this.ellipse(X, Y, u.r + 0.28 + Math.sin(now * 5) * 0.03, 'rgba(205,120,255,.85)', 1.6, [4, 4]);
    const Z = this.g.cam.z;
    if (u.aegisT > t || u.bubbleT > t) { const r = Z * (u.r + 0.32), x = this.sx(X), y = this.sy(Y, h + 0.15); const q = g.createRadialGradient(x, y, r * 0.55, x, y, r); q.addColorStop(0, 'rgba(110,180,255,0)'); q.addColorStop(0.82, 'rgba(120,190,255,.22)'); q.addColorStop(1, 'rgba(170,220,255,.75)'); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    if (u.fuseT) { g.fillStyle = '#ffb060'; g.font = `700 ${Z * 0.42}px Bahnschrift, sans-serif`; g.textAlign = 'center'; g.fillText(Math.ceil(u.fuseT - t), this.sx(X), this.sy(Y, h + 0.95)); }
  }
  wormSheet(n) { const k = 'worm/' + n; if (!Sheets.has(k)) return null; const s = Sheets.get(k, this.g.sandTint); return s.st === 1 ? s : null; }
  // Červ: výpad je animace z Blenderu (blender/worm.py), plavání a vlna pod pískem mají 24 směrů
  worm(u, X, Y, K, now, alpha) {
    const w = this.g.world, t = w.time, Z = this.g.cam.z, g = this.x; if (u.ws === 'sleep') return; const x = this.sx(X), y = this.sy(Y), dt = clamp(now - (u.rT || now), 0, 0.1); u.rT = now;
    const put = (s, a) => { if (a < 0.02) return; g.globalAlpha = 0.42 * a; this.shad(s, x, y, K); g.globalAlpha = a; this.spr(s, x, y, K); g.globalAlpha = 1; };
    const swim = this.wormSheet('swim'), wake = this.wormSheet('wake'), D = u.trailD || (u.trailD = { d: 0, x: X, y: Y }); D.d += Math.min(0.5, hypot(X - D.x, Y - D.y)); D.x = X; D.y = Y;
    const glide = (s, a) => { if (s) put(Sheets.cell(s, Sprites.dir(u.ang, s.m.d), ((((D.d / s.m.wl) % 1) * s.m.f) | 0) % s.m.f), a); };
    if (u.ws === 'eat') {
      const B = this.wormSheet('breach'), k = WORM_EAT - (u.wt - t) + (alpha - 1) / 30; if (!B) { this.spr(Sprites.worm('maw', clamp(Math.round(Math.sin((k / WORM_EAT) * Math.PI) * 5), 0, 5)), x, y, K * 1.9 * Math.sin((clamp(k, 0.1, WORM_EAT - 0.1) / WORM_EAT) * Math.PI)); return; } if (k < 0.2) glide(swim, (u.up || 0) * (1 - k / 0.2)); u.up = 0;
      const f = clamp((k * 22) | 0, 0, B.m.f - 1); put(Sheets.cell(B, u.side || 0, f), 1);
      const e = u.prey && w.get(u.prey), m = B.m.mouth[f]; if (!e) return; const lift = 0.45 * smooth(0, 0.13, k); if (!m || k < 0.16) { this.unit(e, lerp(e.px, e.x, alpha), lerp(e.py, e.y, alpha), lift, K, alpha, now); return; } // kořist padá do jícnu, přední čelist ji zakrývá
      const dx = u.side ? -1 : 1, cx = x + m[0] * dx * Z, cy = y + m[1] * Z, r = m[2] * Z, q = smooth(0.2, 0.74, k), h = smooth(0.16, 0.34, k), ex = lerp(e.px, e.x, alpha), ey = lerp(e.py, e.y, alpha), z = 1 - 0.5 * q, tx = lerp(this.sx(ex), cx, h), ty = lerp(this.sy(ey, lift), cy + r * 0.12, h);
      g.save(); g.beginPath(); g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, Math.PI); g.lineTo(cx - r, cy - Z * 2.5 * (1 - q)); g.lineTo(cx + r, cy - Z * 2.5 * (1 - q)); g.clip(); g.filter = `brightness(${1 - 0.6 * q})`; g.translate(tx, ty); g.rotate(q * 0.5 * dx); g.scale(z, z); g.translate(-this.sx(ex), -this.sy(ey)); this.unit(e, ex, ey, 0, K, alpha, now); g.restore(); return;
    }
    const up = u.ws !== 'dive' && (!u.under || u.ws === 'hunt') ? 1 : 0; u.up = u.up === undefined ? up : u.up + clamp(up - u.up, -dt * 2.2, dt * 2.2);
    const T = u.trail = u.trail || []; if (T.length && hypot(T[0][0] - X, T[0][1] - Y) > 1.5) T.length = 0; if (!T.length || hypot(T[0][0] - X, T[0][1] - Y) > 0.12) { T.unshift([X, Y]); if (T.length > 60) T.pop(); }
    for (let i = T.length - 1; i > 24; i -= 3) { const r = Z * (0.7 - i * 0.004); g.globalAlpha = 0.2 * (1 - i / 62); g.drawImage(FxTex.puff(this.g.dustCol, i % 8), this.sx(T[i][0]) - r, this.sy(T[i][1]) - r, r * 2, r * 1.8); } g.globalAlpha = 1;
    glide(wake, u.ws === 'dive' ? clamp((u.wt - t) * 1.2, 0, 1) : 1 - u.up * u.up); glide(swim, u.up); if (!swim && up) for (let i = 4; i >= 0; i--) { const q = T[Math.min(T.length - 1, i * 4)]; this.spr(Sprites.worm('seg', i, u.ang), this.sx(q[0]), this.sy(q[1]), K); } // náhradní kresba bez obrázků
    if (u.tame !== undefined && w.teamOf(u.owner) === this.g.team) this.ellipse(X, Y, 0.95, 'rgba(255,214,110,.8)', 1.5, [6, 5]);
  }
  proj(p, X, Y, Z, now) {
    const g = this.x, x = this.sx(X), y = this.sy(Y, p.z), sh = (r, a = 0.3) => { g.globalAlpha = a; g.fillStyle = '#1a0e08'; g.beginPath(); g.ellipse(this.sx(X + p.z * SHX), this.sy(Y + p.z * SHY), r * 1.3, r * 0.8, 0, 0, TAU); g.fill(); g.globalAlpha = 1; };
    if (p.kind === 'sonic') { const k = Math.min(1, (this.g.world.time - p.born) * 5); g.save(); g.translate(x, y); g.rotate(p.a); for (let i = 0; i < 6; i++) { const q = Z * (0.62 - i * 0.05) * k; g.strokeStyle = `rgba(${i % 2 ? '70,140,235' : '205,236,255'},${0.85 - i * 0.12})`; g.lineWidth = Z * 0.075; g.beginPath(); g.ellipse(-i * Z * 0.2, 0, q * 0.36, q, 0, -1.35, 1.35); g.stroke(); } g.restore(); return; }
    if (p.kind === 'rocket' || p.kind === 'gas') { sh(Z * 0.06); g.save(); g.translate(x, y); g.rotate(p.a); g.fillStyle = p.kind === 'gas' ? '#c79bf0' : '#e6e0d6'; g.fillRect(-Z * 0.13, -Z * 0.032, Z * 0.24, Z * 0.064); g.fillStyle = p.kind === 'gas' ? '#8a3fd0' : '#c8402c'; g.beginPath(); g.moveTo(Z * 0.18, 0); g.lineTo(Z * 0.1, -Z * 0.035); g.lineTo(Z * 0.1, Z * 0.035); g.fill(); g.globalCompositeOperation = 'lighter'; const r = Z * rnd(0.24, 0.34); g.drawImage(FxTex.glow('255,170,70'), -Z * 0.16 - r / 2, -r / 2, r, r); g.restore(); return; }
    if (p.kind === 'plasma') { const c = this.g.world.players[p.owner].faction === 'zahir' ? '255,214,110' : '255,120,40', r = Z * 0.42; g.globalCompositeOperation = 'lighter'; g.drawImage(FxTex.glow(c), x - r, y - r, r * 2, r * 2); g.drawImage(FxTex.glow('255,250,230'), x - r * 0.4, y - r * 0.4, r * 0.8, r * 0.8); g.globalCompositeOperation = 'source-over'; return; }
    sh(Z * 0.06); const r = Z * (p.kind === 'siege' ? 0.075 : 0.05); g.fillStyle = p.emp ? '#a8dcff' : '#2c2624'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.globalCompositeOperation = 'lighter'; const q = Z * 0.2; g.drawImage(FxTex.glow(p.emp ? '120,200,255' : '255,190,100'), x - q, y - q, q * 2, q * 2); g.globalCompositeOperation = 'source-over';
  }
  particles(top) {
    const g = this.x, Z = this.g.cam.z, w = this.g.world, T = this.g.team; const P = this.g.fx.p;
    for (const p of P) { const add = p.k === 'glow' || p.k === 'spark', hot = add || p.k === 'fire' || p.k === 'boom'; if (hot !== top) continue; if (!this.onScreen(p.x, p.y, 2)) continue; const k = p.t / p.life, X = this.sx(p.x), Y = this.sy(p.y, p.z);
      if (p.k === 'boom' || p.k === 'chunk') { g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
      if (p.k === 'boom') { const c = FxTex.boom(p.fk, k), s = Z * p.s0 * 1.25; if (c) g.drawImage(c.c, c.x, c.y, c.w, c.h, X - s / 2, Y - s / 2, s, s); continue; }
      if (p.k === 'chunk') { g.fillStyle = '#2b2422'; const s = Z * p.s0; g.fillRect(X - s / 2, Y - s / 2, s, s); continue; }
      const s = Z * lerp(p.s0, p.s1, p.k === 'puff' ? Math.sqrt(k) : k); let a = p.a * (p.k === 'puff' ? Math.min(1, k * 8) * (1 - k) * (1 - k * 0.3) : p.k === 'fire' ? (k < 0.6 ? 1 : (1 - k) / 0.4) : 1 - k * k); if (a < 0.01) continue; g.globalAlpha = a; g.globalCompositeOperation = add ? 'lighter' : 'source-over'; if (p.k === 'fire' && p.s1 < p.s0) { g.drawImage(FxTex.flame(p.fk, Math.min(2, (k * 3) | 0)), X - s / 2, Y - s * 1.45, s, s * 1.67); continue; } g.drawImage(p.k === 'fire' ? FxTex.fire(p.fk, Math.min(3, (k * 4) | 0)) : p.tex, X - s / 2, Y - s / 2, s, s); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    if (top) { g.globalCompositeOperation = 'lighter'; for (const l of this.g.fx.lights) { if (!this.onScreen(l.x, l.y, l.r)) continue; const r = l.r * Z; g.globalAlpha = l.a * 0.36 * (1 - l.t / l.life); g.drawImage(l.tex, this.sx(l.x) - r, this.sy(l.y) - r, r * 2, r * 2); } for (const z of w.zones) if (z.kind === 'fire' && w.visibleTo(T, z.x, z.y) && this.onScreen(z.x, z.y, 3)) { const r = z.r * 2.2 * Z; g.globalAlpha = 0.24 + Math.random() * 0.06; g.drawImage(FxTex.glow('255,120,40'), this.sx(z.x) - r, this.sy(z.y) - r, r * 2, r * 2); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  }
  beamsFx(Z, alpha, now) {
    const g = this.x, fx = this.g.fx; g.globalCompositeOperation = 'lighter';
    for (const b of fx.beams) { let { x0, y0, z0, x1, y1, z1 } = b; if (b.u) { if (b.u.dead || b.tg.dead) continue; x0 = b.u.x + Math.cos(b.u.ang) * 0.4; y0 = b.u.y + Math.sin(b.u.ang) * 0.4; z0 = 0.25; x1 = b.tg.x; y1 = b.tg.y; z1 = 0.25; } const k = 1 - b.t / b.life; const a = this.sx(x0), c = this.sy(y0, z0), d = this.sx(x1), e = this.sy(y1, z1); g.lineCap = 'round';
      const path = () => { g.beginPath(); if (b.wave) { const L = hypot(d - a, e - c), nx = -(e - c) / (L || 1), ny = (d - a) / (L || 1); g.moveTo(a, c); for (let i = 1; i <= 14; i++) { const q = i / 14, s = Math.sin(q * 12 - now * 26) * Z * 0.09 * Math.sin(q * Math.PI); g.lineTo(lerp(a, d, q) + nx * s, lerp(c, e, q) + ny * s); } } else if (b.full) { g.moveTo(a, c); g.lineTo(d, e); } else { const q = clamp(b.t / b.life, 0, 1), s = Math.max(0, q - 0.35); g.moveTo(lerp(a, d, s), lerp(c, e, s)); g.lineTo(lerp(a, d, Math.min(1, q + 0.3)), lerp(c, e, Math.min(1, q + 0.3))); } g.stroke(); };
      g.strokeStyle = `rgba(${b.col},${0.35 * k})`; g.lineWidth = b.w * 3; path(); g.globalCompositeOperation = 'source-over'; g.strokeStyle = `rgba(${b.col},${b.full || b.wave ? k : 0.95})`; g.lineWidth = b.w; path(); g.globalCompositeOperation = 'lighter'; }
    for (const r of fx.rings) { const k = r.t / r.life, q = r.r * (0.15 + 0.85 * (1 - (1 - k) * (1 - k))); g.strokeStyle = `rgba(${r.col},${(1 - k) * 0.85})`; g.lineWidth = r.w * (1 - k * 0.5); g.beginPath(); g.ellipse(this.sx(r.x), this.sy(r.y), q * Z, q * Z * 0.88, 0, 0, TAU); g.stroke(); }
    g.globalCompositeOperation = 'source-over';
  }
  nukeFx(Z, t) {
    const n = this.g.fx.nuke; if (!n) return; const g = this.x, k = t - n.t; if (k > 6.1) { this.g.fx.nuke = null; return; }
    const missile = (x, y, z, down) => { const X = this.sx(x), Y = this.sy(y, z), s = Z * 0.9; g.save(); g.translate(X, Y); if (down) g.scale(1, -1); g.fillStyle = '#d9d2c6'; g.fillRect(-s * 0.12, -s * 0.6, s * 0.24, s * 1.1); g.fillStyle = '#c23a24'; g.beginPath(); g.moveTo(-s * 0.12, -s * 0.6); g.lineTo(0, -s); g.lineTo(s * 0.12, -s * 0.6); g.fill(); g.fillStyle = '#5a5048'; g.fillRect(-s * 0.24, s * 0.25, s * 0.48, s * 0.25); g.globalCompositeOperation = 'lighter'; const r = s * rnd(0.9, 1.2); g.drawImage(FxTex.glow('255,170,70'), -r, s * 0.5 - r * 0.6, r * 2, r * 2); g.restore(); };
    if (k < 3 && n.from) { const z = 1 + k * k * 6; missile(n.from.x, n.from.y, z, false); if (Math.random() < 0.8) this.g.fx.smoke(n.from.x, n.from.y, z - 0.8, 1, 1, '205,196,186', 0.6); } if (k > 4.9) missile(n.x, n.y, (6 - k) * 22, true);
    const p = (k * 1.4) % 1; this.ellipse(n.x, n.y, 5.5 * (1 - p * 0.3), `rgba(255,70,40,${0.9 - p * 0.6})`, 3, [12, 8]);
  }
  storm(z, now, t, Z) {
    const g = this.x, x = this.sx(z.x), y = this.sy(z.y, 0.3), a = Math.min(1, (t - z.born) * 1.2, (z.until - t) * 0.9), r = z.r * Z; g.save(); for (let i = 0; i < 5; i++) { g.save(); g.translate(x, y); g.scale(1, 0.82); g.rotate(now * (1.9 - i * 0.28) + i * 1.3); g.globalAlpha = a * (0.66 - i * 0.05); const q = r * (0.55 + i * 0.17); g.drawImage(FxTex.puff(i % 2 ? this.g.dustCol : this.g.stormCol, i % 3), -q, -q, q * 2, q * 2); g.restore(); }
    g.globalAlpha = a * 0.75; g.strokeStyle = `rgba(${this.g.dustLight},.9)`; for (let i = 0; i < 16; i++) { const s = now * 3.4 + i * 0.7, q = r * (0.25 + ((i * 37) % 10) / 13); g.lineWidth = 1.5; g.beginPath(); g.ellipse(x, y, q, q * 0.82, 0, s, s + 1.1); g.stroke(); } g.restore();
  }
  fog(dt) {
    const w = this.g.world, T = this.g.team, g = this.x, W = w.W, H = w.H; if (w.reveal) return;
    this.fogT -= dt; if (this.fogT <= 0) {
      this.fogT = 0.07; const v = w.vis[T], e = w.expl[T], A = this.fogA, D = this.fogIm.data; for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) { const i = clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1), to = !e[i] ? 255 : v[i] ? 0 : 118; if (x >= 0 && y >= 0 && x < W && y < H) A[i] += (to - A[i]) * 0.34; const j = ((y + 1) * (W + 2) + x + 1) * 4; D[j] = 14; D[j + 1] = 8; D[j + 2] = 10; D[j + 3] = A[i]; }
      this.f0.getContext('2d').putImageData(this.fogIm, 0, 0); const h = this.f1.getContext('2d'); h.clearRect(0, 0, this.f1.width, this.f1.height); h.imageSmoothingQuality = 'high'; h.filter = 'blur(2.4px)'; h.drawImage(this.f0, 0, 0, this.f1.width, this.f1.height); h.filter = 'none';
    }
    const Z = this.g.cam.z; g.drawImage(this.f1, this.sx(-1), this.sy(-1), (W + 2) * Z, (H + 2) * Z);
  }
  bar(x, y, w, f, sel) { const g = this.x, h = sel ? 5 : 4; g.fillStyle = 'rgba(12,7,5,.8)'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2); g.fillStyle = f > 0.6 ? '#7be05c' : f > 0.3 ? '#f2c33c' : '#ee4b32'; g.fillRect(x - w / 2, y, w * clamp(f, 0, 1), h); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x - w / 2, y, w * clamp(f, 0, 1), 1.3); }
  overlay(blds, gnd, air, alpha, Z, now, lx, ly) {
    const G = this.g, g = this.x, w = G.world, t = w.time;
    for (const u of gnd.concat(air)) { if (u.def.worm && u.under) continue; const s = G.sel.has(u), show = s || u === G.hover || t - u.hitT < 3 || G.showBars; const X = this.sx(lx(u)), Y = this.sy(ly(u), (u.def.air ? 1.25 * u.z : 0) + (u.arm === 'inf' ? 0.55 : 0.72)); const W = Z * clamp(u.r * 2.1, 0.55, 1);
      if (show && u.owner >= 0 || (u.def.worm && show)) { this.bar(X, Y, W, u.hp / u.maxHp, s); if (s && u.def.harvest) { g.fillStyle = 'rgba(12,7,5,.8)'; g.fillRect(X - W / 2 - 1, Y + 6, W + 2, 4); g.fillStyle = `rgb(${G.spiceCol})`; g.fillRect(X - W / 2, Y + 7, W * (u.cargo / HARV_CAP), 2.4); } }
      if (u.vet) { g.strokeStyle = '#ffd566'; g.lineWidth = 2; for (let i = 0; i < u.vet; i++) { const a = X + W / 2 + 5, b = Y + 5 - i * 4.5; g.beginPath(); g.moveTo(a - 4, b + 2); g.lineTo(a, b - 2); g.lineTo(a + 4, b + 2); g.stroke(); } }
      if (s && u.grp) { g.fillStyle = '#ffe9b8'; g.font = '700 11px Bahnschrift, sans-serif'; g.textAlign = 'left'; g.fillText(u.grp, X - W / 2 - 9, Y + 6); } }
    for (const b of blds) { if (b.build < 1) continue; const s = G.sel.has(b); if (s || b === G.hover || t - b.hitT < 3 || G.showBars) this.bar(this.sx(b.x), this.sy(b.ty, b.def.hz * 0.55) - 8, b.def.w * Z * 0.7, b.hp / b.maxHp, true); if (b.repairing && now % 1 < 0.6) { g.fillStyle = '#ffd566'; g.font = `700 ${Z * 0.5}px "Segoe UI Symbol", sans-serif`; g.textAlign = 'center'; g.fillText('⚒', this.sx(b.x), this.sy(b.y)); }
      if (b.owner === G.me.id && b.def.makes && w.players[b.owner].primary[b.type] === b.id && s) { g.fillStyle = '#ffe9b8'; g.font = '700 11px Bahnschrift, sans-serif'; g.textAlign = 'center'; g.fillText('HLAVNÍ', this.sx(b.x), this.sy(b.ty + b.def.h) + 13); } if (b.bombT > t) { g.fillStyle = '#ff5a3a'; g.font = `700 ${Z * 0.5}px Bahnschrift, sans-serif`; g.textAlign = 'center'; g.fillText(Math.ceil(b.bombT - t), this.sx(b.x), this.sy(b.y, 0.6)); } }
    // cíle vybraných jednotek a shromaždiště
    for (const u of G.sel) { if (u.dead) continue; if (u.isB) { if (u.rally && u.owner === G.me.id) { const a = this.sx(u.x), b = this.sy(u.ty + u.def.h), c = this.sx(u.rally.x), d = this.sy(u.rally.y); g.setLineDash([6, 5]); g.lineDashOffset = -now * 18; g.strokeStyle = 'rgba(190,255,170,.75)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); g.setLineDash([]); g.fillStyle = '#c8ffb8'; g.beginPath(); g.moveTo(c, d); g.lineTo(c, d - 20); g.lineTo(c + 12, d - 15); g.lineTo(c, d - 10); g.fill(); g.fillRect(c - 1, d - 20, 2, 20); } if (u.def.weapon && u.owner === G.me.id) this.ellipse(u.x, u.y, w.rangeOf(u) + 0.4, 'rgba(255,220,150,.3)', 1, [5, 6]); continue; }
      if (u.owner === G.me.id && u.ord && G.showPaths) { let px = lx(u), py = ly(u); g.strokeStyle = u.ord.t === 'amove' || u.ord.t === 'attack' ? 'rgba(255,130,90,.5)' : 'rgba(170,255,150,.45)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(this.sx(px), this.sy(py)); for (const o of [u.ord, ...u.queue]) { let q = o; if (o.id) { q = w.get(o.id); if (!q) continue; } if (q.x === undefined) continue; g.lineTo(this.sx(q.x), this.sy(q.y)); } g.stroke(); } }
    // potvrzení rozkazu
    for (const m of G.marks) { const k = (now - m.t) / 0.5; if (k > 1) continue; g.strokeStyle = m.c; g.globalAlpha = 1 - k; g.lineWidth = 2; const r = Z * (0.55 - k * 0.32), X = this.sx(m.x), Y = this.sy(m.y); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.beginPath(); g.moveTo(X + Math.cos(a) * r * 1.4, Y + Math.sin(a) * r * 1.2); g.lineTo(X + Math.cos(a) * r * 0.6, Y + Math.sin(a) * r * 0.5); g.stroke(); } g.globalAlpha = 1; } G.marks = G.marks.filter(m => now - m.t < 0.5);
    for (const f of G.fx.texts) { const k = f.t / f.life; g.globalAlpha = 1 - k * k; g.fillStyle = 'rgba(10,5,3,.8)'; g.font = '700 15px Bahnschrift, sans-serif'; g.textAlign = 'center'; const X = this.sx(f.x), Y = this.sy(f.y, 0.7 + k * 0.8); g.fillText(f.s, X + 1, Y + 1); g.fillStyle = f.col; g.fillText(f.s, X, Y); g.globalAlpha = 1; }
    // režimy myši
    const M = G.mode, mx = this.wx(G.mouse.x), my = this.wy(G.mouse.y);
    if (M && M.t === 'place') { const d = BUILDINGS[M.id], [tx, ty] = G.placePos(d), ok = w.canPlace(M.id, G.me.id, tx, ty); g.globalAlpha = 0.65; this.spr(Sprites.bld(M.id, G.me.faction, G.me.color), this.sx(tx), this.sy(ty), Z / Sprites.PX); const B = BM[M.id]; if (B.top) this.spr(Sprites.bldTop(M.id, G.me.faction, G.me.color, 1), this.sx(tx + (B.spin ? B.spin[0] : 0.5)), this.sy(ty + (B.spin ? B.spin[1] : 0.5)), Z / Sprites.PX, 0.65); g.globalAlpha = 1;
      for (let y = 0; y < d.h + (d.exit ? 1 : 0); y++) for (let x = 0; x < d.w; x++) { const o = w.tileOk(G.me.id, tx + x, ty + y, y >= d.h); g.fillStyle = y >= d.h ? (o ? 'rgba(255,220,120,.16)' : 'rgba(255,60,40,.3)') : o && ok ? 'rgba(120,255,120,.3)' : o ? 'rgba(255,190,60,.34)' : 'rgba(255,60,40,.42)'; g.fillRect(this.sx(tx + x) + 1, this.sy(ty + y) + 1, Z - 2, Z - 2); }
      if (d.weapon) this.ellipse(tx + 0.5, ty + 0.5, WEAPONS[d.weapon].range + 0.4, 'rgba(255,220,150,.6)', 1.4, [6, 6]); }
    if (M && M.t === 'ability') { const A = ABILITIES[M.ab]; for (const u of G.sel) if (!u.dead && u.isU && u.def.ab === M.ab && A.range) this.ellipse(u.x, u.y, A.range, 'rgba(255,214,130,.35)', 1.2, [7, 6]); if (A.radius) { this.ellipse(mx, my, A.radius, 'rgba(255,200,90,.95)', 2); g.fillStyle = 'rgba(255,190,80,.13)'; g.fill(); } }
    if (M && M.t === 'super') { const r = { nuke: 5.5, airstrike: 3.6, chaos: 4.6, wormwrath: 5.2 }[G.me.fac.superw]; this.ellipse(mx, my, r, 'rgba(255,90,60,.95)', 2.4, [10, 6]); g.fillStyle = 'rgba(255,70,40,.14)'; g.fill(); }
    if (G.drag && G.drag.on) { const d = G.drag; g.fillStyle = 'rgba(190,255,170,.1)'; g.strokeStyle = 'rgba(200,255,180,.9)'; g.lineWidth = 1.2; const a = Math.min(d.x, G.mouse.x), b = Math.min(d.y, G.mouse.y), W = Math.abs(d.x - G.mouse.x), H = Math.abs(d.y - G.mouse.y); g.fillRect(a, b, W, H); g.strokeRect(a + 0.5, b + 0.5, W, H); }
  }
}
