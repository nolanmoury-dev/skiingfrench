import * as THREE from "three";

/* Types de remontées (vitesses en m/s, longueurs en m) */
export const TYPES = {
  tk:    { code: "TK",    label: "Téléski (tire-fesses)", kind: "surface", detach: false, speed: 2.8, gap: 2.6, spacing: 14, min: 60, max: 600 },
  ts:    { code: "TS",    label: "Télésiège fixe",        kind: "chair",   detach: false, speed: 2.2, gap: 4.2, spacing: 20, min: 120, max: 900 },
  tsd:   { code: "TSD",   label: "Télésiège débrayable",  kind: "chair",   detach: true,  speed: 5.0, gap: 4.2, spacing: 22, min: 200, max: 1200 },
  tc:    { code: "TC",    label: "Télécabine",            kind: "cabin",   detach: true,  speed: 6.0, gap: 5.0, spacing: 30, min: 250, max: 1300 },
  tph:   { code: "TPH",   label: "Téléphérique",          kind: "tram",    detach: false, speed: 9.0, gap: 5.6,              min: 250, max: 1300 },
  funi:  { code: "FUNI",  label: "Funiculaire",           kind: "funi",    detach: false, speed: 7.0, gap: 4.4,              min: 120, max: 900 },
  tapis: { code: "TAPIS", label: "Tapis roulant",         kind: "belt",    detach: false, speed: 0.9, gap: 0,   spacing: 3,  min: 15, max: 120 },
};

/* Matériaux et gabarits de véhicules (tournés vers +z, origine = point d'accroche au câble) */
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, ...o });
const M = {
  steel: mat(0x8d98a8, { metalness: 0.6, roughness: 0.4 }), dark: mat(0x14181f, { side: THREE.DoubleSide }),
  white: mat(0xf4f7fb), navy: mat(0x0f2a5c), red: mat(0xd8323b, { roughness: 0.4 }), blue: mat(0x2f6fb8),
  glass: mat(0x9ed0ff, { roughness: 0.1, transparent: true, opacity: 0.55 }), cable: mat(0x23272e, { metalness: 0.7, roughness: 0.4 }),
  beacon: mat(0x2f6fb8, { emissive: 0x2f6fb8, emissiveIntensity: 0.9 }),
};
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const cyl = (r, h, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const grp = (...c) => { const g = new THREE.Group(); g.add(...c); return g; };
const TPL = {
  chair:   grp(cyl(0.04, 3.2, M.steel, 0, -1.6), box(2.4, 0.12, 0.8, M.red, 0, -3.2, 0.3), box(2.4, 0.75, 0.1, M.red, 0, -2.8, -0.05), box(2.4, 0.06, 0.06, M.steel, 0, -2.4, 0.45)),
  cabin:   grp(cyl(0.05, 1.2, M.steel, 0, -0.6), box(2.2, 0.15, 1.9, M.white, 0, -1.3), box(2.1, 1.0, 1.7, M.glass, 0, -1.9), box(2.1, 0.6, 1.7, M.red, 0, -2.7)),
  surface: grp(cyl(0.025, 2.0, M.steel, 0, -1), cyl(0.22, 0.04, M.dark, 0, -2)),
  tram:    grp(cyl(0.05, 1.2, M.steel, 0, -0.6, 1.6), cyl(0.05, 1.2, M.steel, 0, -0.6, -1.6), box(3, 0.3, 6, M.steel, 0, -1.3), box(2.8, 1.5, 5.6, M.glass, 0, -2.2), box(2.8, 0.9, 5.6, M.red, 0, -3.4)),
  funi:    grp(box(3, 0.8, 9.5, M.red, 0, 1.0), box(3, 1.1, 9.5, M.glass, 0, 2.0), box(3, 0.25, 9.6, M.white, 0, 2.65)),
  belt:    grp(box(1.1, 0.05, 0.22, M.white, 0, 0.1)),
};

const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const _v = new THREE.Vector3();

function ribbon(pts, perp, half, m) {
  const pos = [], idx = [];
  pts.forEach((p, i) => {
    pos.push(p.x + perp.x * half, p.y - 0.04, p.z + perp.z * half, p.x - perp.x * half, p.y - 0.04, p.z - perp.z * half);
    if (i) { const a = 2 * (i - 1); idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, m);
}

export class Lift {
  constructor(id, key, A, B, h, n) {
    Object.assign(this, { id, key, A, B, h, T: TYPES[key], name: `${TYPES[key].code} ${n}` });
    Object.assign(this, { running: false, emergency: false, speedPct: 100, v: 0, dwell: 8, dirSign: 1, p: 0, veh: [], pick: [], markers: [], own: [], selected: false });
    this.group = new THREE.Group();
    this.build();
    this.update(0, 0);
  }

  build() {
    const { T, A, B, h } = this, k = T.kind, hang = k === "chair" || k === "cabin" || k === "tram";
    const L0 = Math.hypot(B.x - A.x, B.z - A.z), ux = (B.x - A.x) / L0, uz = (B.z - A.z) / L0;
    this.perp = new THREE.Vector3(-uz, 0, ux);
    this.yaw = Math.atan2(ux, uz);
    this.flat = hang || k === "surface";           // véhicules suspendus : toujours à la verticale
    const at = (t) => [A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t];
    const line = [], tops = [];

    if (!hang) {                                    // tracé qui épouse le terrain
      const off = { surface: 3.4, belt: 0.35, funi: 0.6 }[k], n = Math.max(2, Math.ceil(L0 / 4)), ys = [];
      for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); ys.push(h(x, z) + off); }
      for (let pass = 0; pass < (k === "belt" ? 1 : 4); pass++) for (let i = 1; i < n; i++) ys[i] = ys[i - 1] * 0.25 + ys[i] * 0.5 + ys[i + 1] * 0.25;
      for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); line.push(new THREE.Vector3(x, ys[i], z)); }
      if (k === "surface") for (let i = 8; i < n; i += 8) tops.push(line[i].clone());
    } else {                                        // pylônes, câbles avec flèche
      const span = k === "tram" ? 90 : 48, n = Math.max(1, Math.round(L0 / span)), ys = [];
      for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); ys.push(h(x, z) + (i === 0 || i === n ? 8.5 : 10)); }
      for (let pass = 0; pass < 4; pass++) for (let i = 0; i < n; i++) for (let j = 1; j < 8; j++) {
        const [x, z] = at((i + j / 8) / n), y = ys[i] + ((ys[i + 1] - ys[i]) * j) / 8, need = h(x, z) + 6 - y;
        if (need > 0) { ys[i] += need; ys[i + 1] += need; }   // garde au sol minimale
      }
      for (let i = 0; i <= n; i++) {
        const [x, z] = at(i / n);
        if (i > 0 && i < n) tops.push(new THREE.Vector3(x, ys[i], z));
        if (i < n) for (let j = 0; j < 8; j++) {
          const f = j / 8, [px, pz] = at((i + f) / n), sag = Math.sin(Math.PI * f) * (L0 / n) * 0.012;
          line.push(new THREE.Vector3(px, ys[i] + (ys[i + 1] - ys[i]) * f - sag, pz));
        }
      }
      line.push(new THREE.Vector3(B.x, ys[n], B.z));
    }
    this.line = line; this.cum = [0];
    for (let i = 1; i < line.length; i++) this.cum.push(this.cum[i - 1] + line[i].distanceTo(line[i - 1]));
    this.L = this.cum[this.cum.length - 1];

    /* câbles, rails, tapis */
    const shifted = (s) => line.map((p) => p.clone().addScaledVector(this.perp, s));
    const tube = (pts, r, m = M.cable) => {
      const o = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(400, pts.length * 2), r, 4), m);
      o.castShadow = true; this.own.push(o.geometry); this.group.add(o);
    };
    if (k === "belt") { const r = ribbon(line, this.perp, 0.7, M.dark); this.own.push(r.geometry); this.group.add(r); }
    else if (k === "funi") for (const s of [-1, 1]) {
      const r = ribbon(shifted((s * T.gap) / 2), this.perp, 1.2, M.dark); this.own.push(r.geometry); this.group.add(r);
      for (const d of [-0.7, 0.7]) tube(shifted((s * T.gap) / 2 + d), 0.09, M.steel);
    } else for (const s of [-1, 1]) tube(shifted((s * T.gap) / 2), k === "tram" ? 0.08 : 0.045);

    /* pylônes */
    for (const top of tops) {
      const g0 = h(top.x, top.z), H = top.y - g0, g = new THREE.Group();
      g.position.set(top.x, g0, top.z); g.rotation.y = this.yaw;
      const mast = cyl(k === "surface" ? 0.12 : 0.38, H, M.steel, 0, H / 2);
      mast.userData.lift = this; this.pick.push(mast);
      g.add(mast, box(1.4, 0.6, 1.4, M.dark, 0, 0.3), box(T.gap + 1.6, 0.35, 0.5, M.steel, 0, H - 0.2));
      if (k !== "surface") for (const s of [-1, 1]) { const w = cyl(0.35, 0.5, M.dark, (s * T.gap) / 2, H + 0.25); w.rotation.z = Math.PI / 2; g.add(w); }
      this.group.add(g);
    }

    /* gares + étiquette + balise de sélection */
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 64;
    const c = cv.getContext("2d");
    c.fillStyle = "#0f2a5c"; c.fillRect(0, 0, 256, 64); c.strokeStyle = "#fff"; c.lineWidth = 4; c.strokeRect(2, 2, 252, 60);
    c.fillStyle = "#fff"; c.font = "700 38px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(this.name, 128, 34);
    const label = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthWrite: false });
    for (const [p, top] of [[A, line[0].y], [B, line[line.length - 1].y]]) {
      const gy = h(p.x, p.z), size = k === "funi" ? [10, 16] : hang ? [9, 13] : k === "belt" ? [1.6, 1.6] : [4, 4];
      const hh = hang ? Math.max(5, top - gy - 0.5) : k === "funi" ? 6 : k === "belt" ? 1.2 : 3.2;
      const g = new THREE.Group();
      g.position.set(p.x, gy, p.z); g.rotation.y = this.yaw;
      const body = box(size[0], hh, size[1], k === "belt" ? M.navy : M.white, 0, hh / 2 - 1);
      body.userData.lift = this; this.pick.push(body);
      g.add(body, box(size[0] + 0.05, 1.2, size[1] + 0.05, M.dark, 0, 0.2), box(size[0] + 1.4, 0.5, size[1] + 1.4, M.navy, 0, hh - 0.75));
      if (k !== "belt") g.add(box(size[0] + 0.06, 1.4, size[1] * 0.6, M.glass, 0, hh * 0.55 - 1));
      const sp = new THREE.Sprite(label); sp.scale.set(8, 2, 1); sp.position.y = hh + 2; g.add(sp);
      const mk = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3, 12), M.beacon);
      mk.rotation.x = Math.PI; mk.position.y = hh + 6; mk.userData.y = hh + 6; mk.visible = false;
      g.add(mk); this.markers.push(mk);
      this.group.add(g);
    }

    /* véhicules */
    const add = () => { const g = TPL[k].clone(); this.group.add(g); return { g, u: 0 }; };
    if (k === "tram" || k === "funi") this.veh = [add(), add()];
    else {
      const loop = k === "belt" ? this.L : 2 * this.L, N = Math.max(2, Math.floor(loop / T.spacing));
      for (let i = 0; i < N; i++) { const o = add(); o.u = (i * loop) / N; this.veh.push(o); }
    }
  }

  get status() {
    if (this.emergency) return this.v > 0.01 ? "Arrêt d'urgence (freinage)" : "Arrêt d'urgence";
    if (this.running) return this.v < 0.98 * (this.speedPct / 100) ? "Démarrage" : "En service";
    return this.v > 0.01 ? "Arrêt en cours" : "À l'arrêt";
  }

  put(g, s, side, sign) {
    s = Math.max(0, Math.min(this.L, s));
    const c = this.cum; let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] > s) hi = m; else lo = m; }
    const a = this.line[lo], b = this.line[hi];
    g.position.lerpVectors(a, b, (s - c[lo]) / (c[hi] - c[lo] || 1)).addScaledVector(this.perp, (side * this.T.gap) / 2);
    _v.subVectors(b, a).normalize();
    g.lookAt(g.position.x + _v.x * sign, g.position.y + (this.flat ? 0 : _v.y * sign), g.position.z + _v.z * sign);
  }

  update(dt, time) {
    const { T, L } = this, k = T.kind, target = this.running && !this.emergency ? this.speedPct / 100 : 0;
    const rate = this.emergency ? 0.9 : target > this.v ? 0.1 : 0.2;     // arrêt d'urgence : freinage brutal
    this.v += Math.max(-rate * dt, Math.min(rate * dt, target - this.v));
    const sp = T.speed * this.v;
    if (k === "tram" || k === "funi") {            // va-et-vient : deux véhicules qui se croisent
      if (this.dwell > 0) { if (target > 0) this.dwell -= dt; }
      else {
        const rem = this.dirSign > 0 ? L - this.p : this.p, from = L - rem;
        this.p += this.dirSign * sp * Math.min(1, 0.1 + rem / 40, 0.1 + from / 40) * dt;
        if (rem <= 0.2) { this.p = this.dirSign > 0 ? L : 0; this.dirSign *= -1; this.dwell = 20; }
      }
      this.p = Math.max(0, Math.min(L, this.p));
      this.put(this.veh[0].g, this.p, 1, this.dirSign);
      this.put(this.veh[1].g, L - this.p, -1, -this.dirSign);
    } else {                                       // boucle continue
      const loop = k === "belt" ? L : 2 * L;
      for (const o of this.veh) {
        const d = Math.min(o.u, Math.abs(o.u - L), loop - o.u);
        const f = T.detach ? 0.16 + 0.84 * sm(d / 30) : 1;                // débrayable : ralentit en gare
        o.u = (o.u + sp * f * dt) % loop;
        if (k === "belt") this.put(o.g, o.u, 0, 1);
        else if (o.u < L) this.put(o.g, o.u, 1, 1);
        else this.put(o.g, 2 * L - o.u, -1, -1);
      }
    }
    this.markers.forEach((m, i) => { m.visible = this.selected; m.position.y = m.userData.y + Math.sin(time * 3 + i) * 0.6; });
  }

  toJSON() { return { t: this.key, a: [this.A.x, this.A.z], b: [this.B.x, this.B.z], run: this.running, sp: this.speedPct }; }
  dispose() { this.own.forEach((g) => g.dispose()); }
}
