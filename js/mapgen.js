'use strict';
// ---------------------------------------------------------------------------
// Generátor map. Stejné parametry + stejný seed = vždy stejná mapa.
// ---------------------------------------------------------------------------
const MAP_TYPES = {
  plateaus: { name: 'Skalní plošiny', desc: 'Vyvážená krajina: rozlehlé plošiny oddělené písečnými průlivy.' },
  canyon:   { name: 'Kaňony', desc: 'Samá skála protkaná úzkými písečnými soutěskami. Málo cest, hodně léček.' },
  crater:   { name: 'Velký kráter', desc: 'Prstenec hor s průsmyky a obří ložisko koření uprostřed.' },
  islands:  { name: 'Ostrovy', desc: 'Desítky malých skalisek. Na stavbu je málo místa, expanze je nutnost.' },
  desert:   { name: 'Hluboká poušť', desc: 'Téměř jen písek a duny. Ráj červů a rychlých jednotek.' },
};
const MAP_THEMES = {
  gold:  { name: 'Zlatá poušť' },
  red:   { name: 'Rudá poušť' },
  ash:   { name: 'Popelavá poušť' },
  dusk:  { name: 'Soumrak' },
};
const MAP_SIZES = { 56: 'Malá (56×56)', 72: 'Střední (72×72)', 96: 'Velká (96×96)', 120: 'Obří (120×120)' };

const PRESET_MAPS = [
  { name: 'Dvě trůnní skály', desc: 'Klasický souboj dvou pevností přes pole koření.', p: { seed: 'trun', size: 56, players: 2, type: 'plateaus', theme: 'gold', spice: 1, mountains: 0.5, worms: 1, sym: true } },
  { name: 'Oko bouře', desc: 'Čtyři základny kolem kráteru s obřím ložiskem.', p: { seed: 'oko-boure', size: 96, players: 4, type: 'crater', theme: 'red', spice: 1.2, mountains: 0.6, worms: 2, sym: true } },
  { name: 'Soutěska stínů', desc: 'Úzké kaňony, kde rozhoduje obrana průsmyků.', p: { seed: 'soutezka', size: 72, players: 2, type: 'canyon', theme: 'dusk', spice: 1, mountains: 0.8, worms: 1, sym: true } },
  { name: 'Moře bez vody', desc: 'Tři rody na ostrůvcích v hluboké poušti plné červů.', p: { seed: 'more', size: 96, players: 3, type: 'desert', theme: 'ash', spice: 1.4, mountains: 0.3, worms: 3, sym: false } },
];

function generateMap(params) {
  const p = Object.assign({ seed: 'karrath', size: 72, players: 2, type: 'plateaus', theme: 'gold', spice: 1, mountains: 0.5, worms: 1, sym: true }, params);
  const N = p.size, seed = hashStr(String(p.seed) + '|' + p.type + '|' + p.players + '|' + p.size);
  const rng = mulberry(seed), n1 = new Noise(seed ^ 0x51ab), n2 = new Noise(seed ^ 0x9e37), n3 = new Noise(seed ^ 0x3c6e);
  const terrain = new Uint8Array(N * N), spice = new Float32Array(N * N);
  const c = (N - 1) / 2;
  // --- symetrie: obrazy bodu ---
  const folds = p.sym ? (p.players === 4 ? 4 : p.players === 2 ? 2 : p.players === 3 ? 1 : 1) : 1;
  const images = (x, y) => {
    if (folds === 1) return [[x, y]];
    if (folds === 2) return [[x, y], [2 * c - x, 2 * c - y]];
    const dx = x - c, dy = y - c;
    return [[x, y], [c - dy, c + dx], [c - dx, c - dy], [c + dy, c - dx]];
  };
  const field = f => {
    const a = new Float32Array(N * N), k = Math.sqrt(folds);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0; for (const q of images(x, y)) s += f(q[0], q[1]);
      a[y * N + x] = (s / folds - 0.5) * k + 0.5;
    }
    return a;
  };
  const quant = (a, q) => { const b = Float32Array.from(a).sort(); return b[clamp((q * b.length) | 0, 0, b.length - 1)]; };

  // --- startovní pozice ---
  const starts = [], P = p.players;
  const rad = N * 0.5 - 11;
  const diag = P === 4 ? Math.PI / 4 : rng() * TAU;
  const baseA = diag + (rng() - 0.5) * 0.5;
  for (let i = 0; i < P; i++) {
    const a = baseA + (i * TAU) / P + (folds > 1 ? 0 : (rng() - 0.5) * 0.35);
    // superelipsa – pozice blíž rohům mapy
    const ca = Math.cos(a), sa = Math.sin(a);
    const k = 1 / Math.pow(Math.pow(Math.abs(ca), 4) + Math.pow(Math.abs(sa), 4), 0.25);
    starts.push({ x: Math.round(c + ca * rad * k), y: Math.round(c + sa * rad * k) });
  }

  // --- skála ---
  const T = {
    plateaus: { f: (x, y) => n1.fbm(x * 0.075, y * 0.075, 4), rock: 0.40, mt: 0.10 },
    canyon:   { f: (x, y) => Math.abs(n1.fbm(x * 0.055, y * 0.055, 3) - 0.5) * 2.2 + n2.at(x * 0.2, y * 0.2) * 0.12, rock: 0.62, mt: 0.24 },
    crater:   { f: (x, y) => n1.fbm(x * 0.08, y * 0.08, 4) * 0.7 + smooth(0.2, 0.55, hypot(x - c, y - c) / N) * 0.45, rock: 0.42, mt: 0.06 },
    islands:  { f: (x, y) => n1.fbm(x * 0.15, y * 0.15, 3), rock: 0.30, mt: 0.05 },
    desert:   { f: (x, y) => n1.fbm(x * 0.09, y * 0.09, 3), rock: 0.15, mt: 0.04 },
  }[p.type] || null;
  const rf = field(T.f), rq = quant(rf, 1 - T.rock);
  for (let i = 0; i < N * N; i++) terrain[i] = rf[i] > rq ? T_ROCK : T_SAND;

  // startovní plošiny
  const nearStart = (x, y) => { let m = 1e9; for (const s of starts) m = Math.min(m, hypot(x - s.x, y - s.y)); return m; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = nearStart(x, y);
    const q = images(x, y); let nn = 0; for (const t of q) nn += n2.at(t[0] * 0.3, t[1] * 0.3); nn /= q.length;
    if (d < 7.6 + nn * 3.4) terrain[y * N + x] = T_ROCK;
  }

  // hory
  const mf = field((x, y) => n3.ridge(x * 0.085, y * 0.085, 3));
  const mq = quant(mf, 1 - T.mt * (0.25 + p.mountains * 1.7));
  if (p.mountains > 0.01) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (mf[i] > mq && terrain[i] === T_ROCK && nearStart(x, y) > 11) terrain[i] = T_MOUNT;
  }
  if (p.type === 'crater') {
    const gapN = Math.max(3, P + (P < 4 ? 1 : 0)), R = N * 0.235;
    const gapA = baseA + (P === 2 ? 0 : 0);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x - c, dy = y - c, d = hypot(dx, dy), a = Math.atan2(dy, dx);
      const q = images(x, y); let nn = 0; for (const t of q) nn += n2.at(t[0] * 0.22, t[1] * 0.22); nn /= q.length;
      const rr = R + (nn - 0.5) * 5, i = y * N + x;
      const g = folds === 2 ? 4 : gapN;
      const da = Math.abs(angDiff(Math.round((a - gapA) / (TAU / g)) * (TAU / g) + gapA, a)) * d;
      if (d < rr - 1.5) terrain[i] = T_SAND;
      else if (d < rr + 1.6 + p.mountains * 1.5) terrain[i] = da > 3.1 && nearStart(x, y) > 9.5 ? T_MOUNT : T_SAND;
    }
  }

  // celulární vyhlazení (bez osamocených dílků)
  for (let pass = 0; pass < 2; pass++) {
    const src = terrain.slice();
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const i = y * N + x; let r = 0, m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) { const t = src[i + dy * N + dx]; if (t === T_ROCK || t === T_MOUNT) r++; if (t === T_MOUNT) m++; }
      if (src[i] === T_SAND && r >= 6) terrain[i] = T_ROCK;
      else if (src[i] === T_ROCK && r <= 2) terrain[i] = T_SAND;
      else if (src[i] === T_MOUNT && m <= 1) terrain[i] = T_ROCK;
    }
  }

  // --- koření ---
  const blooms = [];
  const addField = (fx, fy, r, amt) => {
    for (const q of images(fx, fy)) {
      const X = q[0], Y = q[1];
      for (let y = Math.floor(Y - r - 1); y <= Y + r + 1; y++) for (let x = Math.floor(X - r - 1); x <= X + r + 1; x++) {
        if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue;
        const d = hypot(x - X, y - Y), i = y * N + x;
        const img = images(x, y); let nn = 0; for (const t of img) nn += n3.at(t[0] * 0.45 + 40, t[1] * 0.45); nn /= img.length;
        const v = 1 - d / (r * (0.72 + nn * 0.55));
        if (v <= 0 || nearStart(x, y) < 7.2) continue;
        if (terrain[i] !== T_SAND) { if (d < r * 0.8) terrain[i] = T_SAND; else continue; }
        spice[i] = Math.max(spice[i], (110 + 330 * Math.min(1, v * 1.7)) * amt);
      }
    }
  };
  const richness = p.spice;
  // u každého startu dvě stejná pole
  const s0 = folds > 1 ? [starts[0]] : starts;
  const side = rng() < 0.5 ? 1 : -1;
  for (const s of s0) {
    const toC = Math.atan2(c - s.y, c - s.x);
    for (const [off, dd, r] of [[0.35 * side, 13.5, 4.6], [-1.15 * side, 13, 3.4]]) {
      const a = toC + off;
      addField(clamp(s.x + Math.cos(a) * dd, 4, N - 5), clamp(s.y + Math.sin(a) * dd, 4, N - 5), r, richness);
    }
  }
  if (p.type === 'crater') addField(c, c, N * 0.13, richness * 1.5);
  else addField(c + (folds > 1 ? 0 : rng() * 6 - 3), c + (folds > 1 ? 0 : rng() * 6 - 3), 4.6, richness * 1.25);
  let extra = Math.round((N * N) / 900 * (0.5 + richness * 0.7) / folds * (p.type === 'desert' ? 1.4 : 1));
  for (let tries = 0; extra > 0 && tries < 400; tries++) {
    const x = 5 + rng() * (N - 10), y = 5 + rng() * (N - 10), i = Math.round(y) * N + Math.round(x);
    if (terrain[i] !== T_SAND || nearStart(x, y) < 15) continue;
    if (spice[i] > 0) continue;
    addField(x, y, 2.4 + rng() * 2.6, richness * (0.8 + rng() * 0.5)); extra--;
  }
  // duny
  const df = field((x, y) => n2.fbm(x * 0.1 + 70, y * 0.1, 3)), dq = quant(df, p.type === 'desert' ? 0.55 : 0.72);
  for (let i = 0; i < N * N; i++) if (terrain[i] === T_SAND && df[i] > dq && spice[i] === 0) terrain[i] = T_DUNE;

  // --- průchodnost: všechny starty musí být propojené ---
  const flood = () => {
    const seen = new Uint8Array(N * N), q = [starts[0].y * N + starts[0].x]; seen[q[0]] = 1;
    while (q.length) {
      const i = q.pop(), x = i % N, y = (i / N) | 0;
      if (x > 0 && !seen[i - 1] && terrain[i - 1] !== T_MOUNT) { seen[i - 1] = 1; q.push(i - 1); }
      if (x < N - 1 && !seen[i + 1] && terrain[i + 1] !== T_MOUNT) { seen[i + 1] = 1; q.push(i + 1); }
      if (y > 0 && !seen[i - N] && terrain[i - N] !== T_MOUNT) { seen[i - N] = 1; q.push(i - N); }
      if (y < N - 1 && !seen[i + N] && terrain[i + N] !== T_MOUNT) { seen[i + N] = 1; q.push(i + N); }
    }
    return seen;
  };
  const carve = s => {
    const L = Math.ceil(hypot(s.x - c, s.y - c)) * 2;
    for (let k = 0; k <= L; k++) {
      const x = lerp(s.x, c, k / L), y = lerp(s.y, c, k / L);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const i = clamp(Math.round(y + dy), 0, N - 1) * N + clamp(Math.round(x + dx), 0, N - 1);
        if (terrain[i] === T_MOUNT) terrain[i] = T_SAND;
      }
    }
  };
  let seen = flood();
  if (starts.some(s => !seen[s.y * N + s.x])) { starts.forEach(carve); seen = flood(); }
  for (let i = 0; i < N * N; i++) if (!seen[i]) { terrain[i] = T_MOUNT; spice[i] = 0; }

  // kořenné výrony – po najetí vybuchnou a rozsypou nové koření
  let nb = Math.round((N / 16) * (0.6 + richness * 0.6) / folds);
  for (let tries = 0; nb > 0 && tries < 300; tries++) {
    const x = Math.round(4 + rng() * (N - 8)), y = Math.round(4 + rng() * (N - 8));
    const ok = images(x, y).every(q => { const i = Math.round(q[1]) * N + Math.round(q[0]); return (terrain[i] === T_SAND || terrain[i] === T_DUNE) && spice[i] === 0 && nearStart(q[0], q[1]) > 10; });
    if (!ok) continue;
    for (const q of images(x, y)) blooms.push({ x: Math.round(q[0]) + 0.5, y: Math.round(q[1]) + 0.5 });
    nb--;
  }
  return { W: N, H: N, terrain, spice, blooms, starts, theme: p.theme, worms: p.worms, params: p };
}

// Náhled mapy do plátna (menu + základ minimapy)
const THEME_MINI = {
  gold: { sand: [206, 164, 104], dune: [190, 148, 92], rock: [122, 102, 86], mount: [74, 62, 56], spice: [214, 96, 34] },
  red:  { sand: [190, 112, 70], dune: [172, 98, 60], rock: [112, 74, 62], mount: [66, 44, 40], spice: [240, 150, 40] },
  ash:  { sand: [168, 160, 146], dune: [150, 143, 131], rock: [92, 92, 98], mount: [54, 55, 62], spice: [226, 112, 40] },
  dusk: { sand: [150, 122, 128], dune: [134, 108, 118], rock: [84, 74, 94], mount: [48, 42, 60], spice: [232, 110, 70] },
};
function drawMapPreview(cv, map) {
  const { W, H, terrain, spice, starts } = map, t = THEME_MINI[map.theme] || THEME_MINI.gold;
  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const g = off.getContext('2d'), im = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    let col = [t.sand, t.rock, t.mount, t.dune][terrain[i]];
    if (spice[i] > 0) { const k = clamp(spice[i] / 350, 0.35, 1); col = [0, 1, 2].map(j => lerp(col[j], t.spice[j], k)); }
    const v = ((i * 7919) % 13) - 6;
    im.data[i * 4] = col[0] + v; im.data[i * 4 + 1] = col[1] + v; im.data[i * 4 + 2] = col[2] + v; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const x = cv.getContext('2d');
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(off, 0, 0, cv.width, cv.height);
  const s = cv.width / W;
  starts.forEach((st, i) => {
    x.beginPath(); x.arc((st.x + 0.5) * s, (st.y + 0.5) * s, 9, 0, TAU); x.fillStyle = 'rgba(12,9,7,.85)'; x.fill();
    x.lineWidth = 2; x.strokeStyle = '#ffd98a'; x.stroke();
    x.fillStyle = '#ffd98a'; x.font = '700 12px Bahnschrift, Segoe UI, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(i + 1, (st.x + 0.5) * s, (st.y + 0.5) * s + 0.5);
  });
}
