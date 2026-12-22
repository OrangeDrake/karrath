'use strict';
// ---------------------------------------------------------------------------
// Hra: smyčka, kamera, vstup hráče, události
// ---------------------------------------------------------------------------
class Game {
  constructor(cfg, map) {
    this.cfg = cfg; this.opts = cfg.opts; this.world = new World(map, cfg.players, cfg.opts); this.world.initAI(); this.me = this.world.players[0]; this.team = this.me.team;
    this.terrain = new Terrain(this.world, map.theme); const T = this.terrain.T; Sprites.dust = T.dust; this.sandTint = `rgb(${T.sand.map((v, i) => Math.min(255, (v * [1.08, 1.07, 1.09][i]) | 0)).join()})`; this.dustCol = T.sand.map(v => Math.min(255, (v * 1.04) | 0)).join(); this.dustLight = T.sand.map(v => Math.min(255, v + 34)).join(); this.spiceCol = T.spice2.join(); this.stormCol = T.sand2.map(v => (v * 0.72) | 0).join();
    const y = this.world.blds.find(b => b.owner === 0); this.cam = { x: y.x, y: y.y, z: 48, tz: 48 }; this.sel = new Set(); this.groups = {}; this.mouse = { x: innerWidth / 2, y: innerHeight / 2, in: true }; this.keys = new Set(); this.mode = null; this.drag = null; this.pan = null; this.marks = []; this.pings = []; this.speed = 1; this.paused = false; this.running = false; this.acc = 0; this.last = 0; this.showPaths = true; this.lastEv = null;
    this.rend = new Renderer(this, $('#view')); this.fx = new FX(this); this.world.on((n, d) => { this.fx.on(n, d); this.event(n, d); });
  }
  // --- události světa ---
  msg(t, cls = '', at) { const b = $('#msgs'), m = el('div', 'msg ' + cls); m.textContent = t; if (at && at.x !== undefined) { const p = { x: at.x, y: at.y }; m.onclick = () => { this.cam.x = p.x; this.cam.y = p.y; }; this.lastEv = p; } b.append(m); while (b.children.length > 6) b.firstChild.remove(); setTimeout(() => { m.classList.add('out'); setTimeout(() => m.remove(), 650); }, 6000); }
  event(n, d) {
    const me = this.me, now = performance.now() / 1000;
    if (n === 'warn' && d.p === me) { this.msg(d.msg, 'bad', d); Snd.play('warn'); if (d.x !== undefined) this.pings.push({ x: d.x, y: d.y, t: now, c: '#ff5a3a' }); if (['base', 'worm', 'harv', 'silo'].includes(d.key)) Snd.say(d.msg); }
    else if (n === 'ready' && d.p === me) { Snd.play('ready'); this.msg(`${BUILDINGS[d.id].name}: připraveno k umístění`, 'good'); Snd.say('Stavba dokončena'); }
    else if (n === 'unitDone' && d.p === me) { Snd.play('ready', 0.5); }
    else if (n === 'superReady') { if (d.p === me) { this.msg(`${SUPERS[me.fac.superw].name}: připraveno`, 'good'); Snd.say('Superzbraň připravena'); Snd.play('ready'); } }
    else if (n === 'super') { const own = d.p === me; this.msg(own ? `${SUPERS[d.k].name}: útok zahájen` : `Pozor! ${d.p.name}: ${SUPERS[d.k].name}`, own ? 'good' : 'bad', own || this.world.teamOf(d.p.id) === this.team || d.k === 'nuke' || this.world.visibleTo(this.team, d.x, d.y) ? d : null); if (!own) { Snd.play('alarm'); Snd.say('Nepřítel použil superzbraň'); if (d.k === 'nuke') this.pings.push({ x: d.x, y: d.y, t: now, c: '#ff3a1a' }); } }
    else if (n === 'captured') { if (d.old === me.id) { this.msg(`Nepřítel obsadil: ${d.b.def.name}`, 'bad', d.b); Snd.play('warn'); } else if (d.by === me.id) { this.msg(`Obsazeno: ${d.b.def.name}`, 'good', d.b); Snd.play('ready'); } if (this.sel.has(d.b)) this.sel.delete(d.b); }
    else if (n === 'defeat') { this.msg(d.p === me ? 'Vaše základna padla' : `${d.p.name}: vyřazeno`, d.p === me ? 'bad' : 'good'); if (d.p === me && !this.world.ending) this.end(false, true); }
    else if (n === 'over') this.end(d.team === this.team);
    else if (n === 'fail' && d.u.owner === me.id && !d.u.autocastTry) { this.msg(d.msg, 'bad'); Snd.play('bad'); }
    else if (n === 'boom' && d.e.owner === me.id && d.e.isB) this.msg(`Zničeno: ${d.e.def.name}`, 'bad', d.e);
    else if (n === 'built' && d.b.owner === me.id && d.b.type === 'radar') Snd.play('ready');
  }
  end(win, early) {
    if (this.ended) return; this.ended = true; this.paused = true; Snd.play(win ? 'win' : 'lose'); Snd.say(win ? 'Vítězství' : 'Porážka'); const w = this.world; const rows = w.players.map(p => `<tr><td style="color:${p.color}">${p.name === 'Vy' ? 'Vy: ' + p.fac.name : p.name}</td><td>${p.stats.built}</td><td>${p.stats.killed}</td><td>${p.stats.lost}</td><td>${p.stats.razed}</td><td>${Math.round(p.stats.mined)}</td></tr>`).join('');
    const btn = [['Nová hra', () => quit()], ['Hrát znovu', () => { closeModal(); launch(Menu.last); }]]; if (early) btn.push(['Sledovat dál', () => { closeModal(); w.reveal = true; this.paused = false; this.ended = false; }]); modal(win ? 'Vítězství' : 'Porážka', `<p>${win ? 'Poušť i koření patří vám.' : 'Písek pohltil vaši základnu.'} Doba bitvy ${fmtTime(w.time)}.</p><table><tr><th>Hráč</th><th>Vyrobeno</th><th>Zničeno</th><th>Ztraceno</th><th>Zbořeno</th><th>Vytěženo</th></tr>${rows}</table>`, btn);
  }
  pauseMenu() {
    if (this.ended) return; this.paused = true; const d = modal('Pauza', `<div class="sl"><label for="v-s">Zvuky</label><input type="range" id="v-s" min="0" max="1" step="0.05" value="${Snd.vol.sfx}"><label for="v-m">Hudba</label><input type="range" id="v-m" min="0" max="1" step="0.05" value="${Snd.vol.music}"><label for="v-v">Hlášení</label><input type="range" id="v-v" min="0" max="1" step="0.05" value="${Snd.vol.voice}"></div>${HELP}`, [['Pokračovat', () => this.resume()], ['Začít znovu', () => { closeModal(); launch(Menu.last); }], ['Ukončit do menu', () => quit()]]);
    for (const [i, k] of [['v-s', 'sfx'], ['v-m', 'music'], ['v-v', 'voice']]) d.querySelector('#' + i).oninput = e => { Snd.vol[k] = +e.target.value; Snd.setVol(); Store.set('vol', Snd.vol); };
  }
  resume() { closeModal(); this.paused = false; this.last = 0; }

  // --- smyčka ---
  loop(ts) {
    if (Game.cur !== this) return; requestAnimationFrame(t => this.loop(t)); const dt = this.last ? Math.min(0.1, (ts - this.last) / 1000) : 0.016; this.last = ts; const t0 = performance.now();
    if (!this.paused) { this.acc = Math.min(this.acc + dt * this.speed, 0.25); let n = 0; while (this.acc >= STEP && n++ < 8) { this.world.step(STEP); this.acc -= STEP; if (performance.now() - t0 > 45) { this.acc = 0; break; } } this.fx.update(dt * this.speed); }
    this.camera(dt); for (const e of this.sel) if (e.dead || (e.isU && e.owner !== this.me.id && !this.world.canSee(this.team, e))) this.sel.delete(e); if (this.sel.size > 1) for (const e of this.sel) if (e.owner !== this.me.id) this.sel.delete(e);
    if (!this.hovT || ts - this.hovT > 60) { this.hovT = ts; this.hover = this.mouse.in ? this.pick(this.rend.wx(this.mouse.x), this.rend.wy(this.mouse.y)) : null; this.cursor(); }
    this.rend.frame(this.paused ? 1 : this.acc / STEP, dt); UI.frame(dt); if (!this.uiT || ts - this.uiT > 110) { this.uiT = ts; UI.update(); this.preload(); }
  }
  // sprity toho, co se právě vyrábí, připravit předem na pozadí
  preload() { for (const p of this.world.players) { for (const c in p.queues) for (const q of p.queues[c].slice(0, 2)) Sprites.want(q.id, p.faction, p.color); for (const c in p.ready) if (p.ready[c]) Sprites.want(p.ready[c], p.faction, p.color); } }
  camera(dt) {
    const c = this.cam, k = this.keys, m = this.mouse; let dx = 0, dy = 0; if (k.has('ArrowLeft')) dx--; if (k.has('ArrowRight')) dx++; if (k.has('ArrowUp')) dy--; if (k.has('ArrowDown')) dy++;
    if (m.in && !this.pan && !this.paused && document.hasFocus()) { if (m.x < 5) dx--; if (m.x > innerWidth - 4) dx++; if (m.y < 5) dy--; if (m.y > innerHeight - 5) dy++; } const s = (950 / c.z) * dt; c.vx = lerp(c.vx || 0, dx, Math.min(1, dt * 12)); c.vy = lerp(c.vy || 0, dy, Math.min(1, dt * 12)); c.x += c.vx * s; c.y += c.vy * s;
    if (Math.abs(c.tz - c.z) > 0.05) { const R = this.rend, a = R.wx(m.x), b = R.wy(m.y); c.z = lerp(c.z, c.tz, Math.min(1, dt * 12)); if (m.x < R.vw) { c.x += a - R.wx(m.x); c.y += b - R.wy(m.y); } } c.x = clamp(c.x, 0, this.world.W); c.y = clamp(c.y, 0, this.world.H);
  }
  pick(x, y) {
    const w = this.world; let best = null, bd = 1e9; for (const u of w.units) { if (u.dead || u.carried || (u.def.worm && u.under) || !w.canSee(this.team, u)) continue; const oy = u.def.air ? 1.25 * KZ : 0.12, d = hypot(u.x - x, u.y - oy - y), r = u.r + (u.arm === 'inf' ? 0.2 : 0.14); if (d < r && d < bd) { bd = d; best = u; } } if (best) return best;
    if (x < 0 || y < 0 || x >= w.W || y >= w.H) return null; const b = w.get(w.bldAt[Math.floor(y) * w.W + Math.floor(x)]); return b && (b.seen || w.canSee(this.team, b)) ? b : null;
  }
  own() { return [...this.sel].filter(e => e.owner === this.me.id && e.isU && !e.dead); }
  casters(id) { return this.own().filter(u => u.def.ab === id); }
  cursor() { const h = this.hover, o = this.own(), M = this.mode; let c = 'default'; if (M) c = M.t === 'place' ? 'none' : 'crosshair'; else if (h && this.world.enemies(this.me.id, h.owner) && o.length) c = 'crosshair'; else if (h) c = 'pointer'; else if (o.length) c = 'default'; $('#view').style.cursor = c; }
  setMode(m) { this.mode = m; const T = { place: m && m.id ? `Umístit: ${BUILDINGS[m.id] ? BUILDINGS[m.id].name : ''}` : '', repair: 'Klikněte na budovu k opravě', sell: 'Klikněte na budovu k prodeji', amove: 'Útok-pohyb: klikněte na cíl', super: 'Vyberte cíl superzbraně', ability: m && m.ab ? `${ABILITIES[m.ab].name}: vyberte cíl` : '' }; $('#mode').textContent = m ? T[m.t] + ' (pravé tlačítko ruší)' : ''; }
  placePos(d) { return [Math.round(this.rend.wx(this.mouse.x) - d.w / 2), Math.round(this.rend.wy(this.mouse.y) - d.h / 2)]; }
  cardClick(id, e) { const w = this.world, p = this.me, d = BUILDINGS[id] || UNITS[id]; Snd.init(); if (d.isB && p.ready[d.cat] === id) { this.setMode({ t: 'place', id, cat: d.cat }); Snd.play('click'); return; } const y = w.why(p, id); if (y) { this.msg(y, 'bad'); Snd.play('bad'); return; } if (w.enqueue(p, id, e.shiftKey && d.isU ? 5 : 1)) Snd.play('click'); else { this.msg(d.isB ? 'Nejdřív dokončete rozestavěnou budovu' : 'Fronta je plná', 'bad'); Snd.play('bad'); } UI.refreshCards(); }
  sell(b) { this.world.sell(b); this.sel.delete(b); }
  useAbility(id, all) {
    const w = this.world, A = ABILITIES[id], us = this.casters(id), rd = us.filter(u => u.cd <= 0 && !(u.stunT > w.time)); if (!rd.length) { Snd.play('bad'); return; }
    if (A.target === 'self') { let l = rd; if (A.danger) l = [rd.find(u => u.fuseT) || rd[0]]; else if (A.toggle) { const on = rd.some(u => !u[A.toggle]); l = rd.filter(u => !!u[A.toggle] !== on); } let ok = 0; for (const u of l) if (w.cast(u)) ok++; if (ok) Snd.play('order'); } else { this.setMode({ t: 'ability', ab: id, all }); Snd.play('click'); }
  }
  mark(x, y, c = '#b4ff9a') { this.marks.push({ x, y, c, t: performance.now() / 1000 }); }
  modeClick(x, y, e) {
    const w = this.world, M = this.mode, me = this.me, h = this.pick(x, y);
    if (M.t === 'place') { const d = BUILDINGS[M.id], [tx, ty] = this.placePos(d); if (w.place(me, M.cat, tx, ty)) { this.setMode(null); } else { Snd.play('bad'); this.msg('Tady stavět nelze: potřebujete volnou skálu do 3 dílců od základny', 'bad'); } return; }
    if (M.t === 'repair') { if (h && h.isB && h.owner === me.id) { h.repairing = !h.repairing; Snd.play('click'); } else Snd.play('bad'); return; }
    if (M.t === 'sell') { if (h && h.isB && h.owner === me.id) this.sell(h); else Snd.play('bad'); if (!e.shiftKey) this.setMode(null); return; }
    if (M.t === 'super') { if (w.fireSuper(me, x, y)) this.setMode(null); return; }
    if (M.t === 'amove') { const o = this.own(); if (o.length) { if (h && w.enemies(me.id, h.owner)) for (const u of o) w.order(u, { t: u.def.weapon ? 'attack' : 'move', id: h.id, x: h.x, y: h.y }, e.shiftKey); else w.groupMove(o, x, y, 'amove', e.shiftKey); this.mark(x, y, '#ff9a70'); Snd.play('order'); } if (!e.shiftKey) this.setMode(null); return; }
    if (M.t === 'ability') {
      const A = ABILITIES[M.ab]; let us = this.casters(M.ab).filter(u => u.cd <= 0); if (!us.length) { this.setMode(null); return; } us.sort((a, b) => hypot(a.x - x, a.y - y) - hypot(b.x - x, b.y - y)); let o = { x, y };
      if (A.target === 'unit') { if (!h || !w.enemies(me.id, h.owner) || (M.ab === 'parasite' && (h.isB || h.arm === 'inf' || h.def.air || h.def.worm))) { Snd.play('bad'); this.msg(M.ab === 'parasite' ? 'Vyberte nepřátelské vozidlo' : 'Vyberte nepřátelský cíl', 'bad'); return; } o = { id: h.id, x: h.x, y: h.y }; }
      if (M.ab === 'blink' && !w.expl[this.team][w.idx(x, y)]) { Snd.play('bad'); this.msg('Do neprozkoumaného území skočit nelze', 'bad'); return; }
      if (!(M.all || e.shiftKey)) us = us.slice(0, 1); let ok = 0; for (const u of us) if (w.cast(u, o)) ok++; if (ok) { this.mark(o.x, o.y, '#ffd97a'); Snd.play('order'); } this.setMode(null);
    }
  }
  // chytrý rozkaz pravým tlačítkem
  command(x, y, add, mini) {
    const w = this.world, me = this.me, o = this.own(); if (!o.length) { const b = [...this.sel].filter(e => e.isB && e.owner === me.id && e.def.makes); if (b.length) { for (const q of b) q.rally = { x, y }; this.mark(x, y); Snd.play('order'); } return; }
    const h = mini ? null : this.pick(x, y), i = w.idx(x, y); let c = '#b4ff9a'; const rest = [];
    for (const u of o) {
      if (h && w.enemies(me.id, h.owner)) { c = '#ff7a55'; if (u.def.capture && h.isB) { w.order(u, { t: 'capture', id: h.id }, add); continue; } if (u.type === 'saboteur' && h.isB) { if (u.cd <= 0) { w.order(u, { t: 'c4', id: h.id }, add); continue; } } if (u.def.weapon && w.canHit(u, h)) { w.order(u, { t: 'attack', id: h.id, x: h.x, y: h.y }, add); continue; } }
      else if (h && h.isB && h.owner === me.id) { if (u.def.harvest && h.type === 'refinery') { w.order(u, { t: 'return' }, add); u.cargo > 5 || (u.hs = 'find'); continue; } if (h.type === 'repair' && u.arm !== 'inf' && !u.def.air) { w.order(u, { t: 'repair', id: h.id }, add); continue; } }
      if (u.def.harvest && w.spice[i] > 5 && w.expl[this.team][i]) { w.order(u, { t: 'harvest', x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 }, false); c = '#ffc266'; continue; } rest.push(u);
    }
    if (rest.length) w.groupMove(rest, x, y, 'move', add); this.mark(h && c !== '#b4ff9a' ? h.x : x, h && c !== '#b4ff9a' ? h.y : y, c); Snd.play('order');
  }
  selectAt(x, y, add, dbl) {
    const h = this.pick(x, y), w = this.world; if (dbl && h && h.isU && h.owner === this.me.id) { if (!add) this.sel.clear(); for (const u of w.units) if (!u.dead && u.owner === this.me.id && u.type === h.type && this.rend.onScreen(u.x, u.y, 0)) this.sel.add(u); Snd.play('select'); return; }
    if (add && h && h.owner === this.me.id) { this.sel.has(h) ? this.sel.delete(h) : this.sel.add(h); } else { this.sel.clear(); if (h && !(h.isU && !w.canSee(this.team, h))) this.sel.add(h); } if (h) Snd.play('select');
  }
  selectBox(a, b, c, d, add) { const R = this.rend, x0 = R.wx(Math.min(a, c)), x1 = R.wx(Math.max(a, c)), y0 = R.wy(Math.min(b, d)), y1 = R.wy(Math.max(b, d)); const l = this.world.units.filter(u => !u.dead && !u.carried && u.owner === this.me.id && !u.def.worm && u.x > x0 - 0.15 && u.x < x1 + 0.15 && u.y - (u.def.air ? 1 : 0) > y0 - 0.15 && u.y - (u.def.air ? 1 : 0.1) < y1 + 0.15); if (!add) this.sel.clear(); const f = l.filter(u => !u.def.harvest && !u.def.carry && u.type !== 'mcv'); for (const u of f.length ? f : l) this.sel.add(u); if (l.length) Snd.play('select'); }
  // --- vstup ---
  key(e, down) {
    if (down) { if (['INPUT', 'SELECT'].includes(e.target.tagName)) return; const c = e.code; this.keys.add(c); if (c.startsWith('Arrow') || c === 'Tab' || c === 'Space' || /^F[1-5]$/.test(c) || c.startsWith('Alt')) e.preventDefault(); if (e.repeat) return;
      if (c === 'Escape' || c === 'KeyP') { if (!$('#modal').hidden) { if (!this.ended) this.resume(); } else if (c === 'Escape' && this.mode) this.setMode(null); else this.pauseMenu(); return; } if (this.paused) return;
      if (c.startsWith('Alt')) this.showBars = true; const dg = c.match(/^Digit([1-9])$/); if (dg) { const n = dg[1]; e.preventDefault(); if (e.ctrlKey || e.shiftKey || e.metaKey) { for (const u of this.world.units) if (u.grp === n) u.grp = ''; this.groups[n] = this.own(); for (const u of this.groups[n]) u.grp = n; if (this.groups[n].length) { Snd.play('select'); this.msg(`Skupina ${n} vytvořena`); } } else { const g = (this.groups[n] || []).filter(u => !u.dead && u.owner === this.me.id); if (g.length) { this.sel = new Set(g); Snd.play('select'); const t = performance.now(); if (this.lg === n && t - this.lgt < 400) { this.cam.x = g.reduce((s, u) => s + u.x, 0) / g.length; this.cam.y = g.reduce((s, u) => s + u.y, 0) / g.length; } this.lg = n; this.lgt = t; } } return; } if (e.ctrlKey || e.metaKey) return;
      const F = c.match(/^F([1-5])$/); if (F) { UI.setTab(CATS[F[1] - 1].id); return; } const k = c.replace('Key', ''), ai = AB_KEYS.indexOf(k); if (ai >= 0) { const L = UI.abBtns || []; if (L[ai]) this.useAbility(L[ai][0], e.shiftKey); return; }
      const o = this.own(), w = this.world; if (k === 'A' && o.length) this.setMode({ t: 'amove' }); else if (k === 'S') { o.forEach(u => w.stop(u)); Snd.play('click'); } else if (k === 'X') { o.forEach(u => { const a = rnd(TAU); w.order(u, { t: 'move', x: u.x + Math.cos(a) * 3, y: u.y + Math.sin(a) * 3 }); }); Snd.play('order'); } else if (k === 'H') { const b = w.blds.find(b => !b.dead && b.owner === this.me.id && b.type === 'yard') || w.blds.find(b => !b.dead && b.owner === this.me.id); if (b) { this.cam.x = b.x; this.cam.y = b.y; } } else if (c === 'Space' && this.lastEv) { this.cam.x = this.lastEv.x; this.cam.y = this.lastEv.y; } else if (c === 'Tab') { this.sel = new Set(w.units.filter(u => !u.dead && u.owner === this.me.id && u.def.weapon)); Snd.play('select'); } }
    else { this.keys.delete(e.code); if (e.code.startsWith('Alt')) { this.showBars = false; e.preventDefault(); } }
  }
  pointer(type, e) {
    const m = this.mouse; m.x = e.clientX; m.y = e.clientY; const R = this.rend, x = R.wx(m.x), y = R.wy(m.y);
    if (type === 'down') { Snd.init(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); if (this.paused || m.x > R.vw) return; if (e.button === 1) { this.pan = { x: m.x, y: m.y }; e.preventDefault(); } else if (e.button === 0) { if (this.mode) this.modeClick(x, y, e); else this.drag = { x: m.x, y: m.y, on: false }; } else if (e.button === 2) { if (this.mode) this.setMode(null); else this.command(x, y, e.shiftKey); } }
    else if (type === 'move') { if (this.pan) { this.cam.x -= (m.x - this.pan.x) / this.cam.z; this.cam.y -= (m.y - this.pan.y) / this.cam.z; this.pan = { x: m.x, y: m.y }; } if (this.drag && hypot(m.x - this.drag.x, m.y - this.drag.y) > 6) this.drag.on = true; }
    else if (type === 'up') { if (e.button === 1) this.pan = null; if (e.button === 0 && this.drag) { const d = this.drag; this.drag = null; if (d.on) this.selectBox(d.x, d.y, m.x, m.y, e.shiftKey); else { const t = performance.now(), dbl = t - (this.lc || 0) < 330; this.lc = t; this.selectAt(x, y, e.shiftKey, dbl); } } }
  }
}
Game.cur = null;

const TIPS = ['Koření roste jen v písku a v písku žijí červi. Kombajny před nimi samy ujíždějí na skálu a vyhýbají se i polím u nepřátelské základny.', 'Dělová věž nedosáhne na letadla. Raketová ano, ale potřebuje energii.', 'Jednotky používají schopnosti samy. Pravým tlačítkem na ikonu schopnosti automatiku vypnete.', 'Transportéry samy vozí kombajny k vzdáleným ložiskům.', 'Radar a věže prozradí maskované jednotky, které se příliš přiblíží.', 'Útok-pohyb (klávesa A) je bezpečnější než obyčejný přesun.', 'Zkušené jednotky střílejí silněji a elity se samy opravují. Nenechte je padnout.', 'Najetím na kořenný výron ho odpálíte a získáte nové ložisko.'];
async function launch(cfg) {
  Game.cur = null; $('#menu').hidden = true; $('#hud').hidden = true; $('#tip').hidden = true; closeModal(); const L = $('#load'), bar = $('#load-p'); bar.style.width = '0'; $('#load-h').textContent = pick(TIPS); L.hidden = false; await new Promise(r => setTimeout(r, 40));
  const map = generateMap(cfg.params); Sprites.reset(map.theme); const g = new Game(cfg, map), P = g.world.players; let a = 0, b = 0; const show = () => (bar.style.width = a * 62 + b * 38 + '%');
  // terén a základní sprity počítají vlákna souběžně
  Sprites.jobs = []; P.forEach((p, i) => { for (const k of i ? ['yard', 'wind', 'refinery', 'barracks'] : Object.keys(BUILDINGS)) if (BM[k]) Sprites.want(k, p.faction, p.color); for (const u of ['inf', 'trike', 'tank', 'harv']) Sprites.want(u, p.faction, p.color); }); for (const q of ['land/boom', 'land/smoke', 'land/crater']) if (Sheets.has(q)) Sprites.jobs.push(Sheets.get(q, '').p); if ((map.worms && g.opts.worms !== 'off') || P.some(p => p.faction === 'zahir')) for (const q of ['worm/breach', 'worm/swim', 'worm/wake']) if (Sheets.has(q)) Sprites.jobs.push(Sheets.get(q, g.sandTint).p);
  const J = Sprites.jobs; Sprites.jobs = null; let n = 0; await Promise.all([g.terrain.buildAll(p => { a = p; show(); }), ...J.map(j => j.then(() => { b = ++n / J.length; show(); }))]);
  P.forEach(p => { for (const u of ['mcv', 'carry', 'quad', 'rocket', 'gturret', 'rturret']) Sprites.want(u, p.faction, p.color); });
  await g.terrain.props(); UI.init(g); L.hidden = true; $('#hud').hidden = false; g.rend.resize(); Game.cur = g; g.running = true; g.setMode(null); requestAnimationFrame(t => g.loop(t));
}
function quit() { Game.cur = null; closeModal(); $('#hud').hidden = true; $('#tip').hidden = true; if (window.speechSynthesis) speechSynthesis.cancel(); Menu.open(); }

addEventListener('keydown', e => Game.cur && Game.cur.key(e, true)); addEventListener('keyup', e => Game.cur && Game.cur.key(e, false));
// hlášky leží nad mapou: tažení a jiná tlačítka předat mapě, prostý klik nechat hlášce
{ let st = null; const M = $('#msgs'), pass = e => { st = null; $('#view').setPointerCapture(e.pointerId); };
  M.addEventListener('pointerdown', e => { if (!Game.cur) return; if (e.button === 0) st = e; else { pass(e); Game.cur.pointer('down', e); } });
  addEventListener('pointermove', e => { if (st && Game.cur && hypot(e.clientX - st.clientX, e.clientY - st.clientY) > 6) { const s = st; pass(e); Game.cur.pointer('down', s); Game.cur.pointer('move', e); } });
  addEventListener('pointerup', () => { st = null; }); }
addEventListener('blur', () => { if (Game.cur) { Game.cur.keys.clear(); Game.cur.showBars = false; Game.cur.pan = null; } });
addEventListener('resize', () => Game.cur && Game.cur.rend.resize());
addEventListener('contextmenu', e => { if (Game.cur) e.preventDefault(); });
{ const v = $('#view'); v.addEventListener('pointerdown', e => { if (Game.cur) { v.setPointerCapture(e.pointerId); Game.cur.pointer('down', e); } }); v.addEventListener('pointermove', e => Game.cur && Game.cur.pointer('move', e)); v.addEventListener('pointerup', e => Game.cur && Game.cur.pointer('up', e)); v.addEventListener('wheel', e => { if (!Game.cur) return; e.preventDefault(); const c = Game.cur.cam; c.tz = clamp(c.tz * Math.pow(1.0013, -e.deltaY), 22, 84); }, { passive: false }); addEventListener('mousemove', e => { if (Game.cur) { const m = Game.cur.mouse; m.x = e.clientX; m.y = e.clientY; m.in = true; } }); document.addEventListener('mouseleave', () => { if (Game.cur) Game.cur.mouse.in = false; }); }
if (window.speechSynthesis) speechSynthesis.getVoices();
Menu.open();
