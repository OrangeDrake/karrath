'use strict';
// ---------------------------------------------------------------------------
// Efekty: částice, paprsky, výbuchy, stopy a převod herních událostí na obraz a zvuk
// ---------------------------------------------------------------------------
const FxTex = (() => {
  const c = {}; const mk = (w, h, f) => { const v = document.createElement('canvas'); v.width = w; v.height = h; f(v.getContext('2d')); return v; };
  return {
    glow(col) { return c['g' + col] || (c['g' + col] = mk(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, `rgba(${col},1)`); r.addColorStop(0.25, `rgba(${col},.55)`); r.addColorStop(0.6, `rgba(${col},.14)`); r.addColorStop(1, `rgba(${col},0)`); g.fillStyle = r; g.fillRect(0, 0, 64, 64); })); },
    // objemový výbuch z Blenderu: tvar 0..3, postup 0..1
    boom(k, t) { const s = Sheets.has('land/boom') && Sheets.get('land/boom', ''); return s && s.st === 1 ? Sheets.cell(s, 0, (k & 3) * 16 + Math.min(15, (t * 16) | 0)) : null; },
    // výřez z archu do čtverce, volitelně obarvený
    cut(key, i, q, size, col) { if (!Sheets.has(key)) return null; const s = Sheets.get(key, ''); if (s.st !== 1) return null; const r = Sheets.cell(s, 0, i), m = (r.w * (1 - q)) / 2; return mk(size, size, g => { const d = () => g.drawImage(r.c, r.x + m, r.y + m, r.w * q, r.h * q, 0, 0, size, size); d(); if (col) { g.globalCompositeOperation = 'multiply'; const q = col.split(',').map(Number), f = Math.min(1.3, 255 / Math.max(...q)); g.fillStyle = `rgb(${q.map(v => (v * f) | 0)})`; /* zesvětlit bez posunu odstínu */ g.fillRect(0, 0, size, size); g.globalCompositeOperation = 'destination-in'; d(); } }); },
    puff(col, k = 0) { const id = 'p' + col + k; const b = c[id] || this.cut('land/smoke', k % 8, 0.82, 96, col); if (b) return (c[id] = b); return c[id + 'x'] || (c[id + 'x'] = mk(64, 64, g => { const im = g.createImageData(64, 64), n = new Noise(k * 31 + 5), q = col.split(',').map(Number); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const dx = (x - 32) / 32, dy = (y - 32) / 32, d = Math.hypot(dx, dy), v = n.fbm(x * 0.09, y * 0.09, 3), a = clamp((1 - d) * 1.7 - (1 - v) * 1.05 + 0.12, 0, 1), l = 0.82 + (v - 0.5) * 0.7 - (dx * 0.62 + dy * 0.35) * 0.2, i = (y * 64 + x) * 4; im.data[i] = q[0] * l; im.data[i + 1] = q[1] * l; im.data[i + 2] = q[2] * l; im.data[i + 3] = a * 255; } g.putImageData(im, 0, 0); })); },
    // plamen: protáhlá kapka se zvlněným okrajem
    flame(k, h = 0) { const id = 'l' + k + '_' + h; return c[id] || (c[id] = mk(48, 80, g => { const im = g.createImageData(48, 80), n = new Noise(k * 23 + 11), RAMP = [[150, 32, 10], [226, 84, 16], [250, 142, 32], [255, 206, 92]]; for (let y = 0; y < 80; y++) for (let x = 0; x < 48; x++) { const u = 1 - y / 80, sway = (n.at(u * 3.2 + k, 3) - 0.5) * 26 * u, w = 19 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.55)), 0.9) * (1.05 - u * 0.5), e = 1 - Math.abs(x - 24 - sway) / Math.max(1, w), q = clamp(e + (n.fbm(x * 0.16, y * 0.09, 2) - 0.5) * 0.7, 0, 1), t = clamp(q * 1.25 * (1.15 - u * 0.6) - h * 0.2, 0, 0.999) * 3, j = t | 0, f = t - j, i = (y * 48 + x) * 4; for (let m = 0; m < 3; m++) im.data[i + m] = lerp(RAMP[j][m], RAMP[j + 1][m], f); im.data[i + 3] = 255 * smooth(0.02, 0.5, q) * smooth(0, 0.08, u) * 0.92; } g.putImageData(im, 0, 0); })); },
    // k = tvar, h = fáze chladnutí 0..3 (bílý žár -> oranžová -> rudá -> saze)
    fire(k, h = 0) { const id = 'f' + k + '_' + h; const b = c[id] || this.cut('land/boom', (k & 3) * 16 + h, 0.5 + h * 0.09, 72); if (b) return (c[id] = b); return c[id + 'x'] || (c[id + 'x'] = mk(64, 64, g => { const im = g.createImageData(64, 64), n = new Noise(k * 17 + 3), RAMP = [[60, 20, 14], [168, 40, 14], [240, 104, 22], [255, 184, 62], [255, 246, 206]]; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const d = Math.hypot(x - 32, y - 32) / 32, v = n.fbm(x * 0.12, y * 0.12, 3), q = clamp((1 - d) * 1.55 - (1 - v) * 0.95 + 0.1, 0, 1), t = clamp(q * (2.1 - h * 0.42) - h * 0.1, 0, 0.999) * 4, j = t | 0, f = t - j, A = RAMP[j], B = RAMP[j + 1], i = (y * 64 + x) * 4; for (let m = 0; m < 3; m++) im.data[i + m] = lerp(A[m], B[m], f); im.data[i + 3] = 255 * clamp(q * 3.2, 0, 1) * (h === 3 ? 0.75 : 1); } g.putImageData(im, 0, 0); })); },
  };
})();

class FX {
  constructor(game) { this.g = game; this.p = []; this.beams = []; this.rings = []; this.lights = []; this.tracks = []; this.texts = []; this.shake = 0; this.flash = 0; this.wreck = []; }
  // k: 'puff' | 'glow' | 'fire' | 'chunk' | 'spark'
  add(k, x, y, z, vx, vy, vz, life, s0, s1, tex, a = 1, grav = 0) { if (this.p.length > 1500) return; this.p.push({ k, fk: (Math.random() * 4) | 0, x, y, z, vx, vy, vz, t: 0, life, s0, s1, tex, a, grav, rot: rnd(TAU), vr: rnd(-1, 1) }); }
  smoke(x, y, z, s = 0.5, n = 1, col = '70,62,58', a = 0.55) { for (let i = 0; i < n; i++) this.add('puff', x + rnd(-0.1, 0.1) * s, y + rnd(-0.1, 0.1) * s, z, 0.12 + rnd(-0.1, 0.1), rnd(-0.1, 0.1), rnd(0.25, 0.6), rnd(0.9, 1.8), s * 0.5, s * 1.5, FxTex.puff(col, (Math.random() * 8) | 0), a); }
  dust(x, y, n = 3, s = 0.4, v = 0.5) { const c = this.g.dustCol; for (let i = 0; i < n; i++) { const a = rnd(TAU); this.add('puff', x, y, 0.05, Math.cos(a) * v * rnd(0.3, 1), Math.sin(a) * v * rnd(0.3, 1), rnd(0.05, 0.35), rnd(0.5, 1.2), s * 0.4, s * 1.5, FxTex.puff(c, (Math.random() * 8) | 0), 0.42); } }
  sparks(x, y, z, n, col = '255,200,110', v = 2.4) { for (let i = 0; i < n; i++) { const a = rnd(TAU), q = v * rnd(0.3, 1); this.add('spark', x, y, z, Math.cos(a) * q, Math.sin(a) * q, rnd(0.5, 2.4), rnd(0.2, 0.55), 0.05, 0.02, FxTex.glow(col), 1, 5); } }
  light(x, y, r, col, life, a = 0.6) { this.lights.push({ x, y, r, tex: FxTex.glow(col), t: 0, life, a }); }
  boom(x, y, z, s) {
    const vol = FxTex.boom(0, 0); if (vol) { this.add('boom', x, y, z + s * 0.12, 0.05, 0, 0.35 * s, 0.95 + s * 0.25, s * 2.3, 0, null, 1); for (let i = 0; i < s * 2.2; i++) { const a = rnd(TAU), v = s * rnd(0.25, 0.7); this.add('boom', x + Math.cos(a) * s * 0.35, y + Math.sin(a) * s * 0.3, z, Math.cos(a) * v, Math.sin(a) * v, rnd(0.1, 0.5) * s, rnd(0.6, 1.1), s * rnd(0.8, 1.5), 0, null, 1); } }
    else for (let i = 0; i < 4 + s * 5; i++) { const a = rnd(TAU), v = s * rnd(0.1, 0.75); this.add('fire', x + Math.cos(a) * s * 0.12, y + Math.sin(a) * s * 0.12, z, Math.cos(a) * v, Math.sin(a) * v, rnd(0.1, 0.8) * s, rnd(0.3, 0.65), s * 0.35, s * rnd(0.7, 1.15), FxTex.fire((Math.random() * 4) | 0), 1); }
    for (let i = 0; i < (vol ? 1 + s * 2 : 3 + s * 4); i++) { const a = rnd(TAU), v = s * rnd(0.1, 0.5); this.add('puff', x, y, z, Math.cos(a) * v + 0.15, Math.sin(a) * v, rnd(0.3, 0.9) * Math.min(1.4, s), rnd(1, 2.3), s * 0.45, s * 1.35, FxTex.puff('54,47,45', (Math.random() * 8) | 0), 0.62); }
    this.sparks(x, y, z, 6 + s * 7, '255,190,90', 2 + s * 1.4); this.light(x, y, s * 3.2, '255,170,80', 0.35, 0.75);
    for (let i = 0; i < s * 4; i++) { const a = rnd(TAU), v = rnd(0.6, 2) * s; this.add('chunk', x, y, z, Math.cos(a) * v, Math.sin(a) * v, rnd(1.5, 3.4), rnd(0.6, 1.1), 0.07, 0.05, null, 1, 6); }
  }
  ring(x, y, r, col, life = 0.5, w = 3) { this.rings.push({ x, y, r, col, t: 0, life, w }); }
  text(x, y, s, col) { this.texts.push({ x, y, s, col, t: 0, life: 1.3 }); }

  update(dt) {
    let j = 0; for (const p of this.p) { p.t += dt; if (p.t >= p.life) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.grav) { p.vz -= p.grav * dt; if (p.z < 0) { p.z = 0; p.vz *= -0.3; p.vx *= 0.5; p.vy *= 0.5; } } else { const d = 1 - 1.6 * dt; p.vx *= d; p.vy *= d; p.vz *= d; } p.rot += p.vr * dt; this.p[j++] = p; } this.p.length = j;
    for (const k of ['beams', 'rings', 'lights', 'texts']) { const a = this[k]; let n = 0; for (const o of a) { o.t += dt; if (o.t < o.life) a[n++] = o; } a.length = n; }
    this.shake = Math.max(0, this.shake - dt * (10 + this.shake * 2)); this.flash = Math.max(0, this.flash - dt * 0.9);
    this.ambient(dt);
  }
  // průběžné efekty podle stavu světa
  // prach kolem výpadu červa: vyražení, dopad hlavy, zmizení ocasu
  wormFx(u, k, dt) {
    const L = WORM_LAND[u.side || 0], c = this.g.dustCol, ring = (x, y, n, r, v, a) => { for (let i = 0; i < n; i++) { const q = rnd(TAU); this.add('puff', x + Math.cos(q) * r, y + Math.sin(q) * r * 0.9, 0.05, Math.cos(q) * v * rnd(0.5, 1), Math.sin(q) * v * rnd(0.4, 0.8), rnd(0.1, 0.7), rnd(0.7, 1.5), 0.4, rnd(1.1, 1.8), FxTex.puff(c, (Math.random() * 8) | 0), a); } };
    const at = q => (u.fxK || 0) < q && k >= q; if (k < (u.fxK || 0)) u.fxK = 0;
    if (at(0.14)) { ring(u.x, u.y, 14, 1.1, 2.2, 0.4); this.kick(u.x, u.y, 8); } if (at(0.8)) this.kick(u.x, u.y, 6);
    if (at(1.52)) { ring(u.x + L[0], u.y + L[1], 18, 1.0, 2.4, 0.45); this.kick(u.x + L[0], u.y + L[1], 11); this.snd('dig', u.x, u.y, 1.2); }
    if (k > 0.1 && k < 1.5 && Math.random() < dt * 14) ring(u.x, u.y, 1, 1.2, 0.8, 0.3); if (k > 1.5 && k < 2.6 && Math.random() < dt * 16) ring(u.x + L[0], u.y + L[1], 1, 1.2, 0.9, 0.3); u.fxK = k;
  }
  ambient(dt) {
    const g = this.g, w = g.world, t = w.time, R = g.rend; if (g.paused || !g.running) return;
    const vis = (x, y) => R.onScreen(x, y, 2) && w.visibleTo(g.team, x, y);
    for (const u of w.units) {
      if (u.dead || u.carried || !vis(u.x, u.y)) continue;
      if (u.def.worm) { if (u.ws === 'sleep') continue; if (u.ws === 'eat') { this.wormFx(u, WORM_EAT - (u.wt - t), dt); continue; } if (u.moving && Math.random() < dt * (u.ws === 'hunt' ? 26 : 9)) this.dust(u.x + rnd(-0.4, 0.4), u.y + rnd(-0.4, 0.4), 1, 0.8, 0.7); continue; }
      if (!w.canSee(g.team, u)) continue;
      if (u.moving && !u.def.air && w.onSand(u) && u.arm !== 'inf') {
        if (Math.random() < dt * 5 * u.sp) this.dust(u.x - Math.cos(u.ang) * 0.4 + rnd(-0.15, 0.15), u.y - Math.sin(u.ang) * 0.4 + rnd(-0.15, 0.15), 1, u.def.hover ? 0.7 : 0.45, 0.25);
        if (!u.def.hover && (u.trk === undefined || hypot(u.x - u.trk, u.y - u.trk2) > 0.16)) { u.trk = u.x; u.trk2 = u.y; this.tracks.push({ x: u.x, y: u.y, a: u.ang, w: u.r * 0.72, t }); if (this.tracks.length > 900) this.tracks.splice(0, 90); }
      }
      if (u.hp < u.maxHp * 0.4 && u.arm !== 'inf' && Math.random() < dt * 5) this.smoke(u.x, u.y, u.def.air ? 1.3 : 0.35, 0.36, 1, '52,48,48', 0.5);
      if (u.digT > t - 0.2 && Math.random() < dt * 22) this.add('puff', u.x + Math.cos(u.ang) * 0.5 + rnd(-0.25, 0.25), u.y + Math.sin(u.ang) * 0.5 + rnd(-0.25, 0.25), 0.1, rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(0.2, 0.7), rnd(0.4, 0.9), 0.2, 0.6, FxTex.puff(g.spiceCol, 1), 0.55);
      if ((u.nitroT > t || u.dash) && Math.random() < dt * 40) this.add('fire', u.x - Math.cos(u.ang) * 0.45, u.y - Math.sin(u.ang) * 0.45, 0.2, -Math.cos(u.ang), -Math.sin(u.ang), 0, 0.25, 0.3, 0.1, FxTex.fire(1), 0.9);
      if (u.stunT > t && u.arm !== 'inf' && Math.random() < dt * 14) this.sparks(u.x + rnd(-0.3, 0.3), u.y + rnd(-0.3, 0.3), 0.4, 2, '130,200,255', 1.2);
      if (u.paraT > t && Math.random() < dt * 12) this.add('glow', u.x + rnd(-0.3, 0.3), u.y + rnd(-0.3, 0.3), 0.3, 0, 0, 0.6, 0.6, 0.16, 0.03, FxTex.glow('110,255,130'), 0.9);
      if (u.convT > t && Math.random() < dt * 6) this.add('glow', u.x + rnd(-0.3, 0.3), u.y + rnd(-0.3, 0.3), 0.3, 0, 0, 0.4, 0.9, 0.2, 0.05, FxTex.glow('200,110,255'), 0.8);
      if (u.stimT > t && Math.random() < dt * 9) this.add('glow', u.x + rnd(-0.2, 0.2), u.y + rnd(-0.2, 0.2), 0.3, 0, 0, 0.5, 0.5, 0.14, 0.03, FxTex.glow('255,70,50'), 0.8);
      if (u.fixT > t - 0.2 && Math.random() < dt * 9) this.sparks(u.x + rnd(-0.3, 0.3), u.y + rnd(-0.3, 0.3), 0.3, 3, '255,230,150', 1);
    }
    for (const b of w.blds) {
      if (b.dead || !vis(b.x, b.y)) continue;
      const m = BM[b.type]; if (m.chim && b.build >= 1 && (b.type !== 'refinery' || b.workT > t - 3) && Math.random() < dt * 3) for (const c of m.chim) this.smoke(b.tx + c[0], b.ty + c[1], c[2], 0.4, 1, '110,100,96', 0.4);
      const h = b.hp / b.maxHp; if (h < 0.6 && b.build >= 1) { const q = (b.id * 7919) % 97 / 97, x = b.tx + b.def.w * (0.25 + q * 0.5), y = b.ty + b.def.h * (0.35 + ((q * 7) % 1) * 0.4); if (Math.random() < dt * 5) this.smoke(x, y, 0.6, 0.65, 1, '46,42,42', 0.6); if (h < 0.35 && Math.random() < dt * 16) { this.add('fire', x + rnd(-0.18, 0.18), y + rnd(-0.1, 0.1), 0.5, 0, 0, rnd(0.4, 0.9), rnd(0.3, 0.6), 0.45, 0.12, FxTex.fire((Math.random() * 4) | 0), 0.95); } }
      if (b.stunT > t && Math.random() < dt * 14) this.sparks(b.x, b.y, 0.6, 2, '130,200,255', 1.4);
      if (b.repairing && Math.random() < dt * 6) this.sparks(b.tx + rnd(b.def.w), b.ty + rnd(b.def.h), 0.5, 3, '255,235,160', 1);
    }
    for (const p of w.projs) { if (!vis(p.x, p.y)) continue; if (p.kind === 'rocket') { if (Math.random() < dt * 48) this.add('puff', p.x, p.y, p.z, 0, 0, 0.1, 0.55, 0.1, 0.32, FxTex.puff('196,190,184', 1), 0.42); } else if (p.kind === 'gas') { if (Math.random() < dt * 40) this.add('puff', p.x, p.y, p.z, 0, 0, 0.1, 0.8, 0.14, 0.45, FxTex.puff('176,110,220', 1), 0.5); } }
    for (const z of w.zones) {
      if (!vis(z.x, z.y)) continue; const a = rnd(TAU), r = Math.sqrt(Math.random()) * z.r, x = z.x + Math.cos(a) * r, y = z.y + Math.sin(a) * r;
      if (z.kind === 'fire' && Math.random() < dt * 20 * z.r) { this.add('fire', x, y, 0.05, 0, 0, rnd(0.15, 0.4), rnd(0.5, 1), rnd(0.42, 0.7), 0.28, FxTex.fire((Math.random() * 4) | 0), 0.9); if (Math.random() < 0.2) this.smoke(x, y, 0.5, 0.5, 1, '44,40,40', 0.4); }
      if (z.kind === 'smoke' && Math.random() < dt * 24) this.add('puff', x, y, 0.2, rnd(-0.1, 0.2), rnd(-0.1, 0.1), 0.15, 1.8, 0.8, 1.9, FxTex.puff('178,174,170', (Math.random() * 8) | 0), 0.6);
      if (z.kind === 'gas' && Math.random() < dt * 14 * z.r) this.add('puff', x, y, 0.15, rnd(-0.2, 0.2), rnd(-0.2, 0.2), 0.15, 1.7, 0.7, 1.8, FxTex.puff('170,96,214', (Math.random() * 8) | 0), 0.55);
      if (z.kind === 'storm' && Math.random() < dt * 34 * z.r) { const k = z.r * 1.6; this.add('puff', x, y, rnd(0.1, 1.2), -Math.sin(a) * k, Math.cos(a) * k, 0.1, 0.9, 0.7, 1.9, FxTex.puff(Math.random() < 0.6 ? g.stormCol : g.dustCol, (Math.random() * 3) | 0), 0.55); }
    }
    for (const f of w.flybys) if (Math.random() < dt * 30) this.add('puff', f.x, f.y, 1.7, 0, 0, 0, 0.7, 0.12, 0.35, FxTex.puff('220,220,225', 1), 0.35);
  }

  // hlasitost podle vzdálenosti od středu kamery
  snd(n, x, y, v = 1) { const c = this.g.cam, d = hypot(x - c.x, y - c.y), R = 8 + 420 / c.z; Snd.play(n, v * clamp(1.15 - d / (R * 1.5), 0, 1), (x - c.x) / R); }
  on(name, d) {
    const g = this.g, w = g.world, me = g.me, T = g.team, sees = (x, y) => w.visibleTo(T, x, y);
    switch (name) {
      case 'shot': { const { m, u, w: wp, a } = d; if (!sees(u.x, u.y)) return; this.snd(wp.snd || 'rifle', u.x, u.y, wp.kind === 'bullet' ? 0.5 : 0.8); if (['melee', 'drain'].includes(wp.kind)) return; if (hypot(u.x - g.cam.x, u.y - g.cam.y) < 14) Snd.heat = Math.min(1, Snd.heat + 0.012);
        if (['shell', 'siege', 'plasma'].includes(wp.kind)) { const c = wp.kind === 'plasma' ? (u.def.fac === 'zahir' ? '255,210,100' : '255,140,60') : '255,200,120'; this.add('glow', m.x, m.y, m.z, 0, 0, 0, 0.1, 0.9, 0.4, FxTex.glow(c), 1); this.light(m.x, m.y, 1.8, c, 0.13, 0.5); if (wp.kind !== 'plasma') for (let i = 0; i < 3; i++) this.add('puff', m.x, m.y, m.z, Math.cos(a) * rnd(0.4, 1.4), Math.sin(a) * rnd(0.4, 1.4), 0.2, rnd(0.4, 0.8), 0.15, 0.5, FxTex.puff('200,190,176', i), 0.4); u.recoil = w.time; }
        else if (wp.kind !== 'flame' && wp.kind !== 'sonic') this.add('glow', m.x, m.y, m.z, 0, 0, 0, 0.06, 0.42, 0.2, FxTex.glow('255,220,140'), 0.9); break; }
      case 'tracer': { const { m, x, y, z, w: wp } = d; if (!sees(x, y) && !sees(m.x, m.y)) return; const sn = wp.kind === 'snipe'; this.beams.push({ x0: m.x, y0: m.y, z0: m.z, x1: x, y1: y, z1: z, col: sn ? '190,225,255' : wp.kind === 'pulse' ? '120,210,255' : '255,226,150', w: sn ? 2.4 : 1.3, t: 0, life: sn ? 0.35 : 0.08, full: sn }); this.sparks(x, y, z, sn ? 5 : 1, '255,220,150', 1.3); if (Math.random() < 0.4) this.dust(x, y, 1, 0.2, 0.2); break; }
      case 'flame': { const { m, a } = d; if (!sees(m.x, m.y)) return; const D = hypot(d.x - m.x, d.y - m.y); for (let i = 0; i < 4; i++) { const v = (D + 0.4) / 0.42 * rnd(0.75, 1.1), b = a + rnd(-0.1, 0.1); this.add('fire', m.x, m.y, m.z, Math.cos(b) * v, Math.sin(b) * v, rnd(-0.2, 0.4), rnd(0.35, 0.5), 0.14, rnd(0.6, 0.95), FxTex.fire(i), 0.9); } this.light((m.x + d.x) / 2, (m.y + d.y) / 2, 2.4, '255,140,50', 0.12, 0.35); break; }
      case 'drainbeam': if (sees(d.u.x, d.u.y)) this.beams.push({ u: d.u, tg: d.t, col: '110,255,140', w: 2.6, t: 0, life: 0.22, wave: 1 }); break;
      case 'impact': { const { p, x, y, z } = d; if (!sees(x, y)) return; const s = p.splash || 0; if (p.kind === 'plasma') { const c = w.players[p.owner] && w.players[p.owner].faction === 'zahir' ? '255,210,100' : '255,130,50'; this.add('glow', x, y, z, 0, 0, 0, 0.3, 0.6, 1.8, FxTex.glow(c), 1); this.sparks(x, y, z, 9, c, 2.6); this.light(x, y, 2.6, c, 0.28, 0.6); this.snd('boomS', x, y, 0.5); if (s) this.g.terrain.decal(x, y, 0.5); } else if (p.kind === 'gas' || p.type === 'gas') { } else if (p.emp) { } else { this.boom(x, y, z, s ? 0.55 + s * 0.35 : 0.42); this.snd(s ? 'boomS' : 'hit', x, y, 0.65); if (z < 0.5 && !p.air) this.g.terrain.decal(x, y, s ? 0.6 : 0.3); } break; }
      case 'bomb': if (sees(d.x, d.y)) { this.boom(d.x, d.y, 0.1, d.r * 0.95); this.g.terrain.decal(d.x, d.y, d.r * 0.7, 1); this.kick(d.x, d.y, 4); this.snd('boomL', d.x, d.y, 0.8); } break;
      case 'mineblast': if (sees(d.x, d.y)) { this.boom(d.x, d.y, 0.1, 1); this.g.terrain.decal(d.x, d.y, 0.8, 1); this.snd('boomS', d.x, d.y); } break;
      case 'boom': { const e = d.e; if (!w.visibleTo(T, e.x, e.y)) return; if (e.isB) { const n = e.def.w * e.def.h; for (let i = 0; i < n; i++) w.after(i * 0.09, () => this.boom(e.tx + rnd(e.def.w), e.ty + rnd(e.def.h), rnd(0.1, 0.7), rnd(0.9, 1.5))); this.boom(e.x, e.y, 0.3, 1 + e.r * 0.6); this.dust(e.x, e.y, 14, 1.4, 2.4); for (let i = 0; i < n * 2; i++) this.g.terrain.decal(e.tx + rnd(e.def.w), e.ty + rnd(e.def.h), rnd(0.5, 1), i % 3 === 0 ? 1 : 0); this.kick(e.x, e.y, 6 + e.r * 3); this.snd('boomL', e.x, e.y); }
        else if (e.arm === 'inf') { this.snd('scream', e.x, e.y, 0.6); this.dust(e.x, e.y, 3, 0.35, 0.5); this.g.terrain.decal(e.x, e.y, 0.28); }
        else if (e.def.worm) { this.dust(e.x, e.y, 26, 1.5, 3); this.snd('worm', e.x, e.y); } else { const s = 0.7 + e.r * 1.2; this.boom(e.x, e.y, e.def.air ? 1.1 : 0.2, s); this.g.terrain.decal(e.x, e.y, e.r * 1.9, 1); this.wreck.push({ e, x: e.x, y: e.y, t: w.time, ang: e.ang, air: e.def.air }); if (this.wreck.length > 26) this.wreck.shift(); this.kick(e.x, e.y, 2 + e.r * 5); this.snd('boomS', e.x, e.y); } break; }
      case 'nukeblast': { const { x, y, r } = d; this.kick(x, y, d.small ? 14 : 26); if (!d.small) this.flash = 1; this.snd(d.small ? 'boomL' : 'nuke', x, y, 1.4); this.light(x, y, r * 3.4, '255,210,150', 1.6, 1); for (let i = 0; i < 46; i++) { const a = (i / 46) * TAU, v = r * rnd(0.7, 1.1); this.add('puff', x, y, 0.1, Math.cos(a) * v * 1.7, Math.sin(a) * v * 1.7, 0.15, rnd(1.6, 2.6), 0.8, 2.6, FxTex.puff(g.dustCol, i % 3), 0.55); } for (let i = 0; i < 120; i++) { const a = rnd(TAU), q = Math.sqrt(Math.random()) * r * (i % 3 ? 0.32 : 0.6); this.add('fire', x + Math.cos(a) * q, y + Math.sin(a) * q, rnd(0.6), Math.cos(a) * 0.6, Math.sin(a) * 0.6, rnd(0.5, 4), rnd(0.7, 1.9), 1.1, rnd(1.6, 3), FxTex.fire(i % 4), 1); } for (let i = 0; i < 40; i++) this.add('puff', x + rnd(-1, 1), y + rnd(-1, 1), rnd(0.5, 2), rnd(-0.7, 0.7), rnd(-0.7, 0.7), rnd(1.4, 4.4), rnd(2.6, 5), 1.3, rnd(2.4, 4), FxTex.puff('62,52,48', i % 3), 0.65); this.ring(x, y, r * 1.6, '255,230,190', 0.9, 7); for (let i = 0; i < 16; i++) { const a = rnd(TAU), q = Math.sqrt(Math.random()) * r * 0.8; this.g.terrain.decal(x + Math.cos(a) * q, y + Math.sin(a) * q, rnd(0.8, 2.2), i % 2); } break; }
      case 'empblast': this.ring(d.x, d.y, d.r, '140,205,255', 0.6, 5); this.light(d.x, d.y, d.r * 2, '110,180,255', 0.6, 0.9); this.sparks(d.x, d.y, 0.3, 40, '150,215,255', 5); this.snd('zap', d.x, d.y); break;
      case 'gasburst': if (sees(d.x, d.y)) { for (let i = 0; i < 12; i++) this.add('puff', d.x, d.y, 0.2, rnd(-1, 1), rnd(-1, 1), 0.2, rnd(0.8, 1.6), 0.4, 1.3, FxTex.puff('176,100,220', i % 3), 0.55); this.snd('hiss', d.x, d.y); } break;
      case 'grind': if (sees(d.x, d.y)) { this.sparks(d.x, d.y, 0.2, 6, '255,210,130', 2.2); this.snd('grind', d.x, d.y, 0.7); } break;
      case 'dust': if (sees(d.x, d.y)) this.dust(d.x, d.y, d.n, 0.6, 1); break;
      case 'ring': this.ring(d.x, d.y, d.r, hexRgb(d.c).join(), 0.55, d.big ? 7 : 3); if (d.big) { this.kick(d.x, d.y, 6); this.dust(d.x, d.y, 16, 0.8, 4); } break;
      case 'charge': { const { u } = d, c = hexRgb(d.c).join(); for (let i = 0; i < d.d * 22; i++) w.after((i / 22), () => { if (u.dead || (d.d > 1 && !u.fuseT)) return; const a = rnd(TAU); this.add('glow', u.x + Math.cos(a) * 0.9, u.y + Math.sin(a) * 0.9, 0.4, -Math.cos(a) * 2, -Math.sin(a) * 2, 0, 0.4, 0.3, 0.1, FxTex.glow(c), 1); if (i % 4 === 0) this.light(u.x, u.y, 1.6 + i * 0.04, c, 0.2, 0.5); }); break; }
      case 'heal': for (let i = 0; i < 7; i++) this.add('glow', d.x + rnd(-0.4, 0.4), d.y + rnd(-0.4, 0.4), 0.1, 0, 0, rnd(0.5, 1), rnd(0.5, 0.9), 0.2, 0.05, FxTex.glow('120,255,160'), 0.9); break;
      case 'zap': this.sparks(d.x, d.y, 0.4, 14, '140,205,255', 2.4); this.snd('zap', d.x, d.y, 0.7); break;
      case 'shieldhit': if (sees(d.t.x, d.t.y)) this.add('glow', d.t.x, d.t.y, 0.25, 0, 0, 0, 0.18, 1, 1.3, FxTex.glow('110,180,255'), 0.35); break;
      case 'leechorb': this.beams.push({ x0: d.a.x, y0: d.a.y, z0: 0.3, x1: d.b.x, y1: d.b.y, z1: 0.3, col: '110,255,140', w: 1.4, t: 0, life: 0.25, full: 1 }); break;
      case 'parasite': this.beams.push({ u: d.u, tg: d.t, col: '110,255,140', w: 4, t: 0, life: 0.45, wave: 1 }); this.snd('drain', d.t.x, d.t.y); break;
      case 'blink': if (sees(d.x, d.y) || sees(d.x2, d.y2)) { for (const [x, y] of [[d.x, d.y], [d.x2, d.y2]]) { this.add('glow', x, y, 0.2, 0, 0, 0, 0.4, 1.8, 0.2, FxTex.glow('120,255,190'), 1); this.sparks(x, y, 0.3, 16, '130,255,200', 2.6); this.ring(x, y, 0.9, '120,255,190', 0.4, 2); } this.snd('blink', d.x, d.y); } break;
      case 'nitro': if (sees(d.u.x, d.u.y)) { this.dust(d.u.x, d.u.y, 6, 0.6, 1); this.snd('ram', d.u.x, d.u.y, 0.5); } break;
      case 'c4': this.snd('alarm', d.t.x, d.t.y, 0.4); break;
      case 'drum': if (sees(d.u.x, d.u.y)) { this.ring(d.u.x, d.u.y, 4, '255,214,120', 0.9, 2); this.snd('drum', d.u.x, d.u.y, 0.6); } break;
      case 'bloom': if (sees(d.x, d.y)) { this.dust(d.x, d.y, 16, 1.2, 2); for (let i = 0; i < 26; i++) this.add('puff', d.x, d.y, 0.1, rnd(-2.4, 2.4), rnd(-2.4, 2.4), rnd(0.6, 2.6), rnd(0.8, 1.8), 0.5, 1.4, FxTex.puff(g.spiceCol, i % 3), 0.65); this.kick(d.x, d.y, 6); this.snd('boomL', d.x, d.y, 0.7); } break;
      case 'wormBite': if (sees(d.x, d.y)) { for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; this.add('puff', d.x + Math.cos(a) * 1.05, d.y + Math.sin(a) * 0.9 + 0.15, 0.05, Math.cos(a) * rnd(1, 2.6), Math.sin(a) * rnd(0.8, 2), rnd(0.2, 1), rnd(0.8, 1.6), 0.5, 1.5, FxTex.puff(g.dustCol, i % 3), 0.3); } this.kick(d.x, d.y, 6); this.snd('worm', d.x, d.y, 1.2); } break;
      case 'wormDive': if (sees(d.x, d.y)) { this.dust(d.x, d.y, 18, 1.2, 2); this.snd('dig', d.x, d.y); } break;
      case 'eaten': if (d.u.owner === me.id) g.msg(`${d.u.def.name}: pohlceno červem`, 'bad', d.u); break;
      case 'shake': this.kick(d.x, d.y, d.p); break;
      case 'sfx': if (sees(d.x, d.y)) this.snd(d.n, d.x, d.y); break;
      case 'minelay': this.snd('clank', d.x, d.y, 0.5); break;
      case 'zone': if (d.z.kind === 'gas' && d.z.r > 3) this.snd('hiss', d.z.x, d.z.y, 1.4); if (d.z.kind === 'storm') this.snd('storm', d.z.x, d.z.y, 1.2); break;
      case 'converted': case 'reverted': if (sees(d.u.x, d.u.y)) { this.ring(d.u.x, d.u.y, 0.8, '205,120,255', 0.5, 3); } break;
      case 'promoted': if (sees(d.u.x, d.u.y)) { this.ring(d.u.x, d.u.y, 0.8, '255,220,120', 0.6, 3); if (d.u.owner === me.id) { this.text(d.u.x, d.u.y - 0.6, d.u.vet === 2 ? 'ELITA' : 'VETERÁN', '#ffd97a'); } } break;
      case 'built': if (!d.instant && sees(d.b.x, d.b.y)) { this.dust(d.b.x, d.b.y, 10 + d.b.def.w * 4, 0.9, 2); this.snd('build', d.b.x, d.b.y); } break;
      case 'sold': if (d.b.owner === me.id) { this.text(d.b.x, d.b.y, '+' + d.v, '#ffe08a'); this.dust(d.b.x, d.b.y, 14, 1, 2); this.snd('build', d.b.x, d.b.y); } break;
      case 'super': { if (d.k === 'nuke') { if (d.from && (sees(d.from.x, d.from.y))) for (let i = 0; i < 24; i++) this.smoke(d.from.x, d.from.y, i * 0.1, 1.2, 1, '200,190,180', 0.6); this.nuke = { x: d.x, y: d.y, t: w.time, from: d.from }; this.snd('ram', d.x, d.y); } if (d.k === 'chaos') w.after(1.6, () => this.on('gasburst', { x: d.x, y: d.y })); break; }
    }
  }
  kick(x, y, p) { const c = this.g.cam, d = hypot(x - c.x, y - c.y); this.shake = Math.min(22, Math.max(this.shake, p * clamp(1.3 - d / 16, 0, 1))); }
}
