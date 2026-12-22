'use strict';
// ---------------------------------------------------------------------------
// Fond pracovních vláken pro terén a sprity. Kód vláken se skládá z funkcí
// hlavní stránky do Blob URL, takže funguje i při otevření souboru z disku.
// ---------------------------------------------------------------------------
const Pool = {
  ws: null, q: [], cb: new Map(), id: 0, terrain: null, failed: false,
  start() {
    if (this.ws || this.failed) return !!this.ws;
    const src = `'use strict';const TAU=Math.PI*2,clamp=${clamp},lerp=${lerp},smooth=${smooth},mulberry=${mulberry};
      const T_SAND=0,T_ROCK=1,T_MOUNT=2,T_DUNE=3,KZ=${KZ},SUN=${JSON.stringify(SUN)},SHX=${SHX},SHY=${SHY};${Noise};let terrainTexCache=null,terrainBake=null;${TerrainTex};${Terrain};const Raster=(${makeRaster})();let t=null;
      onmessage=e=>{const d=e.data;if(d.k==='world'){terrainBake=d.bake;t=new Terrain(d.world,null,d.theme);return;}
        if(d.k==='chunk'){const C=t.C,b=t.pixels(d.i%t.cw*C,((d.i/t.cw)|0)*C,C,C);postMessage({id:d.id,r:b},[b.buffer]);return;}
        const r=Raster.pixels({v:d.v},d.o);postMessage({id:d.id,r},r.S?[r.D.buffer,r.S.buffer]:[r.D.buffer]);};`;
    try {
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), n = clamp((navigator.hardwareConcurrency || 4) - 2, 1, 8);
      this.ws = []; for (let i = 0; i < n; i++) { const w = new Worker(url); w.busy = 0; w.onmessage = e => { w.busy--; const f = this.cb.get(e.data.id); this.cb.delete(e.data.id); this.pump(); if (f) f.ok(e.data.r); }; w.onerror = e => this.fail(e.message); this.ws.push(w); }
      return true;
    } catch (e) { this.fail(e.message); return false; }
  },
  // vlákna nejsou k dispozici: čekající úlohy odmítneme a volající je spočítá sám
  fail(m) { console.warn('Pracovní vlákna nejsou k dispozici: ' + m); this.failed = true; if (this.ws) this.ws.forEach(w => w.terminate()); this.ws = null; this.q = []; const c = [...this.cb.values()]; this.cb.clear(); c.forEach(f => f.no(new Error('bez vláken'))); },
  setWorld(d) { if (this.start()) for (const w of this.ws) w.postMessage(Object.assign({ k: 'world' }, d)); },
  run(d, urgent) { if (!this.start()) return Promise.reject(new Error('bez vláken')); return new Promise((ok, no) => { d.id = ++this.id; this.cb.set(d.id, { ok, no }); urgent ? this.q.unshift(d) : this.q.push(d); this.pump(); }); },
  pump() { if (!this.ws) return; for (let k = 0; k < 2; k++) for (const w of this.ws) if (w.busy <= k && this.q.length) { w.busy++; w.postMessage(this.q.shift()); } },
};
