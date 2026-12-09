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
  glass: mat(0x9ed0ff, { roughness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
  cable: mat(0x23272e, { metalness: 0.7, roughness: 0.4 }),
  beacon: mat(0x2f6fb8, { emissive: 0x2f6fb8, emissiveIntensity: 0.9 }),
};
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const cyl = (r, h, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const grp = (...c) => { const g = new THREE.Group(); g.add(...c); return g; };
const pane = (w, h, d, x, y, z) => { const o = box(w, h, d, M.glass, x, y, z); o.castShadow = false; return o; };

/* Pince de débrayage : deux mâchoires qui s'ouvrent (jL / jR) autour du câble */
const jaw = (s) => { const p = new THREE.Group(); p.name = s < 0 ? "jL" : "jR"; p.position.set(0.12 * s, 0.25, 0); p.add(box(0.1, 0.5, 0.8, M.dark, 0, -0.25)); return p; };
const gripAsm = () => grp(box(0.5, 0.22, 0.9, M.steel, 0, 0.36), jaw(-1), jaw(1));

/* Siège : barre de sécurité (bar) qui se relève en gare */
const mkChair = () => {
  const bar = new THREE.Group(); bar.name = "bar"; bar.position.set(0, -2.5, 0.05);
  bar.add(box(2.4, 0.06, 0.06, M.steel, 0, 0, 0.5), box(0.06, 0.06, 0.5, M.steel, -1.2, 0, 0.25), box(0.06, 0.06, 0.5, M.steel, 1.2, 0, 0.25));
  return grp(gripAsm(), cyl(0.06, 3.2, M.steel, 0, -1.6), box(2.4, 0.12, 0.8, M.red, 0, -3.2, 0.3), box(2.4, 0.75, 0.1, M.red, 0, -2.8, -0.05), bar);
};

/* Cabine : creuse, banquettes, portes coulissantes (dL / dR) qui s'ouvrent en gare */
const door = (s) => { const g = new THREE.Group(); g.name = s < 0 ? "dL" : "dR"; g.position.set(1.1 * s, 0, 0); g.add(box(0.05, 0.7, 0.9, M.red, 0, -3.1), pane(0.03, 1.15, 0.9, 0, -2.18, 0)); return g; };
const mkCabin = () => {
  const g = grp(gripAsm(), cyl(0.06, 1.4, M.steel, 0, -0.7), box(2.5, 0.2, 2.15, M.white, 0, -1.5), box(2.24, 0.1, 1.94, M.dark, 0, -3.5));
  for (const sx of [-1, 1]) {
    g.add(box(0.46, 0.08, 1.5, M.dark, 0.7 * sx, -3.0), box(0.08, 0.5, 1.5, M.dark, 0.95 * sx, -2.75), door(sx));
    for (const sz of [-1, 1]) {
      g.add(box(0.05, 0.7, 0.5, M.red, 1.1 * sx, -3.1, 0.7 * sz), pane(0.03, 1.15, 0.5, 1.1 * sx, -2.18, 0.7 * sz));
      g.add(box(0.08, 1.85, 0.08, M.steel, 1.1 * sx, -2.52, 0.95 * sz));
    }
  }
  for (const sz of [-1, 1]) g.add(box(2.2, 0.7, 0.05, M.red, 0, -3.1, 0.95 * sz), pane(2.2, 1.15, 0.04, 0, -2.18, 0.95 * sz));
  return g;
};
const TPL = {
  chair:   mkChair(),
  cabin:   mkCabin(),
  surface: grp(cyl(0.025, 2.0, M.steel, 0, -1), cyl(0.22, 0.04, M.dark, 0, -2)),
  tram:    grp(cyl(0.05, 1.2, M.steel, 0, -0.6, 1.6), cyl(0.05, 1.2, M.steel, 0, -0.6, -1.6), box(3, 0.3, 6, M.steel, 0, -1.3), box(2.8, 1.5, 5.6, M.glass, 0, -2.2), box(2.8, 0.9, 5.6, M.red, 0, -3.4)),
  funi:    grp(box(3, 0.8, 9.5, M.red, 0, 1.0), box(3, 1.1, 9.5, M.glass, 0, 2.0), box(3, 0.25, 9.6, M.white, 0, 2.65)),
  belt:    grp(box(1.1, 0.05, 0.22, M.white, 0, 0.1)),
};
/* Position de l'œil d'un passager, dans le repère du véhicule */
const EYE = { chair: [0.6, -2.35, 0.2], cabin: [0.7, -2.2, 0.2], tram: [0, -2.0, 0], funi: [0, 2.3, 0], belt: [0, 1.7, 0] };

const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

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
    Object.assign(this, { running: false, emergency: false, speedPct: 100, v: 0, dwell: 8, dirSign: 1, p: 0, veh: [], pick: [], markers: [], own: [], selected: false, stations: [] });
    this._pose = {}; this._pa = {}; this._pb = {};
    this.screenMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, emissive: 0xe0a030, emissiveIntensity: 1.3 });
    this.group = new THREE.Group();
    this.build();
    this.update(0, 0);
  }

  build() {
    const { T, A, B, h } = this, k = T.kind, hang = k === "chair" || k === "cabin" || k === "tram";
    this.R = T.gap / 2;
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
      /* Hauteur du câble en gare : le plancher du quai est à 0,8 m, les sièges et cabines y sont à hauteur de quai. */
      const span = k === "tram" ? 90 : 48, n = Math.max(1, Math.round(L0 / span)), ys = [], term = { chair: 4.9, cabin: 5.1, tram: 4.7 }[k];
      for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); ys.push(h(x, z) + (i === 0 || i === n ? term : 10)); }
      for (let pass = 0; pass < 4; pass++) for (let i = 0; i < n; i++) for (let j = 1; j < 8; j++) {
        const t = (i + j / 8) / n;
        if (t * L0 < 30 || (1 - t) * L0 < 30) continue;          // les gares restent à hauteur de quai
        const [x, z] = at(t), y = ys[i] + ((ys[i + 1] - ys[i]) * j) / 8, need = h(x, z) + 6 - y;
        if (need > 0) { if (i > 0) ys[i] += need; if (i + 1 < n) ys[i + 1] += need; }   // garde au sol minimale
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
    this.loop = k === "belt" ? this.L : 2 * this.L + 2 * Math.PI * this.R;   // boucle = montée + demi-tour + descente + demi-tour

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

    /* gares (ouvertes pour les remontées à véhicules visibles), pupitre de commande, étiquette, balise */
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 64;
    const c = cv.getContext("2d");
    c.fillStyle = "#0f2a5c"; c.fillRect(0, 0, 256, 64); c.strokeStyle = "#fff"; c.lineWidth = 4; c.strokeRect(2, 2, 252, 60);
    c.fillStyle = "#fff"; c.font = "700 38px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(this.name, 128, 34);
    const label = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthWrite: false });
    const openK = hang || k === "funi";
    const [w, d] = k === "funi" ? [10, 16] : k === "tram" ? [10, 14] : hang ? [9, 14] : k === "belt" ? [1.6, 1.6] : [4, 4];
    const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw);
    this.stations = [];
    [[A, line[0].y, 0, 1], [B, line[line.length - 1].y, 1, -1]].forEach(([p, top, end, dir]) => {
      const gy = h(p.x, p.z), g = new THREE.Group();
      g.position.set(p.x, gy, p.z); g.rotation.y = this.yaw;
      let topY, fy = 0;
      if (openK) {
        const H = hang ? top - gy + 1.4 : 6;
        fy = hang ? 0.8 : 0.1;
        const roof = box(w + 1.2, 0.5, d + 1.2, M.navy, 0, H + 0.25), slab = box(w, hang ? 1.2 : 0.6, d, M.dark, 0, hang ? 0.2 : 0.1);
        roof.userData.lift = this; slab.userData.lift = this; this.pick.push(roof, slab);
        g.add(roof, slab, box(w, H + 0.5, 0.35, M.white, 0, (H - 0.5) / 2, (-dir * d) / 2));   // mur côté extérieur
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.3, H, M.steel, (sx * w) / 2, H / 2, (sz * d) / 2));
        if (hang) g.add(box(1.4, 0.04, 1.4, M.blue, 0, 0.82, dir * 3), cyl(this.R - 0.12, 0.35, M.steel, 0, top - gy));   // zone d'embarquement + poulie
        topY = H;
      } else {
        const hh = k === "belt" ? 1.2 : 3.2;
        const body = box(w, hh, d, k === "belt" ? M.navy : M.white, 0, hh / 2 - 1);
        body.userData.lift = this; this.pick.push(body);
        g.add(body, box(w + 0.05, 1.2, d + 0.05, M.dark, 0, 0.2), box(w + 1.4, 0.5, d + 1.4, M.navy, 0, hh - 0.75));
        if (k !== "belt") g.add(box(w + 0.06, 1.4, d * 0.6, M.glass, 0, hh * 0.55 - 1));
        topY = hh;
      }
      /* pupitre de commande */
      const dl = openK ? [0, dir * 5.8] : [3, 0], dk = new THREE.Group();
      dk.position.set(dl[0], fy, dl[1]); dk.rotation.y = openK ? (dir > 0 ? Math.PI : 0) : -Math.PI / 2;
      const dbody = box(0.9, 1.1, 0.55, M.navy, 0, 0.45); dbody.userData.lift = this; this.pick.push(dbody);
      const scr = box(0.7, 0.05, 0.4, this.screenMat, 0, 1.12); scr.rotation.x = 0.6; scr.castShadow = false;
      dk.add(dbody, scr, cyl(0.07, 0.06, M.red, 0.3, 1.03, 0.12));
      g.add(dk);

      const sp = new THREE.Sprite(label); sp.scale.set(8, 2, 1); sp.position.y = topY + 2; g.add(sp);
      const mk = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3, 12), M.beacon);
      mk.rotation.x = Math.PI; mk.position.y = topY + 6; mk.userData.y = topY + 6; mk.visible = false;
      g.add(mk); this.markers.push(mk);
      this.group.add(g);

      const W = (lx, lz) => new THREE.Vector3(p.x + lx * cs + lz * sn, 0, p.z - lx * sn + lz * cs);
      const sLoad = openK ? 3 : 5;
      this.stations.push({ end, dir, p, c: cs, s: sn, hw: w / 2, hd: d / 2, platY: hang ? gy + 0.8 : null, sLoad, desk: W(dl[0], dl[1]), load: W(0, dir * sLoad) });
    });

    /* véhicules */
    const add = () => {
      const g = TPL[k].clone(true); this.group.add(g);
      const f = (n) => g.getObjectByName(n);
      return { g, u: 0, jL: f("jL"), jR: f("jR"), bar: f("bar"), dL: f("dL"), dR: f("dR") };
    };
    if (k === "tram" || k === "funi") this.veh = [add(), add()];
    else {
      const N = Math.max(2, Math.floor(this.loop / T.spacing));
      for (let i = 0; i < N; i++) { const o = add(); o.u = (i * this.loop) / N; this.veh.push(o); }
    }
  }

  get status() {
    if (this.emergency) return this.v > 0.01 ? "Arrêt d'urgence (freinage)" : "Arrêt d'urgence";
    if (this.running) return this.v < 0.98 * (this.speedPct / 100) ? "Démarrage" : "En service";
    return this.v > 0.01 ? "Arrêt en cours" : "À l'arrêt";
  }

  /* Pose sur la boucle (u en m) : s = abscisse sur la ligne, lat = décalage latéral, ext = débord au-delà de la gare,
     (ha, hl) = direction de marche (le long de la ligne, latérale), d = distance à la gare la plus proche */
  locate(u) {
    const { L, R } = this, arc = Math.PI * R, o = this._pose;
    if (this.T.kind === "belt") return Object.assign(o, { s: u, lat: 0, ext: 0, ha: 1, hl: 0, d: 99 });
    if (u < L) return Object.assign(o, { s: u, lat: R, ext: 0, ha: 1, hl: 0, d: Math.min(u, L - u) });
    if (u < L + arc) { const t = (u - L) / R; return Object.assign(o, { s: L, lat: R * Math.cos(t), ext: R * Math.sin(t), ha: Math.cos(t), hl: -Math.sin(t), d: 0 }); }
    if (u < 2 * L + arc) { const w = u - L - arc; return Object.assign(o, { s: L - w, lat: -R, ext: 0, ha: -1, hl: 0, d: Math.min(w, L - w) }); }
    const t = (u - 2 * L - arc) / R;
    return Object.assign(o, { s: 0, lat: -R * Math.cos(t), ext: -R * Math.sin(t), ha: -Math.cos(t), hl: Math.sin(t), d: 0 });
  }

  place(g, po) {
    const c = this.cum, line = this.line, s = Math.max(0, Math.min(this.L, po.s));
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] > s) hi = m; else lo = m; }
    const a = line[lo], b = line[hi], P = this.perp;
    _v.subVectors(b, a).normalize();
    g.position.lerpVectors(a, b, (s - c[lo]) / (c[hi] - c[lo] || 1)).addScaledVector(P, po.lat).addScaledVector(_v, po.ext);
    _w.set(_v.x * po.ha + P.x * po.hl, this.flat ? 0 : _v.y * po.ha, _v.z * po.ha + P.z * po.hl);
    if (_w.lengthSq() > 1e-6) g.lookAt(g.position.x + _w.x, g.position.y + _w.y, g.position.z + _w.z);
  }

  /* Débrayage : mâchoires qui s'ouvrent, véhicule qui se détache du câble, barre qui se relève, portes qui s'ouvrent */
  animate(o, po) {
    const det = 1 - sm((po.d - 2) / 14);
    if (o.bar) o.bar.rotation.x = -det * 1.35;
    if (!this.T.detach) return;
    const open = sm(det * 2.2);
    if (o.jL) { o.jL.rotation.z = -open * 0.9; o.jR.rotation.z = open * 0.9; }
    o.g.position.y -= 0.6 * sm((det - 0.45) * 1.8);
    if (o.dL) { const dd = sm((det - 0.55) * 2.2); o.dL.position.set(-1.1 - 0.06 * dd, 0, 0.6 * dd); o.dR.position.set(1.1 + 0.06 * dd, 0, 0.6 * dd); }
  }

  update(dt, time) {
    const { T, L } = this, k = T.kind, target = this.running && !this.emergency ? this.speedPct / 100 : 0;
    const rate = this.emergency ? 0.9 : target > this.v ? 0.1 : 0.2;     // arrêt d'urgence : freinage brutal
    this.v += Math.max(-rate * dt, Math.min(rate * dt, target - this.v));
    const sp = T.speed * this.v;
    const col = this.emergency ? 0xd8323b : this.running ? 0x2fbf6b : 0xe0a030;   // écran des pupitres
    if (col !== this._col) { this._col = col; this.screenMat.emissive.setHex(col); }
    if (k === "tram" || k === "funi") {            // va-et-vient : deux véhicules qui se croisent
      if (this.dwell > 0) { if (target > 0) this.dwell -= dt; }
      else {
        const rem = this.dirSign > 0 ? L - this.p : this.p, from = L - rem;
        this.p += this.dirSign * sp * Math.min(1, 0.1 + rem / 40, 0.1 + from / 40) * dt;
        if (rem <= 0.2) { this.p = this.dirSign > 0 ? L : 0; this.dirSign *= -1; this.dwell = 20; }
      }
      this.p = Math.max(0, Math.min(L, this.p));
      const R = this.R;
      this.place(this.veh[0].g, Object.assign(this._pa, { s: this.p, lat: R, ext: 0, ha: this.dirSign, hl: 0, d: 99 }));
      this.place(this.veh[1].g, Object.assign(this._pb, { s: L - this.p, lat: -R, ext: 0, ha: -this.dirSign, hl: 0, d: 99 }));
    } else {                                       // boucle continue (avec demi-tours autour des poulies)
      const loop = this.loop;
      for (const o of this.veh) {
        const f = T.detach ? 0.16 + 0.84 * sm((this.locate(o.u).d - 2) / 26) : 1;   // débrayable : ralentit en gare
        o.u = (o.u + sp * f * dt) % loop;
        const po = this.locate(o.u);
        this.place(o.g, po);
        if (k === "chair" || k === "cabin") this.animate(o, po);
      }
    }
    this.markers.forEach((m, i) => { m.visible = this.selected; m.position.y = m.userData.y + Math.sin(time * 3 + i) * 0.6; });
  }

  /* ---- Pour la vue à pied ---- */
  headingOf(o) { _w.set(0, 0, 1).applyQuaternion(o.g.quaternion); return Math.atan2(_w.x, _w.z); }

  seat(o, out) {
    o.g.updateMatrixWorld(true);
    if (this.T.kind === "surface") { const p = o.g.position; return out.set(p.x, this.h(p.x, p.z) + 1.7, p.z); }
    const e = EYE[this.T.kind];
    return out.set(e[0], e[1], e[2]).applyMatrix4(o.g.matrixWorld);
  }

  /* distance (m) avant que le véhicule o n'arrive au point d'embarquement de la gare st */
  distToLoad(o, st) {
    const uL = st.end ? this.L + Math.PI * this.R + st.sLoad : st.sLoad;
    return (((uL - o.u) % this.loop) + this.loop) % this.loop;
  }

  boardCheck(st) {
    const k = this.T.kind;
    if (this.emergency) return { err: "Arrêt d'urgence en cours : impossible d'embarquer." };
    if (k === "tram" || k === "funi") {
      const i = this.veh.findIndex((o, j) => { const s = j ? this.L - this.p : this.p; return (st.end ? this.L - s : s) < 3; });
      return i < 0 || this.dwell <= 0 ? { err: "Le véhicule n'est pas en gare : attends son arrivée." } : { v: this.veh[i] };
    }
    if (k === "belt" && st.end) return { err: "Le tapis monte depuis la gare du bas." };
    if (!this.running) return { err: `${this.name} est à l'arrêt : démarre-la depuis le pupitre.` };
    let best = null, bd = Infinity;
    for (const o of this.veh) { const dd = this.distToLoad(o, st); if (dd < bd) { bd = dd; best = o; } }
    return { v: best };
  }

  /* le véhicule o, monté en gare 'from' (0 = bas, 1 = haut), est-il arrivé à l'autre gare ? */
  arrived(o, from) {
    const k = this.T.kind;
    if (k === "tram" || k === "funi") { const s = o === this.veh[0] ? this.p : this.L - this.p; return this.dwell > 0 && (from ? s < 1.5 : s > this.L - 1.5); }
    if (k === "belt") return o.u > this.L - 1.5;
    const e = from ? 2 * this.L + Math.PI * this.R - 3 : this.L - 3;
    return o.u >= e && o.u < e + 40;
  }

  toJSON() { return { t: this.key, a: [this.A.x, this.A.z], b: [this.B.x, this.B.z], run: this.running, sp: this.speedPct }; }
  dispose() { this.own.forEach((g) => g.dispose()); this.screenMat.dispose(); }
}
