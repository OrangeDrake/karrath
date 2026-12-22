// Zápasy AI proti AI: node test/duel.js [minut] [obtížnost]
const L = require('./load')(); const { World, generateMap, FACTION_IDS, STEP } = L;
const mins = +process.argv[2] || 25, diff = process.argv[3] || 'normal';
const wins = {}; for (const f of FACTION_IDS) wins[f] = 0;
const pairs = []; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) pairs.push([FACTION_IDS[i], FACTION_IDS[j]]);
let k = 0;
for (const [a, b] of pairs) {
  const map = generateMap({ seed: 'duel' + k, size: 72, players: 2, type: ['plateaus', 'canyon', 'crater', 'islands', 'desert'][k++ % 5], worms: 2 });
  const w = new World(map, [a, b].map((f, i) => ({ faction: f, ai: diff, team: i, color: '#fff', name: f, credits: 5000 })));
  w.initAI(); const t0 = process.hrtime.bigint(); let worst = 0;
  const casts = {}; const ev = {};
  w.on((n, d) => { ev[n] = (ev[n] || 0) + 1; if (n === 'cast') casts[d.A.name] = (casts[d.A.name] || 0) + 1; });
  while (!w.over && w.time < mins * 60) { const s = process.hrtime.bigint(); w.step(STEP); const e = Number(process.hrtime.bigint() - s) / 1e6; if (e > worst) worst = e; for (const u of w.units) if (!isFinite(u.x + u.y + u.hp)) throw new Error('NaN ' + u.type + JSON.stringify(u.ord)); }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  if (w.over && w.winner >= 0) wins[[a, b][w.winner]]++;
  console.log(`\n${a} vs ${b} [${map.params.type}] ${w.over ? 'vítěz ' + [a, b][w.winner] : 'nerozhodnuto'} v ${(w.time / 60).toFixed(1)} min; krok ø ${(ms / w.tick).toFixed(3)} ms, max ${worst.toFixed(1)} ms`);
  for (const p of w.players) console.log('  ', p.faction, 'kredity', p.credits | 0, 'vytěženo', p.stats.mined | 0, 'vyrobeno', p.stats.built, 'zničeno', p.stats.killed, 'zbořeno', p.stats.razed, 'vlny', w.ais[p.id].wave, 'budov', w.blds.filter(b => b.owner === p.id && !b.dead).map(b => b.type).join(','));
  console.log('   schopnosti', JSON.stringify(casts), 'sežráno', ev.eaten || 0, 'super', ev.super || 0, 'zvednuto', ev.pickup || 0);
}
console.log('\nVýhry', wins);
