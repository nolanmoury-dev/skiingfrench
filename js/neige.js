/* Neige des pistes : épaisseur point par point (le bas fond en premier, la terre apparaît), tas des canons étalés par les dameuses, neige d'été. */
import * as THREE from "three";

const W = 14, C = 5, CM = 60, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DIRT = new THREE.Color(0x6f4e30), SNOW = new THREE.Color(0xf4f8fd);
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export class Neige {
  constructor(scene, h) {
    Object.assign(this, { scene, h, summer: false, map: new Map(), heaps: new Map(), last: null, drawT: 0 });
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.hg = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
    this.hm = new THREE.MeshStandardMaterial({ color: 0xf6f9fd, roughness: 0.95 });
  }
  attach(p, saved) {
    const n = p.path.length, ys = p.path.map((q) => q.y), lo = Math.min(...ys), hi = Math.max(...ys);
    p.sd = new Float32Array(n).fill(this.summer ? 0 : 0.7);
    if (saved?.length) for (let i = 0; i < n; i++) p.sd[i] = (saved[Math.min(saved.length - 1, i >> 2)] || 0) / 100;
    p.low = ys.map((y) => (hi - lo < 1 ? 0.5 : 1 - (y - lo) / (hi - lo)));
    p.seenProg = p.gprog || 0; p.damee = false;
    const pos = [], idx = [];
    p.path.forEach((q, i) => {
      for (let c = 0; c < C; c++) { const s = (c / (C - 1) - 0.5) * W, x = q.x + p.nx[i] * s, z = q.z + p.nz[i] * s; pos.push(x, this.h(x, z) + 0.53, z); }
      if (i) for (let c = 0; c < C - 1; c++) { const a = (i - 1) * C + c, b = i * C + c; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * C * 4), 4)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.mat); m.renderOrder = 2; this.scene.add(m); this.map.set(p, m); this.paint(p);
  }
  detach(p) { const m = this.map.get(p); if (m) { this.scene.remove(m); m.geometry.dispose(); this.map.delete(p); } }
  save(p) { const out = []; for (let i = 0; i < p.sd.length; i += 4) out.push(Math.round(p.sd[i] * 100)); return out; }
  paint(p) {
    const m = this.map.get(p); if (!m) return; const col = m.geometry.attributes.color;
    for (let i = 0; i < p.sd.length; i++) for (let c = 0; c < C; c++) {
      const d = p.sd[i] + (hash(i, c) - 0.5) * 0.12 - (c === 0 || c === C - 1 ? 0.04 : 0);   // bords irréguliers : plaques
      const a = this.summer ? clamp((d - 0.07) / 0.15, 0, 1) : clamp((0.27 - d) / 0.17, 0, 1), k = this.summer ? SNOW : DIRT;
      const v = 0.75 + 0.4 * hash(c + 7, i), t = this.summer ? 1 : v;   // mottes : teinte et opacité irrégulières
      col.setXYZW(i * C + c, k.r * t, k.g * t, k.b * t, a * (this.summer ? 1 : 0.35 + 0.65 * hash(i >> 1, c + 3)));
    }
    col.needsUpdate = true; m.visible = true;
  }
  info(p) {
    let s = 0, bare = 0, cov = 0; for (const d of p.sd) { s += d; if (d < 0.17) bare++; if (d > 0.22) cov++; }
    return { cm: Math.round((s / p.sd.length) * CM), bare: bare / p.sd.length, cover: cov / p.sd.length };
  }
  /* été : on skie seulement sur une piste bien enneigée ET damée */
  skiable(p) { return !this.summer || (p.damee && this.info(p).cover > 0.8); }
  skiableAt(x, z) {
    if (!this.summer) return true;
    for (const p of this.map.keys()) if (this.skiable(p) && p.path.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 90)) return true;
    return false;
  }
  setSummer(v) {
    if (v === this.summer) return; this.summer = v;
    for (const p of this.map.keys()) { p.damee = false; for (let i = 0; i < p.sd.length; i++) p.sd[i] = v ? 0 : Math.max(p.sd[i], 0.7); this.paint(p); }
  }
  /* passage d'un skieur à l'abscisse d, sur « m » mètres */
  wear(p, d, m) { const i = Math.round(d / p.ds); if (p.sd && i >= 0 && i < p.sd.length) p.sd[i] = Math.max(0, p.sd[i] - 0.00012 * m); }

  heapMesh(e) {
    let H = this.heaps.get(e);
    if (!H) {
      const x = e.x + Math.sin(e.yaw || 0) * 8, z = e.z + Math.cos(e.yaw || 0) * 8;          // là où retombe le jet
      const o = new THREE.Mesh(this.hg, this.hm); o.position.set(x, this.h(x, z) + 0.1, z); o.castShadow = true; this.scene.add(o); this.heaps.set(e, (H = o));
    }
    const a = e.heap || 0; H.visible = a > 0.05; H.scale.set(1 + 1.7 * Math.sqrt(a), 0.4 + 0.8 * Math.sqrt(a), 1 + 1.7 * Math.sqrt(a));
  }
  nearest(p, e) { let bi = -1, bd = 60 * 60; p.path.forEach((q, i) => { const d = (q.x - e.x) ** 2 + (q.z - e.z) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; }

  /* appelé à chaque image : la dameuse avance (gprog), on étale les tas et on lisse derrière elle */
  groom(guns) {
    for (const p of this.map.keys()) {
      const prog = p.gprog || 0, from = p.seenProg; p.seenProg = prog;
      if (prog <= from) continue;
      const n = p.sd.length - 1, a = Math.floor(from * n), b = Math.floor(prog * n);
      for (const e of guns) {
        const i = this.nearest(p, e); if (i < 0 || !(e.heap > 0.05) || !(i >= a && i <= b)) continue;
        for (let k = -15; k <= 15; k++) { const j = i + k; if (j >= 0 && j <= n) p.sd[j] = Math.min(1, p.sd[j] + e.heap * 0.3 * (1 - Math.abs(k) / 24)); }
        e.heap = 0; this.heapMesh(e); this.dirty = true;
      }
      for (let i = Math.max(1, a); i <= Math.min(n - 1, b); i++) p.sd[i] = p.sd[i] * 0.5 + (p.sd[i - 1] + p.sd[i + 1]) * 0.25;
      if (prog > 0.95) p.damee = true;
    }
  }
  /* temps qui passe : soleil, fonte (plus forte en bas et en été), chutes de neige, production des canons */
  update(dt, { now, minute, snowing, guns }) {
    this.groom(guns);
    this.last ??= now; const el = now - this.last;
    if (el >= 5) {
      this.last = now;
      const sun = minute > 540 && minute < 1020;
      for (const p of this.map.keys()) for (let i = 0; i < p.sd.length; i++) {
        const low = p.low[i], melt = this.summer ? (sun ? 0.0006 : 0.0002) * (0.8 + 0.5 * low) : sun && !snowing ? 0.00012 * (0.25 + 1.75 * low * low) : 0;
        p.sd[i] = clamp(p.sd[i] + el * ((snowing && !this.summer ? 0.0015 : 0) - melt), 0, 1);
      }
      for (const e of guns) {
        if (e.on) e.heap = Math.min(3, (e.heap || 0) + el / 90);
        else if (this.summer) e.heap = Math.max(0, (e.heap || 0) - el / 300);
        this.heapMesh(e);
      }
      this.dirty = true;
    }
    for (const [e, o] of this.heaps) if (!guns.includes(e)) { this.scene.remove(o); this.heaps.delete(e); }
    if (this.dirty && (this.drawT += dt) > 1) { this.drawT = 0; this.dirty = false; for (const p of this.map.keys()) this.paint(p); }
  }
}
