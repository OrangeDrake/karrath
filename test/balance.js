// Turnaj frakcí na symetrických mapách, paralelně: node test/balance.js [kol] [obtížnost]
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const TY = ['plateaus', 'canyon', 'crater', 'islands', 'desert'];
if (isMainThread) {
  const rounds = +process.argv[2] || 10, diff = process.argv[3] || 'normal', F = ['aldarin', 'vorgath', 'sylith', 'zahir'], jobs = [];
  for (let r = 0; r < rounds; r++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) jobs.push({ a: F[i], b: F[j], seed: 'b' + r, type: TY[r % 5], diff });
  const T = {}, len = [], use = {}; let left = 14, draws = 0;
  for (let k = 0; k < 14; k++) new Worker(__filename, { workerData: jobs.filter((_, i) => i % 14 === k) }).on('message', m => {
    if (m.err) { console.log('CHYBA', m.err); process.exitCode = 1; return; }
    len.push(m.t); if (!m.win) draws++; else { const l = m.win === m.a ? m.b : m.a; (T[m.win] = T[m.win] || {})[l] = ((T[m.win] || {})[l] || 0) + 1; }
    for (const q in m.u) { const o = use[q] = use[q] || { n: 0, w: 0 }; o.n += m.u[q].n; o.w += m.u[q].w; }
  }).on('exit', () => { if (--left) return;
    for (const f of F) console.log(f.padEnd(9), 'výher', Object.values(T[f] || {}).reduce((a, b) => a + b, 0), JSON.stringify(T[f] || {}));
    len.sort((a, b) => a - b); console.log('zápasů', len.length, 'nerozhodně', draws, 'délka min: medián', (len[len.length >> 1] / 60).toFixed(1), 'min', (len[0] / 60).toFixed(1));
    console.log('hodnota zničeného na 1 kredit jednotky:'); console.log(Object.entries(use).map(([k, o]) => k + ' ' + (o.w / o.n).toFixed(2)).join(', '));
  });
} else {
  const { World, generateMap, UNITS, STEP } = require('./load')();
  for (const j of workerData) try {
    const w = new World(generateMap({ seed: j.seed, type: j.type, size: 72, players: 2, worms: 1 }), [j.a, j.b].map((f, i) => ({ faction: f, ai: j.diff, team: i, color: '#fff', name: f, credits: 5000 })));
    const u = {}; const kill = w.kill; w.kill = function (t, s) { if (s && s.isU && s.def.cost && w.enemies(s.owner, t.owner)) (u[s.type] = u[s.type] || { n: 0, w: 0 }).w += t.def.cost || 100; return kill.call(this, t, s); };
    const add = w.addUnit; w.addUnit = function (t, ...r) { if (UNITS[t].cost) (u[t] = u[t] || { n: 0, w: 0 }).n += UNITS[t].cost; return add.call(this, t, ...r); };
    w.initAI(); while (!w.over && w.time < 2400) w.step(STEP);
    parentPort.postMessage({ a: j.a, b: j.b, win: w.over && w.winner >= 0 ? [j.a, j.b][w.winner] : null, t: w.time, u });
  } catch (e) { parentPort.postMessage({ err: e.stack + JSON.stringify(j) }); }
}
