/* Réseau de pistes : les skieurs ne coupent plus en hors-piste. Pour aller quelque part, ils rejoignent la piste la plus proche
   et la suivent (de piste en piste aux croisements), jusqu'au plus près de leur but. */
const STEP = 12, LINK = 22, ENDLINK = 55, DIRECT = 30, MAXJOIN = 160;

export class Reseau {
  constructor(h) { this.h = h; this.sig = ""; this.budget = 3; this.nodes = []; this.cache = new Map(); }
  sync(pistes) {
    let sig = pistes.length + ":"; for (const p of pistes) sig += p.uid + ",";
    if (sig === this.sig) return; this.sig = sig; this.cache.clear();
    const N = (this.nodes = []), grid = new Map(), key = (x, z) => Math.floor(x / ENDLINK) + "," + Math.floor(z / ENDLINK);
    const link = (a, b) => {
      const A = N[a], B = N[b], d = Math.hypot(A.x - B.x, A.z - B.z) || 0.1;
      A.e.push([b, A.y >= B.y - 0.4 ? d : d * 3.5]); B.e.push([a, B.y >= A.y - 0.4 ? d : d * 3.5]);     // monter à pied « coûte » plus cher
    };
    pistes.forEach((p, pi) => {
      const path = p.path, every = Math.max(1, Math.round(STEP / p.ds)); let prev = -1;
      for (let i = 0; ; i += every) {
        const j = Math.min(i, path.length - 1), q = path[j];
        const n = N.push({ x: q.x, z: q.z, y: this.h(q.x, q.z), p: pi, end: j === 0 || j === path.length - 1, e: [] }) - 1;
        if (prev >= 0) link(prev, n); prev = n;
        const k = key(q.x, q.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(n);
        if (j === path.length - 1) break;
      }
    });
    N.forEach((A, a) => {                                     // croisements et fronts de neige
      const cx = Math.floor(A.x / ENDLINK), cz = Math.floor(A.z / ENDLINK), best = new Map();
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of grid.get(cx + i + "," + (cz + j)) || []) {
        const B = N[b]; if (B.p === A.p) continue;
        const d = Math.hypot(A.x - B.x, A.z - B.z), max = A.end ? ENDLINK : LINK;
        if (d < max && (!best.has(B.p) || d < best.get(B.p)[1])) best.set(B.p, [b, d]);
      }
      for (const [b] of best.values()) if (!A.e.some((e) => e[0] === b)) link(a, b);
    });
  }
  nearest(x, z, max = MAXJOIN) {
    let bi = -1, bd = max * max;
    for (let i = 0; i < this.nodes.length; i++) { const n = this.nodes[i], d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    return bi;
  }
  /* Dijkstra (tas binaire) depuis a ; s'arrête au nœud accessible le plus proche du but */
  search(a, tx, tz) {
    const N = this.nodes, dist = new Float64Array(N.length).fill(Infinity), from = new Int32Array(N.length).fill(-1), heap = [[0, a]];
    const push = (it) => { let i = heap.push(it) - 1; while (i) { const u = (i - 1) >> 1; if (heap[u][0] <= it[0]) break; heap[i] = heap[u]; i = u; } heap[i] = it; };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; }
      return top;
    };
    dist[a] = 0; let goal = a, gs = Math.hypot(N[a].x - tx, N[a].z - tz) * 3;
    while (heap.length) {
      const [d, u] = pop(); if (d > dist[u]) continue;
      const sc = d * 0.15 + Math.hypot(N[u].x - tx, N[u].z - tz) * 3; if (sc < gs) { gs = sc; goal = u; }
      for (const [v, w] of N[u].e) { const nd = d + w; if (nd < dist[v]) { dist[v] = nd; from[v] = u; push([nd, v]); } }
    }
    const out = []; for (let u = goal; u >= 0; u = from[u]) out.push(u);
    return out.reverse();
  }
  /* liste des points à suivre, ou null si on est tout près (quai, front de neige) ou loin de toute piste */
  route(x, z, tx, tz) {
    if (!this.nodes.length || Math.hypot(tx - x, tz - z) < DIRECT) return null;
    const a = this.nearest(x, z); if (a < 0) return null;
    const t = this.nearest(tx, tz, 1e4), k = a + ">" + t;
    let ids = this.cache.get(k);
    if (!ids) { if (this.budget <= 0) return undefined; this.budget--; if (this.cache.size > 600) this.cache.clear(); this.cache.set(k, (ids = this.search(a, tx, tz))); }
    return ids.map((i) => this.nodes[i]);
  }
}
