// Ověří měřitelný účinek každé schopnosti a superzbraně: node test/abilities.js
const L = require('./load')(); const { World, UNITS, BUILDINGS, ABILITIES, FACTIONS, T_SAND, T_ROCK } = L;
let bad = 0, n = 0; const ok = (name, c, info = '') => { n++; if (!c) bad++; console.log((c ? '  ok   ' : '  CHYBA ') + name + (info !== '' ? '  [' + info + ']' : '')); };
function arena(ground = T_SAND, fac = 'aldarin') {
  const N = 40, map = { W: N, H: N, terrain: new Uint8Array(N * N).fill(ground), spice: new Float32Array(N * N), blooms: [], starts: [{ x: 4, y: 4 }, { x: 35, y: 35 }], theme: 'gold', worms: 0 };
  const w = new World(map, [{ faction: fac, team: 0, credits: 1e4, name: 'A', color: '#fff' }, { faction: 'vorgath', team: 1, credits: 1e4, name: 'B', color: '#000' }], { sandbox: true, reveal: true });
  for (const u of w.units) { u.dead = true; w.ents.delete(u.id); } w.units = []; return w;
}
const run = (w, s) => { const e = w.time + s; while (w.time < e) w.step(); };
const U = (w, t, o, x, y) => { const u = w.addUnit(t, o, x, y); u.cool = 0; u.autocast = false; return u; };
const dummy = (w, t, x, y) => { const u = U(w, t, 1, x, y); u.cool = 1e9; u.hold = true; return u; }; // nestřílí

const T = {
  digin() { const w = arena(), u = U(w, 'inf', 0, 20, 20); const a = w.damage(u, 20, 'true'); w.cast(u); const b = w.damage(u, 20, 'true'); ok('poloviční poškození', Math.abs(b - a / 2) < 0.01); ok('dostřel +1', Math.abs(w.rangeOf(u) - 4.8) < 0.01); w.order(u, { t: 'move', x: 24, y: 20 }); run(w, 5); ok('pohyb zákop zruší', !u.dug && u.x > 23); },
  guided() { const w = arena(), u = U(w, 'rocket', 0, 20, 20), e = dummy(w, 'tank', 27, 20); u.cool = 99; w.cast(u, { id: e.id }); run(w, 2.5); ok('zásah na 7 dílců', e.maxHp - e.hp > 90, Math.round(e.maxHp - e.hp)); },
  fieldfix() { const w = arena(), u = U(w, 'engineer', 0, 20, 20), t = U(w, 'tank', 0, 21, 20); t.hp = 100; w.rebuildHash(); w.cast(u); ok('oprava +130', t.hp === 230); },
  nitro() { const w = arena(), u = U(w, 'trike', 0, 20, 20), a = w.speedOf(u); w.cast(u); ok('2× rychlost', Math.abs(w.speedOf(u) / a - 2) < 0.01); },
  mine() { const w = arena(), u = U(w, 'quad', 0, 20, 20); w.cast(u); w.order(u, { t: 'move', x: 6, y: 20 }); run(w, 6); u.cool = 1e9; const e = dummy(w, 'tank', 24, 20); e.hold = false; w.order(e, { t: 'move', x: 16, y: 20 }); run(w, 5); ok('mina vybuchla', e.hp < e.maxHp - 80 && !w.mines.length, Math.round(e.hp)); },
  smoke() { const w = arena(), u = U(w, 'tank', 0, 20, 20); w.cast(u); ok('kryje', w.smoked(21, 20) && !w.smoked(24, 20)); run(w, 9); ok('rozplyne se', !w.smoked(20, 20)); },
  siegemode() { const w = arena(), u = U(w, 'siege', 0, 20, 20); w.cast(u); ok('dostřel 9,5', w.rangeOf(u) === 9.5); const e = dummy(w, 'tank', 29, 20); run(w, 14); ok('střílí na 9 dílců', e.hp < e.maxHp, Math.round(e.hp)); ok('nehýbe se', Math.abs(u.x - 20) < 0.1); },
  barrage() { const w = arena(), u = U(w, 'launcher', 0, 20, 20); u.cool = 99; const l = [0, 1, 2].map(i => dummy(w, 'inf', 30, 19 + i)); w.cast(u, { x: 30, y: 20 }); run(w, 5); ok('zasáhl skupinu', l.filter(e => e.hp < e.maxHp).length >= 2); },
  overdrive() { const f = c => { const w = arena(); w.spice.fill(9000); const u = U(w, 'harv', 0, 20, 20); u.hs = 'dig'; if (c) w.cast(u); run(w, 5); return u.cargo; }; const r = f(1) / f(0); ok('2,5× sběr', r > 2.3 && r < 2.7, r.toFixed(2)); },
  deploy() { const w = arena(T_ROCK), u = U(w, 'mcv', 0, 20.5, 20.5); const k = w.blds.length; run(w, 0.5); w.cast(u); ok('nový dvůr', w.blds.length === k + 1 && u.dead); const w2 = arena(), v = U(w2, 'mcv', 0, 20, 20); ok('na písku nejde', !w2.cast(v) && !v.dead); },
  bombrun() { const w = arena(), u = U(w, 'orni', 0, 14, 20); u.cool = 99; const e = dummy(w, 'tank', 21, 20), f = dummy(w, 'inf', 22, 20); w.cast(u, { x: 21, y: 20 }); run(w, 4); ok('bomby dopadly', e.hp < e.maxHp - 60 && f.hp < f.maxHp, Math.round(e.hp)); },
  headshot() { const w = arena(), u = U(w, 'sniper', 0, 20, 20); u.cool = 99; const e = dummy(w, 'berserk', 29, 20); w.cast(u, { id: e.id }); run(w, 0.3); ok('zabije pěchotu', e.dead); u.cd = 0; const t = dummy(w, 'tank', 29, 21); w.cast(u, { id: t.id }); run(w, 0.3); ok('ochromí vozidlo', t.stunT > w.time + 4); },
  aegis() { const w = arena(), u = U(w, 'shieldcar', 0, 20, 20), t = U(w, 'tank', 0, 21, 20), far = U(w, 'tank', 0, 28, 20); w.rebuildHash(); const base = w.damage(far, 100, 'shell'), pas = w.damage(t, 100, 'shell'); ok('pasivní štít −35 %', Math.abs(pas / base - 0.65) < 0.01, (pas / base).toFixed(2)); w.cast(u); const a = w.damage(t, 100, 'shell'); ok('Aegis −85 %', Math.abs(a / base - 0.15) < 0.01, (a / base).toFixed(2)); },
  resonance() { const w = arena(), u = U(w, 'sonic', 0, 20, 20); u.cool = 99; const e = dummy(w, 'tank', 22, 20); w.cast(u); run(w, 0.8); ok('poškození + omráčení', e.hp < e.maxHp - 50 && e.stunT > w.time + 1.5, Math.round(e.hp)); },
  emp() { const w = arena(), u = U(w, 'falcon', 0, 20, 20); u.cool = 99; const e = dummy(w, 'tank', 25, 20), t = w.addBuilding('gturret', 1, 25, 21, true); w.cast(u, { x: 25, y: 20 }); run(w, 1.5); ok('ochromí tank i věž', e.stunT > w.time + 3 && t.stunT > w.time + 3); },
  stim() { const w = arena(), u = U(w, 'berserk', 0, 20, 20), s = w.speedOf(u); w.cast(u); ok('+50 % rychlost za 15 % zdraví', Math.abs(w.speedOf(u) / s - 1.5) < 0.01 && Math.abs(u.hp / u.maxHp - 0.85) < 0.01); },
  firewall() { const w = arena(), u = U(w, 'flametank', 0, 20, 20); u.cool = 99; const e = dummy(w, 'inf', 23, 20); w.cast(u, { x: 24, y: 20 }); run(w, 4); ok('spálí pěchotu', e.dead || e.hp < e.maxHp * 0.5, Math.round(e.hp)); },
  ram() { const w = arena(), u = U(w, 'crusher', 0, 20, 20); u.cool = 99; const e = dummy(w, 'tank', 24, 20); w.cast(u, { x: 25, y: 20 }); run(w, 0.9); ok('zásah, omráčení, odhození', e.maxHp - e.hp >= 125 && e.stunT > w.time && e.x > 24.4, e.x.toFixed(1)); run(w, 1); ok('výpad skončí', !u.dash); },
  meltdown() { const w = arena(), u = U(w, 'devastator', 0, 20, 20); u.cool = 99; const e = dummy(w, 'tank', 21.5, 20); w.cast(u); run(w, 1.5); w.cast(u); ok('lze zrušit', !u.fuseT && !u.dead); run(w, 1.2); w.cast(u); run(w, 3.3); ok('výbuch', u.dead && e.dead); },
  c4() { const w = arena(), u = U(w, 'saboteur', 0, 20, 20), b = w.addBuilding('barracks', 1, 23, 19, true); w.cast(u, { id: b.id }); run(w, 9); ok('zničí kasárna', b.dead); },
  parasite() { const w = arena(), u = U(w, 'leech', 0, 20, 20); u.cool = 99; const e = dummy(w, 'tank', 24, 20); w.cast(u, { id: e.id }); run(w, 5); ok('ubírá zdraví', e.maxHp - e.hp > 80, Math.round(e.maxHp - e.hp)); },
  blink() { const w = arena(), u = U(w, 'phantom', 0, 20, 20); w.cast(u, { x: 27, y: 20 }); run(w, 0.2); ok('přemístí se', Math.abs(u.x - 27.5) < 0.6, u.x); },
  nervecloud() { const w = arena(), u = U(w, 'deviator', 0, 20, 20); u.cool = 99; const e = dummy(w, 'tank', 26, 20); w.cast(u, { x: 26, y: 20 }); run(w, 2); ok('obrátí vozidlo', e.owner === 0); run(w, 16); ok('po čase se vrátí', e.owner === 1); },
  ambush() { const w = arena(), u = U(w, 'fedaji', 0, 20, 20); w.cast(u); run(w, 0.1); ok('zmizí', u.cloaked); const e = dummy(w, 'tank', 23, 20), f = L.WEAPONS.maula.dmg * 0.22; run(w, 1); ok('první rána 3×', e.maxHp - e.hp >= f * 2.8, (e.maxHp - e.hp).toFixed(1)); },
  sandstorm() { const w = arena(), u = U(w, 'skiff', 0, 20, 20); u.cool = 99; const e = dummy(w, 'tank', 26, 20), fr = U(w, 'tank', 0, 26, 21); fr.cool = 1e9; w.cast(u, { x: 26, y: 20 }); run(w, 3); ok('zraňuje a zkracuje dostřel', e.hp < e.maxHp && Math.abs(w.rangeOf(e) - 2.5) < 0.1); ok('skryje spojence', fr.cloaked); },
  burrow() { const w = arena(), u = U(w, 'scorpion', 0, 20, 20); w.cast(u); run(w, 0.2); ok('zahrabaný a neviditelný', u.burrowed && u.cloaked); const e = dummy(w, 'tank', 23, 20); run(w, 1.5); ok('vynoří se ranou 2,5×', !u.burrowed && e.maxHp - e.hp > 100, Math.round(e.maxHp - e.hp)); const r = arena(T_ROCK), v = U(r, 'scorpion', 0, 20, 20); ok('na skále nejde', !r.cast(v)); },
  thumper() { const w = arena(), u = U(w, 'drummer', 0, 20, 20), e = dummy(w, 'tank', 26, 20); w.cast(u, { x: 25, y: 20 }); run(w, 9); ok('červ sežere tank', e.dead && !u.dead); run(w, 24); ok('červ odejde', !w.units.some(q => q.def.worm && !q.dead)); },
};
for (const k in ABILITIES) { console.log(ABILITIES[k].name + ' (' + k + ')'); if (!T[k]) { ok('chybí test', false); continue; } try { T[k](); } catch (e) { ok('výjimka ' + e.stack.split('\n').slice(0, 3).join(' '), false); } }
for (const f in FACTIONS) { const w = arena(T_SAND, f), p = w.players[0]; w.addBuilding('palace', 0, 8, 8, true); const e = [0, 1, 2, 3].map(i => dummy(w, 'tank', 25 + i, 25)); w.updatePower(); p.superReady = true; w.fireSuper(p, 26, 25); run(w, 10); const hit = e.filter(q => q.dead || q.hp < q.maxHp * 0.8 || q.owner === 0).length; ok('Superzbraň ' + L.FACTIONS[f].superw, hit >= 3, hit + '/4'); }
// pasivní vlastnosti a hlavní zbraně
for (const k in UNITS) if (UNITS[k].weapon) { const w = arena(), u = U(w, k, 0, 20, 20), e = dummy(w, WEAPON_AIR(k) ? 'orni' : 'tank', 23, 20); w.order(u, { t: 'attack', id: e.id }); run(w, 9); ok('střílí ' + UNITS[k].name, e.dead || e.hp < e.maxHp || e.owner === 0, Math.round(e.hp) + '/' + e.maxHp); }
function WEAPON_AIR() { return false; }
// automatika hráčových jednotek
const casts = w => { const l = [], e = w.emit; w.emit = function (n, d) { if (n === 'cast' && d.u.owner === 0) l.push(d.u.def.ab); return e.call(this, n, d); }; return l; };
{ const w = arena(); ok('Automatika je u hráče výchozí', Object.keys(UNITS).filter(k => k !== 'worm').every(k => w.addUnit(k, 0, 20, 20).autocast)); }
{ const miss = [];
  for (const k in UNITS) { const ab = UNITS[k].ab; if (!ab || !ABILITIES[ab].ai) continue; let hit = false;
    for (const d of [2, 4.5, 7]) { if (hit) break; const w = arena(), l = casts(w); if (k === 'harv') w.spice.fill(9000); const u = w.addUnit(k, 0, 20, 20); if (k === 'harv') u.hs = 'dig';
      if (k === 'devastator') u.hp = u.maxHp * 0.12; else if (k === 'tank') u.hp = u.maxHp * 0.5; else if (k === 'phantom') { u.hp = u.maxHp * 0.6; w.addBuilding('wind', 0, 5, 20, true); }
      if (k === 'engineer' || k === 'shieldcar') for (let i = 0; i < 2; i++) { const f = U(w, 'tank', 0, 19, 19 + i * 2); f.hp = 200; f.cool = 1e9; f.hold = true; }
      if (k === 'saboteur') w.addBuilding('barracks', 1, 24, 19, true); else if (!['quad', 'scorpion', 'harv', 'engineer'].includes(k)) for (let i = 0; i < 4; i++) { const e = U(w, 'tank', 1, 20 + d, 19 + i * 0.7); e.hp = e.maxHp = 3000; e.hold = true; }
      if (k === 'trike') w.order(u, { t: 'move', x: 5, y: 20 });
      run(w, 12); hit = l.includes(ab) || (k === 'saboteur' && w.blds.every(b => b.owner !== 1 || b.dead)); }
    if (!hit) miss.push(UNITS[k].name); }
  ok('Každá jednotka schopnost sama použije', !miss.length, miss.join(', ')); }
for (const k of ['siege', 'crusher', 'saboteur', 'inf', 'scorpion']) { const w = arena(), u = w.addUnit(k, 0, 20, 20); for (let i = 0; i < 3; i++) dummy(w, 'tank', 24, 19 + i); w.addBuilding('barracks', 1, 23, 22, true); w.order(u, { t: 'move', x: 6, y: 20 }); run(w, 14); ok('Ústup má přednost: ' + UNITS[k].name, !u.dead && u.x < 8, u.x.toFixed(1)); }
{ const w = arena(), u = w.addUnit('siege', 0, 20, 20); w.cast(u); run(w, 12); ok('Ruční zakotvení automatika nezruší', u.sieged); }
{ const w = arena(), u = w.addUnit('siege', 0, 12, 20), e = dummy(w, 'inf', 23, 20); w.order(u, { t: 'amove', x: 32, y: 20 }); run(w, 60); ok('Dělo po boji pokračuje v útoku-pohybu', e.dead && u.x > 28, u.x.toFixed(1)); }
{ const w = arena(), u = w.addUnit('quad', 0, 20, 20); run(w, 150); const n = w.mines.length; let min = 9; w.mines.forEach((a, i) => w.mines.forEach((b, j) => { if (i < j) min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y)); })); ok('Stojící čtyřkolka položí pole 9 min vedle sebe', n === 9 && min > 0.7 && min < 0.9, n + ' min, rozestup ' + min.toFixed(2));
  const e = dummy(w, 'tank', 24, 20); e.hold = false; u.cool = 1e9; w.order(e, { t: 'move', x: 16, y: 20 }); run(w, 6); ok('Výbuch nezničí celé pole a čtyřkolku nezraní', w.mines.length >= 4 && e.hp < e.maxHp - 100 && !u.dead, w.mines.length + ' zbývá, tank ' + Math.round(e.hp)); }
// kombajny a bezpečí
{ const mk = () => { const w = arena(); w.addBuilding('refinery', 0, 10, 4, true); w.addBuilding('barracks', 1, 24, 4, true); w.addBuilding('gturret', 1, 22, 6, true); for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (hypot(x - 19, y - 5) < 2.5 || hypot(x - 11, y - 27) < 2.5) w.spice[y * 40 + x] = 400; w.expl[0].fill(1); const u = U(w, 'harv', 0, 13, 8); u.hs = 'find'; return [w, u]; }, hypot = Math.hypot;
  { const [w, u] = mk(); run(w, 1); ok('Kombajn volí vzdálenější bezpečné pole', u.spot && u.spot.y > 20); run(w, 60); ok('a opravdu tam těží', w.players[0].stats.mined > 0 && !u.dead); }
  { const [w, u] = mk(); w.order(u, { t: 'harvest', x: 18.5, y: 5.5 }); run(w, 2); ok('Ruční rozkaz k těžbě respektuje', u.spot && u.spot.y < 10); run(w, 40); ok('Pod palbou ujede a pole změní', !u.dead && (!u.spot || u.spot.y > 20)); }
  { const [w, u] = mk(); for (let i = 0; i < 1600; i++) if (i / 40 > 20) w.spice[i] = 0; run(w, 2); ok('Bez bezpečného pole jede na zbylé', u.spot && u.spot.y < 10); } }
{ const w = arena(T_ROCK), u = U(w, 'engineer', 0, 20, 20), b = w.addBuilding('barracks', 1, 24, 19, true); w.order(u, { t: 'capture', id: b.id }); run(w, 6); ok('Inženýr obsadí budovu', b.owner === 0 && u.dead); }
{ const w = arena(T_ROCK), b = w.addBuilding('repair', 0, 24, 19, true), pw = w.addBuilding('wind', 0, 28, 19, true); w.updatePower(); const u = U(w, 'tank', 0, 20, 20); u.hp = 100; w.order(u, { t: 'repair', id: b.id }); run(w, 12); ok('Opravna opraví tank', u.hp === u.maxHp, u.hp | 0); }
console.log(`\n${n - bad}/${n} v pořádku`); process.exitCode = bad ? 1 : 0;
