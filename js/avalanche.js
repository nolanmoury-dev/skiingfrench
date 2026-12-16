import * as THREE from "three";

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

export function makeAvalProp(type) {
  const g = new THREE.Group(), steel = M(0x8d98a8, 0.4, 0.6), dark = M(0x23272e), red = M(0xd8323b), white = M(0xf4f7fb), orange = M(0xf0a020);
  if (type === "paravalanche") {                       // rangée de poteaux inclinés avec filet rouge et blanc
    for (let i = 0; i < 6; i++) box(g, 0.22, 3.4, 0.22, -6.25 + i * 2.5, 1.6, 0.4, steel, 0.18);
    for (let i = 0; i < 5; i++) { const x = -5 + i * 2.5; box(g, 2.4, 1.1, 0.08, x, 2.6, -0.1, i % 2 ? white : red, -0.3); box(g, 2.4, 1.1, 0.08, x, 1.4, 0.15, i % 2 ? red : white, -0.3); }
    box(g, 15, 0.12, 0.12, 0, 3.15, -0.35, dark, -0.3); box(g, 15, 0.12, 0.12, 0, 0.25, 0.55, dark, -0.3);
    for (let i = 0; i < 6; i++) box(g, 0.1, 0.1, 2.4, -6.25 + i * 2.5, 0.8, 1.6, steel, -0.35);    // contreforts
  } else {                                             // Gazex : tube d'explosion sur socle béton, panneau et panneau solaire
    box(g, 2.2, 0.7, 2.2, 0, 0.35, 0, M(0x9a9fa6));
    box(g, 0.9, 1.5, 0.7, -0.5, 1.45, -0.6, M(0xc9d4e2)); box(g, 0.5, 0.08, 0.4, -0.5, 2.25, -0.6, dark);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 2.8, 14), orange); tube.position.set(0.3, 2.0, 0.1); tube.rotation.x = 0.55; tube.castShadow = true; g.add(tube);
    const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.5, 14), dark); mouth.position.set(0.3, 3.1, 0.82); mouth.rotation.x = 0.55; g.add(mouth);
    for (const y of [1.3, 1.7]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.12, 14), y > 1.5 ? white : red); b.position.set(0.3 + (y - 1.3) * 0.3, y + 0.35, 0.1 + (y - 1.3) * 0.5); b.rotation.x = 0.55; g.add(b); }
    box(g, 0.12, 2.6, 0.12, 1.4, 1.3, 0.9, steel); box(g, 0.9, 0.9, 0.06, 1.4, 2.6, 0.9, red).rotation.z = Math.PI / 4;
    box(g, 1.2, 0.05, 0.8, -0.5, 2.55, -0.6, M(0x1a2a5a), 0.5);
  }
  return g;
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const NP = 150, ND = 36;
export class Avalanche {
  constructor(scene, h, api) {
    Object.assign(this, { scene, h, api, events: [], alerts: [], last: -1, acc: 0, tickMin: 0 });
    this.mSnow = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.9, flatShading: true });
    this.mDust = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
    this.geo = new THREE.IcosahedronGeometry(1, 0); this.geoD = new THREE.IcosahedronGeometry(1, 1);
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
    const mesh = new THREE.InstancedMesh(this.geo, this.mSnow, NP), dust = new THREE.InstancedMesh(this.geoD, this.mDust, ND);
    mesh.frustumCulled = dust.frustumCulled = false; mesh.castShadow = true; this.scene.add(mesh, dust);
    const pr = Array.from({ length: NP }, () => ({ b: Math.random() * 55, l: (Math.random() * 2 - 1) * 11, s: 0.8 + Math.random() * 1.7, ph: Math.random() * 6.28 }));
    const dr = Array.from({ length: ND }, () => ({ b: Math.random() * 45, l: (Math.random() * 2 - 1) * 10, s: 3 + Math.random() * 4, ph: Math.random() * 6.28 }));
    this.events.push({ p, s0: i0 * p.ds, t: 0, mesh, dust, pr, dr, hit: new Set(), controlled });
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
      const O = { x: 0, z: 0, s: 0 }, Mx = new THREE.Matrix4(), q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
      const put = (im, arr, i, r, pa) => {
        const d = head - r.b * spread; let sc = pa;
        if (d < ev.s0 || d > p.len + 20 || fade >= 1) sc = 0;
        p.at(clamp(d, 0, p.len), r.l * spread, O);
        const y = this.h(O.x, O.z) + (pa > 2 ? 1.5 : 0.5) * r.s + 0.4 * Math.sin(ev.t * 3 + r.ph) + 0.3;
        S.setScalar(sc * r.s * (1 - fade)); E.set(r.ph, ev.t * 0.8 + r.ph, 0); q.setFromEuler(E); Mx.compose(V.set(O.x, y, O.z), q, S); im.setMatrixAt(i, Mx);
      };
      ev.pr.forEach((r, i) => put(ev.mesh, ev.pr, i, r, 1)); ev.dr.forEach((r, i) => put(ev.dust, ev.dr, i, r, 3));
      ev.mesh.instanceMatrix.needsUpdate = ev.dust.instanceMatrix.needsUpdate = true; this.mDust.opacity = 0.35 * (1 - fade * 0.8);
      if (fade >= 1 || ev.t > 45) { this.scene.remove(ev.mesh, ev.dust); ev.mesh.dispose(); ev.dust.dispose(); this.events.splice(k, 1); }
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
  clear() { for (const ev of this.events) { this.scene.remove(ev.mesh, ev.dust); ev.mesh.dispose(); ev.dust.dispose(); } this.events = []; this.alerts = []; this.last = -1; this.badge.style.display = "none"; }
}
