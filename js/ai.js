'use strict';
// ---------------------------------------------------------------------------
// Počítačový protivník
// ---------------------------------------------------------------------------
class AI {
  constructor(world, p) {
    this.w = world; this.p = p; this.d = DIFFS[p.ai]; this.next = 1 + Math.random();
    this.wave = 0; this.nextWave = this.d.first * rnd(0.85, 1.15); this.att = new Set(); this.attVal = 0; this.failPlace = 0;
    this.r = mulberry(hashStr(p.name + p.id) ^ (Math.random() * 1e9));
    // osobnost – trochu jiné priority v každé hře
    this.aggr = rnd(0.8, 1.25); this.mix = {};
    for (const k in UNITS) this.mix[k] = rnd(0.6, 1.4);
    this.superDelay = 0;
  }
  update(dt) {
    if (!this.p.alive || this.w.time < this.next) return;
    this.next = this.w.time + this.d.think * rnd(0.8, 1.2);
    this.scan(); this.build(); this.train(); this.repair(); this.army(); this.superw();
  }
  scan() {
    const { w, p } = this;
    this.my = w.blds.filter(b => !b.dead && b.owner === p.id);
    this.us = w.units.filter(u => !u.dead && u.owner === p.id && !u.def.worm);
    this.yard = this.my.find(b => b.type === 'yard') || this.my[0];
    this.foes = w.blds.filter(b => !b.dead && w.enemies(p.id, b.owner));
    this.foeU = w.units.filter(u => !u.dead && u.owner >= 0 && w.enemies(p.id, u.owner));
    const c = this.yard; this.base = c ? { x: c.x, y: c.y } : this.us[0] || { x: w.W / 2, y: w.H / 2 };
    let bd = 1e9; this.foe = null; for (const f of this.foes) { const d = dist(f, this.base); if (d < bd) { bd = d; this.foe = f; } }
    this.cnt = {}; for (const b of this.my) this.cnt[b.type] = (this.cnt[b.type] || 0) + 1;
    this.ucnt = {}; for (const u of this.us) this.ucnt[u.type] = (this.ucnt[u.type] || 0) + 1;
  }
  wantBuilding() {
    const { p, w, cnt, d } = this, n = k => cnt[k] || 0, t = w.time;
    if (p.prod - p.use < 25 && n('refinery') + n('wind') > 0 || !n('wind')) return 'wind';
    const L = [];
    const big = p.ai === 'hard' || p.ai === 'brutal', easy = p.ai === 'easy';
    if (n('refinery') < 1) L.push('refinery');
    if (!n('barracks')) L.push('barracks');
    if (n('refinery') < 2 && !easy) L.push('refinery');
    if (!n('lightfac')) L.push('lightfac');
    if (!n('radar')) L.push('radar');
    if (!n('heavyfac')) L.push('heavyfac');
    if (p.credits > p.cap * 0.85 && p.cap < 9000) L.push('silo');
    if (n('refinery') < (big ? 3 : 2) && t > 240) L.push('refinery');
    if (!n('repair')) L.push('repair');
    if (!n('hitech') && !easy) L.push('hitech');
    if (!n('research')) L.push('research');
    if (big && n('barracks') < 2) L.push('barracks');
    if (n('heavyfac') < (big ? 2 : 1)) L.push('heavyfac');
    if (!n('palace') && t > (easy ? 1100 : 540)) L.push('palace');
    if (n('refinery') < (big ? 4 : 3) && t > 600) L.push('refinery');
    return L.find(k => !w.why(p, k));
  }
  wantDef() {
    const { p, w, cnt } = this, t = w.time, g = cnt.gturret || 0, r = cnt.rturret || 0, m = this.d.waveMul;
    if (!cnt.refinery || p.lowPower) return null;
    if (g < Math.min(5, 1 + (t / 200) * m) && !w.why(p, 'gturret') && g <= r + 1) return 'gturret';
    if (r < Math.min(5, (t / 260) * m) && !w.why(p, 'rturret')) return 'rturret';
    return null;
  }
  build() {
    const { p, w } = this;
    for (const cat of ['bld', 'def']) {
      if (p.ready[cat]) {
        const s = this.spot(p.ready[cat]);
        if (s) { w.place(p, cat, s[0], s[1]); this.failPlace = 0; }
        else if (++this.failPlace > 12) { w.cancel(p, p.ready[cat]); this.failPlace = 0; this.noRoom = w.time + 60; }
      } else if (!p.queues[cat].length) {
        const k = cat === 'bld' ? this.wantBuilding() : p.credits > 700 && this.wantDef();
        if (k && !(this.noRoom > w.time && k !== 'wind')) w.enqueue(p, k);
      }
    }
  }
  spot(type) {
    const { w, p, base } = this, d = BUILDINGS[type]; let best = null, bs = -1e9;
    const ang = this.foe ? Math.atan2(this.foe.y - base.y, this.foe.x - base.x) : 0;
    let sp = null;
    if (type === 'refinery') { const fake = { x: base.x, y: base.y, def: {}, owner: NEUTRAL }; let bd = 1e9; for (let y = 0; y < w.H; y += 2) for (let x = 0; x < w.W; x += 2) { const i = y * w.W + x; if (w.spice[i] > 60) { let q = hypot(x - fake.x, y - fake.y); for (const b of this.my) if (b.type === 'refinery') q += Math.max(0, 10 - hypot(b.x - x, b.y - y)); if (q < bd) { bd = q; sp = { x, y }; } } } }
    const seen = new Set();
    for (const b of this.my) {
      const R = 4;
      for (let ty = b.ty - R - d.h; ty <= b.ty + b.def.h + R; ty++) for (let tx = b.tx - R - d.w; tx <= b.tx + b.def.w + R; tx++) {
        const key = ty * 1000 + tx; if (seen.has(key)) continue; seen.add(key);
        if (!w.canPlace(type, p.id, tx, ty)) continue;
        const cx = tx + d.w / 2, cy = ty + d.h / 2, D = hypot(cx - base.x, cy - base.y);
        let s = -D * 0.35 + this.r() * 0.8, touch = 0;
        for (let y = -1; y <= d.h; y++) for (let x = -1; x <= d.w; x++) { const i = (ty + y) * w.W + tx + x; if (w.bldAt[i]) touch++; else if (w.terrain[i] === T_MOUNT) touch += 0.4; }
        s -= touch * (d.cat === 'def' ? 0.3 : 0.85);
        if (d.cat === 'def') { s = -Math.abs(D - 6.5) * 0.7 - Math.abs(angDiff(ang, Math.atan2(cy - base.y, cx - base.x))) * (this.r() < 0.75 ? 2.2 : 0.4) + this.r(); for (const o of this.my) if (o.def.weapon && hypot(o.x - cx, o.y - cy) < 2.5) s -= 2; }
        if (sp) s -= hypot(cx - sp.x, cy - sp.y) * 0.8;
        if (s > bs) { bs = s; best = [tx, ty]; }
      }
    }
    return best;
  }
  train() {
    const { p, w, ucnt, cnt, d } = this, n = k => ucnt[k] || 0, can = k => !w.why(p, k);
    const q = c => p.queues[c].length;
    if (!cnt.yard && can('mcv') && !n('mcv') && !p.queues.veh.some(x => x.id === 'mcv')) { p.queues.veh.length && w.cancel(p, p.queues.veh[0].id); w.enqueue(p, 'mcv'); return; }
    const mcv = this.us.find(u => u.type === 'mcv');
    if (mcv && !mcv.ord && w.tick % 2 === 0) { if (!w.castError(mcv, {})) w.cast(mcv); else { const f = w.pf.nearestFree(Math.floor(mcv.x), Math.floor(mcv.y), 25, (x, y) => { for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (!w.tileOk(p.id, x + i, y + j)) return false; return true; }); if (f) w.order(mcv, { t: 'move', x: f[0] + 0.5, y: f[1] + 0.5 }); } }
    const harv = n('harv') + p.queues.veh.filter(x => x.id === 'harv').length, want = Math.min(d.maxHarv, (cnt.refinery || 0) * 2);
    if (harv < want && can('harv') && q('veh') < 3) { w.enqueue(p, 'harv'); if (harv === 0) { const it = p.queues.veh.pop(); p.queues.veh.unshift(it); } return; }
    // šetřit na budovy, když je málo peněz
    if (p.credits < (p.queues.bld.length ? 450 : 200)) return;
    const uniq = p.fac.units;
    const W = { inf: 2.2, rocket: 2, trike: w.time < 400 ? 1.5 : 0.4, quad: 1.4, tank: 4, siege: 1.8, launcher: 1.8, orni: 1.2 };
    for (const k of uniq) W[k] = ({ inf: 2, veh: 3.2, air: 1.5 })[UNITS[k].cat]; if (W.saboteur) W.saboteur = 0.5; if (W.drummer) W.drummer = 0.8; if (W.shieldcar) W.shieldcar = 1.3;
    for (const c of ['inf', 'veh', 'air']) {
      if (q(c) >= (c === 'veh' ? 2 : 1)) continue;
      if (c === 'inf' && cnt.heavyfac && n('inf') + n('rocket') + n(uniq[0]) > 12 + this.wave * 2) continue;
      if (c === 'air' && can('carry') && n('carry') < Math.min(2, harv / 2)) { w.enqueue(p, 'carry'); continue; }
      let best = null, bs = 0;
      for (const k in W) { if (UNITS[k].cat !== c || !can(k)) continue; if (c === 'air' && n(k) >= 5) continue; const s = (W[k] * this.mix[k] * rnd(0.5, 1.5)) / (1 + n(k) * 0.35); if (s > bs) { bs = s; best = k; } }
      if (best) w.enqueue(p, best);
    }
    if (n('engineer') < 1 && w.time > 500 && can('engineer') && p.credits > 2500 && !q('inf')) w.enqueue(p, 'engineer');
  }
  repair() {
    const { p, w } = this;
    if (p.credits > 300) for (const b of this.my) if (b.hp < b.maxHp * 0.7) b.repairing = true;
    const pad = this.my.find(b => b.type === 'repair' && b.build >= 1);
    if (pad && p.ai !== 'easy') for (const u of this.us) if (u.arm !== 'inf' && !u.def.air && !u.def.harvest && u.hp < u.maxHp * 0.33 && !(u.ord && u.ord.t === 'repair') && !u.sieged && !(u.convT > 0) && dist(u, pad) < 40) { this.att.delete(u.id); w.order(u, { t: 'repair', id: pad.id }); }
  }
  army() {
    const { p, w, d } = this, t = w.time;
    const fight = this.us.filter(u => (u.def.weapon || u.type === 'drummer') && u.type !== 'saboteur' && !(u.convT > 0));
    const val = l => l.reduce((s, u) => s + (u.def.cost || 100) * (u.hp / u.maxHp), 0);
    const att = fight.filter(u => this.att.has(u.id)), pool = fight.filter(u => !this.att.has(u.id));
    // obrana
    const h = p.lastHit;
    if (h && t - h.t < 5 && h.b && dist(h, this.base) < 26) {
      let need = 0; for (const e of this.foeU) if (hypot(e.x - h.x, e.y - h.y) < 10) need += e.def.cost || 100;
      let got = 0;
      for (const u of pool.sort((a, b) => dist(a, h) - dist(b, h))) { if (got > need * 1.8 + 300) break; got += u.def.cost; if (!u.tgt && (!u.ord || u.ord.t === 'move' || hypot(u.ord.x - h.x, u.ord.y - h.y) > 5) && !(u.ord && u.ord.t === 'repair')) w.order(u, { t: 'amove', x: h.x + rnd(-1.5, 1.5), y: h.y + rnd(-1.5, 1.5) }); }
      if (got < need * 0.7) for (const u of att) if (dist(u, h) < 25 && !u.tgt) w.order(u, { t: 'amove', x: h.x + rnd(-2, 2), y: h.y + rnd(-2, 2) });
    } else {
      // seřadiště před základnou
      const a = this.foe ? Math.atan2(this.foe.y - this.base.y, this.foe.x - this.base.x) : 0; const g = { x: this.base.x + Math.cos(a) * 7.5, y: this.base.y + Math.sin(a) * 7.5 };
      for (const u of pool) if (!u.ord && !u.tgt && !u.burrowed && !u.dug && dist(u, g) > 6) { const f = w.pf.nearestFree(Math.floor(g.x + rnd(-3.5, 3.5)), Math.floor(g.y + rnd(-3.5, 3.5)), 5); if (f) w.order(u, { t: 'amove', x: f[0] + 0.5, y: f[1] + 0.5 }); }
    }
    // zahájení vlny
    if (!att.length && t > this.nextWave && this.foes.length) {
      const need = (500 + this.wave * 480) * d.waveMul * this.aggr, v = val(pool);
      if (v > Math.min(need, 8500)) {
        const n = pool.length > 6 ? Math.ceil(pool.length * 0.85) : pool.length;
        pool.sort((a, b) => dist(a, this.base) - dist(b, this.base)); const g = pool.slice(0, n).filter(u => !(u.ord && u.ord.t === 'repair'));
        if (g.length) {
          for (const u of g) this.att.add(u.id); this.attVal = val(g); this.wave++; this.goal = this.pickGoal();
          if (this.goal) { this.go(g, this.goal); }
        }
        this.nextWave = t + rnd(55, 95) / Math.sqrt(d.waveMul);
      } else this.nextWave = t + 6;
    } else if (att.length) {
      if (val(att) < this.attVal * 0.22) { for (const u of att) { this.att.delete(u.id); if (u.sieged) u.sieged = false; w.order(u, { t: 'move', x: this.base.x + rnd(-5, 5), y: this.base.y + rnd(-5, 5) }); } this.nextWave = Math.max(this.nextWave, t + 40 / d.waveMul); }
      else {
        const G = w.get(this.goal && this.goal.id); if (!G || G.dead || !w.enemies(p.id, G.owner)) this.goal = this.pickGoal(att[0]);
        if (this.goal) { const idle = att.filter(u => !u.ord && !u.tgt && !u.sieged && !u.burrowed); if (idle.length) this.go(idle, this.goal); }
      }
    }
    for (const id of this.att) if (!w.get(id)) this.att.delete(id);
    // specialisté
    for (const u of this.us) {
      if (u.ord) continue;
      if (u.type === 'saboteur' && u.cd <= 0 && t > this.d.first) { const l = this.foes.filter(b => ['refinery', 'heavyfac', 'wind', 'yard', 'radar', 'palace', 'lightfac'].includes(b.type)); if (l.length) w.cast(u, { id: pick(l).id }); }
      if (u.type === 'engineer' && this.att.size) { const b = this.foes.filter(b => !b.def.weapon).sort((a, c) => dist(a, u) - dist(c, u))[0]; if (b) w.order(u, { t: 'capture', id: b.id }); }
    }
  }
  pickGoal(from) {
    const o = from || this.base, { w } = this; let best = null, bs = -1e9;
    for (const b of this.foes) { let s = -dist(b, o) * 0.5 + rnd(6); if (['refinery', 'heavyfac', 'yard', 'wind'].includes(b.type)) s += 4; if (b.def.weapon) s -= 2; if (s > bs) { bs = s; best = b; } }
    if (!from && Math.random() < 0.3) { const h = this.foeU.filter(u => u.def.harvest); if (h.length) best = pick(h); }
    return best;
  }
  go(us, g) {
    const gr = us.filter(u => !u.def.air), f = this.w.pf.nearestFree(Math.floor(g.x), Math.floor(g.y), 8) || [g.x, g.y];
    if (gr.length) this.w.groupMove(gr, f[0] + 0.5, f[1] + 0.5, 'amove');
    // letectvo vyráží později, aby nepředběhlo pozemní síly
    const air = us.filter(u => u.def.air); if (air.length) this.w.after(gr.length > 2 ? 9 : 0, () => { for (const u of air) if (!u.dead) this.w.order(u, { t: 'amove', x: g.x + rnd(-1, 1), y: g.y + rnd(-1, 1) }); });
  }
  superw() {
    const { p, w } = this; if (!p.superReady) { this.superDelay = 0; return; }
    if (!this.superDelay) this.superDelay = w.time + rnd(5, 40) / this.d.waveMul; if (w.time < this.superDelay) return;
    const k = p.fac.superw; let l = this.foes;
    if (k === 'chaos') { l = this.foeU.filter(isVeh); if (l.length < 3) return; }
    let best = null, bs = 0; const val = b => (b.def.cost || (b.type === 'yard' ? 2500 : 100));
    for (const a of l) { let s = 0; for (const b of l) if (dist(a, b) < 4) s += val(b); if (s > bs) { bs = s; best = a; } }
    if (best) w.fireSuper(p, best.x, best.y);
  }
}
World.prototype.initAI = function () { this.ais = this.players.filter(p => p.ai).map(p => new AI(this, p)); };
