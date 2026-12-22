'use strict';
// ---------------------------------------------------------------------------
// Počítačový protivník. Ví jen to, co jeho strana viděla: budovy si pamatuje,
// jednotky postupně zapomíná a mapu musí prozkoumat stejně jako hráč.
// ---------------------------------------------------------------------------
const CELL = 6; // strana pole průzkumné mřížky
class AI {
  constructor(world, p) {
    this.w = world; this.p = p; this.d = DIFFS[p.ai]; this.next = 1 + Math.random();
    this.wave = 0; this.nextWave = this.d.first * rnd(0.85, 1.15); this.att = new Set(); this.attVal = 0; this.failPlace = 0;
    this.r = mulberry(hashStr(p.name + p.id) ^ (Math.random() * 1e9));
    // osobnost – trochu jiné priority v každé hře
    this.aggr = rnd(0.8, 1.25); this.mix = {};
    for (const k in UNITS) this.mix[k] = rnd(0.6, 1.4);
    this.superDelay = 0;
    this.mem = new Map(); this.seen = new Map(); // známé budovy; naposledy viděné jednotky
    this.cw = Math.ceil(world.W / CELL); this.ch = Math.ceil(world.H / CELL); this.look = new Float32Array(this.cw * this.ch).fill(-1e4);
    this.squads = []; this.scout = 0; this.scoutT = 0; this.ctr = {}; this.airShare = 0; this.aa = 0;
  }
  update(dt) {
    if (!this.p.alive || this.w.time < this.next) return;
    this.next = this.w.time + this.d.think * rnd(0.8, 1.2);
    this.scan(); this.build(); this.train(); this.repair(); this.recon(); this.army(); this.superw();
  }
  scan() {
    const { w, p } = this;
    this.my = w.blds.filter(b => !b.dead && b.owner === p.id);
    this.us = w.units.filter(u => !u.dead && u.owner === p.id && !u.def.worm);
    this.yard = this.my.find(b => b.type === 'yard') || this.my[0];
    this.remember();
    const c = this.yard; this.base = c ? { x: c.x, y: c.y } : this.us[0] || { x: w.W / 2, y: w.H / 2 };
    let bd = 1e9; this.foe = null; for (const f of this.foes) { const d = dist(f, this.base); if (d < bd) { bd = d; this.foe = f; } }
    this.cnt = {}; for (const b of this.my) this.cnt[b.type] = (this.cnt[b.type] || 0) + 1;
    this.ucnt = {}; for (const u of this.us) this.ucnt[u.type] = (this.ucnt[u.type] || 0) + 1;
  }
  // paměť: co strana právě vidí, to zapsat; co na známém místě už nestojí, zapomenout
  remember() {
    const { w, p, mem, seen } = this, T = w.teamOf(p.id), t = w.time;
    for (const b of w.blds) if (!b.dead && w.enemies(p.id, b.owner) && w.canSee(T, b)) mem.set(b.id, { id: b.id, type: b.type, def: b.def, x: b.x, y: b.y, owner: b.owner });
    for (const [id, m] of mem) { const b = w.get(id); if (!w.players[m.owner].alive || (w.visibleTo(T, m.x, m.y) && (!b || b.dead || !w.enemies(p.id, b.owner)))) mem.delete(id); }
    this.foeU = w.units.filter(u => !u.dead && u.owner >= 0 && w.enemies(p.id, u.owner) && w.canSee(T, u));
    for (const u of this.foeU) seen.set(u.id, { id: u.id, def: u.def, x: u.x, y: u.y, owner: u.owner, t });
    // zničené jednotky zůstávají v paměti: i odražený nálet prozradí, co soupeř vyrábí
    for (const [id, m] of seen) if (t - m.t > 400 || !w.players[m.owner].alive) seen.delete(id); else if (t - m.t < 8 && !w.get(id)) m.gone = true;
    this.foes = [...mem.values()];
    for (let y = 0; y < this.ch; y++) for (let x = 0; x < this.cw; x++) if (w.visibleTo(T, Math.min(w.W - 1, x * CELL + 3), Math.min(w.H - 1, y * CELL + 3))) this.look[y * this.cw + x] = t;
    this.assess();
  }
  // protiváha: čím účinnější je zbraň proti tomu, co nepřítel ukázal, tím víc takových jednotek
  assess() {
    const { w, d, seen } = this, S = { inf: 0, light: 0, heavy: 0, air: 0, bld: 0 }; this.aa = 0;
    const power = (def, v) => { if (WEAPONS[def.weapon].air) this.aa += v * (VS[WEAPONS[def.weapon].type].air || 0); };
    for (const m of seen.values()) if (m.def.weapon && S[m.def.arm] !== undefined) { const v = m.def.cost * Math.exp((m.t - w.time) / 150); S[m.def.arm] += v; power(m.def, v); }
    const army = S.inf + S.light + S.heavy + S.air; for (const b of this.foes) if (b.def.weapon) { S.bld += b.def.cost * 0.5; power(b.def, b.def.cost); }
    const sum = army + S.bld; this.airShare = army > 0 ? S.air / army : 0; this.ctr = {}; if (sum < 300) return;
    const trust = Math.min(1, sum / 1500), eff = {}; let tot = 0, n = 0;
    for (const k in UNITS) { const W = WEAPONS[UNITS[k].weapon]; if (!W || UNITS[k].worm || (UNITS[k].fac && UNITS[k].fac !== this.p.faction)) continue; let e = 0; for (const a in S) if (a === 'air' ? W.air : W.ground) e += (S[a] / sum) * VS[W.type][a]; eff[k] = e; tot += e; n++; }
    for (const k in eff) { let c = Math.pow(clamp(eff[k] / (tot / n), 0.2, 3), d.adapt * trust); if (UNITS[k].air) c /= 1 + (this.aa / 1500) * d.adapt; this.ctr[k] = c; }
  }
  // nejdéle neviděné místo; neprozkoumaná krajina daleko od vlastní základny má přednost
  unseen(o, avoid) {
    const { w, p, look, cw, ch, base } = this, t = w.time; let best = null, bs = -1e9;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const age = Math.min(500, t - look[y * cw + x]); if (age < 40) continue; const X = Math.min(w.W - 2, x * CELL + 3), Y = Math.min(w.H - 2, y * CELL + 3);
      const s = age * 0.08 + Math.min(50, hypot(X - base.x, Y - base.y)) * 0.5 - hypot(X - o.x, Y - o.y) * 0.45 + this.r() * 5 - (avoid ? w.threatAt(p.id, X, Y) * 0.5 : 0);
      if (s > bs) { bs = s; best = { x: X, y: Y, c: y * cw + x, probe: true, t }; }
    }
    return best;
  }
  recon() {
    const { w, p, d } = this, t = w.time; let u = w.get(this.scout);
    if (!u || u.dead || u.owner !== p.id || u.convT > 0) {
      if (this.scout) { this.scout = 0; this.scoutT = t + d.scout; } u = null; if (t < this.scoutT) return;
      let bs = 0; for (const q of this.us) { if (!q.def.weapon || q.def.air || this.att.has(q.id) || q.ord && q.ord.t === 'repair') continue; const s = q.def.cost > 350 ? 0 : q.def.speed / Math.sqrt(q.def.cost); if (s > bs) { bs = s; u = q; } }
      if (!u) return; this.scout = u.id; this.spy = null;
    }
    const s = this.spy; if (s && this.look[s.c] < s.t && t - s.t < 45 && u.ord) return;
    if (s && this.look[s.c] < s.t) this.look[s.c] = t; // nedostupné místo zatím vynechat
    this.spy = this.unseen(u, true); if (!this.spy) return;
    const f = w.pf.nearestFree(Math.floor(this.spy.x), Math.floor(this.spy.y), 5); if (f) w.order(u, { t: 'move', x: f[0] + 0.5, y: f[1] + 0.5 }); else this.look[this.spy.c] = t;
  }
  // směr, odkud se dá nepřítel čekat; dokud ho nezná, hlídá střed mapy
  front() { const f = this.foe || { x: this.w.W / 2, y: this.w.H / 2 }; return Math.atan2(f.y - this.base.y, f.x - this.base.x); }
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
    const { p, w, cnt } = this, t = w.time, air = this.airShare * this.d.adapt, g = cnt.gturret || 0, r = cnt.rturret || 0, m = this.d.waveMul;
    if (!cnt.refinery || p.lowPower) return null;
    if (this.airShare > 0.3 && r < Math.min(7, 2 + air * 8) && !w.why(p, 'rturret')) return 'rturret';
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
    const ang = this.front(), known = w.expl[w.teamOf(p.id)];
    let sp = null;
    if (type === 'refinery') { const fake = { x: base.x, y: base.y, def: {}, owner: NEUTRAL }; let bd = 1e9; for (let y = 0; y < w.H; y += 2) for (let x = 0; x < w.W; x += 2) { const i = y * w.W + x; if (w.spice[i] > 60 && known[i]) { let q = hypot(x - fake.x, y - fake.y); for (const b of this.my) if (b.type === 'refinery') q += Math.max(0, 10 - hypot(b.x - x, b.y - y)); if (q < bd) { bd = q; sp = { x, y }; } } } }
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
      for (const k in W) { if (UNITS[k].cat !== c || !can(k)) continue; if (c === 'air' && n(k) >= 5) continue; const s = (W[k] * this.mix[k] * (this.ctr[k] || 1) * rnd(0.5, 1.5)) / (1 + n(k) * 0.35); if (s > bs) { bs = s; best = k; } }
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
    const fight = this.us.filter(u => (u.def.weapon || u.type === 'drummer') && u.type !== 'saboteur' && u.id !== this.scout && !(u.convT > 0));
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
      const a = this.front(), g = { x: this.base.x + Math.cos(a) * 7.5, y: this.base.y + Math.sin(a) * 7.5 };
      for (const u of pool) if (!u.ord && !u.tgt && !u.burrowed && !u.dug && dist(u, g) > 6) { const f = w.pf.nearestFree(Math.floor(g.x + rnd(-3.5, 3.5)), Math.floor(g.y + rnd(-3.5, 3.5)), 5); if (f) w.order(u, { t: 'amove', x: f[0] + 0.5, y: f[1] + 0.5 }); }
    }
    // zahájení vlny
    if (!att.length && t > this.nextWave && (this.foes.length || t > d.first + 150)) {
      const need = (500 + this.wave * 480) * d.waveMul * this.aggr, v = val(pool);
      if (v > Math.min(need, 8500)) {
        const n = pool.length > 6 ? Math.ceil(pool.length * 0.85) : pool.length;
        pool.sort((a, b) => dist(a, this.base) - dist(b, this.base)); const g = pool.slice(0, n).filter(u => !(u.ord && u.ord.t === 'repair'));
        if (g.length) {
          for (const u of g) this.att.add(u.id); this.attVal = val(g); this.wave++; this.plan(g);
        }
        this.nextWave = t + rnd(55, 95) / Math.sqrt(d.waveMul);
      } else this.nextWave = t + 6;
    } else if (att.length) {
      if (val(att) < this.attVal * 0.22) { for (const u of att) { this.att.delete(u.id); this.squads = []; if (u.sieged) u.sieged = false; w.order(u, { t: 'move', x: this.base.x + rnd(-5, 5), y: this.base.y + rnd(-5, 5) }); } this.nextWave = Math.max(this.nextWave, t + 40 / d.waveMul); }
      else {
        this.lead();
      }
    }
    for (const id of this.att) if (!w.get(id)) this.att.delete(id);
    // specialisté
    for (const u of this.us) {
      if (u.ord) continue;
      if (u.type === 'saboteur' && u.cd <= 0 && t > this.d.first) { const l = this.foes.filter(b => ['refinery', 'heavyfac', 'wind', 'yard', 'radar', 'palace', 'lightfac'].includes(b.type)); if (l.length) { const b = pick(l); if (w.get(b.id)) w.cast(u, { id: b.id }); else w.order(u, { t: 'move', x: b.x, y: b.y }); } }
      if (u.type === 'engineer' && this.att.size) { const b = this.foes.filter(b => !b.def.weapon).sort((a, c) => dist(a, u) - dist(c, u))[0]; if (b) w.order(u, w.get(b.id) ? { t: 'capture', id: b.id } : { t: 'move', x: b.x, y: b.y }); }
    }
  }
  pickGoal(from, eco) {
    const o = from || this.base, { w } = this; let best = null, bs = -1e9;
    for (const b of this.foes) { let s = -dist(b, o) * 0.5 + rnd(6); if (['refinery', 'heavyfac', 'yard', 'wind'].includes(b.type)) s += 4; if (eco && ['refinery', 'wind', 'silo'].includes(b.type)) s += 9; if (b.def.weapon) s -= 2; if (s > bs) { bs = s; best = b; } }
    if (!from && Math.random() < (eco ? 0.45 : 0.25)) { const h = [...this.seen.values()].filter(u => u.def.harvest && !u.gone && w.time - u.t < 60); if (h.length) best = Object.assign({ prey: true }, pick(h)); }
    return best;
  }
  // cíl platí, dokud si ho pamatujeme; místo hledání a kořist jen do chvíle, než tam dohlédneme
  goalOk(g) { if (!g) return false; if (g.probe) return this.look[g.c] < g.t && this.w.time - g.t < 90; if (g.prey) return this.seen.has(g.id) && !this.w.visibleTo(this.w.teamOf(this.p.id), g.x, g.y); return this.mem.has(g.id); }
  // nástupiště kolem cíle ze zvoleného úhlu; vyhne se známým věžím a nedostupným místům
  approach(g, used) {
    const { w, p, base, d } = this, a0 = Math.atan2(base.y - g.y, base.x - g.x); let best = null, bs = 1e9;
    for (const off of d.prongs > 1 ? [0, 1.1, -1.1, 1.9, -1.9] : [0]) {
      if (used.some(o => Math.abs(o - off) < 1)) continue; const a = a0 + off, R = Math.min(14, Math.max(8, dist(g, base) * 0.6));
      const f = w.pf.nearestFree(Math.floor(clamp(g.x + Math.cos(a) * R, 2, w.W - 3)), Math.floor(clamp(g.y + Math.sin(a) * R, 2, w.H - 3)), 4); if (!f) continue;
      const q = { x: f[0] + 0.5, y: f[1] + 0.5, off }; if (hypot(q.x - g.x, q.y - g.y) < 6) continue;
      let s = Math.abs(off) * 2 + this.r() * 5 + w.threatAt(p.id, q.x, q.y) * 0.3; for (const b of this.foes) if (b.def.weapon) { const k = clamp(((b.x - q.x) * (g.x - q.x) + (b.y - q.y) * (g.y - q.y)) / ((g.x - q.x) ** 2 + (g.y - q.y) ** 2), 0, 1); if (hypot(lerp(q.x, g.x, k) - b.x, lerp(q.y, g.y, k) - b.y) < 6) s += 4; }
      if (s >= bs) continue; const P = w.pf.find(base.x, base.y, q.x, q.y), n = P ? P.length : 0; if (n < 2 || hypot(P[n - 2] - q.x, P[n - 1] - q.y) > 3) continue;
      bs = s; best = q;
    }
    return best;
  }
  // rozdělení vlny: hlavní síla a rychlejší boční skupiny s vlastním cílem
  plan(g) {
    const { w, d } = this, gr = g.filter(u => !u.def.air).sort((a, b) => b.def.speed - a.def.speed), air = g.filter(u => u.def.air), used = []; this.squads = [];
    const n = Math.max(1, Math.min(d.prongs, Math.floor(gr.length / 4))), side = n > 1 ? Math.floor(gr.length * (n > 2 ? 0.27 : 0.36)) : 0;
    for (let i = 0; i < n; i++) {
      const us = i < n - 1 ? gr.splice(0, side) : gr.splice(0), main = i === n - 1, goal = this.pickGoal(null, !main) || this.unseen(this.base); if (!goal) continue;
      const st = goal.probe || goal.prey ? null : this.approach(goal, used); if (st) used.push(st.off);
      const q = { ids: us.concat(main ? air : []).map(u => u.id), goal, st, t: w.time, here: 0 }; this.squads.push(q); this.move(q, us);
    }
  }
  move(q, us) { if (!us.length) return; if (q.st) this.w.groupMove(us, q.st.x, q.st.y, 'amove'); else this.go(us, q.goal); }
  // vedení útoku: skupiny se sejdou na nástupištích a udeří společně
  lead() {
    const { w } = this, t = w.time, live = [];
    for (const q of this.squads) { q.us = q.ids.map(i => w.get(i)).filter(u => u && !u.dead && this.att.has(u.id)); if (q.us.length) live.push(q); } this.squads = live;
    const inSq = new Set(live.flatMap(q => q.ids)), lost = [...this.att].map(i => w.get(i)).filter(u => u && !u.dead && !inSq.has(u.id)); if (lost.length) live.push({ ids: lost.map(u => u.id), us: lost, goal: null, st: null, t, here: 0 });
    for (const q of live) if (q.st) { const g = q.us.filter(u => !u.def.air), near = g.filter(u => dist(u, q.st) < 6).length; if (!q.here && near >= g.length * 0.6) q.here = t; q.hot = g.filter(u => u.tgt).length > g.length * 0.5 && g.some(u => dist(u, q.st) < 9); }
    const wait = live.filter(q => q.st), first = Math.min(1e9, ...wait.filter(q => q.here).map(q => q.here));
    if (wait.length && (wait.every(q => q.here) || wait.some(q => q.hot) || t - first > 40 || t - wait[0].t > 130)) for (const q of wait) { q.st = null; this.go(q.us, q.goal); }
    for (const q of live) {
      if (!this.goalOk(q.goal)) { q.st = null; q.goal = this.pickGoal(q.us[0]) || this.unseen(q.us[0]); if (q.goal) this.go(q.us.filter(u => !u.tgt), q.goal); continue; }
      const idle = q.us.filter(u => !u.ord && !u.tgt && !u.sieged && !u.burrowed && (!q.st || (!u.def.air && dist(u, q.st) > 7))); if (idle.length) this.move(q, idle);
    }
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
