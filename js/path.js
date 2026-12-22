'use strict';
// ---------------------------------------------------------------------------
// A* na mřížce + vyhlazení trasy podle přímé průjezdnosti
// ---------------------------------------------------------------------------
class PathFinder {
  constructor(world) {
    this.w = world;
    const n = world.W * world.H;
    this.g = new Float32Array(n); this.from = new Int32Array(n);
    this.open = new Int32Array(n); this.closed = new Int32Array(n);
    this.stamp = 0; this.heap = new Heap(n * 4);
  }
  // Nejbližší volný dílec k (x,y)
  nearestFree(tx, ty, maxR = 12, pred) {
    const w = this.w;
    tx = clamp(tx, 0, w.W - 1); ty = clamp(ty, 0, w.H - 1);
    const ok = (x, y) => x >= 0 && y >= 0 && x < w.W && y < w.H && !w.blocked(x, y) && (!pred || pred(x, y));
    if (ok(tx, ty)) return [tx, ty];
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = 1e9;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !ok(tx + dx, ty + dy)) continue;
        const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = [tx + dx, ty + dy]; }
      }
      if (best) return best;
    }
    return null;
  }
  find(sx, sy, gx, gy, r = 0.35) {
    const w = this.w, W = w.W, H = w.H, blk = w.block, crowd = w.crowd, terr = w.terrain;
    let ax = clamp(Math.floor(sx), 0, W - 1), ay = clamp(Math.floor(sy), 0, H - 1);
    let bx = clamp(Math.floor(gx), 0, W - 1), by = clamp(Math.floor(gy), 0, H - 1);
    if (blk[ay * W + ax]) { const f = this.nearestFree(ax, ay, 6); if (f) { ax = f[0]; ay = f[1]; } }
    let exact = true;
    if (blk[by * W + bx]) { const f = this.nearestFree(bx, by, 10); if (!f) return null; bx = f[0]; by = f[1]; exact = false; }
    if (w.clearLine(sx, sy, gx, gy, r)) return [gx, gy];
    const S = ++this.stamp, { g, from, open, closed, heap } = this;
    const start = ay * W + ax, goal = by * W + bx;
    heap.clear(); g[start] = 0; from[start] = -1; open[start] = S;
    const hx = (x, y) => { const dx = Math.abs(x - bx), dy = Math.abs(y - by); return (dx + dy - 0.586 * Math.min(dx, dy)) * 0.95; };
    heap.push(hx(ax, ay), start);
    let best = start, bestH = hx(ax, ay), found = false;
    while (heap.n) {
      const i = heap.pop();
      if (closed[i] === S) continue;
      closed[i] = S;
      if (i === goal) { found = true; best = i; break; }
      const x = i % W, y = (i / W) | 0, h = hx(x, y);
      if (h < bestH) { bestH = h; best = i; }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (blk[j] || closed[j] === S) continue;
        if (dx && dy && (blk[y * W + nx] || blk[ny * W + x])) continue;
        const c = g[i] + (dx && dy ? 1.414 : 1) * (terr[j] === T_DUNE ? 1.2 : 1) + crowd[j] * 0.8;
        if (open[j] !== S || c < g[j]) { g[j] = c; from[j] = i; open[j] = S; heap.push(c + hx(nx, ny), j); }
      }
    }
    // rekonstrukce
    const pts = [];
    for (let i = best; i >= 0; i = from[i]) pts.push((i % W) + 0.5, ((i / W) | 0) + 0.5);
    const p = [];
    for (let i = pts.length - 2; i >= 0; i -= 2) p.push(pts[i], pts[i + 1]);
    if (found && exact) { p[p.length - 2] = gx; p[p.length - 1] = gy; }
    // vyhlazení
    const out = []; let cx = sx, cy = sy, k = 0; const n = p.length / 2;
    while (k < n) {
      let m = k;
      for (let t = Math.min(n - 1, k + 14); t > k; t--) if (w.clearLine(cx, cy, p[t * 2], p[t * 2 + 1], r)) { m = t; break; }
      cx = p[m * 2]; cy = p[m * 2 + 1]; out.push(cx, cy); k = m + 1;
    }
    return out;
  }
}
