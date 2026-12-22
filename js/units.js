'use strict';
// ---------------------------------------------------------------------------
// Jednotky: rozkazy, pohyb, kombajny, transportéry, červi
// ---------------------------------------------------------------------------
Object.assign(World.prototype, {
  addUnit(type, owner, x, y, ang = 0) {
    const def = UNITS[type], p = owner >= 0 ? this.players[owner] : null;
    let hp = def.hp; if (p && def.cat === 'veh') hp = Math.round(hp * (p.mod.vehHp || 1));
    const u = { id: this.nextId++, isU: true, type, def, owner, x, y, px: x, py: y, ang, tAng: ang, pAng: ang, pT: ang, hp, maxHp: hp, r: def.r, arm: def.arm,
      ord: null, queue: [], path: null, pi: 0, tgt: 0, cool: rnd(0.5), acq: rnd(0.4), cd: 0, xp: 0, vet: 0, walk: rnd(10),
      moving: false, vx: 0, vy: 0, sp: 0, stuck: 0, cargo: 0, hs: null, born: this.time, home: null,
      stunT: 0, slowT: 0, nitroT: 0, stimT: 0, ambushT: 0, aegisT: 0, overT: 0, revealT: 0, detT: 0, paraT: 0, convT: 0, drumT: 0, hitT: -9, z: def.air ? 1 : 0,
      autocast: !!p, autoWait: 0, manual: false };
    this.ents.set(u.id, u); this.units.push(u);
    return u;
  },
  spawnWorm() {
    for (let t = 0; t < 200; t++) {
      const x = 3 + Math.random() * (this.W - 6), y = 3 + Math.random() * (this.H - 6);
      if (this.tile(x, y) === T_ROCK || this.tile(x, y) === T_MOUNT) continue;
      if (this.map.starts.some(s => hypot(s.x - x, s.y - y) < 15)) continue;
      const w = this.addUnit('worm', NEUTRAL, x, y, rnd(TAU)); w.under = true; w.ws = 'roam'; w.wt = this.time + rnd(130, 200) * this.wormAct.wait; return w;
    }
  },

  // --- rozkazy --------------------------------------------------------------------
  order(u, o, add) {
    if (u.dead || u.def.worm) return;
    if (add && u.ord) { u.queue.push(o); return; }
    u.queue.length = 0; this.setOrder(u, o);
  },
  setOrder(u, o) {
    u.ord = o; u.path = null; u.pend = false; u.tgt = 0; u.stuck = 0; u.home = null; u.fly = null;
    if (u.def.harvest) { this.freeDock(u); if (o && o.t !== 'harvest' && o.t !== 'return') u.hs = null; }
    if (!o) return;
    if (o.t !== 'ability') { if (o.t !== 'attack' || !this.inRange(u, this.get(o.id))) { if (u.dug) u.dug = false; if (u.sieged) u.sieged = false; if (u.burrowed) this.unburrow(u); } }
    if (o.t === 'move' || o.t === 'amove') this.goTo(u, o.x, o.y);
    if (o.t === 'harvest') { u.forced = true; u.hs = 'go'; u.spot = { x: o.x, y: o.y }; u.path = null; this.goTo(u, o.x, o.y); }
    if (o.t === 'return') { u.hs = 'back'; }
  },
  done(u) { u.path = null; u.pend = false; if (u.queue.length) this.setOrder(u, u.queue.shift()); else { u.ord = null; u.home = { x: u.x, y: u.y }; } },
  stop(u) { u.queue.length = 0; u.ord = null; u.path = null; u.pend = false; u.tgt = 0; u.home = null; u.hs = null; if (u.def.harvest) this.freeDock(u); },

  goTo(u, x, y) {
    x = clamp(x, 0.4, this.W - 0.4); y = clamp(y, 0.4, this.H - 0.4);
    u.gx = x; u.gy = y;
    if (u.def.air) { u.path = [x, y]; u.pi = 0; return; }
    if (!u.pend) { u.pend = true; this.pathQ.push(u.id); }
  },
  runPaths() {
    let budget = 14;
    while (this.pathQ.length && budget-- > 0) {
      const u = this.get(this.pathQ.shift());
      if (!u || u.dead || !u.pend) continue;
      u.pend = false; u.path = this.pf.find(u.x, u.y, u.gx, u.gy, Math.min(0.42, u.r * 0.9)); u.pi = 0; u.lx = u.x; u.ly = u.y; u.lt = this.time;
      if (!u.path) this.arrived(u);
    }
  },
  arrived(u) {
    u.path = null;
    const o = u.ord;
    if (o && (o.t === 'move' || o.t === 'amove')) this.done(u);
  },
  // rozmístí skupinu kolem cíle, každému jiný dílec
  groupMove(us, x, y, type = 'move', add) {
    if (us.length === 1) { const u = us[0]; this.order(u, { t: type, x, y }, add); return; }
    const taken = new Set(), slots = [];
    const tx = Math.floor(x), ty = Math.floor(y);
    for (let r = 0; r < 14 && slots.length < us.length; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (!this.blocked(tx + dx, ty + dy)) slots.push([tx + dx + 0.5, ty + dy + 0.5, dx * dx + dy * dy]);
    }
    if (!slots.length) slots.push([x, y, 0]);
    slots.sort((a, b) => a[2] - b[2]); slots.length = Math.min(slots.length, us.length);
    let cx = 0, cy = 0; for (const u of us) { cx += u.x; cy += u.y; } cx /= us.length; cy /= us.length;
    // zachovat vzájemné rozložení: přiřazujeme podle relativní polohy
    const left = us.slice().sort((a, b) => hypot(b.x - cx, b.y - cy) - hypot(a.x - cx, a.y - cy));
    for (const u of left) {
      let best = 0, bd = 1e9; const rx = clamp(u.x - cx, -5, 5) + x, ry = clamp(u.y - cy, -5, 5) + y;
      slots.forEach((s, i) => { if (taken.has(i)) return; const d = hypot(s[0] - rx, s[1] - ry); if (d < bd) { bd = d; best = i; } });
      if (slots.length >= us.length) taken.add(best);
      this.order(u, { t: type, x: slots[best][0], y: slots[best][1] }, add);
    }
  },

  // --- rychlost -------------------------------------------------------------------
  speedOf(u) {
    const t = this.time, d = u.def;
    if (u.stunT > t || u.dug || u.sieged || u.burrowed || u.fuseT) return 0;
    let s = d.speed;
    if (!d.air) {
      const g = this.tile(u.x, u.y), sand = g === T_SAND || g === T_DUNE;
      if (g === T_DUNE && !d.hover) s *= 0.82; else if (g === T_ROCK) s *= d.hover ? 0.85 : 1.08;
      if (sand && u.owner >= 0) { s *= this.players[u.owner].mod.sandSpeed || 1; if (u.type === 'skiff') s *= 1.25; }
    }
    if (u.nitroT > t) s *= 2; if (u.stimT > t) s *= 1.5; if (u.ambushT > t) s *= 1.3; if (u.overT > t) s *= 1.25;
    if (u.slowT > t) s *= 0.5; if (u.paraT > t) s *= 0.6;
    if (u.cargo > 0) s *= 1 - 0.15 * (u.cargo / HARV_CAP);
    return s;
  },

  updateUnit(u, dt) {
    u.px = u.x; u.py = u.y; u.pAng = u.ang; u.pT = u.tAng; u.moving = false;
    const t = this.time;
    if (u.carried) return;
    if (u.convT && u.convT < t) this.revert(u);
    if (u.def.worm) return this.updateWorm(u, dt);
    if (u.cd > 0) u.cd -= dt;
    if (u.cool > 0) u.cool -= dt * (u.stimT > t ? 2 : 1) * (u.drumT > t ? 1.3 : 1);
    // regenerace
    let reg = 0;
    if (u.owner >= 0 && u.def.cat === 'veh') reg += this.players[u.owner].mod.regen || 0;
    if (u.vet >= 2) reg += 0.006;
    if (reg && t - u.hitT > 4 && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * reg * dt);
    if (u.paraT > t) this.tickParasite(u, dt);
    if (u.stunT > t) { u.sp = 0; if (u.def.air) u.z = Math.max(0.35, u.z - dt * 0.5); return this.updateCloak(u); }
    if (u.def.air && u.z < 1) u.z = Math.min(1, u.z + dt * 0.6);
    if (u.fuseT && t > u.fuseT) return this.kill(u, null);
    if (u.dash) { this.updateDash(u, dt); return; }

    if (u.def.carry) this.updateCarry(u, dt);
    else if (u.def.harvest && u.hs) this.updateHarv(u, dt);
    else this.updateOrder(u, dt);

    if (u.def.air) this.moveAir(u, dt); else this.moveGround(u, dt);
    if (u.type === 'drummer' && this.tick % 15 === u.id % 15) {
      this.eachNear(u.x, u.y, 4, o => { if (this.teamOf(o.owner) === this.teamOf(u.owner) && !o.def.air) { o.drumT = t + 0.8; o.hp = Math.min(o.maxHp, o.hp + 2.5); } });
      if (this.tick % 45 === (u.id % 3) * 15) this.emit('drum', { u });
    }
    if (u.autocast && this.tick % 14 === u.id % 14) this.tryAutocast(u);
    this.updateCloak(u);
    // kořenné výrony
    if (!u.def.air && this.tick % 6 === u.id % 6) for (const b of this.blooms) if (!b.dead && hypot(b.x - u.x, b.y - u.y) < 0.7) this.popBloom(b, u);
  },
  popBloom(b) {
    b.dead = true; const N = this.W;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = hypot(x, y), tx = Math.floor(b.x) + x, ty = Math.floor(b.y) + y, r = 3.2 + rnd(1);
      if (d > r || tx < 0 || ty < 0 || tx >= N || ty >= this.H) continue;
      const i = ty * N + tx; if (this.terrain[i] !== T_SAND && this.terrain[i] !== T_DUNE) continue;
      this.terrain[i] = T_SAND; this.spice[i] += 260 * (1 - d / (r + 1)); this.dirtySpice.add(i);
    }
    this.emit('bloom', { x: b.x, y: b.y });
    this.eachNear(b.x, b.y, 1.2, o => { if (!o.def.worm) this.damage(o, 60, 'siege', null); });
    // výron se časem objeví jinde
    this.after(rnd(80, 140), () => {
      for (let t = 0; t < 60; t++) {
        const x = 3 + ((Math.random() * (this.W - 6)) | 0), y = 3 + ((Math.random() * (this.H - 6)) | 0), i = y * this.W + x;
        if ((this.terrain[i] === T_SAND || this.terrain[i] === T_DUNE) && !this.spice[i] && !this.bldAt[i]) { b.x = x + 0.5; b.y = y + 0.5; b.dead = false; return; }
      }
    });
  },
  updateCloak(u) {
    const t = this.time;
    let c = false;
    if (u.burrowed) c = true;
    else if (u.def.cloak) c = t > u.revealT;
    else if (u.def.sandCloak) c = t > u.revealT && !u.moving && this.onSand(u);
    if (u.ambushT > t) c = true;
    if (!c && u.owner >= 0) for (const z of this.zones) if (z.kind === 'storm' && this.teamOf(z.owner) === this.teamOf(u.owner) && hypot(z.x - u.x, z.y - u.y) < z.r) { c = true; break; }
    if (u.stunT > t) c = false;
    u.cloaked = c;
  },

  // --- vyhodnocení rozkazu ----------------------------------------------------------
  updateOrder(u, dt) {
    const o = u.ord, armed = !!u.def.weapon;
    if (!o) {
      if (u.def.harvest && this.spice[this.idx(u.x, u.y)] > 5 && !u.path) { u.hs = 'dig'; return; }
      if (armed) this.guard(u, dt); else this.relaxTurret(u, dt);
      return;
    }
    switch (o.t) {
      case 'move':
        if (armed && (u.def.turret || u.def.air || u.type === 'skiff')) this.fireOnMove(u, dt); else this.relaxTurret(u, dt);
        break;
      case 'amove': {
        if (!armed) break;
        const tg = this.acquire(u, this.sightOf(u) + 0.5);
        if (tg) { this.engage(u, tg, dt); u.wasEng = true; }
        else { if (u.wasEng || (!u.path && !u.pend)) { u.wasEng = false; if (hypot(u.x - o.x, u.y - o.y) < 1.2) this.done(u); else this.goTo(u, o.x, o.y); } this.relaxTurret(u, dt); }
        break;
      }
      case 'attack': {
        const tg = this.get(o.id);
        if (!tg || tg.dead || !this.canSee(this.teamOf(u.owner), tg) || !this.enemies(u.owner, tg.owner) || (armed && !this.canHit(u, tg))) { this.done(u); break; }
        if (armed) this.engage(u, tg, dt); else this.done(u);
        break;
      }
      case 'capture': case 'c4': {
        const b = this.get(o.id);
        if (!b || b.dead || !this.enemies(u.owner, b.owner)) { this.done(u); break; }
        if (this.distTo(u, b) < 0.75) { if (o.t === 'capture') this.capture(u, b); else { this.castNow(u, { id: b.id }); this.done(u); } }
        else if (!u.path && !u.pend) this.goTo(u, b.x, b.y);
        break;
      }
      case 'repair': {
        const b = this.get(o.id); if (!b || b.dead) { this.done(u); break; }
        if (dist(u, b) < 1.5) { u.path = null; if (u.hp >= u.maxHp) { this.done(u); if (b.rally) this.goTo(u, b.rally.x, b.rally.y); } }
        else if (!u.path && !u.pend) this.goTo(u, b.x + rnd(-0.6, 0.6), b.y + rnd(-0.6, 0.6));
        break;
      }
      case 'ability': {
        const A = ABILITIES[u.def.ab];
        let tx = o.x, ty = o.y;
        if (o.id) { const e = this.get(o.id); if (!e || e.dead) { this.done(u); break; } tx = e.x; ty = e.y; if (e.isB) { const q = this.distTo(u, e); if (q <= A.range) { this.castNow(u, o); this.done(u); break; } } }
        if (hypot(u.x - tx, u.y - ty) <= A.range) { this.castNow(u, o); if (!u.dash) this.done(u); }
        else if (u.def.air) { u.path = [tx, ty]; u.pi = 0; }
        else if (!u.path && !u.pend) this.goTo(u, tx, ty);
        else if (this.tick % 30 === 0 && o.id) this.goTo(u, tx, ty);
        break;
      }
    }
  },
  idx(x, y) { return clamp(Math.floor(y), 0, this.H - 1) * this.W + clamp(Math.floor(x), 0, this.W - 1); },
  capture(u, b) {
    const old = b.owner, p = this.players[u.owner], op = this.players[old];
    u.dead = true; this.ents.delete(u.id);
    b.owner = u.owner; b.repairing = false; b.rally = null;
    if (op.primary[b.type] === b.id) this.fixPrimary(op, b.type);
    if (b.def.makes && !p.primary[b.type]) p.primary[b.type] = b.id;
    this.updatePower(); this.emit('captured', { b, old, by: u.owner });
  },
  revert(u) {
    u.convT = 0; if (u.origOwner === undefined) return;
    u.owner = u.origOwner; u.origOwner = undefined; this.stop(u); u.autocast = true;
    if (u.def.harvest) u.hs = 'find';
    this.emit('reverted', { u });
  },
  convert(u, owner, dur) {
    if (u.def.worm || u.def.arm === 'inf' || u.def.air) return;
    if (u.origOwner === undefined) u.origOwner = u.owner;
    if (u.origOwner === owner) return this.revert(u);
    this.stop(u); u.owner = owner; u.convT = this.time + dur; u.autocast = true;
    if (u.sieged) u.sieged = false;
    this.emit('converted', { u });
  },

  // --- pozemní pohyb ------------------------------------------------------------------
  moveGround(u, dt) {
    const max = this.speedOf(u), p = u.path, inf = u.def.arm === 'inf';
    let want = 0, dx = 0, dy = 0;
    if (p && max > 0 && !u.hold) {
      let wx = p[u.pi], wy = p[u.pi + 1]; const last = u.pi >= p.length - 2;
      dx = wx - u.x; dy = wy - u.y; let d = hypot(dx, dy);
      if (d < (last ? 0.12 : 0.34)) {
        u.pi += 2;
        if (u.pi >= p.length) { this.arrived(u); }
        else { dx = p[u.pi] - u.x; dy = p[u.pi + 1] - u.y; d = hypot(dx, dy); }
      }
      if (u.path && d > 1e-4) {
        dx /= d; dy /= d; want = 1;
        // vyhýbání stojícím spojencům před námi
        let sx = 0, sy = 0;
        this.eachNear(u.x + dx * 0.55, u.y + dy * 0.55, 0.62, o => {
          if (o === u || o.def.air || o.def.worm || o.burrowed) return;
          if (u.def.crush && o.arm === 'inf' && this.enemies(u.owner, o.owner)) return;
          const ox = o.x - u.x, oy = o.y - u.y, side = ox * -dy + oy * dx;
          const k = o.moving ? 0.35 : 0.85, s = side > 0 || (side === 0 && u.id & 1) ? -1 : 1;
          sx += -dy * s * k; sy += dx * s * k;
        });
        dx += sx; dy += sy; const n = hypot(dx, dy) || 1; dx /= n; dy /= n;
        if (last && d < 0.5) want = Math.max(0.35, d / 0.5);
      }
    }
    if (want) {
      const da = Math.atan2(dy, dx), diff = Math.abs(angDiff(u.ang, da));
      u.ang = inf ? turnTo(u.ang, da, 12 * dt) : turnTo(u.ang, da, u.def.trn * (u.nitroT > this.time ? 1.6 : 1) * dt);
      let f = inf ? 1 : clamp(Math.cos(diff) * 1.25, u.def.arm === 'light' ? 0.25 : 0, 1);
      const target = max * want * f;
      u.sp = inf ? target : u.sp + clamp(target - u.sp, -max * 5 * dt, max * 2.6 * dt);
      const hx = inf ? dx : Math.cos(u.ang), hy = inf ? dy : Math.sin(u.ang);
      this.tryMove(u, hx * u.sp * dt, hy * u.sp * dt);
      u.moving = u.sp > 0.05; u.walk += u.sp * dt;
      // zaseknutí
      if (this.time - u.lt > 0.9) {
        if (hypot(u.x - u.lx, u.y - u.ly) < max * 0.14) {
          u.stuck++;
          const near = hypot(u.gx - u.x, u.gy - u.y);
          if (near < 0.9 + u.stuck * 0.45) this.arrived(u);
          else if (u.stuck > 1) { if (u.stuck > 9) this.arrived(u); else this.goTo(u, u.gx, u.gy); }
        } else if (u.stuck > 0) u.stuck -= 0.5;
        u.lx = u.x; u.ly = u.y; u.lt = this.time;
      }
    } else { u.sp = Math.max(0, u.sp - max * 6 * dt - 0.02); if (u.sp > 0.1 && !inf) this.tryMove(u, Math.cos(u.ang) * u.sp * dt, Math.sin(u.ang) * u.sp * dt); }
    // rozestupy a přejíždění pěchoty
    if (u.burrowed) return;
    this.eachNear(u.x, u.y, u.r + 0.5, o => {
      if (o === u || o.def.air || o.def.worm || o.burrowed) return;
      const ox = u.x - o.x, oy = u.y - o.y, d = hypot(ox, oy) || 0.01, m = (u.r + o.r) * 0.95;
      if (d >= m) return;
      if (this.enemies(u.owner, o.owner)) {
        if (o.def.crush && o.moving && u.arm === 'inf' && d < o.r) { this.damage(u, 400 * dt, 'true', o); return; }
        if (u.def.crush && u.moving && o.arm === 'inf') return;
      }
      // zakotvené jednotky neuhýbají
      if (u.dug || u.sieged || u.fuseT || (u.hs === 'unload')) return;
      let k = (m - d) * (u.moving && !o.moving ? 0.25 : 0.5) * (o.arm !== 'inf' && inf ? 1.4 : 1) * (!inf && o.arm === 'inf' ? 0.3 : 1);
      k = Math.min(k, 2.2 * dt);
      this.tryMove(u, (ox / d) * k, (oy / d) * k);
    });
    // vytlačení z budov
    if (this.blockedAt(u.x, u.y)) {
      const f = this.pf.nearestFree(Math.floor(u.x), Math.floor(u.y), 8);
      if (f) { const ax = f[0] + 0.5 - u.x, ay = f[1] + 0.5 - u.y, d = hypot(ax, ay) || 1; const k = Math.min(d, 2.5 * dt); u.x += (ax / d) * k; u.y += (ay / d) * k; }
    }
  },
  tryMove(u, dx, dy) {
    const m = 0.18;
    const nx = u.x + dx, ny = u.y + dy;
    if (this.blockedAt(u.x, u.y)) { u.x = nx; u.y = ny; return; }
    if (!this.blockedAt(nx + Math.sign(dx) * m, u.y)) u.x = clamp(nx, 0.3, this.W - 0.3);
    if (!this.blockedAt(u.x, ny + Math.sign(dy) * m)) u.y = clamp(ny, 0.3, this.H - 0.3);
  },
  moveAir(u, dt) {
    const max = this.speedOf(u); let tx, ty, go = false;
    if (u.path) {
      tx = u.path[0]; ty = u.path[1]; go = true;
      if (hypot(tx - u.x, ty - u.y) < (u.def.carry ? 0.16 : 0.5)) { u.path = null; go = false; if (u.fly) u.fly = null; else this.arrived(u); }
    }
    if (go) {
      const d = hypot(tx - u.x, ty - u.y), a = Math.atan2(ty - u.y, tx - u.x), diff = Math.abs(angDiff(u.ang, a));
      u.ang = turnTo(u.ang, a, u.def.trn * dt * (d < 1.5 ? 1.8 : 1));
      const f = Math.max(d < 2 && diff > 0.6 ? 0.12 : 0.35, Math.cos(diff)) * (u.fly || u.ord && u.ord.t === 'attack' ? 1 : clamp(d / 1.6, 0.18, 1));
      u.sp += clamp(max * f - u.sp, -max * 2.4 * dt, max * 1.6 * dt); u.moving = true;
    } else u.sp = Math.max(0, u.sp - max * 1.8 * dt);
    u.x = clamp(u.x + Math.cos(u.ang) * u.sp * dt, 0.3, this.W - 0.3); u.y = clamp(u.y + Math.sin(u.ang) * u.sp * dt, 0.3, this.H - 0.3);
    this.eachNear(u.x, u.y, 0.8, o => {
      if (o === u || !o.def.air || u.task || o.task) return; const ox = u.x - o.x, oy = u.y - o.y, d = hypot(ox, oy) || 0.01; if (d < 0.8) { u.x += (ox / d) * dt * 0.9; u.y += (oy / d) * dt * 0.9; }
    });
    u.walk += dt;
  },

  // --- kombajn --------------------------------------------------------------------------
  freeDock(u) { if (u.dockId) { const b = this.get(u.dockId); if (b && b.dock === u.id) b.dock = 0; u.dockId = 0; } },
  // mapa ohrožení pro těžbu: známé nepřátelské budovy, viditelné jednotky a místa nedávných útoků
  threatMap(o) {
    const C = (this.thr = this.thr || {}), c = C[o]; if (c && this.time - c.t < 2) return c.m;
    const { W, H } = this, m = c ? c.m.fill(0) : new Float32Array(W * H), T = this.teamOf(o), ai = this.players[o].ai;
    const put = (x, y, r, v) => { for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(W - 1, x + r); i++) { const d = hypot(i + 0.5 - x, j + 0.5 - y); if (d < r) { const k = j * W + i; m[k] = Math.min(150, m[k] + v * (1.2 - 0.7 * d / r)); } } };
    for (const b of this.blds) if (!b.dead && this.enemies(o, b.owner) && (ai || this.expl[T][this.idx(b.x, b.y)])) { const w = WEAPONS[b.def.weapon]; put(b.x, b.y, w ? w.range + 3 : 9, w ? 80 : 40); }
    for (const e of this.units) if (!e.dead && !e.def.worm && e.def.weapon && this.enemies(o, e.owner) && this.canSee(T, e)) put(e.x, e.y, WEAPONS[e.def.weapon].range + 3, 18);
    for (const d of (this.danger && this.danger[o]) || []) if (d.t > this.time) put(d.x, d.y, 8, 60);
    C[o] = { t: this.time, m }; return m;
  },
  threatAt(o, x, y) { return this.threatMap(o)[this.idx(x, y)]; },
  findSpice(u, cx, cy, maxR) {
    const { W, H } = this; let best = -1, bs = 1e9;
    const ref = this.nearestRef(u);
    const taken = new Set(); for (const o of this.units) if (o !== u && !o.dead && o.def.harvest && o.spot) taken.add(this.idx(o.spot.x, o.spot.y));
    const R = Math.min(maxR || 999, Math.max(W, H));
    const team = u.owner >= 0 ? this.expl[this.teamOf(u.owner)] : null, thr = u.owner >= 0 ? this.threatMap(u.owner) : null;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, cx + R); x++) {
      const i = y * W + x; if (this.spice[i] < 8 || this.block[i] || taken.has(i)) continue;
      const known = !team || team[i];
      let s = hypot(x + 0.5 - cx, y + 0.5 - cy) - Math.min(this.spice[i], 400) / 400;
      if (ref) s += hypot(x - ref.x, y - ref.y) * (R > 20 ? 0.8 : 0.25);
      if (!known) s += 25;
      // bezpečí je důležitější než vzdálenost; počítá se i cesta k rafinerii
      if (thr) { s += thr[i] * 3; if (ref && s < bs) s += Math.max(this.threatAt(u.owner, lerp(x, ref.x, 0.33), lerp(y, ref.y, 0.33)), this.threatAt(u.owner, lerp(x, ref.x, 0.67), lerp(y, ref.y, 0.67))); }
      if (s < bs) { bs = s; best = i; }
    }
    return best < 0 ? null : { x: (best % W) + 0.5, y: ((best / W) | 0) + 0.5 };
  },
  nearestRef(u) {
    let best = null, bd = 1e9;
    for (const b of this.blds) if (!b.dead && b.owner === u.owner && b.type === 'refinery' && b.build >= 1) {
      let d = dist(u, b) + (b.dock && b.dock !== u.id ? 5 : 0);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  },
  dockPos(b) { return { x: b.tx + 1.5, y: b.ty + b.def.h + 0.45 }; },
  updateHarv(u, dt) {
    const p = this.players[u.owner];
    if (this.tick % 10 === u.id % 10 && u.hs !== 'flee' && u.hs !== 'unload' && !p.mod.wormSafe && this.onSand(u)) {
      // červ jde po nás: na skálu!
      if (this.units.some(w => w.def.worm && !w.dead && w.ws === 'hunt' && w.prey === u.id && dist(w, u) < 9)) {
        const f = this.pf.nearestFree(Math.floor(u.x), Math.floor(u.y), 9, (x, y) => this.terrain[y * this.W + x] === T_ROCK);
        if (f) { u.hs = 'flee'; u.retry = this.time + 14; this.goTo(u, f[0] + 0.5, f[1] + 0.5); }
      }
    }
    // pole se stalo nebezpečným: najít jiné (ruční rozkaz hráče respektujeme)
    if (this.tick % 30 === u.id % 30 && (u.hs === 'go' || u.hs === 'dig') && !u.forced && u.spot && this.time > (u.riskT || 0) && this.threatAt(u.owner, u.spot.x, u.spot.y) >= 40) { u.spot = null; u.path = null; u.hs = u.cargo > HARV_CAP * 0.3 ? 'back' : 'find'; u.retry = 0; }
    switch (u.hs) {
      case 'flee': if (this.time > u.retry || (!u.path && !u.pend && this.time > u.retry - 6)) { u.hs = u.cargo > HARV_CAP * 0.6 ? 'back' : 'find'; u.retry = 0; } return;
      case 'find': {
        if (u.retry > this.time) return;
        if (u.cargo >= HARV_CAP * 0.95) { u.hs = 'back'; return; }
        let s = u.spot && this.findSpice(u, u.x, u.y, 6); if (s && !u.forced && this.threatAt(u.owner, s.x, s.y) >= 40) s = null;
        if (!s) { const c = (!u.spot || this.threatAt(u.owner, u.spot.x, u.spot.y) >= 40 ? this.nearestRef(u) : u.spot) || u; u.forced = false; s = this.findSpice(u, c.x, c.y); if (s && this.threatAt(u.owner, s.x, s.y) >= 40) u.riskT = this.time + 25; }
        if (!s) { u.retry = this.time + 4; if (u.cargo > 20) u.hs = 'back'; else if (u.owner >= 0) this.warn(p, 'nospice', 'Kombajn nemůže najít koření', u, 60); return; }
        u.spot = s; u.hs = 'go'; this.goTo(u, s.x, s.y); u.ord = null; return;
      }
      case 'go': {
        const s = u.spot; if (!s) { u.hs = 'find'; return; }
        if (u.dockId) this.freeDock(u);
        if (hypot(u.x - s.x, u.y - s.y) < 0.4) { u.path = null; u.hs = 'dig'; u.ord = null; return; }
        if (this.tick % 20 === u.id % 20 && this.spice[this.idx(s.x, s.y)] < 5) { u.hs = 'find'; return; }
        if (!u.path && !u.pend) { u.miss = (u.miss || 0) + 1; if (u.miss > 3) { u.miss = 0; u.spot = null; u.retry = this.time + 1; u.hs = this.spice[this.idx(u.x, u.y)] > 5 ? 'dig' : 'find'; } else this.goTo(u, s.x, s.y); }
        return;
      }
      case 'dig': {
        const i = this.idx(u.x, u.y); u.path = null;
        if (u.cargo >= HARV_CAP) { u.hs = 'back'; return; }
        const a = Math.min(this.spice[i], 26 * (u.overT > this.time ? 2.5 : 1) * dt, HARV_CAP - u.cargo);
        if (this.spice[i] < 1) { this.spice[i] = 0; this.dirtySpice.add(i); u.hs = 'find'; return; }
        const b4 = (this.spice[i] / 40) | 0; this.spice[i] -= a; u.cargo += a; u.digT = this.time;
        if (((this.spice[i] / 40) | 0) !== b4) this.dirtySpice.add(i);
        return;
      }
      case 'back': {
        const b = this.nearestRef(u);
        if (!b) { u.path = null; this.warn(p, 'noref', 'Kombajn nemá kam vyložit koření', u, 40); return; }
        const d = this.dockPos(b);
        if (b.dock && b.dock !== u.id) {
          const o = this.get(b.dock); if (!o || o.dead || o.dockId !== b.id) b.dock = 0;
          else { // čekání ve frontě
            if (hypot(u.x - d.x, u.y - d.y) > 3.2) { if (!u.path && !u.pend) this.goTo(u, d.x + rnd(-1.5, 1.5), d.y + 1.8); } else u.path = null;
            return;
          }
        }
        if (hypot(u.x - d.x, u.y - d.y) < 4) { b.dock = u.id; u.dockId = b.id; }
        if (hypot(u.x - d.x, u.y - d.y) < 0.35) { u.path = null; b.dock = u.id; u.dockId = b.id; u.hs = 'unload'; u.ord = null; return; }
        if (!u.path && !u.pend) { u.miss = (u.miss || 0) + 1; this.goTo(u, d.x, d.y); }
        else if (u.path && hypot(u.gx - d.x, u.gy - d.y) > 0.3 && hypot(u.x - d.x, u.y - d.y) < 4) this.goTo(u, d.x, d.y);
        return;
      }
      case 'unload': {
        const b = this.get(u.dockId); if (!b || b.dead) { u.dockId = 0; u.hs = 'back'; return; }
        const d = this.dockPos(b); u.x = lerp(u.x, d.x, 0.1); u.y = lerp(u.y, d.y, 0.1);
        u.ang = turnTo(u.ang, -Math.PI / 2, 3 * dt);
        const a = Math.min(u.cargo, 170 * dt); u.cargo -= a;
        const v = a * (p.mod.spice || 1) * p.income; p.stats.mined += v; b.workT = this.time;
        if (p.credits < p.cap) p.credits = Math.min(p.cap, p.credits + v); else this.warn(p, 'silo', 'Sila jsou plná, postavte další', b, 45);
        if (u.cargo <= 0.5) { u.cargo = 0; u.hs = 'find'; this.freeDock(u); }
        return;
      }
    }
  },
  warn(p, key, msg, at, gap = 25) {
    if (this.time - (p.lastWarn[key] ?? -999) < gap) return;
    p.lastWarn[key] = this.time; this.emit('warn', { p, key, msg, x: at && at.x, y: at && at.y });
  },

  // --- transportér -------------------------------------------------------------------------
  updateCarry(u, dt) {
    if (u.ord && u.ord.t === 'move' && !u.task) return;
    const k = u.task;
    if (!k) {
      if (this.tick % 10 !== u.id % 10) return;
      let best = null, bs = 0;
      for (const h of this.units) {
        if (h.dead || h.owner !== u.owner || !h.def.harvest || h.carried || h.liftBy || !h.hs) continue;
        const danger = !this.players[h.owner].mod.wormSafe && this.onSand(h) && this.units.some(w => w.def.worm && !w.dead && w.ws === 'hunt' && w.prey === h.id && dist(w, h) < 9);
        let s = 0, to = null;
        if (danger) { s = 100; to = 'back'; }
        else if (h.hs === 'back') { const b = this.nearestRef(h); if (b) { s = dist(h, b); to = 'back'; } }
        else if (h.hs === 'go' && h.spot) { s = dist(h, h.spot); to = 'go'; }
        if (s < 7.5) continue;
        s -= dist(u, h) * 0.3; if (s > bs) { bs = s; best = { h: h.id, to, ph: 0 }; }
      }
      if (best) { u.task = best; this.get(best.h).liftBy = u.id; u.ord = null; }
      else { const b = this.nearestRef(u); if (b && dist(u, b) > 3.5 && !u.path) u.path = [b.x + rnd(-1.5, 1.5), b.y - 1.5], u.pi = 0; }
      return;
    }
    const h = this.get(k.h);
    if (!h || h.dead || h.owner !== u.owner) { u.task = null; u.path = null; if (h) { h.carried = 0; h.liftBy = 0; } return; }
    if (k.ph === 0) {
      if (!h.hs || h.hs === 'unload') { h.liftBy = 0; u.task = null; return; }
      if (hypot(u.x - h.x, u.y - h.y) < 0.45) { k.ph = 1; h.carried = u.id; h.path = null; h.pend = false; u.sp *= 0.3; this.emit('pickup', { x: u.x, y: u.y }); return; }
      u.path = [h.x, h.y]; u.pi = 0;
    } else {
      let d;
      if (k.to === 'back') { const b = this.nearestRef(h); if (!b) d = { x: u.x, y: u.y }; else { d = this.dockPos(b); if (b.dock && b.dock !== h.id) d = { x: d.x + 1.6, y: d.y + 1.2 }; } }
      else d = h.spot || { x: u.x, y: u.y };
      if (!k.d || k.to === 'back') k.d = d;
      if (hypot(u.x - k.d.x, u.y - k.d.y) < 0.3) {
        const f = this.pf.nearestFree(Math.floor(u.x), Math.floor(u.y), 5);
        h.carried = 0; h.liftBy = 0; h.x = h.px = u.x; h.y = h.py = u.y; h.ang = u.ang; h.path = null; h.pend = false; h.sp = 0;
        if (this.blockedAt(h.x, h.y) && f) { h.x = h.px = f[0] + 0.5; h.y = h.py = f[1] + 0.5; }
        if (h.hs === 'back' && k.to === 'back') h.hs = h.cargo > 30 ? 'back' : 'find';
        else if (k.to === 'back') h.hs = h.cargo > 30 ? 'back' : 'find';
        u.task = null; u.path = null; this.emit('drop', { x: u.x, y: u.y }); return;
      }
      u.path = [k.d.x, k.d.y]; u.pi = 0;
      h.x = h.px = u.x; h.y = h.py = u.y; h.ang = h.pAng = u.ang;
    }
  },

  // --- písečný červ ---------------------------------------------------------------------------
  vibration(e) {
    if (e.def.air || e.carried || e.def.worm || !this.onSand(e) || e.owner < 0) return 0;
    if (this.players[e.owner].mod.wormSafe || e.burrowed) return 0;
    let v = e.arm === 'inf' ? 0.35 : e.arm === 'light' ? 0.8 : 1.2; if (e.def.harvest) v = 1.3;
    if (!e.moving && !(e.digT > this.time - 1)) v *= 0.4; if (e.overT > this.time) v *= 3; if (e.def.hover) v *= 0.4;
    return v;
  },
  updateWorm(w, dt) {
    const t = this.time, tame = w.tame !== undefined, act = tame ? WORM_ACT.normal : this.wormAct;
    if (tame && t > w.tameT && w.ws !== 'dive') { w.ws = 'dive'; w.wt = t + 1.4; this.emit('wormDive', { x: w.x, y: w.y }); }
    if (w.ws === 'dive') { if (t > w.wt) { if (tame) { w.dead = true; this.ents.delete(w.id); } else { w.ws = 'sleep'; w.under = true; w.wt = t + rnd(60, 100) * act.wait; } } return; }
    if (w.ws === 'sleep') { w.under = true; w.hp = Math.min(w.maxHp, w.hp + 25 * dt); if (t > w.wt) { w.ws = 'roam'; w.wt = t; } return; }
    if (w.ws === 'eat') {
      w.under = false; w.sp = 0;
      if (w.wt - t < WORM_EAT - WORM_SNAP && w.prey) {
        const e = this.get(w.prey); w.prey = 0;
        if (e && !e.dead && !e.carried && dist(e, w) < 1.5) { this.emit('eaten', { u: e, w }); if (e.owner >= 0) this.players[e.owner].stats.lost++; if (w.tame !== undefined && w.tame !== e.owner) this.players[w.tame].stats.killed++; e.dead = true; e.eaten = true; this.ents.delete(e.id); w.meals = (w.meals || 0) + 1; }
      }
      if (t > w.wt) {
        const L = WORM_LAND[w.side], q = this.tile(w.x + L[0], w.y + L[1]); if (q === T_SAND || q === T_DUNE) { w.x = w.px = w.x + L[0]; w.y = w.py = w.y + L[1]; w.ang = Math.atan2(L[1], L[0]); }
        if (tame) { w.ws = 'roam'; w.wt = 0; } else { w.ws = w.meals >= 2 ? 'dive' : 'sleep'; w.wt = t + (w.ws === 'dive' ? 1.2 : rnd(50, 90) * act.wait); w.meals %= 2; } }
      return;
    }
    if (w.hp < w.maxHp * 0.35 && !tame) { w.ws = 'dive'; w.wt = t + 1.2; w.hp = w.maxHp * 0.4; this.emit('wormDive', { x: w.x, y: w.y }); return; }
    w.under = t - (w.surfT || -9) > 1.2 && !(w.ws === 'hunt' && w.close);
    // výběr kořisti
    if (this.tick % 20 === w.id % 20) {
      let best = null, bs = 0; const R = tame ? 14 : 9 * act.range;
      if (t > w.wt) this.eachNear(w.x, w.y, R, e => {
        if (tame) { if (e.def.air || e.def.worm || !this.onSand(e) || !this.enemies(w.tame, e.owner)) return; }
        const v = tame ? 1 : this.vibration(e); if (!v) return;
        const s = v / (3 + dist(e, w)); if (s > bs) { bs = s; best = e; }
      });
      if (best && bs > 0.05 / act.range) { if (w.ws !== 'hunt') { w.ws = 'hunt'; for (const p of this.players) if (p.id === best.owner) this.warn(p, 'worm', 'Pozor, písečný červ!', best, 14); } w.prey = best.id; }
      else { w.ws = 'roam'; w.prey = 0; }
    }
    let gx = w.rx, gy = w.ry;
    if (w.ws === 'hunt') {
      const e = this.get(w.prey);
      if (!e || e.dead || e.carried || !this.onSand(e)) { w.ws = 'roam'; w.prey = 0; w.close = false; if (!tame) w.wt = t + 9 * act.wait; return; }
      gx = e.x; gy = e.y; const d = dist(e, w); w.close = d < 2.4;
      if (d < 0.8) { w.ws = 'eat'; w.wt = t + WORM_EAT; w.under = false; w.surfT = t; w.close = false; w.x = lerp(w.x, e.x, 0.5); w.y = lerp(w.y, e.y, 0.5); e.stunT = Math.max(e.stunT, t + 1.2);
        const ok = WORM_LAND.map(L => [T_SAND, T_DUNE].includes(this.tile(w.x + L[0], w.y + L[1]))), pr = Math.cos(w.ang) >= 0 ? 0 : 1; w.side = ok[pr] || !ok[1 - pr] ? pr : 1 - pr; // převalí se tam, kde je písek
        this.emit('wormBite', { x: w.x, y: w.y }); return; }
    } else {
      w.close = false;
      if (gx === undefined || hypot(gx - w.x, gy - w.y) < 1 || t > w.rt) {
        for (let k = 0; k < 30; k++) {
          const a = rnd(TAU), r = rnd(4, 14); gx = clamp((tame ? w.hx : w.x) + Math.cos(a) * r * (tame ? 0.4 : 1), 2, this.W - 2); gy = clamp((tame ? w.hy : w.y) + Math.sin(a) * r * (tame ? 0.4 : 1), 2, this.H - 2);
          const q = this.tile(gx, gy); if (q === T_SAND || q === T_DUNE) break;
        }
        w.rx = gx; w.ry = gy; w.rt = t + 9;
      }
    }
    const a = Math.atan2(gy - w.y, gx - w.x); w.ang = turnTo(w.ang, a, w.def.trn * (w.close ? 2 : 1) * dt);
    // u kořisti zpomalí podle odchylky směru, jinak by kolem ní jen kroužil
    const s = (w.close ? clamp(Math.cos(a - w.ang), 0.25, 1) : 1) * w.def.speed * (w.ws === 'hunt' ? 0.95 : 0.5) * (tame ? 1.45 : act.speed) * (w.stunT > t ? 0 : 1);
    for (const off of [0, 0.7, -0.7, 1.4, -1.4, 2.4]) {
      const nx = w.x + Math.cos(w.ang + off) * s * dt, ny = w.y + Math.sin(w.ang + off) * s * dt, q = this.tile(nx + Math.cos(w.ang + off) * 0.3, ny + Math.sin(w.ang + off) * 0.3);
      if (q === T_SAND || q === T_DUNE) { w.x = nx; w.y = ny; w.sp = s; w.moving = true; if (off) { w.ang += off * 0.1; w.rt = Math.min(w.rt || 0, t + 1); } break; }
    }
  },
});
