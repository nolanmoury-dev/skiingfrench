import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { AVAL_MODELS as AM } from "./modeles_avalanche.js";

/* ---------- Avalanches ----------
   • Chaque piste accumule de la neige instable (p.snow) quand il neige ; le risque dépend de la pente (pistes rouges/noires surtout).
   • Risque élevé → alerte, puis avalanche naturelle : elle emporte les skieurs présents, la piste est fermée 2 h.
   • 🛡️ Paravalanche : filets pare-neige qui protègent les pistes voisines.
   • 💥 Déclencheur (Gazex) : provoque l'avalanche à la demande (piste fermée !) ou automatiquement, et purge la neige instable. */
export const AVAL_EQ = {
  paravalanche: { label: "🛡️ Paravalanche (filets pare-neige)", cost: 12000 },
  gazex: { label: "💥 Déclencheur d'avalanche (Gazex)", cost: 30000 },
};
export const AVAL_RANGE = { para: 60, gazex: 130 };
const M = (c, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const box = (g, w, h, d, x, y, z, mat, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; g.add(o); return o; };

/* géométrie fusionnée (couleurs par sommet) à partir des pièces fournies ; centrée si demandé */
function geoOf(parts, center = false) {
  const G = parts.map((p) => {
    const g = new THREE.BufferGeometry(), n = p.v.length / 3, c = new THREE.Color("#" + p.c), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("position", new THREE.Float32BufferAttribute(p.v, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setIndex(p.f);
    const ng = g.toNonIndexed(); ng.computeVertexNormals(); return ng;
  });
  const g = G.length > 1 ? mergeGeometries(G) : G[0];
  if (center) { g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z); }
  return g;
}
const PM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.25 });
let _net = null, _gaz = null;
export function makeAvalProp(type) {
  const g = new THREE.Group();
  if (type === "paravalanche") {                       // 4 modules de filet de 4 m côte à côte (16 m) ; haubans côté amont (−z)
    _net ??= geoOf(AM.net);
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(_net, PM); m.position.x = -6 + i * 4; m.castShadow = true; g.add(m); }
  } else {                                             // Gazex : tube dirigé vers +z
    _gaz ??= geoOf(AM.gazex);
    const m = new THREE.Mesh(_gaz, PM); m.castShadow = true; g.add(m);
  }
  return g;
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const NP = 150, ND = 36;
export class Avalanche {
  constructor(scene, h, api) {
    Object.assign(this, { scene, h, api, events: [], alerts: [], last: -1, acc: 0, tickMin: 0 });
    this.mDust = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
    this.mSnow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    this.gWave = geoOf(AM.wave, true); this.gChunk = geoOf(AM.chunks, true); this.gClod = geoOf(AM.clods, true); this.geoD = new THREE.IcosahedronGeometry(1, 1);
    const b = (this.badge = document.createElement("div"));
    b.style.cssText = "position:fixed;top:46px;left:50%;transform:translateX(-50%);z-index:54;pointer-events:none;padding:5px 12px;border-radius:14px;font:700 13px sans-serif;color:#fff;display:none;box-shadow:0 3px 12px #0006;white-space:nowrap;max-width:94vw;overflow:hidden;text-overflow:ellipsis";
    document.body.append(b);
  }
  /* --- risque --- */
  eqsOf(type) { return this.api.eqs().filter((e) => e.type === type); }
  near(p, e, r) { const P = p.path; for (let i = 0; i < P.length; i += 3) if ((P[i].x - e.x) ** 2 + (P[i].z - e.z) ** 2 < r * r) return true; return false; }
  sus(p) { return clamp(((p.max || 0) - 0.27) / 0.3, 0, 1); }
  prot(p) { return Math.min(2, this.eqsOf("paravalanche").filter((e) => this.near(p, e, AVAL_RANGE.para)).length); }
  rawRisk(p) { return clamp(p.snow ?? 0.15, 0, 1) * this.sus(p); }
  risk(p) { return this.rawRisk(p) * Math.pow(0.2, this.prot(p)); }
  info(p) { return { pct: Math.round(this.risk(p) * 100), prot: this.prot(p), gaz: this.eqsOf("gazex").filter((e) => this.near(p, e, AVAL_RANGE.gazex)).length }; }

  /* --- déclenchement --- */
  run(p, controlled) {
    const P = p.path, n = P.length - 1; let i0 = Math.floor(n * 0.15), bs = -1;
    for (let i = Math.floor(n * 0.15); i < Math.floor(n * 0.7); i++) if ((p.slope[i] || 0) > bs) { bs = p.slope[i] || 0; i0 = i; }     // départ : le passage le plus raide
    const rnd = (a, b) => a + Math.random() * (b - a);
    const mk = (geo, mat, n, f) => { const im = new THREE.InstancedMesh(geo, mat, n); im.frustumCulled = false; im.castShadow = geo !== this.geoD; this.scene.add(im); return { im, list: Array.from({ length: n }, f) }; };
    const G = [   // front de coulée, blocs de plaque, boules de neige, nuage de poudre ; kind : taille, hauteur, rotation libre
      { ...mk(this.gWave, this.mSnow, 14, () => ({ b: rnd(0, 50), l: rnd(-0.5, 0.5) * 8, s: rnd(1.3, 2.4), ph: rnd(0, 6.28) })), y: 0.8, tum: 0, flow: true },
      { ...mk(this.gChunk, this.mSnow, 30, () => ({ b: rnd(0, 30), l: rnd(-1, 1) * 11, s: rnd(0.7, 1.5), ph: rnd(0, 6.28) })), y: 0.6, tum: 2.2 },
      { ...mk(this.gClod, this.mSnow, 50, () => ({ b: rnd(0, 22), l: rnd(-1, 1) * 11, s: rnd(0.7, 1.7), ph: rnd(0, 6.28) })), y: 0.5, tum: 4 },
      { ...mk(this.geoD, this.mDust, 26, () => ({ b: rnd(0, 45), l: rnd(-1, 1) * 10, s: rnd(2, 4.5), ph: rnd(0, 6.28) })), y: 1.2, tum: 0 },
    ];
    this.events.push({ p, s0: i0 * p.ds, t: 0, G, hit: new Set(), controlled });
    return this.events[this.events.length - 1];
  }
  hitSkiers(ev, head) {
    const sk = this.api.skiers(); if (!sk) return;
    for (const s of sk.list) {
      if (s.piste !== ev.p || s.st !== "ski" || ev.hit.has(s) || s.d < ev.s0 - 6 || s.d > head + 8) continue;
      ev.hit.add(s); s.st = "down"; s.downT = 0; s.v = 0; s.helped = false; s.serious = true; s.lean = 0; sk.pose(s, false); sk.stats.accidents++; sk.onAccident?.(s, ev.p);
    }
  }
  /* Gazex : déclenche les avalanches sur les pistes à portée et purge leur neige instable */
  trigger(e, min) {
    if (min < (e.cool || 0)) return this.api.toast("💥 Le déclencheur se recharge…");
    const ps = this.api.pistes().filter((p) => this.near(p, e, AVAL_RANGE.gazex) && (p.snow ?? 0.15) > 0.05);
    if (!ps.length) return this.api.toast("💥 Aucune piste à portée avec de la neige instable.");
    let hurt = 0; e.cool = min + 30;
    for (const p of ps) { const ev = this.run(p, true); ev.manual = true; p.snow = 0; this.alerts = this.alerts.filter((a) => a.p !== p); }
    this.api.toast(`💥 Avalanche déclenchée sur ${ps.map((p) => p.name).join(", ")} : neige purgée, risque écarté.`);
    this.last = -2;
    return ps.length + hurt;
  }
  /* --- boucle (dt : secondes de simulation, min : minute de jeu absolue) --- */
  update(dt, min, ctx) {
    const dm = this.last >= 0 ? clamp(min - this.last, 0, 60) : 0; this.last = min;
    const pistes = this.api.pistes(), { winter, snowing, storm } = ctx;
    for (const p of pistes) {
      if (p.snow === undefined) p.snow = 0.15;
      if (!winter) p.snow = 0; else p.snow = clamp(p.snow + dm * (storm ? 0.004 : snowing ? 0.0025 : -0.0004), 0, 1.3);
      if (p.avalUntil && min >= p.avalUntil) { p.avalUntil = 0; p.closed = false; this.api.toast(`✅ ${p.name} déblayée et rouverte.`); this.api.refresh?.(); }
    }
    this.acc += dm; if (this.acc >= 1 && winter) {
      const n = Math.floor(this.acc); this.acc -= n;
      for (const p of pistes) {
        const r = this.risk(p);
        if (r >= 0.75 && !this.alerts.some((a) => a.p === p) && !this.events.some((e) => e.p === p) && Math.random() < n * 0.012 * (1 + (r - 0.75) * 8)) {
          this.alerts.push({ p, t: 30 }); this.api.toast(`⚠️ Avalanche imminente sur ${p.name} ! Ferme la piste, ou protège-la (paravalanche / déclencheur).`);
        }
      }
      for (const e of this.eqsOf("gazex")) if (e.auto && min >= (e.cool || 0)) {                               // mode automatique : seulement si piste fermée et vide
        const p = pistes.find((q) => this.near(q, e, AVAL_RANGE.gazex) && q.closed && this.api.skiers()?.inPiste(q) === 0 && this.rawRisk(q) >= 0.55);
        if (p) { e.cool = min + 30; const ev = this.run(p, true); ev.manual = true; p.snow = 0; this.api.toast(`💥 Déclenchement automatique sur ${p.name}.`); }
      }
    }
    for (let i = this.alerts.length - 1; i >= 0; i--) {
      const a = this.alerts[i]; a.t -= dt;
      if (this.rawRisk(a.p) < 0.4 || !winter) { this.alerts.splice(i, 1); continue; }
      if (a.t <= 0) {
        this.alerts.splice(i, 1); const p = a.p; this.run(p, false); p.snow = 0; p.closed = true; p.avalUntil = min + 120;
        this.api.toast(`🏔️ Avalanche sur ${p.name} ! Piste fermée 2 h pour déblaiement.`); this.api.refresh?.();
      }
    }
    for (let k = this.events.length - 1; k >= 0; k--) {
      const ev = this.events[k], p = ev.p; ev.t += dt;
      const d = p.len - ev.s0, tEnd = d <= 64 ? (-8 + Math.sqrt(64 + 8 * Math.max(0, d))) / 4 : 4 + (d - 64) / 16;
      const head = ev.s0 + (ev.t < 4 ? 8 * ev.t + 2 * ev.t * ev.t : 64 + 16 * (ev.t - 4)), spread = clamp((head - ev.s0) / 30, 0.05, 1), fade = clamp((ev.t - tEnd - 3) / 2.5, 0, 1);
      this.hitSkiers(ev, head);
      const O = { x: 0, z: 0, s: 0 }, O2 = { x: 0, z: 0, s: 0 }, Mx = new THREE.Matrix4(), q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
      for (const g of ev.G) {
        g.list.forEach((r, i) => {
          const d = head - r.b * spread; let sc = 1;
          if (d < ev.s0 || d > p.len + 20 || fade >= 1) sc = 0;
          const dd = clamp(d, 0, p.len); p.at(dd, r.l * spread, O); p.at(Math.min(p.len, dd + 2), r.l * spread, O2);
          const yaw = Math.atan2(O2.x - O.x, O2.z - O.z), y = this.h(O.x, O.z) + g.y * r.s * 0.6 + (g.tum ? 0.35 * Math.abs(Math.sin(ev.t * 3 + r.ph)) : 0);
          S.setScalar(sc * r.s * (1 - fade)); E.set(g.tum ? ev.t * g.tum + r.ph : 0, yaw + (g.tum ? ev.t * 0.8 + r.ph : 0), g.tum ? r.ph : 0, "YXZ"); q.setFromEuler(E);
          Mx.compose(V.set(O.x, y, O.z), q, S); g.im.setMatrixAt(i, Mx);
        });
        g.im.instanceMatrix.needsUpdate = true;
      }
      this.mDust.opacity = 0.3 * (1 - fade * 0.8);
      if (fade >= 1 || ev.t > 45) { this.removeEv(ev); this.events.splice(k, 1); }
    }
    this.refreshBadge(pistes, winter);
  }
  refreshBadge(pistes, winter) {
    let worst = null, wr = 0;
    if (winter) for (const p of pistes) { const r = this.risk(p); if (r > wr) { wr = r; worst = p; } }
    const b = this.badge;
    if (!worst || wr < 0.35) { b.style.display = "none"; return; }
    const lv = wr >= 0.8 ? ["très élevé", "#d8323b"] : wr >= 0.6 ? ["élevé", "#e8782a"] : ["modéré", "#c9a20a"], alert = this.alerts.length > 0;
    b.style.display = "block"; b.style.background = lv[1]; b.style.opacity = alert ? (0.65 + 0.35 * Math.sin(performance.now() / 150)).toFixed(2) : "1";
    b.textContent = `${alert ? "🚨" : "⚠️"} Avalanche · risque ${lv[0]} · ${worst.name} (${Math.round(wr * 100)} %)`;
  }
  removeEv(ev) { for (const g of ev.G) { this.scene.remove(g.im); g.im.dispose(); } }
  clear() { for (const ev of this.events) this.removeEv(ev); this.events = []; this.alerts = []; this.last = -1; this.badge.style.display = "none"; }
}
