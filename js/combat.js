'use strict';
// ---------------------------------------------------------------------------
// Boj: zaměřování, střelba, projektily, poškození, zóny, miny
// ---------------------------------------------------------------------------
const VET_DMG = [1, 1.2, 1.45], VET_RES = [1, 0.87, 0.75];

Object.assign(World.prototype, {
  weaponOf(e) { return WEAPONS[e.def.weapon]; },
  rangeOf(e) {
    const w = this.weaponOf(e); if (!w) return 0;
    let r = w.range + (e.dug ? 1 : 0) + (e.sieged ? 3.5 : 0);
    if (e.isU && e.stormT > this.time) r *= 0.5;
    return r;
  },
  canHit(e, t) { const w = this.weaponOf(e); if (!w) return false; return t.def.air ? !!w.air : !!w.ground; },
  inRange(e, t) { if (!t || !e.def.weapon) return false; const d = this.distTo(e, t), w = this.weaponOf(e); return d <= this.rangeOf(e) && d >= (e.sieged ? 2.5 : (w.minRange || 0)) - 0.2; },

  acquire(e, R, turret) {
    // stávající cíl držíme, dokud dává smysl
    const team = this.teamOf(e.owner); let cur = this.get(e.tgt);
    if (cur && (cur.dead || cur.carried || cur.under || !this.enemies(e.owner, cur.owner) || this.distTo(e, cur) > R + 0.8 || !this.canSee(team, cur))) { cur = null; e.tgt = 0; }
    if (e.acq > this.time) return cur;
    e.acq = this.time + 0.35 + Math.random() * 0.15;
    const w = this.weaponOf(e), vs = VS[w.type]; let best = null, bs = -1e9;
    const min = (e.sieged ? 2.5 : w.minRange || 0);
    const consider = t => {
      if (t.dead || t.carried || t.under || !this.enemies(e.owner, t.owner) || !this.canHit(e, t)) return;
      const d = this.distTo(e, t); if (d > R || d < min - 0.2) return;
      if (t.isU && !this.canSee(team, t)) return;
      let s = -d * 1.0 + (vs[t.arm] || 0) * 2.6;
      if (t.isB) s -= t.def.weapon ? 0 : 5; else if (t.def.weapon) s += 1.5;
      if (t.hp < t.maxHp * 0.4) s += 0.8;
      if (t === cur) s += 1.2;
      if (w.type === 'gas' && (t.isB || t.arm === 'inf')) s -= 9;
      if (e.type === 'leech' && t.arm === 'inf') s -= 3;
      if (s > bs) { bs = s; best = t; }
    };
    this.eachNear(e.x, e.y, R + 0.6, consider);
    for (const b of this.blds) if (!b.dead && this.enemies(e.owner, b.owner) && this.canSee(team, b)) consider(b);
    e.tgt = best ? best.id : 0;
    return best;
  },

  // jednotka bez rozkazu: střeží místo
  guard(u, dt) {
    if (!u.home) u.home = { x: u.x, y: u.y };
    const fixed = u.dug || u.sieged || u.burrowed || u.hold;
    const leash = fixed ? 0 : u.def.air ? 5 : 2.6;
    const t = this.acquire(u, this.rangeOf(u) + leash);
    if (t && (fixed || hypot(u.x - u.home.x, u.y - u.home.y) < leash + 1.5)) { this.engage(u, t, dt, fixed); u.wasEng = true; return; }
    if (u.wasEng && !fixed) { u.wasEng = false; u.tgt = 0; if (hypot(u.x - u.home.x, u.y - u.home.y) > 1) { const h = u.home; this.goTo(u, h.x, h.y); } }
    this.relaxTurret(u, dt);
  },
  relaxTurret(u, dt) { u.tAng = turnTo(u.tAng, u.ang, 2.2 * dt); },
  fireOnMove(u, dt) {
    const t = this.acquire(u, this.rangeOf(u));
    if (!t) return this.relaxTurret(u, dt);
    this.aimFire(u, t, dt, true);
  },
  engage(u, t, dt, fixed) {
    const w = this.weaponOf(u), d = this.distTo(u, t);
    if (u.def.air) return this.engageAir(u, t, dt, d);
    const R = this.rangeOf(u) * (u.moving ? 0.93 : 1);
    if (d > R) {
      if (fixed) return this.relaxTurret(u, dt);
      if ((!u.path && !u.pend) || (this.tick % 24 === u.id % 24 && hypot(u.gx - t.x, u.gy - t.y) > 1.2)) this.goTo(u, t.x, t.y);
      if (u.def.turret) u.tAng = turnTo(u.tAng, Math.atan2(t.y - u.y, t.x - u.x), 3 * dt);
      return;
    }
    if (d < (w.minRange || 0) - 0.2 && !fixed) { // couvnout z mrtvého úhlu
      if (!u.path && !u.pend) { const a = Math.atan2(u.y - t.y, u.x - t.x); this.goTo(u, u.x + Math.cos(a) * 2, u.y + Math.sin(a) * 2); }
      return;
    }
    if (u.type === 'crusher' && !t.isB && t.arm !== 'worm') { // válec tlačí dál do cíle
      if (this.tick % 10 === u.id % 10) this.goTo(u, t.x, t.y);
    } else if (u.path || u.pend) { u.path = null; u.pend = false; }
    this.aimFire(u, t, dt, false);
  },
  engageAir(u, t, dt, d) {
    const R = this.rangeOf(u);
    if (u.type === 'falcon') { // krouží kolem cíle
      if (d > R * 0.85) { u.path = [t.x, t.y]; u.pi = 0; u.fly = 1; }
      else { const a = Math.atan2(u.y - t.y, u.x - t.x) + 0.7; u.path = [t.x + Math.cos(a) * R * 0.62, t.y + Math.sin(a) * R * 0.62]; u.pi = 0; u.fly = 1; }
      if (d <= R) this.aimFire(u, t, dt, true, 3.2);
      return;
    }
    if (u.fly && u.path) { if (u.fly !== 2) { u.path[0] = t.x; u.path[1] = t.y; } if (u.fly !== 2 && d < 0.9) { u.fly = 2; const a = u.ang + rnd(-0.7, 0.7); u.path = [clamp(u.x + Math.cos(a) * 4.5, 1, this.W - 1), clamp(u.y + Math.sin(a) * 4.5, 1, this.H - 1)]; } }
    else { u.path = [t.x, t.y]; u.pi = 0; u.fly = 1; }
    if (d <= R) this.aimFire(u, t, dt, true, 0.45);
  },
  aimFire(u, t, dt, moving, cone) {
    const a = Math.atan2(t.y - u.y, t.x - u.x), w = this.weaponOf(u);
    if (u.def.turret) u.tAng = turnTo(u.tAng, a, (u.type === 'devastator' ? 2 : 3.6) * dt);
    else if (!moving) { u.ang = turnTo(u.ang, a, (u.arm === 'inf' ? 12 : u.def.trn) * dt); u.tAng = u.ang; }
    else u.tAng = cone ? a : u.ang;
    const off = Math.abs(angDiff(u.def.turret ? u.tAng : u.ang, a));
    if (off > (cone || (u.type === 'skiff' ? 3.2 : 0.18)) || u.cool > 0) return;
    if (!this.inRange(u, t)) return;
    this.fire(u, t, w, a);
  },
  updateTurret(b, dt) {
    if (b.cool > 0) b.cool -= dt;
    if (b.stunT > this.time) return;
    const p = this.players[b.owner];
    if (b.type === 'rturret' && p.lowPower) return;
    const t = this.acquire(b, this.rangeOf(b));
    if (!t) { b.tAng += Math.sin(this.time * 0.4 + b.id) * 0.25 * dt; return; }
    const a = Math.atan2(t.y - b.y, t.x - b.x); b.tAng = turnTo(b.tAng, a, b.def.turn * dt);
    if (Math.abs(angDiff(b.tAng, a)) < 0.14 && b.cool <= 0) { this.fire(b, t, this.weaponOf(b), a); if (p.lowPower) b.cool *= 1.7; }
  },

  // --- výstřel --------------------------------------------------------------------------
  fire(u, t, w, a) {
    u.cool = w.rate * rnd(0.94, 1.06); u.shotT = this.time;
    let dmg = w.dmg * VET_DMG[u.vet || 0];
    if (u.sieged) dmg *= 1.25;
    if (u.type === 'phantom' && u.cloaked) dmg *= 2;
    if (u.ambushT > this.time) { dmg *= 3; u.ambushT = 0; }
    if (u.burrowed) { dmg *= 2.5; this.unburrow(u); }
    u.revealT = this.time + 3.2;
    const n = w.burst || 1;
    for (let k = 0; k < n; k++) {
      if (k === 0) this.launch(u, t, w, a, dmg, 0, n); else this.after(k * 0.16, () => { if (!u.dead && !u.carried) this.launch(u, t, w, a, dmg, k, n); });
    }
  },
  muzzle(u, a, k = 0, n = 1) {
    const side = n > 1 && !u.isB ? (k % 2 ? 0.14 : -0.14) : 0, f = u.isB ? 0.55 : u.arm === 'inf' ? 0.22 : u.r + 0.22;
    return { x: u.x + Math.cos(a) * f - Math.sin(a) * side, y: u.y + Math.sin(a) * f + Math.cos(a) * side, z: u.isB ? 0.62 : u.def.air ? 1.25 * (u.z || 1) : u.arm === 'inf' ? 0.24 : 0.34 };
  },
  smoked(x, y) { for (const z of this.zones) if (z.kind === 'smoke' && hypot(z.x - x, z.y - y) < z.r) return true; return false; },
  launch(u, t, w, a, dmg, k, n) {
    const m = this.muzzle(u, a, k, n), src = u.id, owner = u.owner;
    this.emit('shot', { u, t, w, a, m });
    const miss = !t.isB && this.smoked(t.x, t.y) && Math.random() < 0.6;
    const tz = t.isB ? 0.4 : t.def.air ? 1.25 * (t.z || 1) : 0.15;
    switch (w.kind) {
      case 'bullet': case 'snipe': case 'pulse': case 'shotgun': {
        const jx = rnd(-0.14, 0.14) + (miss ? rnd(-0.8, 0.8) : 0), jy = rnd(-0.14, 0.14) + (miss ? rnd(-0.8, 0.8) : 0);
        this.emit('tracer', { m, x: t.x + jx, y: t.y + jy, z: tz, w, owner });
        if (!miss) this.damage(t, dmg, w.type, u);
        if (w.kind === 'shotgun') this.eachNear(t.x, t.y, 0.9, o => { if (o !== t && this.enemies(owner, o.owner) && !o.def.air && !o.under) this.damage(o, dmg * 0.55, w.type, u); });
        break;
      }
      case 'melee': this.damage(t, dmg, w.type, u); this.emit('grind', { x: (u.x + t.x) / 2, y: (u.y + t.y) / 2 }); break;
      case 'flame': {
        this.emit('flame', { m, a, x: t.x, y: t.y });
        if (!miss) this.damage(t, dmg, 'fire', u);
        const R = w.range;
        this.eachNear(u.x, u.y, R, o => { if (o !== t && o !== u && !o.def.air && !o.under && this.enemies(owner, o.owner) && Math.abs(angDiff(a, Math.atan2(o.y - u.y, o.x - u.x))) < 0.3) this.damage(o, dmg * 0.6, 'fire', u); });
        if (Math.random() < 0.05) this.addZone({ kind: 'fire', x: t.x + rnd(-0.4, 0.4), y: t.y + rnd(-0.4, 0.4), r: 0.7, dur: 3.5, dps: 14, owner });
        break;
      }
      case 'drain': {
        this.emit('drainbeam', { u, t });
        if (this.damage(t, dmg, 'drain', u) > 0) u.hp = Math.min(u.maxHp, u.hp + dmg * 0.7);
        if (t.isU) t.slowT = Math.max(t.slowT, this.time + 0.4);
        break;
      }
      case 'sonic': this.projs.push({ kind: 'sonic', x: m.x, y: m.y, px: m.x, py: m.y, z: 0.25, a, vx: Math.cos(a) * 11, vy: Math.sin(a) * 11, left: w.range + 1.2, hit: new Set(), dmg, type: 'sonic', src, owner, born: this.time }); break;
      default: {
        // náběh na pohyblivý cíl
        let ax = t.x, ay = t.y; const D = hypot(ax - m.x, ay - m.y);
        if (w.kind === 'shell' && t.moving) { ax += Math.cos(t.ang) * t.sp * (D / w.speed); ay += Math.sin(t.ang) * t.sp * (D / w.speed); }
        if (w.kind === 'siege') { const s = u.sieged ? 0.35 : 0.55; ax += rnd(-s, s); ay += rnd(-s, s); }
        if (miss) { ax += rnd(-1.4, 1.4); ay += rnd(-1.4, 1.4); }
        if (t.isB) { ax += rnd(-0.3, 0.3) * t.def.w; ay += rnd(-0.3, 0.3) * t.def.h; }
        const pr = { kind: w.kind, x: m.x, y: m.y, px: m.x, py: m.y, z: m.z, z0: m.z, tz, a, tx: ax, ty: ay, sx: m.x, sy: m.y, D: Math.max(0.3, hypot(ax - m.x, ay - m.y)), go: 0,
          id: miss || w.kind === 'siege' ? 0 : t.id, sp: w.speed, dmg, type: w.type, splash: w.splash || 0, src, owner, born: this.time, w, air: !!t.def.air };
        if (w.kind === 'rocket' || w.kind === 'gas') pr.a = a + rnd(-0.35, 0.35);
        this.projs.push(pr);
      }
    }
  },
  addProj(o) { this.projs.push(Object.assign({ px: o.x, py: o.y, z: 0.4, z0: 0.4, tz: 0, sx: o.x, sy: o.y, D: Math.max(0.3, hypot(o.tx - o.x, o.ty - o.y)), go: 0, a: Math.atan2(o.ty - o.y, o.tx - o.x), id: 0, splash: 0, born: this.time }, o)); },
  updateProjectiles(dt) {
    let dead = false;
    for (const p of this.projs) {
      p.px = p.x; p.py = p.y; p.pz = p.z;
      if (p.kind === 'sonic') {
        p.x += p.vx * dt; p.y += p.vy * dt; p.left -= 11 * dt; if (p.left <= 0 || this.tile(p.x, p.y) === T_MOUNT) { p.dead = dead = true; continue; }
        const src = this.get(p.src);
        this.eachNear(p.x, p.y, 0.62, o => { if (!p.hit.has(o.id) && !o.under && !o.def.air && this.enemies(p.owner, o.owner)) { p.hit.add(o.id); this.damage(o, p.dmg, 'sonic', src); if (o.isU) o.slowT = Math.max(o.slowT, this.time + 1); } });
        for (const b of this.blds) if (!b.dead && !p.hit.has(b.id) && this.enemies(p.owner, b.owner) && this.distTo(p, b) < 0.3) { p.hit.add(b.id); this.damage(b, p.dmg, 'sonic', src); }
        continue;
      }
      const t = p.id ? this.get(p.id) : null;
      if (t && !t.dead && !t.under && !t.isB && (p.kind === 'rocket' || p.kind === 'gas' || p.kind === 'plasma')) { p.tx = t.x; p.ty = t.y; p.tz = t.def.air ? 1.25 * (t.z || 1) : 0.15; }
      if (p.kind === 'rocket' || p.kind === 'gas') {
        const a = Math.atan2(p.ty - p.y, p.tx - p.x), age = this.time - p.born, d = hypot(p.tx - p.x, p.ty - p.y);
        p.a = turnTo(p.a, a, (3 + age * 9) * dt); const s = p.sp * Math.min(1, 0.45 + age * 1.8);
        p.x += Math.cos(p.a) * s * dt; p.y += Math.sin(p.a) * s * dt;
        const pr = clamp(1 - d / p.D, 0, 1); p.z = lerp(p.z0, p.tz, pr) + Math.sin(pr * Math.PI) * Math.min(0.9, p.D * 0.12);
        if (d < Math.max(0.22, s * dt * 1.2) || age > 4) { this.impact(p, t); p.dead = dead = true; }
      } else {
        const d = hypot(p.tx - p.x, p.ty - p.y), s = p.sp * dt; p.go += s;
        if (d <= s) { p.x = p.tx; p.y = p.ty; this.impact(p, t); p.dead = dead = true; continue; }
        p.x += ((p.tx - p.x) / d) * s; p.y += ((p.ty - p.y) / d) * s;
        const pr = clamp(p.go / p.D, 0, 1); p.z = lerp(p.z0, p.tz, pr) + (p.kind === 'siege' || p.arc ? Math.sin(pr * Math.PI) * p.D * 0.28 : 0);
      }
    }
    if (dead) this.projs = this.projs.filter(p => !p.dead);
  },
  impact(p, t) {
    const src = this.get(p.src) || { owner: p.owner, ghost: true };
    this.emit('impact', { p, x: p.x, y: p.y, z: p.z });
    if (p.kind === 'gas') { this.eachNear(p.x, p.y, 1.0, o => { if (this.enemies(p.owner, o.owner) && o.owner >= 0) this.convert(o, p.owner, 13); }); this.emit('gasburst', { x: p.x, y: p.y, r: 1 }); if (t) this.damage(t, p.dmg, 'gas', src); return; }
    if (p.splash) this.blast(p.x, p.y, p.splash, p.dmg, p.type, src, p.air);
    else if (t && !t.dead && hypot(t.x - p.x, t.y - p.y) < 0.7 + (t.isB ? 3 : 0)) this.damage(t, p.dmg, p.type, src);
    else { // zasáhne, co v místě stojí
      let hit = null; this.eachNear(p.x, p.y, 0.5, o => { if (!hit && !o.def.air && !o.under && this.enemies(p.owner, o.owner)) hit = o; });
      if (!hit) { const b = this.get(this.bldAt[this.idx(p.x, p.y)]); if (b && this.enemies(p.owner, b.owner)) hit = b; }
      if (hit) this.damage(hit, p.dmg, p.type, src);
    }
  },
  // plošný výbuch; falloff k okraji
  blast(x, y, r, dmg, type, src, air, friendly = 0) {
    const owner = src ? src.owner : NEUTRAL;
    this.eachNear(x, y, r + 0.4, o => {
      if (o.under || (o.def.air && !air)) return;
      const en = this.enemies(owner, o.owner); if (!en && !friendly) return;
      const d = Math.max(0, hypot(o.x - x, o.y - y) - o.r * 0.5), k = 1 - 0.65 * clamp(d / r, 0, 1);
      this.damage(o, dmg * k * (en ? 1 : friendly), type, src);
    });
    for (const b of this.blds) if (!b.dead) { const en = this.enemies(owner, b.owner); if (!en && !friendly) continue; const d = this.distTo({ x, y }, b); if (d < r) this.damage(b, dmg * (1 - 0.6 * (d / r)) * (en ? 1 : friendly), type, src); }
  },

  // --- poškození ---------------------------------------------------------------------------
  damage(t, amt, type, src) {
    if (t.dead || t.carried) return 0;
    let d = amt * (type === 'true' ? 1 : (VS[type][t.arm] ?? 1));
    if (t.isU) {
      const T = this.time;
      d *= VET_RES[t.vet];
      if (t.dug) d *= 0.5; if (t.burrowed) d *= 0.35; if (t.stimT > T) d *= 0.8;
      if (type !== 'true' && t.owner >= 0 && !t.def.air) {
        if (t.aegisT > T) d *= 0.15;
        else { let sh = false; this.eachNear(t.x, t.y, 2.5, o => { if (!sh && o.type === 'shieldcar' && !(o.stunT > T) && this.teamOf(o.owner) === this.teamOf(t.owner)) sh = o; }); if (sh) { d *= 0.65; if (T - (sh.shT || 0) > 0.15) { sh.shT = T; this.emit('shieldhit', { t, u: sh }); } } }
      }
    }
    if (d <= 0) return 0;
    t.hp -= d; t.hitT = this.time;
    const so = src ? src.owner : NEUTRAL;
    if (t.owner >= 0 && so !== t.owner) {
      const p = this.players[t.owner]; p.lastHit = { x: t.x, y: t.y, t: this.time, by: so, src: src && src.id, tid: t.id, b: !!t.isB || !!t.def.harvest };
      if (t.isB) this.warn(p, 'base', 'Základna je pod útokem!', t, 22); else if (t.def.harvest) { this.warn(p, 'harv', 'Kombajn je pod útokem!', t, 22); this.markDanger(t.owner, t.x, t.y); if (so >= 0 && (t.hs === 'go' || t.hs === 'dig' || t.hs === 'find') && this.time > (t.runT || 0)) { t.runT = this.time + 12; t.spot = null; t.forced = false; t.path = null; t.pend = false; t.ord = null; t.hs = 'back'; } }
    }
    if (t.def.worm) { t.surfT = this.time; }
    // odveta: nečinná jednotka se otočí na útočníka
    if (t.isU && src && src.isU && !t.ord && !t.tgt && t.def.weapon && !t.dug && !t.sieged && !t.burrowed && this.enemies(t.owner, so) && this.canHit(t, src) && this.canSee(this.teamOf(t.owner), src) && this.distTo(t, src) < 9) { t.tgt = src.id; t.acq = this.time + 1.2; }
    if (t.hp <= 0) this.kill(t, src);
    return d;
  },
  markDanger(o, x, y) { if (!this.danger) this.danger = {}; const l = (this.danger[o] = (this.danger[o] || []).filter(d => d.t > this.time)); if (!l.some(d => hypot(d.x - x, d.y - y) < 4)) l.push({ x, y, t: this.time + (this.blds.some(b => !b.dead && b.owner === o && hypot(b.x - x, b.y - y) < 10) ? 40 : 180) }); },
  kill(t, src) {
    if (t.dead) return;
    const so = src ? src.owner : NEUTRAL;
    if (t.isB) {
      const own = t.owner; this.removeBuilding(t); this.players[own].stats.lost++;
      if (so >= 0 && so !== own) this.players[so].stats.razed++;
      this.emit('boom', { e: t, big: true });
      // přeživší posádka
      if (t.type !== 'gturret' && t.type !== 'rturret' && t.type !== 'silo' && Math.random() < 0.55) { const f = this.pf.nearestFree(Math.floor(t.x), Math.floor(t.y), 4); if (f && this.players[own].alive) this.addUnit('inf', own, f[0] + 0.5, f[1] + 0.5); }
    } else {
      t.dead = true; this.ents.delete(t.id); this.freeDock(t);
      if (t.owner >= 0) this.players[t.origOwner ?? t.owner].stats.lost++;
      if (so >= 0 && this.enemies(so, t.owner)) this.players[so].stats.killed++;
      if (t.task && t.task.ph === 1) { const h = this.get(t.task.h); if (h) { h.carried = 0; h.liftBy = 0; h.hs = 'find'; const f = this.pf.nearestFree(Math.floor(h.x), Math.floor(h.y), 6); if (f) { h.x = h.px = f[0] + 0.5; h.y = h.py = f[1] + 0.5; } this.damage(h, 200, 'true', src); } }
      this.emit('boom', { e: t });
      if (t.type === 'flametank') { this.blast(t.x, t.y, 1.7, 90, 'fire', { owner: t.owner, ghost: true }, false, 0.4); this.addZone({ kind: 'fire', x: t.x, y: t.y, r: 1.2, dur: 5, dps: 18, owner: t.owner }); }
      if (t.fuseT) this.meltdownBlast(t);
      if (t.def.harvest && t.cargo > 60) { const i = this.idx(t.x, t.y); if (this.terrain[i] === T_SAND || this.terrain[i] === T_DUNE) { this.spice[i] += t.cargo * 0.5; this.dirtySpice.add(i); } }
    }
    // zkušenosti
    if (src && src.isU && !src.dead && this.enemies(src.owner, t.owner)) {
      src.xp += (t.def.cost || (t.def.worm ? 1500 : 200)) * (this.players[src.owner] ? this.players[src.owner].mod.xp || 1 : 1);
      const c = src.def.cost || 300, v = src.xp > c * 5 ? 2 : src.xp > c * 1.8 ? 1 : 0;
      if (v > src.vet) { src.vet = v; src.hp = Math.min(src.maxHp, src.hp + src.maxHp * 0.3); this.emit('promoted', { u: src }); }
    }
  },

  // --- zóny a miny ----------------------------------------------------------------------------
  addZone(z) { z.born = this.time; z.until = this.time + z.dur; z.nt = 0; z.seed = Math.random() * 1000; this.zones.push(z); this.emit('zone', { z }); return z; },
  updateZones() {
    if (!this.zones.length) return;
    for (const z of this.zones) {
      if (z.vx) { z.x += z.vx * STEP; z.y += z.vy * STEP; }
      if (z.nt > this.time) continue; z.nt = this.time + 0.25;
      const src = { owner: z.owner, ghost: true };
      if (z.kind === 'fire') { this.eachNear(z.x, z.y, z.r + 0.2, o => { if (!o.def.air && !o.under && this.enemies(z.owner, o.owner)) this.damage(o, z.dps * 0.25, 'fire', src); }); this.bldNear(z.x, z.y, z.r * 0.8, b => { if (this.enemies(z.owner, b.owner)) this.damage(b, z.dps * 0.25, 'fire', src); }); }
      else if (z.kind === 'gas') this.eachNear(z.x, z.y, z.r, o => { if (o.owner >= 0 && this.enemies(z.owner, o.owner)) { if (o.arm === 'inf') this.damage(o, 5, 'true', src); else this.convert(o, z.owner, z.conv || 12); } });
      else if (z.kind === 'storm') {
        this.eachNear(z.x, z.y, z.r, o => { if (o.def.worm || !this.enemies(z.owner, o.owner)) return; o.stormT = this.time + 0.4; o.slowT = Math.max(o.slowT, this.time + 0.4); this.damage(o, z.dps * 0.25, 'true', src); });
        if (z.bdps) this.bldNear(z.x, z.y, z.r * 0.85, b => { if (this.enemies(z.owner, b.owner)) this.damage(b, z.bdps * 0.25, 'true', src); });
      }
    }
    if (this.zones.some(z => z.until < this.time)) this.zones = this.zones.filter(z => z.until >= this.time);
  },
  updateMines() {
    if (this.tick % 4) return;
    for (const m of this.mines) {
      if (this.time < m.arm) continue; let trig = false;
      this.eachNear(m.x, m.y, 0.55, o => { if (!o.def.air && !o.def.hover && !o.under && this.enemies(m.owner, o.owner)) trig = true; });
      if (trig) { m.dead = true; this.emit('mineblast', m); this.blast(m.x, m.y, 1.2, 170, 'siege', { owner: m.owner, ghost: true }); }
    }
    if (this.mines.some(m => m.dead)) this.mines = this.mines.filter(m => !m.dead);
  },
});
