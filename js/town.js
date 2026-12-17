import * as THREE from "three";

/* Route, arrêts de bus, parking, passages piétons, plan des pistes, circulation (bus et voitures qui amènent les skieurs). Avant d'un modèle = +z. */
const PI = Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), rnd = (a, b) => a + Math.random() * (b - a);
const MATS = {};
const mat = (c, r = 0.8, m = 0) => (MATS[c + "_" + r + "_" + m] ||= new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
const glassM = () => (MATS.glass ||= new THREE.MeshStandardMaterial({ color: 0x9ecbff, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.55 }));
function box(p, w, h, d, c, x, y, z, m) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m || mat(c)); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; }
function label(text, w, h, bg = "#0f2a5c", fg = "#fff") {
  const c = document.createElement("canvas"); c.width = 512; c.height = Math.round((512 * h) / w); const g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.fillStyle = fg; g.font = `700 ${Math.round(c.height * 0.58)}px Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}

/* ---------- La route (traverse la carte d'ouest en est) ---------- */
export class Road {
  constructor(size) {
    const ctl = [[-1, 90], [-0.72, 60], [-0.43, 75], [-0.21, 55], [0, 58], [0.21, 62], [0.43, 80], [0.72, 55], [1, 85]].map(([u, z]) => new THREE.Vector3((u * size) / 2, 0, z));
    const cur = new THREE.CatmullRomCurve3(ctl, false, "catmullrom", 0.5), n = Math.round(cur.getLength() / 6);
    this.pts = cur.getSpacedPoints(n).map((v) => ({ x: v.x, z: v.z, y: 0 }));
    this.pts.forEach((q, i) => { const a = this.pts[Math.max(0, i - 1)], b = this.pts[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; q.tx = (b.x - a.x) / l; q.tz = (b.z - a.z) / l; q.s = i * (cur.getLength() / n); });
    this.len = cur.getLength(); this.W = 9; this.crosswalks = []; this.pads = [];
  }
  /* point le plus proche : { d, sd (distance signée), s (abscisse), x, z, tx, tz } */
  near(x, z) {
    let best = 1e9, r = null; const P = this.pts;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], sx = b.x - a.x, sz = b.z - a.z, t = clamp(((x - a.x) * sx + (z - a.z) * sz) / (sx * sx + sz * sz || 1), 0, 1), px = a.x + sx * t, pz = a.z + sz * t, d2 = (x - px) ** 2 + (z - pz) ** 2;
      if (d2 < best) { best = d2; r = { px, pz, tx: lerp(a.tx, b.tx, t), tz: lerp(a.tz, b.tz, t), s: lerp(a.s, b.s, t) }; }
    }
    const l = Math.hypot(r.tx, r.tz) || 1; r.tx /= l; r.tz /= l; r.nx = -r.tz; r.nz = r.tx;
    r.sd = (x - r.px) * r.nx + (z - r.pz) * r.nz; r.d = Math.sqrt(best); return r;
  }
  nearestCw(x, z) {
    let best = null, bd = 1e9; for (const c of this.crosswalks) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  addCrosswalk(x, z) { const r = this.near(x, z), c = { x: r.px, z: r.pz, nx: r.nx, nz: r.nz, end: (sd) => ({ x: r.px + r.nx * sd * 7, z: r.pz + r.nz * sd * 7 }) }; this.crosswalks.push(c); return c; }
  removeCrosswalk(c) { this.crosswalks = this.crosswalks.filter((q) => q !== c); }
  side(x, z) { return this.near(x, z).sd >= 0 ? 1 : -1; }
  at(s, off = 0) {                                         // point à l'abscisse s, décalé latéralement de off
    const P = this.pts, k = P.length - 1, f = clamp(s / this.len, 0, 1) * k, i = Math.min(k - 1, Math.floor(f)), t = f - i, a = P[i], b = P[i + 1];
    const tx = lerp(a.tx, b.tx, t), tz = lerp(a.tz, b.tz, t), l = Math.hypot(tx, tz) || 1;
    let x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t);
    if (s > this.len) { x += (tx / l) * (s - this.len); z += (tz / l) * (s - this.len); }
    if (s < 0) { x += (tx / l) * s; z += (tz / l) * s; }
    return { x: x - (tz / l) * off, z: z + (tx / l) * off, tx: tx / l, tz: tz / l, nx: -tz / l, nz: tx / l };
  }
  /* bande goudronnée + ligne centrale, posées sur le terrain déjà aplani */
  build(h) {
    const g = new THREE.Group(), P = this.pts, hw = this.W / 2, pos = [], idx = [], dpos = [], didx = [];
    P.forEach((q, i) => { const lx = q.x - q.tz * hw, lz = q.z + q.tx * hw, rx = q.x + q.tz * hw, rz = q.z - q.tx * hw; pos.push(lx, h(lx, lz) + 0.1, lz, rx, h(rx, rz) + 0.1, rz); if (i) { const k = (i - 1) * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } });
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x3b4049, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.receiveShadow = true; g.add(m);
    for (let s = 2; s < this.len - 6; s += 12) {                              // tirets centraux
      const a = this.at(s), b = this.at(s + 5), w = 0.12; const v = [[a.x - a.nx * w, a.z - a.nz * w], [a.x + a.nx * w, a.z + a.nz * w], [b.x - b.nx * w, b.z - b.nz * w], [b.x + b.nx * w, b.z + b.nz * w]];
      const k = dpos.length / 3; v.forEach(([x, z]) => dpos.push(x, h(x, z) + 0.13, z)); didx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.Float32BufferAttribute(dpos, 3)); dg.setIndex(didx); dg.computeVertexNormals();
    g.add(new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ color: 0xf3f1e2, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));
    this.group = g; return g;
  }
  dispose() { this.group?.traverse((o) => { o.geometry?.dispose(); }); }
}

/* ---------- Modèles ---------- */
export const STOPS = {
  arret_bus: { label: "🚏 Arrêt de bus", cap: 25, hw: 6.5, hd: 2.6, kind: "bus" },
  gare_routiere: { label: "🚌 Gare routière", cap: 80, hw: 19, hd: 4.4, kind: "bus" },
  parking: { label: "🅿️ Parking", cap: 60, hw: 19, hd: 10, kind: "car" },
};
const FLOOR_H = 4.2, RAMP_X = 18, LANE_Z = 10.5, RAMP_L = 36;           // parkings à étages : hauteur d'un niveau, rampes empilées en hélice le long de la façade
for (const n of [2, 3, 4, 5]) STOPS["parking" + n] = { label: n === 2 ? "🏢 Parking double" : `🏢 Parking ${n} étages`, cap: 60 * n, hw: 23, hd: 12.5, kind: "car", floors: n };
export const isStop = (t) => t in STOPS;
export const PARK_SLOTS = (() => { const s = []; for (const row of [-1, 1]) for (let i = 0; i < 10; i++) s.push({ x: -14.4 + i * 3.2, z: row * 5.6, yaw: row > 0 ? PI : 0 }); return s; })();   // places (repère local)

export function makeStop(type) {
  const g = new THREE.Group(), S = STOPS[type];
  if (type === "arret_bus") {
    box(g, 13, 0.3, 5.2, 0x8d95a3, 0, -0.15, 0);
    for (const x of [-3, 3]) { box(g, 0.14, 2.6, 0.14, 0x23272e, x, 1.3, -1.2); }
    box(g, 7.2, 0.2, 2.4, 0x0f2a5c, 0, 2.7, -1.2);
    box(g, 6.2, 1.8, 0.06, 0, 0, 0, 0, glassM()).position.set(0, 1.6, -2.35);
    box(g, 3, 0.1, 0.7, 0xe8821a, 0, 0.55, -1.8);
    const p = box(g, 0.1, 3.6, 0.1, 0x23272e, 5.2, 1.8, 0.4); const l = label("BUS", 0.9, 0.9, "#1f6bd1"); l.position.set(5.2, 3.3, 0.47); g.add(l);
  } else if (type === "gare_routiere") {
    box(g, 39, 0.3, 9, 0x8d95a3, 0, -0.15, 0);
    for (let i = 0; i < 7; i++) box(g, 0.25, 4.2, 0.25, 0x23272e, -15 + i * 5, 2.1, -1.6);
    box(g, 33, 0.3, 6.4, 0x0f2a5c, 0, 4.3, -0.8);
    box(g, 33, 2.6, 0.06, 0, 0, 0, 0, glassM()).position.set(0, 1.5, -3.9);
    box(g, 5, 3, 3, 0xe9eef5, -13.5, 1.5, -2.6); box(g, 4.2, 0.9, 0.06, 0, 0, 0, 0, glassM()).position.set(-13.5, 1.9, -1.05);
    const l = label("GARE ROUTIÈRE", 9, 1.1, "#1f6bd1"); l.position.set(0, 4.85, 2.45); g.add(l);
    for (let i = 0; i < 3; i++) { box(g, 3.4, 0.1, 0.9, 0xe8821a, -4 + i * 8, 0.55, -2.8); const n = label("QUAI " + (i + 1), 2.4, 0.6, "#0f2a5c"); n.position.set(-4 + i * 8, 3.4, -1.55); g.add(n); }
  } else if (S.floors) {
    makeGarage(g, S);
  } else {
    box(g, 40, 0.3, 22, 0x4a4f58, 0, -0.14, 0);
    const c = document.createElement("canvas"); c.width = 1024; c.height = 560; const x = c.getContext("2d"); x.fillStyle = "#4a4f58"; x.fillRect(0, 0, 1024, 560); x.strokeStyle = "#f3f1e2"; x.lineWidth = 5;
    for (const s of PARK_SLOTS) { const px = ((s.x + 20) / 40) * 1024, pz = ((s.z + 11) / 22) * 560, w = (3.2 / 40) * 1024, d = (5 / 22) * 560; x.strokeRect(px - w / 2, pz - d / 2, w, d); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const pl = new THREE.Mesh(new THREE.PlaneGeometry(40, 22), new THREE.MeshBasicMaterial({ map: t })); pl.rotation.x = -PI / 2; pl.position.y = 0.02; g.add(pl);
    box(g, 0.2, 1.6, 0.2, 0x23272e, -3, 0.8, 10.8); box(g, 6, 0.2, 0.2, 0xd8323b, 0, 1.3, 10.8).rotation.z = 0.12;
    const l = label("PARKING", 4.4, 1.1, "#1f6bd1"); l.position.set(5.2, 3.6, 10.9); g.add(l); box(g, 0.14, 3.6, 0.14, 0x23272e, 5.2, 1.8, 10.8);
    for (const x2 of [-14, 0, 14]) { box(g, 0.14, 6, 0.14, 0x23272e, x2, 3, 0); box(g, 0.8, 0.2, 0.5, 0xfff2c0, x2, 6.05, 0); }
  }
  g.userData.S = S; return g;
}
/* Parking à étages : dalles empilées, rampes en hélice côté route (+z), places identiques à chaque niveau */
function slotPlane(opaque) {
  const W = 1024, H = opaque ? 560 : 420, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  if (opaque) { x.fillStyle = "#4a4f58"; x.fillRect(0, 0, W, H); } x.strokeStyle = "#f3f1e2"; x.lineWidth = 5;
  const dz = opaque ? 22 : 16.4;
  for (const s of PARK_SLOTS) { const px = ((s.x + 20) / 40) * W, pz = ((s.z + dz / 2) / dz) * H, w = (3.2 / 40) * W, d = (5 / dz) * H; x.strokeRect(px - w / 2, pz - d / 2, w, d); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(40, dz), new THREE.MeshBasicMaterial({ map: t, transparent: !opaque })); m.rotation.x = -PI / 2; return m;
}
const rampEnd = (k) => (k % 2 === 0 ? -RAMP_X : RAMP_X);           // rampe k (du niveau k au niveau k+1) : paire = monte de +x vers -x, impaire = inverse
function makeGarage(g, S) {
  const N = S.floors, FH = FLOOR_H, top = N * FH, conc = 0x8b919b, dark = 0x4a4f58;
  box(g, 44, 0.3, 25, dark, 0, -0.14, 0);
  const gp = slotPlane(true); gp.position.y = 0.02; gp.position.z = -1; g.add(gp);
  for (let f = 1; f < N; f++) {
    box(g, 44, 0.4, 21, conc, 0, f * FH - 0.2, -2);
    const p = slotPlane(false); p.position.set(0, f * FH + 0.03, 0); g.add(p);
    box(g, 44, 0.9, 0.3, 0xa9afb8, 0, f * FH + 0.45, -12.5); box(g, 0.3, 0.9, 21, 0xa9afb8, -22, f * FH + 0.45, -2); box(g, 0.3, 0.9, 21, 0xa9afb8, 22, f * FH + 0.45, -2);
    box(g, 7, 0.4, 4, conc, -rampEnd(f - 1), f * FH - 0.2, LANE_Z);                                      // palier où la rampe aboutit
  }
  const ang = Math.atan2(FH, RAMP_L), len = Math.hypot(RAMP_L, FH);
  for (let k = 0; k < N - 1; k++) {
    const sg = k % 2 === 0 ? -1 : 1;
    box(g, len, 0.35, 3.6, 0x555b66, 0, (k + 0.5) * FH - 0.18, LANE_Z).rotation.z = sg * ang;
    box(g, len, 0.7, 0.2, 0xa9afb8, 0, (k + 0.5) * FH + 0.2, LANE_Z + 1.9).rotation.z = sg * ang;
  }
  for (const x of [-20, -7, 7, 20]) for (const z of [-11.5, 7.5]) box(g, 0.6, top, 0.6, conc, x, top / 2, z);
  box(g, 44.4, 0.5, 0.4, 0x1f6bd1, 0, top + 0.25, -12.5);
  const l = label(`PARKING ${N} ÉTAGES`, 9, 1.1, "#1f6bd1"); l.position.set(0, top + 1.3, 8.75); g.add(l);
  for (const x of [-RAMP_X - 3, 0, RAMP_X + 3]) { box(g, 0.14, 3, 0.14, 0x23272e, x, top + 1.5, 8.5); box(g, 0.8, 0.2, 0.5, 0xfff2c0, x, top + 3.05, 8.5); }
}
export function makeCrosswalk(roadW) {
  const g = new THREE.Group(), n = 9, L = roadW + 2.4;
  const c = document.createElement("canvas"); c.width = 256; c.height = 512; const x = c.getContext("2d"); x.clearRect(0, 0, 256, 512); x.fillStyle = "#f6f6ee";
  for (let i = 0; i < 8; i++) x.fillRect(8 + i * 31, 0, 18, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.6, roadW), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); pl.rotation.x = -PI / 2; pl.position.y = 0.2; g.add(pl);
  for (const s of [-1, 1]) { box(g, 0.1, 2.4, 0.1, 0x23272e, 2.3, 1.2, s * (roadW / 2 + 1)); const sg = label("🚶", 0.8, 0.8, "#1f6bd1"); sg.position.set(2.3, 2.5, s * (roadW / 2 + 1) + 0.07 * s); if (s < 0) sg.rotation.y = PI; g.add(sg); }
  return g;
}
export const planCanvas = document.createElement("canvas"); planCanvas.width = planCanvas.height = 512;
export const planTex = new THREE.CanvasTexture(planCanvas); planTex.colorSpace = THREE.SRGBColorSpace; planTex.anisotropy = 4;
/* Restaurant d'altitude : chalet de bois, toit enneigé, terrasse avec tables (façade vers +z) */
export function makeRestaurant() {
  const g = new THREE.Group(), wood = 0x8a5a33, W = 14, D = 9;
  box(g, W, 1.2, D, 0xb9bec6, 0, 0.6, 0); box(g, W - 0.3, 3.4, D - 0.3, wood, 0, 2.9, 0);
  for (const s of [-1, 1]) box(g, 0.06, 1.6, 2.4, 0, s * (W / 2 + 0.02), 3, 1.6, glassM2());
  box(g, 2.6, 1.9, 0.08, 0, -3, 2.2, D / 2 + 0.02, glassM2()); box(g, 1.3, 2.2, 0.1, 0x4a2c15, 3.4, 2.3, D / 2 + 0.03);
  for (const s of [-1, 1]) { const r = box(g, W + 1.2, 0.35, D / 2 + 1, 0xf4f7fb, 0, 5.4, s * (D / 4 - 0.1)); r.rotation.x = -s * 0.42; r.position.y = 5.55; }
  box(g, 0.9, 2, 0.9, 0x6b6e75, -4.5, 6.4, -1);
  box(g, W, 0.25, 4.2, 0x6b4a2b, 0, 0.12, D / 2 + 2.1);
  for (let i = 0; i < 4; i++) { const x = -5 + i * 3.3; box(g, 1.3, 0.08, 1.3, 0xe9eef5, x, 1.0, D / 2 + 2.2); box(g, 0.1, 0.9, 0.1, 0x333940, x, 0.55, D / 2 + 2.2); box(g, 1.6, 0.05, 1.6, 0xd8323b, x, 2.6, D / 2 + 2.2).rotation.z = 0.0; box(g, 0.06, 1.7, 0.06, 0x333940, x, 1.75, D / 2 + 2.2); }
  const t = label("RESTAURANT", 5.2, 0.8, "#d8323b", "#fff"); t.position.set(0, 4.7, D / 2 + 0.05); g.add(t);
  return g;
}
const glassM2 = () => new THREE.MeshStandardMaterial({ color: 0x9ed0ff, roughness: 0.1, transparent: true, opacity: 0.55 });
export function makePlanSign() {
  const g = new THREE.Group();
  for (const x of [-1.2, 1.2]) box(g, 0.14, 3, 0.14, 0x6b4a2b, x, 1.5, 0);
  box(g, 3, 2.35, 0.14, 0x0f2a5c, 0, 2.15, 0);
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.1), new THREE.MeshBasicMaterial({ map: planTex })); m.position.set(0, 2.15, 0.08 * s); if (s < 0) m.rotation.y = PI; g.add(m); }
  box(g, 3.2, 0.14, 0.4, 0x6b4a2b, 0, 3.4, 0.05);
  const t = label("PLAN DES PISTES", 2.7, 0.3, "#d8323b"); t.position.set(0, 3.1, 0.09); g.add(t);
  return g;
}
function makeBus() {
  const g = new THREE.Group(), body = 0xf4f7fb;
  box(g, 2.5, 2.5, 11.2, body, 0, 1.75, 0); box(g, 2.52, 0.5, 11.22, 0x1f6bd1, 0, 0.85, 0); box(g, 2.52, 0.12, 11.22, 0xe8821a, 0, 1.15, 0);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) box(g, 0.05, 1, 1.5, 0, 0, 0, 0, glassM()).position.set(s * 1.26, 2.3, -4.2 + i * 2.1);
  box(g, 2.2, 1.1, 0.05, 0, 0, 0, 0, glassM()).position.set(0, 2.25, 5.62);
  box(g, 2.52, 0.12, 11.2, 0xc9d1dd, 0, 3.02, 0);
  for (const z of [-3.6, 3.4]) for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 14).rotateZ(PI / 2), mat(0x15171c, 0.9)); w.position.set(s * 1.1, 0.55, z); g.add(w); }
  for (const s of [-1, 1]) box(g, 0.4, 0.25, 0.1, 0xfff2c0, s * 0.9, 0.95, 5.62, new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xfff2c0, emissiveIntensity: 0.3 }));
  const l = label("STATION", 2, 0.4, "#000", "#ffa000"); l.position.set(0, 2.95, 5.65); g.add(l);
  return g;
}
const CAR_COL = [0xd8323b, 0x1f6bd1, 0x2b8a5a, 0xf0c419, 0x23272e, 0xe9eef5, 0x8d4fd1, 0xe8821a];
function makeCar(i) {
  const g = new THREE.Group(), c = CAR_COL[i % CAR_COL.length];
  box(g, 1.8, 0.7, 4.2, c, 0, 0.7, 0); box(g, 1.6, 0.6, 2.2, c, 0, 1.3, -0.2); box(g, 1.62, 0.45, 1.6, 0, 0, 0, 0, 0).position.set(0, 1.35, -0.2);
  g.children[2].material = glassM();
  for (const z of [-1.35, 1.35]) for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 12).rotateZ(PI / 2), mat(0x15171c, 0.9)); w.position.set(s * 0.85, 0.34, z); g.add(w); }
  return g;
}

/* ---------- Circulation : bus et voitures qui amènent les skieurs ---------- */
export class Traffic {
  constructor(scene, h, road, skiers, level) {
    Object.assign(this, { scene, h, road, skiers, level, stops: [], veh: [], incoming: 0, carry: 0 });
    this.group = new THREE.Group(); scene.add(this.group);
  }
  get capacity() { return this.stops.reduce((s, q) => s + (q.e.closed ? 0 : q.S.cap), 0); }
  addStop(e) {
    const S = STOPS[e.type], r = this.road.near(e.x, e.z);
    const st = { e, S, type: e.type, r, sgn: r.sd >= 0 ? 1 : -1, bus: null, last: -99, waiting: 0, wsince: 0, q: [], cars: new Array(PARK_SLOTS.length * (S.floors || 1)).fill(null) };
    st.pad = this.level?.(e.x, e.z, e.yaw, S.hw + 1, S.hd + 2, this.h(r.px, r.pz));   // plateforme à la hauteur de la route, cour d'entrée comprise
    st.floor = (st.pad ? st.pad.y : this.h(e.x, e.z)) + 0.05; e.o.position.y = st.floor;
    e.stop = st; this.stops.push(st); return st;
  }
  removeStop(e) {
    const st = e.stop; if (!st) return;
    this.stops = this.stops.filter((q) => q !== st); this.veh = this.veh.filter((v) => { if (v.stop === st) { this.group.remove(v.m); if (v.incoming) this.incoming -= v.incoming; return false; } return true; });
    e.stop = null; return st.pad;
  }
  local(st, lx, lz) { const c = Math.cos(st.e.yaw), s = Math.sin(st.e.yaw); return { x: st.e.x + lx * c + lz * s, z: st.e.z - lx * s + lz * c }; }
  exitPoint(s) {                                                  // où partent les skieurs en fin de journée
    let best = null, bd = 1e9; for (const st of this.stops) { const d = Math.hypot(st.e.x - s.x, st.e.z - s.z); if (d < bd) { bd = d; best = st; } }
    if (!best) return null; const p = this.local(best, 0, best.S.kind === "car" ? 0 : 1.2); p.st = best; return p;
  }
  board(st, s) { if (!st.q.length) st.wsince = this.min; st.q.push(s); st.waiting = st.q.length; }
  pop(st, v) { const s = st.q.shift(); st.waiting = st.q.length; if (!s) return false; s.st = "tobus"; s.tgt = v; v.pend = (v.pend || 0) + 1; return true; }                // un skieur attend le bus / sa voiture au départ
  clear() { for (const v of this.veh) this.group.remove(v.m); this.veh = []; this.incoming = 0; for (const st of this.stops) { st.bus = null; st.waiting = 0; st.q = []; st.cars.fill(null); } }
  /* ---- ordres ---- */
  sendBus(st, n, pick) {
    const m = makeBus(), sStop = st.r.s, v0 = Math.max(-40, sStop - 360), lane = st.sgn * 2.5;
    this.group.add(m); st.bus = { m, stop: st, kind: "bus", pick, s: v0, v: 0, st: "in", n, left: n, t: 0, lane, incoming: n };
    this.veh.push(st.bus); this.incoming += n; st.last = this.min;
  }
  sendCar(st, n, slot) {
    const m = makeCar(Math.floor(Math.random() * 8)), v0 = Math.max(-40, st.r.s - 300);
    this.group.add(m); const v = { m, stop: st, kind: "car", s: v0, v: 0, st: "in", n, slot, t: 0, lane: st.sgn * 2.4, incoming: n, x: 0, z: 0, hd: 0, wp: [], leaveAt: this.skiers.sched.close + rnd(100, 130) };
    st.cars[slot] = v; this.veh.push(v); this.incoming += n; st.last = this.min;
  }
  /* trajet d'entrée jusqu'au niveau F (point d'arrivée = allée centrale) : cour → pied de rampe → rampes en hélice → allée ; y = altitude locale */
  climb(st, F) {
    const S = st.S, P = (lx, lz, y = 0) => Object.assign(this.local(st, lx, lz), { y });
    if (!S.floors || F === 0) return [P(S.floors ? -14 : 0, S.hd + 2)];
    const w = [P(RAMP_X, S.hd + 2), P(RAMP_X, LANE_Z, 0)];
    for (let k = 0; k < F; k++) w.push(P(rampEnd(k), LANE_Z, (k + 1) * FLOOR_H));
    w.push(P(rampEnd(F - 1), 0, F * FLOOR_H));
    return w;
  }
  place(v, x, z, hd, dt) {
    const y = this.h(x, z), f = this.h(x + Math.sin(hd) * 2, z + Math.cos(hd) * 2), b = this.h(x - Math.sin(hd) * 2, z - Math.cos(hd) * 2);
    v.m.position.set(x, y + (v.yo || 0), z); v.m.rotation.set(-Math.atan2(f - b, 4) - (v.pt || 0), hd, 0, "YXZ"); v.x = x; v.z = z; v.hd = hd;
  }
  update(dt, min) {
    this.min = min; const sk = this.skiers, { open, close } = sk.sched;
    // distribution
    const live = sk.openToday && min >= open && min <= close - 180;
    let base = Math.max(0, sk.tgt - sk.count - this.incoming), ex = sk.extra || 0;       // base : afflux normal ; ex : skieurs en plus (code ALLDOUDOU, triche)
    const take = (n) => { const u = Math.min(n, base); base -= u; ex -= n - u; };
    if (live && base + ex > 3) for (const st of this.stops) {
      if (base + ex <= 3) break;
      if (st.e.closed) continue;                                   // arrêt / parking fermé : plus personne n'arrive
      if (st.S.kind === "bus" && !st.bus && min - st.last >= (ex > 0 ? 1 : 3)) { const n = Math.min(st.S.cap, base + ex); this.sendBus(st, n); take(n); }
      else if (st.S.kind === "car" && min - st.last >= (ex > 0 ? 0.2 : 0.6)) { const f = st.cars.findIndex((c) => !c); if (f >= 0) { const n = Math.min(3, base + ex); this.sendCar(st, n, f); take(n); } }
    }
    sk.extra = Math.max(0, ex);
    for (const st of this.stops) {                                  // départs : bus de ramassage
      st.q = st.q.filter((s) => s.st === "busw"); st.waiting = st.q.length;
      if (st.S.kind === "bus" && !st.bus && st.waiting > 0 && min - st.last >= 1 && (st.waiting >= Math.min(8, st.S.cap) || min - st.wsince >= 4)) this.sendBus(st, 0, true);
    }
    for (let i = this.veh.length - 1; i >= 0; i--) {
      const v = this.veh[i], st = v.stop, r = st.r;
      if (v.kind === "bus") {
        const dist = r.s - v.s;
        if (v.st === "in") { const tv = clamp(dist * 0.55, 0.0, 28); v.v += (tv - v.v) * Math.min(1, dt * 1.6); v.s += v.v * dt; if (dist < 0.6 && v.v < 0.4) { v.st = "drop"; v.t = 0; v.v = 0; this.onArrive?.(v.m.position.x, v.m.position.z); } }
        else if (v.st === "drop") {
          v.t += dt; while (v.left > 0 && v.t > 1 + (v.n - v.left) * 0.28) { v.left--; this.incoming--; const d = this.road.at(r.s, v.lane + st.sgn * 1.6), p = { x: d.x + d.tx * rnd(-3, 3) + d.nx * st.sgn * rnd(0, 1.5), z: d.z + d.tz * rnd(-3, 3) + d.nz * st.sgn * rnd(0, 1.5) }; sk.arrive(p.x, p.z); }
          if (v.pick) { v.bt = (v.bt || 0) + dt; if (v.bt > 0.3 && st.q.length && (v.got || 0) < st.S.cap && this.pop(st, v)) { v.bt = 0; v.got = (v.got || 0) + 1; } }
          if (v.pick ? (v.t > 5 && !st.q.length && !(v.pend > 0)) || v.t > 60 : v.left <= 0 && v.t > 1 + v.n * 0.28 + 2) { v.st = "out"; }
        } else { v.v += (22 - v.v) * Math.min(1, dt * 0.8); v.s += v.v * dt; if (v.s > this.road.len + 30) { this.group.remove(v.m); this.veh.splice(i, 1); st.bus = null; continue; } }
        const p = this.road.at(v.s, v.lane); this.place(v, p.x, p.z, Math.atan2(p.tx, p.tz), dt);
      } else {
        const nS = PARK_SLOTS.length, slot = PARK_SLOTS[v.slot % nS], F = Math.floor(v.slot / nS), FY = F * FLOOR_H;
        if (v.st === "in") {
          const dist = r.s - 14 - v.s; v.v += (clamp(dist * 0.5, 4, 26) - v.v) * Math.min(1, dt * 1.6); v.s += v.v * dt;
          const p = this.road.at(v.s, v.lane); this.place(v, p.x, p.z, Math.atan2(p.tx, p.tz), dt);
          if (dist < 0.5) { const q = this.road.at(r.s, v.lane), a = Object.assign(this.local(st, slot.x, slot.z > 0 ? 1.5 : -1.5), { y: FY }), sp = Object.assign(this.local(st, slot.x, slot.z), { y: FY }); v.wp = [...this.climb(st, F), a, sp]; v.cw = null; v.yo = 0; v.pt = 0; v.st = "park"; v.v = 0; v.x = q.x; v.z = q.z; v.hd = Math.atan2(p.tx, p.tz); }
        } else if (v.st === "park" || v.st === "away") {
          const w = v.wp[0];
          if (w) { const dx = w.x - v.x, dz = w.z - v.z, d = Math.hypot(dx, dz);
            if (v.cw !== w) { v.cw = w; v.y0 = v.yo || 0; v.l0 = Math.max(0.5, d); v.pt = Math.atan2((w.y || 0) - v.y0, v.l0); }       // altitude : interpolée linéairement le long du segment
            v.yo = lerp(v.y0, w.y || 0, clamp(1 - d / v.l0, 0, 1)); v.hd += clamp(wrap(Math.atan2(dx, dz) - v.hd), -2.4 * dt, 2.4 * dt); const sp = clamp(d * 1.2, 2, 7); v.x += Math.sin(v.hd) * sp * dt; v.z += Math.cos(v.hd) * sp * dt; if (d < 1) { v.yo = w.y || 0; v.wp.shift(); } }
          else if (v.st === "park") { v.st = "parked"; v.t = 0; v.pt = 0; v.yo = FY; v.hd = st.e.yaw + slot.yaw; for (let k = 0; k < v.n; k++) { this.incoming--; const sp = F ? this.local(st, rnd(-8, 8), 0) : this.local(st, slot.x + rnd(-1.4, 1.4), slot.z + (slot.z > 0 ? -3.2 : 3.2)); sk.arrive(sp.x, sp.z); } v.incoming = 0; v.n = 3; this.onIncome?.("Parking", 6); }
          else { v.st = "out"; v.v = 6; v.s = r.s - 14; v.yo = 0; v.pt = 0; }
          this.place(v, v.x, v.z, v.hd, dt);
        } else if (v.st === "parked") { v.t += dt; if (!v.go && st.q.length && v.t > 3) { v.go = true; for (let k = 0; k < 3; k++) this.pop(st, v); }
          if ((v.go && !(v.pend > 0)) || min >= v.leaveAt || min < open - 40) { v.st = "away"; const a = Object.assign(this.local(st, slot.x, slot.z > 0 ? 1.5 : -1.5), { y: FY }); v.wp = [a, ...this.climb(st, F).reverse(), this.road.at(r.s - 14, v.lane)]; v.cw = null; st.cars[v.slot] = null; } }
        else {                                                       // out : repart sur la route
          v.v += (20 - v.v) * Math.min(1, dt); v.s += v.v * dt; const p = this.road.at(v.s, v.lane); this.place(v, p.x, p.z, Math.atan2(p.tx, p.tz), dt);
          if (v.s > this.road.len + 30) { this.group.remove(v.m); this.veh.splice(i, 1); }
        }
      }
    }
    if (!sk.list.length && !live) { /* nuit : tout le monde est parti */ }
  }
}
