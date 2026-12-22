'use strict';
// ---------------------------------------------------------------------------
// Speciální schopnosti jednotek a superzbraně frakcí
//  target: self | point | unit;  ai(w,u) vrací cíl pro automatické použití nebo null
// ---------------------------------------------------------------------------
const nearEnemies = (w, u, r, f) => { const o = []; w.eachNear(u.x, u.y, r, e => { if (w.enemies(u.owner, e.owner) && !e.def.worm && w.canSee(w.teamOf(u.owner), e) && (!f || f(e))) o.push(e); }); return o; };
const nearFriends = (w, u, r, f) => { const o = []; w.eachNear(u.x, u.y, r, e => { if (w.teamOf(u.owner) === w.teamOf(e.owner) && (!f || f(e))) o.push(e); }); return o; };
// střed nejhustšího shluku
const cluster = (list, r) => { let best = null, bn = 0; for (const a of list) { let n = 0; for (const b of list) if (dist(a, b) < r) n += b.isB ? 2 : 1; if (n > bn) { bn = n; best = a; } } return best ? { x: best.x, y: best.y, n: bn } : null; };
// volné místo pro minu: pod vozidlem, jinak těsně vedle (pole 3×3)
const MINE_GAP = 0.8, MINE_MAX = 40;
const mineSpot = (w, u) => { for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = u.x + i * MINE_GAP, y = u.y + j * MINE_GAP; if (!w.blockedAt(x, y) && !w.mines.some(m => !m.dead && m.owner === u.owner && hypot(m.x - x, m.y - y) < MINE_GAP - 0.1)) return { x, y }; } return null; };
const isVeh = e => e.arm !== 'inf' && !e.def.air && !e.def.worm;

// schopnosti, které jednotku přesunou nebo zastaví: hráčův přesun nesmějí přerušit
const DISPLACING = new Set(['digin', 'siegemode', 'ram', 'bombrun', 'c4', 'blink', 'burrow']);

const ABILITIES = {
  digin: { name: 'Zakopat se', icon: '⛏', cd: 2, target: 'self', toggle: 'dug',
    desc: 'Četa se zakope: poloviční poškození a +1 dostřel, ale nemůže se hýbat. Rozkaz k pohybu zákop zruší.',
    fn(w, u) { u.dug = !u.dug; if (u.dug) { u.ord = null; u.path = null; u.pend = false; w.emit('dust', { x: u.x, y: u.y, n: 8 }); } },
    ai(w, u) { return !u.dug && !u.ord && w.time - u.hitT < 1.5 ? {} : null; } },
  guided: { name: 'Naváděná střela', icon: '➹', cd: 22, target: 'unit', range: 8,
    desc: 'Jedna těžká střela se 110 poškození na velkou vzdálenost. Neminula by ani letoun.',
    fn(w, u, o) { const t = w.get(o.id); if (!t) return; const a = Math.atan2(t.y - u.y, t.x - u.x); u.ang = a; w.launch(u, t, { kind: 'rocket', type: 'rocket', speed: 11, snd: 'rocket', big: 1 }, a, 110, 0, 1); },
    ai(w, u) { const e = nearEnemies(w, u, 8, e => e.arm !== 'inf' && e.hp > 90)[0]; return e ? { id: e.id } : null; } },
  fieldfix: { name: 'Polní oprava', icon: '✚', cd: 22, target: 'self', radius: 3,
    desc: 'Okamžitě opraví vozidla o 130 a budovy o 250 zdraví v okruhu 3 dílců.',
    fn(w, u) { w.eachNear(u.x, u.y, 3, o => { if (w.teamOf(o.owner) === w.teamOf(u.owner) && o.arm !== 'inf') { o.hp = Math.min(o.maxHp, o.hp + 130); w.emit('heal', { x: o.x, y: o.y }); } }); w.bldNear(u.x, u.y, 3, b => { if (w.teamOf(b.owner) === w.teamOf(u.owner)) { b.hp = Math.min(b.maxHp, b.hp + 250); w.emit('heal', { x: b.x, y: b.y }); } }); w.emit('ring', { x: u.x, y: u.y, r: 3, c: '#8dffb0' }); },
    ai(w, u) { let hurt = nearFriends(w, u, 3, e => e.arm !== 'inf' && e.hp < e.maxHp * 0.6).length > 0; w.bldNear(u.x, u.y, 3, b => { if (w.teamOf(b.owner) === w.teamOf(u.owner) && b.hp < b.maxHp * 0.6) hurt = true; }); return hurt ? {} : null; } },
  nitro: { name: 'Nitro', icon: '»', cd: 14, target: 'self', desc: 'Dvojnásobná rychlost na 4 sekundy.',
    fn(w, u) { u.nitroT = w.time + 4; w.emit('nitro', { u }); },
    ai(w, u) { return u.moving && w.time - u.hitT < 1 ? {} : null; } },
  mine: { name: 'Položit minu', icon: '◉', cd: 11, target: 'self', desc: 'Položí skrytou minu se 170 poškození. Když stojí, vytvoří kolem sebe souvislé pole až 9 min. Vznášedla je nespustí.',
    fn(w, u) { const s = mineSpot(w, u) || u; w.mines.push({ x: s.x, y: s.y, owner: u.owner, arm: w.time + 1.5 }); const own = w.mines.filter(m => m.owner === u.owner && !m.dead); if (own.length > MINE_MAX) own[0].dead = true; w.emit('minelay', { x: s.x, y: s.y }); },
    ai(w, u) { return !u.moving && w.mines.filter(m => m.owner === u.owner).length < MINE_MAX && Math.random() < 0.3 && mineSpot(w, u) ? {} : null; } },
  smoke: { name: 'Kouřová clona', icon: '☁', cd: 24, target: 'self', radius: 2.2, desc: '8 sekund kryje okolí kouřem: 60 % střel na jednotky uvnitř mine.',
    fn(w, u) { w.addZone({ kind: 'smoke', x: u.x, y: u.y, r: 2.2, dur: 8, owner: u.owner }); w.emit('sfx', { n: 'hiss', x: u.x, y: u.y }); },
    ai(w, u) { return w.time - u.hitT < 1 && u.hp < u.maxHp * 0.6 && !w.smoked(u.x, u.y) ? {} : null; } },
  siegemode: { name: 'Obléhací režim', icon: '⌖', cd: 3, target: 'self', toggle: 'sieged', desc: 'Zakotví: +3,5 dostřelu a +25 % poškození, ale nehýbe se a nestřílí nablízko.',
    fn(w, u) { u.sieged = !u.sieged; if (u.sieged) { u.ord = null; u.path = null; u.pend = false; } u.cool = Math.max(u.cool, 1); w.emit('dust', { x: u.x, y: u.y, n: 12 }); w.emit('sfx', { n: 'clank', x: u.x, y: u.y }); },
    ai(w, u) {
      const f = e => !e.def.air && dist(e, u) > 2.7;
      let any = nearEnemies(w, u, 9.3, f).length > 0; if (!any) w.bldNear(u.x, u.y, 9.3, b => { if (w.enemies(u.owner, b.owner) && w.canSee(w.teamOf(u.owner), b)) any = true; });
      if (!u.sieged) return any && !u.moving ? {} : any && u.ord && u.ord.t === 'amove' ? {} : null;
      if (any) { u.idleS = 0; return null; } u.idleS = (u.idleS || 0) + 1; return u.idleS > 8 ? {} : null;
    } },
  barrage: { name: 'Raketový déšť', icon: '⁂', cd: 30, target: 'point', range: 11, radius: 2, desc: 'Vypálí 10 raket do oblasti na vzdálenost 11 dílců.',
    fn(w, u, o) { for (let k = 0; k < 10; k++) w.after(k * 0.17, () => { if (u.dead) return; const a = rnd(TAU), r = Math.sqrt(Math.random()) * 2; const x = o.x + Math.cos(a) * r, y = o.y + Math.sin(a) * r; u.tAng = Math.atan2(o.y - u.y, o.x - u.x); w.addProj({ kind: 'rocket', x: u.x, y: u.y, tx: x, ty: y, a: u.tAng + rnd(-0.5, 0.5), sp: 9, dmg: 42, type: 'siege', splash: 1, src: u.id, owner: u.owner }); w.emit('sfx', { n: 'rocket', x: u.x, y: u.y }); }); },
    ai(w, u) { const l = nearEnemies(w, u, 11, e => !e.def.air); w.bldNear(u.x, u.y, 10.5, b => { if (w.enemies(u.owner, b.owner) && w.canSee(w.teamOf(u.owner), b)) l.push(b); }); const c = cluster(l, 2.2); return c && c.n >= 3 ? c : null; } },
  overdrive: { name: 'Přetížení sběru', icon: '⚙', cd: 28, target: 'self', desc: '10 sekund sbírá 2,5× rychleji. Otřesy ale silně lákají červy!',
    fn(w, u) { u.overT = w.time + 10; w.emit('nitro', { u }); },
    ai(w, u) { return u.hs === 'dig' && u.cargo < 250 && !w.units.some(e => e.def.worm && !e.dead && dist(e, u) < 14) ? {} : null; } },
  deploy: { name: 'Rozložit dvůr', icon: '▣', cd: 1, target: 'self', desc: 'Rozloží se v nový Stavební dvůr (potřebuje 3×3 dílce skály).',
    can(w, u) { const x = Math.floor(u.x) - 1, y = Math.floor(u.y) - 1; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (!w.tileOk(u.owner, x + i, y + j)) return 'Zde se dvůr rozložit nedá, najděte volnou skálu 3×3'; return null; },
    fn(w, u) { const e = this.can(w, u); if (e) { w.emit('fail', { u, msg: e }); u.cd = 0; return; } const x = Math.floor(u.x) - 1, y = Math.floor(u.y) - 1; u.dead = true; w.ents.delete(u.id); w.addBuilding('yard', u.owner, x, y); } },
  bombrun: { name: 'Kobercový nálet', icon: '✈', cd: 26, target: 'point', range: 9, radius: 1.6, desc: 'Prolétne nad cílem a shodí řadu šesti pum.',
    fn(w, u, o) { const a = Math.atan2(o.y - u.y, o.x - u.x), D = hypot(o.x - u.x, o.y - u.y); u.path = [clamp(o.x + Math.cos(a) * 4, 1, w.W - 1), clamp(o.y + Math.sin(a) * 4, 1, w.H - 1)]; u.pi = 0; u.fly = 2; for (let k = 0; k < 6; k++) { const x = o.x + Math.cos(a) * (k - 2.5) * 0.75, y = o.y + Math.sin(a) * (k - 2.5) * 0.75; w.after(Math.max(0.05, (D + (k - 2.5) * 0.75) / u.def.speed) + 0.3, () => { w.emit('bomb', { x, y, r: 1.2 }); w.blast(x, y, 1.2, 62, 'siege', { owner: u.owner, id: u.id, isU: !u.dead, xp: 0, vet: 0, def: u.def, ghost: true, dead: true }); }); } },
    ai(w, u) { const l = nearEnemies(w, u, 9, e => !e.def.air); w.bldNear(u.x, u.y, 9, b => { if (w.enemies(u.owner, b.owner) && w.canSee(w.teamOf(u.owner), b)) l.push(b); }); const c = cluster(l, 1.8); return c && c.n >= 2 ? c : null; } },

  // --- Aldarin ---
  headshot: { name: 'Přesný výstřel', icon: '✛', cd: 18, target: 'unit', range: 10.5, desc: 'Pěšáka zabije na místě. Vozidlu ustřelí optiku: 70 poškození a 5 s ochromení.',
    fn(w, u, o) { const t = w.get(o.id); if (!t) return; const a = Math.atan2(t.y - u.y, t.x - u.x); u.ang = a; u.revealT = w.time + 3; w.emit('shot', { u, t, w: WEAPONS.sniper, a, m: w.muzzle(u, a) }); w.emit('tracer', { m: w.muzzle(u, a), x: t.x, y: t.y, z: 0.2, w: { kind: 'snipe', big: 1 }, owner: u.owner }); if (t.arm === 'inf') w.damage(t, 9999, 'true', u); else { w.damage(t, 70, 'true', u); if (!t.dead) { t.stunT = Math.max(t.stunT || 0, w.time + 5); w.emit('zap', { x: t.x, y: t.y }); } } },
    ai(w, u) { const l = nearEnemies(w, u, 10.5).sort((a, b) => (b.def.cost || 0) - (a.def.cost || 0)); return l[0] && (l[0].def.cost || 0) >= 100 ? { id: l[0].id } : null; } },
  aegis: { name: 'Aegis', icon: '⬡', cd: 30, target: 'self', radius: 3, desc: 'Na 6 sekund obalí spojence do 3 dílců štítem, který pohltí 85 % poškození.',
    fn(w, u) { w.eachNear(u.x, u.y, 3, o => { if (w.teamOf(o.owner) === w.teamOf(u.owner)) o.aegisT = w.time + 6; }); u.bubbleT = w.time + 6; w.emit('ring', { x: u.x, y: u.y, r: 3, c: '#8ec6ff' }); w.emit('sfx', { n: 'shield', x: u.x, y: u.y }); },
    ai(w, u) { const l = nearFriends(w, u, 3, e => w.time - e.hitT < 1 && !(e.aegisT > w.time)); return l.length >= 2 || l.some(e => e.hp < e.maxHp * 0.55) ? {} : null; } },
  resonance: { name: 'Rezonance', icon: '◎', cd: 26, target: 'self', radius: 3.3, desc: 'Po krátkém nabití zvukový výbuch: až 95 poškození a 2,5 s omráčení všem nepřátelům do 3,3 dílce.',
    fn(w, u) { w.emit('charge', { u, d: 0.6, c: '#9fd8ff' }); w.after(0.6, () => { if (u.dead) return; w.emit('ring', { x: u.x, y: u.y, r: 3.3, c: '#bfe6ff', big: 1 }); w.emit('sfx', { n: 'sonic', x: u.x, y: u.y }); w.blast(u.x, u.y, 3.3, 95, 'sonic', u); w.eachNear(u.x, u.y, 3.3, o => { if (w.enemies(u.owner, o.owner) && !o.under) { o.stunT = Math.max(o.stunT, w.time + 2.5); if (o.def.worm) o.stunT = w.time + 1; } }); }); },
    ai(w, u) { return nearEnemies(w, u, 3, e => !e.def.air).length >= 2 ? {} : null; } },
  emp: { name: 'EMP puma', icon: '⚡', cd: 28, target: 'point', range: 7, radius: 2.5, desc: 'Ochromí vozidla, letouny i věže v okruhu 2,5 dílce na 6 sekund.',
    fn(w, u, o) { w.addProj({ kind: 'shell', emp: 1, x: u.x, y: u.y, z: 1.3, z0: 1.3, tx: o.x, ty: o.y, sp: 8, dmg: 0, type: 'true', src: u.id, owner: u.owner }); w.after(hypot(o.x - u.x, o.y - u.y) / 8, () => { w.emit('empblast', { x: o.x, y: o.y, r: 2.5 }); w.eachNear(o.x, o.y, 2.5, e => { if (w.enemies(u.owner, e.owner) && e.arm !== 'inf' && !e.def.worm) { e.stunT = Math.max(e.stunT, w.time + 6); e.aegisT = 0; } }); w.bldNear(o.x, o.y, 2.3, b => { if (w.enemies(u.owner, b.owner) && b.def.weapon) b.stunT = w.time + 6; }); }); },
    ai(w, u) { const l = nearEnemies(w, u, 7, e => isVeh(e) && !(e.stunT > w.time)); w.bldNear(u.x, u.y, 7, b => { if (w.enemies(u.owner, b.owner) && b.def.weapon && !(b.stunT > w.time)) l.push(b); }); const c = cluster(l, 2.4); return c && c.n >= 2 ? c : null; } },

  // --- Vorgath ---
  stim: { name: 'Stimulanty', icon: '✹', cd: 17, target: 'self', desc: 'Obětuje 15 % zdraví. Na 7 sekund dvojnásobná palba, +50 % rychlost a −20 % poškození.',
    fn(w, u) { u.hp = Math.max(1, u.hp - u.maxHp * 0.15); u.stimT = w.time + 7; w.emit('nitro', { u }); w.emit('sfx', { n: 'stim', x: u.x, y: u.y }); },
    ai(w, u) { return u.hp > u.maxHp * 0.5 && nearEnemies(w, u, 4.5).length ? {} : null; } },
  firewall: { name: 'Ohnivá stěna', icon: '♨', cd: 20, target: 'point', range: 5, desc: 'Vychrlí pás hořícího napalmu, který 8 sekund spaluje vše uvnitř.',
    fn(w, u, o) { const a = Math.atan2(o.y - u.y, o.x - u.x); u.tAng = a; for (let k = 0; k < 5; k++) w.after(k * 0.12, () => { const x = u.x + Math.cos(a) * (1.2 + k * 0.95), y = u.y + Math.sin(a) * (1.2 + k * 0.95); w.emit('flame', { m: { x: u.x, y: u.y, z: 0.3 }, a, x, y }); w.addZone({ kind: 'fire', x, y, r: 0.85, dur: 8, dps: 30, owner: u.owner }); }); w.emit('sfx', { n: 'flame', x: u.x, y: u.y }); },
    ai(w, u) { const l = nearEnemies(w, u, 5, e => !e.def.air); w.bldNear(u.x, u.y, 4.5, b => { if (w.enemies(u.owner, b.owner)) l.push(b); }); return l.length >= 2 ? { x: l[0].x, y: l[0].y } : null; } },
  ram: { name: 'Beraní úder', icon: '⇛', cd: 16, target: 'point', range: 7, desc: 'Prudký výpad vpřed. Zasaženým způsobí 130 poškození, odmrští je a na 2 s omráčí.',
    fn(w, u, o) { const a = Math.atan2(o.y - u.y, o.x - u.x); u.dash = { a, left: Math.min(7, hypot(o.x - u.x, o.y - u.y) + 0.8), hit: new Set() }; u.ang = a; u.path = null; u.pend = false; w.emit('nitro', { u }); w.emit('sfx', { n: 'ram', x: u.x, y: u.y }); },
    ai(w, u) { const l = nearEnemies(w, u, 6, e => !e.def.air && dist(e, u) > 1.8); const e = l.find(isVeh) || l[0]; return e && w.clearLine(u.x, u.y, e.x, e.y, 0.3) ? { x: e.x, y: e.y } : null; } },
  meltdown: { name: 'Přetížit reaktor', icon: '☢', cd: 1, target: 'self', radius: 4, danger: 1, toggle: 'fuseT', desc: 'Po 3 sekundách stroj exploduje: až 700 poškození v okruhu 4 dílců, i vlastním jednotkám! Druhým stiskem odpočet zrušíte.',
    fn(w, u) { if (u.fuseT) { u.fuseT = 0; return; } u.fuseT = w.time + 3; u.path = null; w.emit('charge', { u, d: 3, c: '#ff7a3a' }); w.emit('sfx', { n: 'alarm', x: u.x, y: u.y }); },
    ai(w, u) { if (u.fuseT) return null; const l = nearEnemies(w, u, 3.2); let n = l.length; w.bldNear(u.x, u.y, 3, b => { if (w.enemies(u.owner, b.owner)) n += 2; }); return u.hp < u.maxHp * 0.16 && n >= 2 && nearFriends(w, u, 4, e => e !== u).length < n ? {} : null; } },

  // --- Sylith ---
  c4: { name: 'Umístit nálož', icon: '✸', cd: 35, target: 'unit', range: 0.9, bld: 1, desc: 'Připevní nálož na nepřátelskou budovu nebo vozidlo. Za 4 sekundy exploduje s 1300 poškození.',
    fn(w, u, o) { const t = w.get(o.id); if (!t) return; w.emit('c4', { t }); t.bombT = w.time + 4; w.after(4, () => { if (t.dead) return; w.emit('bomb', { x: t.x, y: t.y, r: 1.8 }); w.damage(t, 1300, 'true', u.dead ? { owner: u.owner, ghost: true } : u); }); u.revealT = w.time + 0.8; },
    ai(w, u) { let r = null; w.bldNear(u.x, u.y, w.players[u.owner].ai ? 12 : 7, b => { if (!r && w.enemies(u.owner, b.owner) && !(b.bombT > w.time) && b.def.cost !== 120) r = { id: b.id }; }); return r; } },
  parasite: { name: 'Parazit', icon: '❋', cd: 22, target: 'unit', range: 5.5, desc: 'Vypustí na vozidlo parazita: 10 sekund ubírá 20 zdraví/s, zpomaluje a léčí vaše okolní stroje.',
    fn(w, u, o) { const t = w.get(o.id); if (!t || t.isB) return; t.paraT = w.time + 10; t.paraO = u.owner; w.emit('parasite', { t, u }); },
    ai(w, u) { const e = nearEnemies(w, u, 5.5, e => isVeh(e) && !(e.paraT > w.time)).sort((a, b) => b.hp - a.hp)[0]; return e ? { id: e.id } : null; } },
  blink: { name: 'Fázový skok', icon: '⤳', cd: 18, target: 'point', range: 8, desc: 'Okamžitě se přemístí až o 8 dílců a znovu zmizí. Překoná i hory a hradby budov.',
    fn(w, u, o) { const f = w.pf.nearestFree(Math.floor(o.x), Math.floor(o.y), 4); if (!f) return; w.emit('blink', { x: u.x, y: u.y, x2: f[0] + 0.5, y2: f[1] + 0.5 }); u.x = u.px = f[0] + 0.5; u.y = u.py = f[1] + 0.5; u.path = null; u.revealT = 0; },
    ai(w, u) { if (u.hp > u.maxHp * 0.5 || w.time - u.hitT > 1) return null; const b = w.blds.find(b => !b.dead && b.owner === u.owner); if (!b) return null; const a = Math.atan2(b.y - u.y, b.x - u.x); return { x: u.x + Math.cos(a) * 7, y: u.y + Math.sin(a) * 7 }; } },
  nervecloud: { name: 'Nervový oblak', icon: '☣', cd: 34, target: 'point', range: 8, radius: 2.1, desc: 'Oblak plynu na 3 sekundy: vozidla uvnitř na 12 s přejdou k vám, pěchotu dusí.',
    fn(w, u, o) { w.addProj({ kind: 'siege', x: u.x, y: u.y, tx: o.x, ty: o.y, sp: 10, dmg: 1, type: 'gas', src: u.id, owner: u.owner }); w.after(hypot(o.x - u.x, o.y - u.y) / 10, () => w.addZone({ kind: 'gas', x: o.x, y: o.y, r: 2.1, dur: 3, owner: u.owner, conv: 12 })); },
    ai(w, u) { const c = cluster(nearEnemies(w, u, 8, isVeh), 2); return c && c.n >= 2 ? c : null; } },

  // --- Zahir ---
  ambush: { name: 'Přepadení', icon: '☽', cd: 18, target: 'self', desc: 'Na 6 sekund zmizí, zrychlí o 30 % a další rána má trojnásobnou sílu.',
    fn(w, u) { u.ambushT = w.time + 6; w.emit('dust', { x: u.x, y: u.y, n: 10 }); w.emit('sfx', { n: 'hiss', x: u.x, y: u.y }); },
    ai(w, u) { return nearEnemies(w, u, 7).length ? {} : null; } },
  sandstorm: { name: 'Písečná bouře', icon: '༄', cd: 38, target: 'point', range: 9, radius: 3, desc: '9 sekund bouře: nepřátele zpomalí, zraňuje a zkrátí jim dostřel na polovinu. Spojence uvnitř skryje.',
    fn(w, u, o) { w.addZone({ kind: 'storm', x: o.x, y: o.y, r: 3, dur: 9, dps: 13, owner: u.owner }); w.emit('sfx', { n: 'storm', x: o.x, y: o.y }); },
    ai(w, u) { const c = cluster(nearEnemies(w, u, 9), 3); return c && c.n >= 3 ? c : null; } },
  burrow: { name: 'Zahrabat se', icon: '▼', cd: 4, target: 'self', toggle: 'burrowed', desc: 'Na písku se zahrabe: neviditelný, −65 % poškození. První rána ze zálohy má 2,5× sílu a stroj vynoří.',
    can(w, u) { return u.burrowed || w.onSand(u) ? null : 'Zahrabat se lze jen do písku'; },
    fn(w, u) { if (u.burrowed) return w.unburrow(u); const e = this.can(w, u); if (e) { w.emit('fail', { u, msg: e }); u.cd = 0; return; } u.burrowed = true; u.ord = null; u.path = null; u.pend = false; w.emit('dust', { x: u.x, y: u.y, n: 16 }); w.emit('sfx', { n: 'dig', x: u.x, y: u.y }); },
    ai(w, u) { return !u.burrowed && !u.ord && !u.tgt && w.onSand(u) ? {} : null; } },
  thumper: { name: 'Volání červa', icon: '♆', cd: 70, target: 'point', range: 9, radius: 3, desc: 'Přivolá na písek krotkého červa, který 24 sekund požírá nepřátele v okolí.',
    can(w, u, o) { return !o || o.x === undefined || [T_SAND, T_DUNE].includes(w.tile(o.x, o.y)) ? null : 'Červa lze přivolat jen na písek'; },
    fn(w, u, o) { const e = this.can(w, u, o); if (e) { w.emit('fail', { u, msg: e }); u.cd = 1; return; } w.summonWorm(u.owner, o.x, o.y, 24); },
    ai(w, u) { const l = nearEnemies(w, u, 9, e => !e.def.air && w.onSand(e)); const c = cluster(l, 3); return c && c.n >= 2 ? c : null; } },
};

Object.assign(World.prototype, {
  // vrátí text chyby nebo null
  castError(u, o) {
    const A = ABILITIES[u.def.ab];
    if (!A) return 'Jednotka nemá schopnost';
    if (u.cd > 0 && !(A.toggle && u[A.toggle] && u.cd < 0.01)) return 'Schopnost se ještě nabíjí';
    if (u.stunT > this.time) return 'Jednotka je ochromená';
    if (A.can) return A.can(this, u, o);
    return null;
  },
  cast(u, o = {}, add) {
    const A = ABILITIES[u.def.ab]; if (!A || u.dead || u.carried) return false;
    const e = this.castError(u, o); if (e) { this.emit('fail', { u, msg: e }); return false; }
    if (A.target === 'self') { this.castNow(u, o); if (A.toggle && !u.dead) { u.manual = !!u[A.toggle]; if (!u.manual) u.autoWait = this.time + 10; } } else if (u.def.ab === 'c4') this.order(u, { t: 'c4', id: o.id }, add); else this.order(u, { t: 'ability', x: o.x, y: o.y, id: o.id }, add);
    return true;
  },
  castNow(u, o) {
    const A = ABILITIES[u.def.ab]; if (u.cd > 0) return;
    u.cd = A.cd; u.cdMax = A.cd; A.fn(this, u, o); this.emit('cast', { u, A });
  },
  tryAutocast(u) {
    const A = ABILITIES[u.def.ab]; if (!A || !A.ai || u.cd > 0 || u.carried) return;
    if (u.ord && u.ord.t === 'ability') return;
    // co hráč zapnul nebo vypnul ručně, automatika hned nemění
    if (A.toggle && u[A.toggle] && u.manual) return; if (this.time < u.autoWait) return; u.manual = false;
    const p = this.players[u.owner];
    if (!p.ai && DISPLACING.has(u.def.ab)) {
      const k = u.ord && u.ord.t; if (k && k !== 'amove' && k !== 'attack') return;
      if (u.hold && (u.def.ab === 'ram' || u.def.ab === 'c4')) return;
      if (k === 'attack') { const t = this.get(u.ord.id); if (u.def.ab === 'c4' || (u.def.ab === 'siegemode' && !u.sieged && t && dist(t, u) > 9)) return; }
    }
    if (p.ai && Math.random() > DIFFS[p.ai].ab * 0.5) return;
    const o = A.ai(this, u); if (!o || this.castError(u, o)) return;
    const prev = u.ord, q = u.queue.slice();
    if (u.def.ab === 'c4') { this.order(u, { t: 'c4', id: o.id }); return; }
    this.castNow(u, o); if (!u.dash && !u.fly && prev && !u.dead) { u.ord = prev; u.queue = q; }
  },
  unburrow(u) { u.burrowed = false; u.revealT = this.time + 3; this.emit('dust', { x: u.x, y: u.y, n: 18 }); },
  updateDash(u, dt) {
    const D = u.dash, s = 9 * dt; u.moving = true; u.walk += s;
    const nx = u.x + Math.cos(D.a) * s, ny = u.y + Math.sin(D.a) * s;
    if (this.blockedAt(nx + Math.cos(D.a) * 0.3, ny + Math.sin(D.a) * 0.3)) {
      const b = this.get(this.bldAt[this.idx(nx + Math.cos(D.a) * 0.4, ny + Math.sin(D.a) * 0.4)]); if (b && this.enemies(u.owner, b.owner)) this.damage(b, 180, 'crush', u); D.left = 0; this.emit('shake', { x: u.x, y: u.y, p: 5 });
    } else { u.x = nx; u.y = ny; D.left -= s; }
    if (this.tick % 2 === 0) this.emit('dust', { x: u.x, y: u.y, n: 2 });
    this.eachNear(u.x + Math.cos(D.a) * 0.4, u.y + Math.sin(D.a) * 0.4, 0.95, o => {
      if (o === u || o.def.air || o.under || D.hit.has(o.id) || !this.enemies(u.owner, o.owner)) return; D.hit.add(o.id);
      this.damage(o, 130, 'true', u); if (o.dead || o.def.worm) return; o.stunT = Math.max(o.stunT, this.time + 2);
      const a = Math.atan2(o.y - u.y, o.x - u.x); for (let k = 0; k < 6; k++) this.tryMove(o, Math.cos(a) * 0.16, Math.sin(a) * 0.16); this.emit('grind', { x: o.x, y: o.y });
    });
    if (D.left <= 0) { u.dash = null; u.sp = 0; this.done(u); }
  },
  tickParasite(u, dt) {
    const src = { owner: u.paraO, ghost: true }; this.damage(u, 20 * dt, 'true', src); if (u.dead) return;
    if (this.tick % 10 === u.id % 10) this.eachNear(u.x, u.y, 4, o => { if (o.owner >= 0 && this.teamOf(o.owner) === this.teamOf(u.paraO) && o.arm !== 'inf' && o.hp < o.maxHp) { o.hp = Math.min(o.maxHp, o.hp + 5); this.emit('leechorb', { a: u, b: o }); } });
  },
  meltdownBlast(u) {
    this.emit('nukeblast', { x: u.x, y: u.y, r: 4, small: 1 });
    this.blast(u.x, u.y, 4, 700, 'plasma', { owner: u.owner, ghost: true }, false, 0.6);
    this.addZone({ kind: 'fire', x: u.x, y: u.y, r: 2, dur: 6, dps: 20, owner: u.owner });
  },
  summonWorm(owner, x, y, dur) {
    let f = [x, y];
    for (let k = 0; k < 40 && ![T_SAND, T_DUNE].includes(this.tile(f[0], f[1])); k++) f = [x + rnd(-4, 4), y + rnd(-4, 4)];
    const w = this.addUnit('worm', owner, f[0], f[1], rnd(TAU)); w.tame = owner; w.hx = x; w.hy = y; w.tameT = this.time + dur; w.under = true; w.ws = 'roam'; w.wt = 0; w.surfT = this.time;
    this.emit('wormBite', { x: f[0], y: f[1], tame: 1 });
    return w;
  },

  // --- superzbraně ----------------------------------------------------------------------------
  fireSuper(p, x, y) {
    if (!p.superReady || !p.has.palace) return false;
    p.superReady = false; p.superT = 0; const k = p.fac.superw, src = { owner: p.id, ghost: true };
    const pal = this.blds.find(b => !b.dead && b.owner === p.id && b.type === 'palace');
    this.emit('super', { p, k, x, y, from: pal });
    if (k === 'nuke') {
      this.after(6, () => {
        this.emit('nukeblast', { x, y, r: 5.5 }); this.blast(x, y, 5.5, 1000, 'true', src, true, 0.5);
        for (let i = 0; i < 9; i++) this.addZone({ kind: 'fire', x: x + rnd(-3.4, 3.4), y: y + rnd(-3.4, 3.4), r: 1.3, dur: rnd(7, 12), dps: 20, owner: p.id });
      });
    } else if (k === 'airstrike') {
      const a = pal ? Math.atan2(y - pal.y, x - pal.x) : 0, sp = 9;
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) * 1.35, lag = Math.abs(i - 2) * 0.9, sx = x - Math.cos(a) * (20 + lag) - Math.sin(a) * off, sy = y - Math.sin(a) * (20 + lag) + Math.cos(a) * off;
        this.flybys.push({ x: sx, y: sy, px: sx, py: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ang: a, until: this.time + 5.5, owner: p.id, type: 'falcon' });
        for (let j = 0; j < 5; j++) { const bx = x + Math.cos(a) * (j - 2) * 1.5 - Math.sin(a) * off, by = y + Math.sin(a) * (j - 2) * 1.5 + Math.cos(a) * off; this.after((20 + lag + (j - 2) * 1.5) / sp + 0.35, () => { this.emit('bomb', { x: bx, y: by, r: 1.6 }); this.blast(bx, by, 1.6, 165, 'siege', src); }); }
      }
    } else if (k === 'chaos') {
      this.after(1.6, () => this.addZone({ kind: 'gas', x, y, r: 4.6, dur: 5, owner: p.id, conv: 28 }));
    } else if (k === 'wormwrath') {
      this.addZone({ kind: 'storm', x, y, r: 5.2, dur: 16, dps: 20, bdps: 42, owner: p.id });
      for (let i = 0; i < 3; i++) this.after(0.5 + i * 0.7, () => { const a = (i * TAU) / 3; this.summonWorm(p.id, x + Math.cos(a) * 3, y + Math.sin(a) * 3, 26); });
    }
    return true;
  },
});
