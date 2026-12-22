'use strict';
// ---------------------------------------------------------------------------
// Svět: stav hry, hráči, budovy, výroba, viditelnost. Bez závislosti na DOM.
// ---------------------------------------------------------------------------
const STEP = 1 / 30;
const NEUTRAL = -1;

class Player {
  constructor(id, cfg, W, H) {
    this.id = id; this.faction = cfg.faction; this.fac = FACTIONS[cfg.faction];
    this.ai = cfg.ai || null; this.team = cfg.team; this.color = cfg.color; this.name = cfg.name;
    this.credits = cfg.credits; this.income = cfg.ai ? DIFFS[cfg.ai].income : 1;
    this.prod = 0; this.use = 0; this.cap = 0; this.alive = true;
    this.queues = {}; for (const c of CATS) this.queues[c.id] = [];
    this.ready = { bld: null, def: null };
    this.primary = {}; this.superT = 0; this.superReady = false;
    this.stats = { built: 0, lost: 0, killed: 0, razed: 0, mined: 0, spent: 0 };
    this.lastHit = null; this.lastWarn = {};
    this.has = {};
  }
  get mod() { return this.fac.mod; }
  get lowPower() { return this.use > this.prod; }
}

class World {
  constructor(map, players, opts = {}) {
    this.map = map; this.W = map.W; this.H = map.H;
    this.terrain = map.terrain.slice(); this.spice = Float32Array.from(map.spice);
    const n = this.W * this.H;
    this.block = new Uint8Array(n); this.crowd = new Uint8Array(n); this.bldAt = new Int32Array(n);
    for (let i = 0; i < n; i++) if (this.terrain[i] === T_MOUNT) this.block[i] = 1;
    this.time = 0; this.nextId = 1; this.ents = new Map();
    this.units = []; this.blds = []; this.projs = []; this.zones = []; this.mines = []; this.timers = [];
    this.flybys = []; this.blooms = map.blooms.map(b => ({ x: b.x, y: b.y, dead: false }));
    this.players = players.map((c, i) => new Player(i, c, this.W, this.H));
    this.teams = 0; for (const p of this.players) this.teams = Math.max(this.teams, p.team + 1);
    this.vis = []; this.expl = [];
    for (let t = 0; t < this.teams; t++) { this.vis.push(new Uint8Array(n)); this.expl.push(new Uint8Array(n)); }
    this.head = new Int32Array(n).fill(-1);
    this.pf = new PathFinder(this); this.pathQ = [];
    this.listeners = []; this.dirtySpice = new Set();
    this.reveal = !!opts.reveal; this.over = false; this.winner = -1;
    this.stamps = {};
    this.opts = opts;

    this.players.forEach((p, i) => {
      const s = map.starts[i];
      this.addBuilding('yard', i, s.x - 1, s.y - 1, true);
      const toC = Math.atan2(this.H / 2 - s.y, this.W / 2 - s.x);
      ['inf', 'inf', 'trike', 'tank'].forEach((t, k) => {
        const a = toC + (k - 1.5) * 0.42;
        this.addUnit(t, i, s.x + 0.5 + Math.cos(a) * 3.6, s.y + 0.5 + Math.sin(a) * 3.6, toC);
      });
    });
    this.wormAct = WORM_ACT[opts.worms] || WORM_ACT.normal; if (opts.worms !== 'off') for (let k = 0; k < (map.worms | 0); k++) this.spawnWorm();
    this.updatePower(); this.updateVision(); this.ais = [];
  }

  on(f) { this.listeners.push(f); }
  emit(name, d) { for (const f of this.listeners) f(name, d); }
  after(t, fn) { this.timers.push({ t: this.time + t, fn }); }

  // --- dotazy --------------------------------------------------------------
  tile(x, y) { x = Math.floor(x); y = Math.floor(y); return x < 0 || y < 0 || x >= this.W || y >= this.H ? T_MOUNT : this.terrain[y * this.W + x]; }
  onSand(e) { const t = this.tile(e.x, e.y); return t === T_SAND || t === T_DUNE; }
  blocked(tx, ty) { return tx < 0 || ty < 0 || tx >= this.W || ty >= this.H || this.block[ty * this.W + tx] !== 0; }
  blockedAt(x, y) { return this.blocked(Math.floor(x), Math.floor(y)); }
  clearLine(x0, y0, x1, y1, r) {
    const dx = x1 - x0, dy = y1 - y0, L = hypot(dx, dy); if (L < 1e-4) return true;
    const n = Math.ceil(L / 0.3), px = (-dy / L) * r, py = (dx / L) * r;
    for (let i = 1; i <= n; i++) {
      const x = x0 + (dx * i) / n, y = y0 + (dy * i) / n;
      if (this.blockedAt(x + px, y + py) || this.blockedAt(x - px, y - py) || this.blockedAt(x, y)) return false;
    }
    return true;
  }
  get(id) { return id ? this.ents.get(id) || null : null; }
  teamOf(o) { return o === NEUTRAL ? -1 : this.players[o].team; }
  enemies(a, b) { if (a === b) return false; return this.teamOf(a) !== this.teamOf(b); }
  visibleTo(team, x, y) {
    if (this.reveal) return true;
    x = Math.floor(x); y = Math.floor(y);
    return x >= 0 && y >= 0 && x < this.W && y < this.H && this.vis[team][y * this.W + x] > 0;
  }
  // vidí tým danou entitu? (mlha + maskování)
  canSee(team, e) {
    if (!e.isB && this.teamOf(e.owner) === team) return true;
    if (e.isB) {
      if (this.teamOf(e.owner) === team || this.reveal) return true;
      for (let y = 0; y < e.def.h; y++) for (let x = 0; x < e.def.w; x++) if (this.vis[team][(e.tx > -1 ? (e.ty + y) * this.W + e.tx + x : 0)]) return true;
      return false;
    }
    if (e.under) return false;
    if (e.cloaked && !(e.detT > this.time)) return false;
    return this.visibleTo(team, e.x, e.y);
  }
  // vzdálenost od bodu k entitě (u budov k okraji)
  distTo(u, t) {
    if (t.isB) {
      const x = clamp(u.x, t.tx, t.tx + t.def.w), y = clamp(u.y, t.ty, t.ty + t.def.h);
      return hypot(u.x - x, u.y - y);
    }
    return Math.max(0, hypot(u.x - t.x, u.y - t.y) - (t.r || 0.3) * 0.7);
  }
  rebuildHash() {
    this.head.fill(-1);
    const us = this.units, W = this.W;
    for (let i = 0; i < us.length; i++) {
      const u = us[i]; if (u.dead || u.carried) { u.nx = -1; continue; }
      const c = clamp(Math.floor(u.y), 0, this.H - 1) * W + clamp(Math.floor(u.x), 0, W - 1);
      u.nx = this.head[c]; this.head[c] = i;
    }
  }
  eachNear(x, y, r, fn) {
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(this.W - 1, Math.floor(x + r));
    const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(this.H - 1, Math.floor(y + r)), r2 = r * r;
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      let i = this.head[ty * this.W + tx];
      while (i >= 0) {
        const u = this.units[i]; if (!u) break;
        const nx = u.nx;
        if (!u.dead && !u.carried) { const dx = u.x - x, dy = u.y - y; if (dx * dx + dy * dy <= r2) fn(u); }
        i = nx;
      }
    }
  }
  bldNear(x, y, r, fn) { for (const b of this.blds) if (!b.dead && this.distTo({ x, y }, b) <= r) fn(b); }

  // --- budovy ---------------------------------------------------------------
  addBuilding(type, owner, tx, ty, instant) {
    const def = BUILDINGS[type], p = this.players[owner];
    const hp = Math.round(def.hp * (p.mod.bldHp || 1));
    const b = { id: this.nextId++, isB: true, type, def, owner, tx, ty, x: tx + def.w / 2, y: ty + def.h / 2,
      hp, maxHp: hp, born: this.time, build: instant ? 1 : 0, cool: 0, tAng: Math.random() * TAU, ang: 0, r: Math.max(def.w, def.h) / 2,
      arm: 'bld', acq: Math.random() * 0.4, rally: null, repairing: false, dock: 0, flash: 0, hitT: -9, stunT: 0, vet: 0 };
    this.ents.set(b.id, b); this.blds.push(b);
    for (let y = 0; y < def.h; y++) for (let x = 0; x < def.w; x++) {
      const i = (ty + y) * this.W + tx + x;
      this.bldAt[i] = b.id; if (!def.walk) this.block[i] = 1;
      this.spice[i] = 0;
    }
    if (!def.walk) for (const u of this.units) if (!u.dead && !u.def.air && u.x > tx - 0.1 && u.x < tx + def.w + 0.1 && u.y > ty - 0.1 && u.y < ty + def.h + 0.1) {
      const f = this.pf.nearestFree(Math.floor(u.x), Math.floor(u.y), 6);
      if (f) { u.x = u.px = f[0] + 0.5; u.y = u.py = f[1] + 0.5; }
    }
    if (def.makes && !p.primary[type]) p.primary[type] = b.id;
    this.updatePower();
    this.emit('built', { b, instant });
    if (type === 'refinery') {
      const h = this.addUnit('harv', owner, tx + def.w / 2, ty + def.h + 0.5, Math.PI / 2);
      this.after(1.5, () => { if (!h.dead) h.hs = 'find'; });
    }
    return b;
  }
  removeBuilding(b) {
    b.dead = true; this.ents.delete(b.id);
    for (let y = 0; y < b.def.h; y++) for (let x = 0; x < b.def.w; x++) {
      const i = (b.ty + y) * this.W + b.tx + x; this.bldAt[i] = 0; this.block[i] = this.terrain[i] === T_MOUNT ? 1 : 0;
    }
    const p = this.players[b.owner];
    if (p.primary[b.type] === b.id) this.fixPrimary(p, b.type);
    this.updatePower();
  }
  fixPrimary(p, type) { const o = this.blds.find(x => !x.dead && x.owner === p.id && x.type === type); p.primary[type] = o ? o.id : 0; }
  canPlace(type, owner, tx, ty) {
    const d = BUILDINGS[type], W = this.W;
    let near = false;
    if (tx < 1 || ty < 1 || tx + d.w > W - 1 || ty + d.h > this.H - 1 - (d.exit ? 1 : 0)) return false;
    for (let y = 0; y < d.h + (d.exit ? 1 : 0); y++) for (let x = 0; x < d.w; x++) if (!this.tileOk(owner, tx + x, ty + y, y >= d.h)) return false;
    for (const b of this.blds) {
      if (b.dead) continue;
      if (b.def.exit && tx < b.tx + b.def.w && tx + d.w > b.tx && ty <= b.ty + b.def.h && ty + d.h > b.ty + b.def.h) return false;
      if (b.owner === owner && b.build >= 1) {
        const gx = Math.max(b.tx - (tx + d.w), tx - (b.tx + b.def.w), 0), gy = Math.max(b.ty - (ty + d.h), ty - (b.ty + b.def.h), 0);
        if (Math.max(gx, gy) <= 3) near = true;
      }
    }
    return near;
  }
  tileOk(owner, x, y, exitRow) {
    const i = y * this.W + x;
    if (x < 1 || y < 1 || x >= this.W - 1 || y >= this.H - 1) return false;
    if (this.bldAt[i] || this.terrain[i] === T_MOUNT) return false;
    if (exitRow) return true;
    if (this.terrain[i] !== T_ROCK || !this.expl[this.teamOf(owner)][i]) return false;
    let k = this.head[i];
    while (k >= 0) { const u = this.units[k]; if (!u) break; if (!u.dead && !u.def.air && this.enemies(owner, u.owner)) return false; k = u.nx; }
    return true;
  }
  updatePower() {
    for (const p of this.players) { p.prod = 0; p.use = 0; p.cap = 1000; p.has = {}; }
    for (const b of this.blds) {
      if (b.dead) continue;
      const p = this.players[b.owner];
      if (b.build < 1) { p.has['_' + b.type] = 1; continue; }
      if (b.def.power > 0) p.prod += Math.round(b.def.power * (0.5 + 0.5 * b.hp / b.maxHp)); else p.use -= b.def.power;
      p.cap += b.def.store || 0; p.has[b.type] = (p.has[b.type] || 0) + 1;
    }
  }
  sell(b) {
    const p = this.players[b.owner];
    const v = Math.round((b.type === 'yard' ? 1000 : b.def.cost) * 0.5 * (b.hp / b.maxHp));
    p.credits += v; this.removeBuilding(b); this.emit('sold', { b, v });
    return v;
  }

  // --- výroba ----------------------------------------------------------------
  // vrátí null, pokud lze stavět, jinak text důvodu; hidden = vůbec nezobrazovat
  why(p, id) {
    const d = BUILDINGS[id] || UNITS[id];
    if (d.fac && d.fac !== p.faction) return 'cizí frakce';
    const miss = [];
    if (d.isU && !p.has[d.from]) miss.push(BUILDINGS[d.from].name);
    for (const r of d.req || []) if (!p.has[r]) miss.push(BUILDINGS[r].name);
    if (d.isB && !p.has.yard && !miss.includes(BUILDINGS.yard.name)) miss.push(BUILDINGS.yard.name);
    return miss.length ? 'Vyžaduje: ' + miss.join(', ') : null;
  }
  enqueue(p, id, n = 1) {
    const d = BUILDINGS[id] || UNITS[id], q = p.queues[d.cat];
    if (this.why(p, id)) return false;
    if (d.isB && (q.length || p.ready[d.cat])) return false;
    for (let k = 0; k < n && q.length < 20; k++) q.push({ id, prog: 0, paid: 0 });
    return true;
  }
  cancel(p, id) {
    const d = BUILDINGS[id] || UNITS[id], q = p.queues[d.cat];
    if (d.isB && p.ready[d.cat] === id) { p.ready[d.cat] = null; p.credits += d.cost; return true; }
    for (let i = q.length - 1; i >= 0; i--) if (q[i].id === id) { p.credits += q[i].paid; q.splice(i, 1); return true; }
    return false;
  }
  updateProduction(dt) {
    for (const p of this.players) {
      if (!p.alive) continue;
      for (const c of CATS) {
        const q = p.queues[c.id]; if (!q.length) continue;
        const it = q[0], d = BUILDINGS[it.id] || UNITS[it.id];
        if (this.why(p, it.id)) { p.credits += it.paid; q.shift(); continue; }
        const nf = d.isU ? p.has[d.from] : p.has.yard;
        let sp = (1 + 0.45 * (Math.min(nf, 5) - 1)) * (p.lowPower ? 0.45 : 1);
        if (this.opts.fast) sp *= this.opts.fast;
        const np = Math.min(1, it.prog + (dt * sp) / d.time), need = d.cost * np - it.paid;
        if (p.credits < need) { it.hold = true; continue; }
        it.hold = false; p.credits -= need; it.paid += need; p.stats.spent += need; it.prog = np;
        if (np >= 1) {
          q.shift();
          if (d.isB) { p.ready[c.id] = it.id; this.emit('ready', { p, id: it.id }); }
          else this.finishUnit(p, d);
        }
      }
      if (p.has.palace) {
        const s = SUPERS[p.fac.superw];
        if (!p.superReady) { p.superT += dt * (p.lowPower ? 0.4 : 1); if (p.superT >= s.time) { p.superReady = true; this.emit('superReady', { p }); } }
      }
    }
  }
  finishUnit(p, d) {
    let f = this.get(p.primary[d.from]);
    if (!f || f.dead) { this.fixPrimary(p, d.from); f = this.get(p.primary[d.from]); }
    if (!f) return;
    const x = f.tx + f.def.w / 2, y = f.ty + f.def.h + (d.air ? -0.8 : 0.35);
    const u = this.addUnit(d.id, p.id, x, y, Math.PI / 2);
    p.stats.built++;
    f.doorT = this.time;
    if (d.harvest) { this.after(0.9, () => { if (!u.dead) u.hs = 'find'; }); this.order(u, { t: 'move', x, y: y + 1.2 }); }
    else if (f.rally) this.order(u, { t: d.weapon ? 'amove' : 'move', x: f.rally.x + rnd(-0.6, 0.6), y: f.rally.y + rnd(-0.6, 0.6) });
    else if (!d.air) {
      const t = this.pf.nearestFree(Math.floor(x + rnd(-1.6, 1.6)), Math.floor(y + rnd(1, 2.4)), 4) || [x, y];
      this.order(u, { t: 'move', x: t[0] + 0.5, y: t[1] + 0.5 });
    }
    this.emit('unitDone', { p, u });
    return u;
  }
  place(p, cat, tx, ty) {
    const id = p.ready[cat]; if (!id || !this.canPlace(id, p.id, tx, ty)) return null;
    p.ready[cat] = null; return this.addBuilding(id, p.id, tx, ty);
  }

  // --- viditelnost -------------------------------------------------------------
  circle(r) {
    const k = Math.round(r * 2); if (this.stamps[k]) return this.stamps[k];
    const o = [], R = k / 2; for (let y = -Math.ceil(R); y <= R; y++) for (let x = -Math.ceil(R); x <= R; x++) if (x * x + y * y <= R * R + 0.6) o.push(x, y);
    return (this.stamps[k] = o);
  }
  sightOf(e) {
    let s = e.def.sight || 4;
    if (e.isU && e.owner >= 0) s += (this.players[e.owner].mod.sight || 0) + (e.vet || 0) * 0.5;
    if (e.isB && e.type === 'radar' && this.players[e.owner].lowPower) s = 5;
    return s;
  }
  updateVision() {
    const { W, H } = this;
    for (let t = 0; t < this.teams; t++) this.vis[t].fill(0);
    const mark = (team, cx, cy, r) => {
      const s = this.circle(r), v = this.vis[team], e = this.expl[team];
      cx = Math.floor(cx); cy = Math.floor(cy);
      for (let i = 0; i < s.length; i += 2) { const x = cx + s[i], y = cy + s[i + 1]; if (x < 0 || y < 0 || x >= W || y >= H) continue; const k = y * W + x; v[k] = 1; e[k] = 1; }
    };
    for (const u of this.units) if (!u.dead && u.owner >= 0) mark(this.teamOf(u.owner), u.x, u.y, this.sightOf(u));
    for (const b of this.blds) if (!b.dead) mark(this.teamOf(b.owner), b.x, b.y, this.sightOf(b));
    // odhalení maskovaných
    for (const u of this.units) {
      if (u.dead || !u.cloaked) continue;
      this.eachNear(u.x, u.y, 1.9, o => { if (this.enemies(o.owner, u.owner) && o.owner >= 0) u.detT = this.time + 0.6; });
      for (const b of this.blds) if (!b.dead && this.enemies(b.owner, u.owner) && (b.type === 'radar' || b.def.weapon) && !this.players[b.owner].lowPower && dist(b, u) < (b.type === 'radar' ? 6 : 3.6)) u.detT = this.time + 0.6;
    }
  }

  // --- hlavní krok ---------------------------------------------------------------
  step(dt = STEP) {
    if (this.over) return;
    this.time += dt;
    if (this.timers.length) {
      const due = this.timers.filter(t => t.t <= this.time);
      if (due.length) { this.timers = this.timers.filter(t => t.t > this.time); for (const t of due) t.fn(); }
    }
    this.tick = (this.tick || 0) + 1;
    this.rebuildHash();
    if (this.tick % 8 === 0) this.updateVision();
    if (this.tick % 12 === 0) this.updateCrowd();
    if (this.tick % 30 === 0) this.updatePower();
    this.runPaths();
    this.updateProduction(dt);
    for (let i = 0; i < this.units.length; i++) { const u = this.units[i]; if (!u.dead) this.updateUnit(u, dt); }
    for (const b of this.blds) if (!b.dead) this.updateBuilding(b, dt);
    this.updateProjectiles(dt);
    this.updateZones(dt);
    this.updateMines();
    for (const f of this.flybys) { f.px = f.x; f.py = f.y; f.x += f.vx * dt; f.y += f.vy * dt; }
    if (this.flybys.length) this.flybys = this.flybys.filter(f => f.until > this.time);
    for (const a of this.ais) a.update(dt);
    if (this.tick % 15 === 0) {
      this.units = this.units.filter(u => !u.dead); this.blds = this.blds.filter(b => !b.dead);
      this.checkDefeat();
    }
  }
  updateCrowd() {
    this.crowd.fill(0);
    for (const u of this.units) if (!u.dead && !u.def.air && !u.moving && !u.carried && !u.under) {
      const i = clamp(Math.floor(u.y), 0, this.H - 1) * this.W + clamp(Math.floor(u.x), 0, this.W - 1); if (this.crowd[i] < 6) this.crowd[i] += 2;
    }
  }
  updateBuilding(b, dt) {
    if (b.build < 1) { b.build = Math.min(1, b.build + dt / 1.6); if (b.build >= 1) this.updatePower(); return; }
    const p = this.players[b.owner];
    if (b.repairing) {
      if (b.hp >= b.maxHp) { b.repairing = false; b.hp = b.maxHp; }
      else {
        const h = Math.min(b.maxHp - b.hp, b.maxHp * 0.03 * dt), c = (h / b.maxHp) * (b.def.cost || 1500) * 0.35;
        if (p.credits >= c) { p.credits -= c; b.hp += h; }
      }
    }
    if (b.type === 'repair' && !p.lowPower) {
      this.eachNear(b.x, b.y, 1.75, u => {
        if (u.def.air || u.def.arm === 'inf' || this.teamOf(u.owner) !== p.team || u.hp >= u.maxHp || u.moving) return;
        const h = Math.min(u.maxHp - u.hp, 55 * dt), c = (h / u.maxHp) * (u.def.cost || 0) * 0.25;
        if (p.credits >= c) { p.credits -= c; u.hp += h; u.fixT = this.time; }
      });
    }
    if (b.def.weapon) this.updateTurret(b, dt);
  }
  checkDefeat() {
    for (const p of this.players) {
      if (!p.alive) continue;
      const any = this.blds.some(b => !b.dead && b.owner === p.id) || this.units.some(u => !u.dead && (u.origOwner ?? u.owner) === p.id && u.type === 'mcv');
      if (!any) {
        p.alive = false; this.emit('defeat', { p });
        for (const u of this.units) if (!u.dead && u.owner === p.id) this.after(rnd(0.2, 2.5), () => { if (!u.dead) this.kill(u, null); });
      }
    }
    const teams = new Set(this.players.filter(p => p.alive).map(p => p.team));
    if (teams.size <= 1 && !this.over && !this.opts.sandbox) {
      this.winner = teams.size ? [...teams][0] : -1;
      if (!this.ending) { this.ending = true; this.after(3, () => { this.over = true; this.emit('over', { team: this.winner }); }); }
    }
  }
}
