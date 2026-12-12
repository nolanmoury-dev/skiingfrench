import * as THREE from "three";
import { bodyGeo } from "./skiers.js";

/* Flotte : entrepôt (camions de chantier), garage (dameuses), poste de secours (motoneige + 2 secouristes).
   Tout est modélisé ici en formes simples ; l'avant d'un véhicule est +z, un bâtiment s'ouvre vers +z. */
const PI = Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const MATS = {};
const mat = (c, r = 0.75, m = 0) => (MATS[c + "_" + r + "_" + m] ||= new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
const glow = (c, i = 1) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, roughness: 0.4 });
const glass = () => (MATS.glass ||= new THREE.MeshStandardMaterial({ color: 0x9ecbff, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.55 }));
function box(p, w, h, d, c, x, y, z, m) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m || mat(c)); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; p.add(o); return o;
}
function cyl(p, r, len, c, x, y, z, axis = "x", m) {
  const g = new THREE.CylinderGeometry(r, r, len, 16); if (axis === "x") g.rotateZ(PI / 2); else if (axis === "z") g.rotateX(PI / 2);
  const o = new THREE.Mesh(g, m || mat(c, 0.8)); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o;
}
function label(text, w, h, bg = "#0f2a5c", fg = "#fff") {
  const c = document.createElement("canvas"); c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext("2d"); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.fillStyle = fg;
  g.font = `700 ${Math.round(c.height * 0.62)}px Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}
function cross(size, bg = "#fff") {                                    // croix rouge des secours
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, 128, 128); g.fillStyle = "#d8323b"; g.fillRect(48, 16, 32, 96); g.fillRect(16, 48, 96, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: t }));
}
function dotTex() {
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.5, "rgba(255,255,255,.6)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ---------- Bâtiments (origine = centre au sol, ouverture vers +z) ---------- */
export const BUILDINGS = {
  entrepot: { label: "Entrepôt à camions", w: 15, d: 10, h: 5.2, slots: [[-3.8, 0.5], [3.8, 0.5]], sign: "ENTREPÔT", wall: 0xd7dde6, roof: 0x0f2a5c, trim: 0xe8821a },
  garage: { label: "Garage de dameuses", w: 17, d: 11, h: 5.8, slots: [[-4.3, 0.2], [4.3, 0.2]], sign: "DAMEUSES", wall: 0xe9eef5, roof: 0xd8323b, trim: 0x23272e },
  poste: { label: "Poste de secours", w: 13, d: 8, h: 3.8, slots: [[3.4, 0.4]], sign: "SECOURS", wall: 0xf4f7fb, roof: 0xb02a30, trim: 0xd8323b },
};
export const isBuilding = (t) => t in BUILDINGS;
function shell(g, B) {
  const { w, d, h } = B, t = 0.4;
  box(g, w + 0.8, 0.3, d + 1.4, 0x8d95a3, 0, -0.15, 0.4);                                   // dalle
  box(g, w, h, t, B.wall, 0, h / 2, -d / 2); box(g, t, h, d, B.wall, -w / 2, h / 2, 0); box(g, t, h, d, B.wall, w / 2, h / 2, 0);
  const roof = box(g, w + 1.4, 0.45, d + 2.2, B.roof, 0, h + 0.25, 0.6); roof.rotation.x = 0.05;
  box(g, w, 1.0, 0.5, B.trim, 0, h - 0.5, d / 2);                                              // linteau
  const s = label(B.sign, 6.5, 0.8, "#0f2a5c"); s.position.set(0, h - 0.5, d / 2 + 0.27); g.add(s);
}
function interiorLights(g, B) { const l = new THREE.PointLight(0xfff0d0, 0, 14, 1.5); l.position.set(0, B.h - 0.8, 0); g.add(l); return l; }
export function makeBuilding(type) {
  const B = BUILDINGS[type], g = new THREE.Group(), { w, d, h } = B;
  if (type === "poste") {
    box(g, w + 0.8, 0.3, d + 1.4, 0x8d95a3, 0, -0.15, 0.4);
    box(g, w, h, 0.4, B.wall, 0, h / 2, -d / 2); box(g, 0.4, h, d, B.wall, -w / 2, h / 2, 0); box(g, 0.4, h, d, B.wall, w / 2, h / 2, 0);
    box(g, 0.4, h, d, B.wall, 0.2, h / 2, 0);                                                  // cloison : local à gauche, garage à motoneige à droite
    box(g, w / 2 - 0.2, h, 0.4, B.wall, -w / 4 - 0.1, h / 2, d / 2);                           // façade fermée côté local
    const door = box(g, 1.3, 2.4, 0.12, 0x8a5a2b, -1.0, 1.2, d / 2 + 0.22); door.castShadow = false;
    for (const x of [-4.2, -2.6]) { const win = box(g, 1.1, 1.0, 0.1, 0, 0, 0, 0, glass()); win.position.set(x, 1.9, d / 2 + 0.22); }
    const roof = box(g, w + 1.4, 0.45, d + 2.2, B.roof, 0, h + 0.25, 0.6); roof.rotation.x = 0.05;
    box(g, w / 2, 0.9, 0.5, B.trim, w / 4, h - 0.45, d / 2);                                   // linteau de la baie
    const c = cross(2.2); c.position.set(-3.2, 3.0, d / 2 + 0.28); g.add(c);
    const s = label("SECOURS", 3.8, 0.7, "#d8323b"); s.position.set(3.4, h - 0.45, d / 2 + 0.28); g.add(s);
    box(g, 2.6, 0.12, 1.4, 0xe8821a, -3.4, 0.7, d / 2 + 1.4);                                  // banc devant le poste
  } else shell(g, B);
  if (type === "entrepot") {                                                                    // piles de palettes, cônes et rayonnages
    box(g, 0.3, B.h - 0.5, 0.3, 0x5b6270, 0, (B.h - 0.5) / 2, d / 2 - 0.1);                    // pilier central entre les deux baies
    for (let i = 0; i < 3; i++) box(g, 1.2, 0.5, 1.2, 0xc99a5b, -6.2, 0.3 + i * 0.5, -3.6 + i * 0.2);
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 10), mat(0xe8821a)); c.position.set(6.2, 0.35, -3.6 + i * 0.7); g.add(c); }
  }
  if (type === "garage") { cyl(g, 0.5, 1.0, 0x2b2f38, 0, 0.5, -4.4, "y"); for (let i = 0; i < 3; i++) box(g, 0.9, 0.9, 0.9, 0xe8821a, -7.6, 0.45, -3.8 + i * 1.3); }
  g.userData.light = interiorLights(g, B);
  return g;
}

/* ---------- Modèles de véhicules ---------- */
function wheel(p, r, wdt, x, y, z) {
  const grp = new THREE.Group(); grp.position.set(x, y, z);
  const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wdt, 16).rotateZ(PI / 2), mat(0x15171c, 0.95)); t.castShadow = true; grp.add(t);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, wdt + 0.04, 10).rotateZ(PI / 2), mat(0xaab2bd, 0.4, 0.6)); grp.add(hub);
  const nut = new THREE.Mesh(new THREE.BoxGeometry(wdt + 0.06, r * 0.18, r * 0.9), mat(0x15171c)); grp.add(nut);   // repère pour voir tourner la roue
  p.add(grp); return grp;
}
function makeTruck() {
  const g = new THREE.Group(), parts = { wheels: [], beacons: [], lights: [] };
  box(g, 2.4, 0.5, 7.2, 0x2b2f38, 0, 0.95, 0);
  const cab = box(g, 2.3, 1.7, 2.2, 0xf08a00, 0, 2.0, 2.5); box(g, 2.3, 0.9, 1.2, 0xf08a00, 0, 1.55, 3.7);
  box(g, 2.0, 0.8, 0.06, 0, 0, 0, 0, glass()).position.set(0, 2.4, 3.62);
  for (const sx of [-1, 1]) box(g, 0.06, 0.8, 1.2, 0, 0, 0, 0, glass()).position.set(sx * 1.16, 2.4, 2.6);
  box(g, 2.0, 0.25, 0.2, 0x15171c, 0, 1.1, 4.35);                                              // pare-chocs
  for (const sx of [-1, 1]) { const l = box(g, 0.45, 0.3, 0.1, 0, 0, 0, 0, glow(0xfff2c0, 0.2)); l.position.set(sx * 0.8, 1.7, 4.32); parts.lights.push(l); }
  const bed = new THREE.Group(); bed.position.set(0, 1.25, -3.4); g.add(bed);                  // benne basculante (charnière à l'arrière)
  box(bed, 2.4, 0.18, 4.7, 0x6b7380, 0, 0, 2.35); box(bed, 0.14, 1.0, 4.7, 0x6b7380, -1.2, 0.5, 2.35); box(bed, 0.14, 1.0, 4.7, 0x6b7380, 1.2, 0.5, 2.35); box(bed, 2.4, 1.3, 0.14, 0x6b7380, 0, 0.65, 4.7);
  for (let i = 0; i < 6; i++) { const r = box(bed, 0.5 + (i % 3) * 0.2, 0.4, 0.5, 0x8d6a45, (i % 3 - 1) * 0.6, 0.35, 1 + i * 0.5); r.rotation.y = i; }   // chargement
  const bc = cyl(g, 0.16, 0.3, 0, 0, 3.0, 1.0, "y", glow(0xffa000, 0.2)); bc.position.set(0, 3.0, 2.4); parts.beacons.push(bc);
  for (const z of [3.3, -2.0, -3.3]) for (const sx of [-1, 1]) parts.wheels.push(wheel(g, 0.62, 0.5, sx * 1.2, 0.62, z));
  parts.bed = bed; g.userData = parts; return g;
}
function makeGroomer() {
  const g = new THREE.Group(), parts = { wheels: [], beacons: [], lights: [] };
  for (const sx of [-1, 1]) {                                                                   // chenilles
    box(g, 1.2, 0.95, 4.8, 0x1b1f27, sx * 1.55, 0.6, 0);
    for (const z of [-2.4, 2.4]) { const c = cyl(g, 0.55, 1.2, 0x1b1f27, sx * 1.55, 0.62, z, "x"); }
    for (let i = 0; i < 4; i++) { const r = cyl(g, 0.34, 1.3, 0x7c8594, sx * 1.55, 0.45, -1.7 + i * 1.15, "x"); parts.wheels.push(r); }
  }
  box(g, 3.5, 1.3, 4.4, 0xd8323b, 0, 1.55, 0.1);
  box(g, 2.7, 1.5, 2.2, 0xd8323b, 0, 2.95, 0.7);
  box(g, 2.5, 1.0, 0.06, 0, 0, 0, 0, glass()).position.set(0, 3.0, 1.82);
  for (const sx of [-1, 1]) box(g, 0.06, 1.0, 1.6, 0, 0, 0, 0, glass()).position.set(sx * 1.36, 3.0, 0.8);
  box(g, 2.4, 0.1, 2.4, 0x1b1f27, 0, 3.74, 0.7);
  const bc = cyl(g, 0.16, 0.3, 0, 0, 3.95, 0.4, "y", glow(0xffa000, 0.2)); bc.position.set(0, 3.95, 0.4); parts.beacons.push(bc);
  for (const sx of [-1, 1]) { const l = box(g, 0.6, 0.3, 0.1, 0, 0, 0, 0, glow(0xfff2c0, 0.2)); l.position.set(sx * 0.9, 2.3, 2.3); parts.lights.push(l); }
  const blade = new THREE.Group(); blade.position.set(0, 0.85, 3.5); g.add(blade);              // lame avant
  const bl = box(blade, 5.4, 1.0, 0.22, 0x2b2f38, 0, 0.25, 0.4); bl.rotation.x = 0.12;
  for (const sx of [-1, 1]) { const a = box(blade, 0.18, 0.18, 1.6, 0x7c8594, sx * 1.2, 0.35, -0.5); a.rotation.x = 0.08; box(blade, 0.1, 0.8, 0.5, 0xe8821a, sx * 2.7, 0.3, 0.45); }
  const til = new THREE.Group(); til.position.set(0, 0.7, -3.3); g.add(til);                    // fraise arrière + peigne
  box(til, 4.4, 0.75, 1.1, 0x3a3f4a, 0, 0.1, 0); const comb = box(til, 4.4, 0.08, 1.5, 0x5b6270, 0, -0.2, -1.1); comb.rotation.x = -0.12;
  box(til, 4.4, 0.18, 0.3, 0xe8821a, 0, 0.5, 0.4);
  parts.blade = blade; parts.til = til; g.userData = parts; return g;
}
function makeSnowmobile() {
  const g = new THREE.Group(), parts = { beacons: [], lights: [] };
  box(g, 0.75, 0.35, 1.5, 0x1b1f27, 0, 0.25, -0.75);                                           // chenille
  box(g, 0.95, 0.5, 2.0, 0xd8323b, 0, 0.62, 0.1); const hood = box(g, 0.85, 0.35, 1.1, 0xd8323b, 0, 0.62, 1.1); hood.rotation.x = -0.25;
  for (const sx of [-1, 1]) { const sk = box(g, 0.14, 0.07, 1.4, 0x23272e, sx * 0.4, 0.13, 1.25); sk.rotation.x = 0.12; box(g, 0.08, 0.4, 0.08, 0x7c8594, sx * 0.4, 0.33, 0.9); }
  const ws = box(g, 0.7, 0.45, 0.05, 0, 0, 0, 0, glass()); ws.position.set(0, 1.05, 0.7); ws.rotation.x = -0.45;
  box(g, 0.5, 0.14, 1.5, 0x14181f, 0, 0.93, -0.5); box(g, 0.7, 0.07, 0.07, 0x23272e, 0, 1.1, 0.5);   // selle, guidon
  const hl = box(g, 0.5, 0.18, 0.08, 0, 0, 0, 0, glow(0xfff2c0, 0.2)); hl.position.set(0, 0.7, 1.68); parts.lights.push(hl);
  const bc = cyl(g, 0.1, 0.2, 0, 0, 1.2, 0.5, "y", glow(0x2f9bff, 0.2)); bc.position.set(0, 1.25, -1.3); parts.beacons.push(bc);
  box(g, 0.6, 0.06, 0.5, 0xf4f7fb, 0, 0.95, -1.35);
  g.userData = parts; return g;
}
function makeSled() {
  const g = new THREE.Group();
  box(g, 0.95, 0.22, 2.3, 0xe8821a, 0, 0.35, 0); box(g, 0.08, 0.1, 2.5, 0x23272e, -0.42, 0.12, 0); box(g, 0.08, 0.1, 2.5, 0x23272e, 0.42, 0.12, 0);
  box(g, 0.95, 0.3, 0.08, 0xe8821a, 0, 0.55, -1.15); box(g, 0.08, 0.25, 2.3, 0xe8821a, -0.47, 0.5, 0); box(g, 0.08, 0.25, 2.3, 0xe8821a, 0.47, 0.5, 0);
  const pat = new THREE.Group(); pat.visible = false; g.add(pat);                               // blessé sur le traîneau
  box(pat, 0.7, 0.22, 1.7, 0xd8323b, 0, 0.58, 0.05);                                           // couverture
  const head = box(pat, 0.26, 0.24, 0.26, 0xe3b894, 0, 0.62, 1.05); box(pat, 0.3, 0.14, 0.3, 0xf4f7fb, 0, 0.78, 1.05);
  g.userData = { pat }; return g;
}
const staffGeo = {};
function makeStaff(seated) {
  const k = seated ? "s" : "n";
  staffGeo[k] ||= bodyGeo(0xd8323b, seated, 0xf4f7fb, true);
  const m = new THREE.Mesh(staffGeo[k], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })); m.castShadow = true;
  const c = cross(0.34, "#fff"); c.position.set(0, seated ? 0.92 : 1.15, 0.16); m.add(c); const c2 = c.clone(); c2.position.z = -0.16; c2.rotation.y = PI; m.add(c2);
  return m;
}

/* ---------- La flotte ---------- */
export class Fleet {
  constructor(scene, h, getPistes, getSkiers) {
    Object.assign(this, { scene, h, getPistes, getSkiers, buildings: [], jobs: [], groomQ: [], alerts: [], sites: [], t: 0, night: 0, summer: false, patrolT: 40 });
    this.group = new THREE.Group(); scene.add(this.group);
    const N = 260, pos = new Float32Array(N * 3).fill(-999), g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.puffMat = new THREE.PointsMaterial({ map: dotTex(), color: 0xeef3fa, size: 1.7, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true });
    this.puffs = { pts: new THREE.Points(g, this.puffMat), age: new Float32Array(N).fill(9), vel: new Float32Array(N * 3), n: N, i: 0 }; this.puffs.pts.frustumCulled = false; this.group.add(this.puffs.pts);
  }
  /* --- infrastructure --- */
  corners(x, z, yaw, B) {
    const c = Math.cos(yaw), s = Math.sin(yaw), out = [];
    for (const [lx, lz] of [[-B.w / 2, -B.d / 2], [B.w / 2, -B.d / 2], [-B.w / 2, B.d / 2 + 2], [B.w / 2, B.d / 2 + 2], [0, 0]]) out.push(this.h(x + lx * c + lz * s, z - lx * s + lz * c));
    return out;
  }
  ghost(type) { const g = makeBuilding(type); g.userData.light.intensity = 0; return g; }
  /* e = { type, x, z, yaw, o } ; place le bâtiment sur une plate-forme au niveau le plus haut du terrain voisin */
  addBuilding(e) {
    const B = BUILDINGS[e.type], hs = this.corners(e.x, e.z, e.yaw, B), top = Math.max(...hs), low = Math.min(...hs);
    const fl = top + 0.2; e.o.position.set(e.x, fl, e.z); e.o.rotation.y = e.yaw;
    const depth = fl - low + 1.5, skirt = new THREE.Mesh(new THREE.BoxGeometry(B.w + 1.2, depth, B.d + 3), mat(0x5b6270, 0.95));
    skirt.position.set(0, -0.3 - depth / 2, 1.0); skirt.receiveShadow = true; e.o.add(skirt);
    const b = { e, B, type: e.type, x: e.x, z: e.z, yaw: e.yaw, floor: fl, veh: [], staff: [] };
    this.buildings.push(b); e.b = b;
    if (e.type === "entrepot") B.slots.forEach((s, i) => this.spawnVeh(b, makeTruck(), "truck", i));
    if (e.type === "garage") B.slots.forEach((s, i) => this.spawnVeh(b, makeGroomer(), "groomer", i));
    if (e.type === "poste") {
      const v = this.spawnVeh(b, makeSnowmobile(), "mobile", 0);
      v.sled = makeSled(); this.group.add(v.sled); v.sled.position.copy(v.m.position); v.sledHd = v.hd; v.sledX = v.x; v.sledZ = v.z;
      for (let i = 0; i < 2; i++) { const st = { m: makeStaff(false), seated: false, home: [-5.5 + i * 1.3, B.d / 2 + 2.0], x: 0, z: 0, y: 0, hd: 0, ph: i * 2, mode: "idle" }; this.group.add(st.m); b.staff.push(st); v.staff = b.staff; this.place(b, st, st.home[0], st.home[1]); }
    }
  }
  removeBuilding(e) {
    const b = e.b; if (!b) return;
    for (const v of b.veh) { this.group.remove(v.m); if (v.sled) this.group.remove(v.sled); this.releaseSkier(v); if (v.job?.site) this.endSite(v.job.site); }
    for (const st of b.staff) this.group.remove(st.m);
    this.buildings = this.buildings.filter((x) => x !== b); this.jobs = this.jobs.filter((j) => j.b !== b); e.b = null;
  }
  clear() { [...this.buildings].forEach((b) => this.removeBuilding(b.e)); this.jobs = []; this.groomQ = []; this.alerts = []; this.sites.forEach((s) => this.group.remove(s.g)); this.sites = []; }
  local(b, lx, lz) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; }
  place(b, o, lx, lz) { const [x, z] = this.local(b, lx, lz); o.x = x; o.z = z; o.y = b.floor; o.hd = b.yaw; this.sync(o, b); }
  spawnVeh(b, m, kind, slot) {
    const v = { b, m, kind, slot, state: "park", x: 0, z: 0, y: 0, hd: b.yaw, v: 0, t: 0, ph: Math.random() * 6, wheelsRot: 0 };
    this.group.add(m); b.veh.push(v); const [sx, sz] = b.B.slots[slot]; this.place(b, v, sx, sz); this.apply(v); return v;
  }
  /* --- hauteur / orientation sur le terrain --- */
  groundY(v, x, z) {
    const b = v.b, c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c, t = this.h(x, z);
    if (Math.abs(lx) < b.B.w / 2 + 1 && lz < b.B.d / 2 + 0.5) return b.floor;
    if (Math.abs(lx) < b.B.w / 2 + 4 && lz < b.B.d / 2 + 7) return lerp(b.floor, t, sm(b.B.d / 2, b.B.d / 2 + 7, lz));
    return t;
  }
  sync(v, b) { v.y = this.groundY({ b: b || v.b }, v.x, v.z); }
  apply(v, dt = 0.016) {
    const L = v.kind === "groomer" ? 2.6 : v.kind === "truck" ? 3 : 1.2, W = v.kind === "groomer" ? 1.8 : 1.1, s = Math.sin(v.hd), c = Math.cos(v.hd);
    const g = (ox, oz) => this.groundY(v, v.x + ox * c + oz * s, v.z - ox * s + oz * c);
    const hf = g(0, L), hb = g(0, -L), hr = g(W, 0), hl = g(-W, 0), cy = (hf + hb) / 2;
    v.y += (clamp((hf + hb + hr + hl) / 4, cy - 3, cy + 3) - v.y) * Math.min(1, dt * 9);
    v.pitch = (v.pitch || 0) + (-Math.atan2(hf - hb, 2 * L) - (v.pitch || 0)) * Math.min(1, dt * 7);
    v.roll = (v.roll || 0) + (Math.atan2(hr - hl, 2 * W) - (v.roll || 0)) * Math.min(1, dt * 7);
    v.m.position.set(v.x, v.y, v.z); v.m.rotation.set(v.pitch, v.hd, v.roll, "YXZ");
  }
  /* --- conduite --- */
  drive(v, dt, tx, tz, vmax, arrive = 2.5, turn = 1.1) {
    const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz);
    if (d < arrive) { v.v *= 0.8; return true; }
    const err = wrap(Math.atan2(dx, dz) - v.hd); v.hd += clamp(err, -turn * dt, turn * dt);
    const slope = Math.abs(this.h(v.x + Math.sin(v.hd) * 3, v.z + Math.cos(v.hd) * 3) - this.h(v.x, v.z)) / 3;
    const tgt = vmax * clamp(1 - Math.abs(err) / 1.4, 0.15, 1) * clamp(1.3 - slope * 1.6, 0.35, 1) * clamp(d / 8, 0.3, 1);
    v.v += (tgt - v.v) * Math.min(1, dt * 1.5); this.move(v, dt, v.v); return false;
  }
  move(v, dt, sp) { v.x += Math.sin(v.hd) * sp * dt; v.z += Math.cos(v.hd) * sp * dt; v.wheelsRot += sp * dt; }
  reverseTo(v, dt, tx, tz, sp) {                                                                 // marche arrière, cap inchangé
    const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz); if (d < 0.35) { v.v = 0; return true; }
    const st = Math.min(d, sp * dt), dir = Math.sin(v.hd) * dx + Math.cos(v.hd) * dz < 0 ? 1 : -1;
    v.x += (dx / d) * st; v.z += (dz / d) * st; v.wheelsRot -= st * dir; v.v = sp; return false;
  }
  front(b, i = 0) { return this.local(b, b.B.slots[i][0], b.B.d / 2 + 9); }
  puff(x, y, z, vx = 0, vy = 1.5, vz = 0, n = 1) {
    const P = this.puffs, a = P.pts.geometry.attributes.position.array;
    for (let k = 0; k < n; k++) { const i = P.i++ % P.n; a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z; P.age[i] = 0; P.vel[i * 3] = vx + (Math.random() - 0.5) * 2; P.vel[i * 3 + 1] = vy * (0.5 + Math.random()); P.vel[i * 3 + 2] = vz + (Math.random() - 0.5) * 2; }
  }
  /* --- ordres --- */
  job(x, z) { if (!this.buildings.some((b) => b.type === "entrepot")) return false; this.jobs.push({ x, z, id: Math.random() }); return true; }
  groom(p) {
    if (this.summer) return "Pas de neige en été : les dameuses restent au garage.";
    if (!this.buildings.some((b) => b.type === "garage")) return "Construis d'abord un garage de dameuses (application Équipements).";
    if (this.groomQ.includes(p) || this.buildings.some((b) => b.veh.some((v) => v.piste === p && v.state !== "park"))) return "Cette piste est déjà en cours de damage.";
    this.groomQ.push(p); return null;
  }
  groomAll() { let n = 0; for (const p of this.getPistes()) if (!this.groom(p)) n++; return n; }
  alert(s, p) { this.alerts.push(s); }
  stats() {
    const c = { trucks: 0, trucksBusy: 0, groomers: 0, groomersBusy: 0, posts: 0, rescuersBusy: 0 };
    for (const b of this.buildings) { if (b.type === "poste") c.posts++; for (const v of b.veh) { if (v.kind === "truck") { c.trucks++; if (v.state !== "park") c.trucksBusy++; } if (v.kind === "groomer") { c.groomers++; if (v.state !== "park") c.groomersBusy++; } if (v.kind === "mobile" && v.state !== "park") c.rescuersBusy++; } }
    return { ...c, queue: this.groomQ.length, jobs: this.jobs.length };
  }
  setNight(n) { this.night = n; }
  releaseSkier(v) { if (v.victim) { const s = v.victim; if (s.st === "carried" || s.st === "down") { s.st = "leave"; s.helped = true; s.m.visible = true; } v.victim = null; } }

  /* --- chantiers --- */
  site(x, z) {
    const g = new THREE.Group(); g.position.set(x, this.h(x, z), z); this.group.add(g);
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.4, c = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.75, 10), mat(0xe8821a)); c.position.set(Math.cos(a) * 4.5, this.h(x + Math.cos(a) * 4.5, z + Math.sin(a) * 4.5) - this.h(x, z) + 0.37, Math.sin(a) * 4.5); c.castShadow = true; g.add(c); box(c, 0.36, 0.1, 0.36, 0xf4f7fb, 0, 0.05, 0); }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), glow(0xffa000, 0.4)); lamp.position.set(0, 1.9, 0); g.add(lamp); cyl(g, 0.05, 1.7, 0x23272e, 0, 0.85, 0, "y");
    const sg = label("CHANTIER", 2.2, 0.5, "#e8821a", "#000"); sg.position.set(0, 2.5, 0); g.add(sg);
    const s = { g, lamp, x, z, t: 0 }; this.sites.push(s); return s;
  }
  endSite(s) { this.group.remove(s.g); this.sites = this.sites.filter((q) => q !== s); }

  /* ---------- boucle ---------- */
  update(dt) {
    this.t += dt; const night = this.night;
    // distribution des ordres
    for (const b of this.buildings) for (const v of b.veh) {
      if (v.state !== "park") continue;
      if (v.kind === "truck" && this.jobs.length) { const j = this.jobs.shift(); v.job = j; v.state = "out"; v.site = null; }
      else if (v.kind === "truck" && this.patrolT <= 0) { this.patrolT = 55 + Math.random() * 60; const a = Math.random() * 6.28, r = 40 + Math.random() * 60; v.job = { x: b.x + Math.sin(a) * r, z: b.z + Math.cos(a) * r, patrol: true }; v.state = "out"; }
      else if (v.kind === "groomer" && this.groomQ.length && !this.summer) { v.piste = this.groomQ.shift(); v.state = "out"; v.d = 0; v.piste.gprog = 0; v.piste.groom = 1; }
      else if (v.kind === "mobile") {
        this.alerts = this.alerts.filter((s) => this.getSkiers().list.includes(s) && s.st === "down");
        const a = this.alerts.find((s) => !s.taken);
        if (a) { a.taken = true; v.victim = a; v.state = "mount"; v.t = 0; }
      }
    }
    if (!this.buildings.some((b) => b.type === "entrepot" && b.veh.some((v) => v.state === "park")) || this.jobs.length) {} else this.patrolT -= dt;
    for (const b of this.buildings) for (const v of b.veh) this.step(b, v, dt, night);
    for (const b of this.buildings) { const l = b.e.o.userData.light; if (l) l.intensity = 0.0 + 22 * night; for (const st of b.staff) this.staffStep(b, st, dt); }
    for (const s of this.sites) { s.t += dt; s.lamp.material.emissiveIntensity = 0.3 + 0.9 * (Math.sin(s.t * 7) > 0 ? 1 : 0); }
    // particules
    const P = this.puffs, a = P.pts.geometry.attributes.position.array;
    for (let i = 0; i < P.n; i++) { if (P.age[i] > 1.8) { a[i * 3 + 1] = -999; continue; } P.age[i] += dt; a[i * 3] += P.vel[i * 3] * dt; a[i * 3 + 1] += P.vel[i * 3 + 1] * dt; a[i * 3 + 2] += P.vel[i * 3 + 2] * dt; P.vel[i * 3 + 1] *= 0.97; }
    P.pts.geometry.attributes.position.needsUpdate = true;
    // usure du damage + affichage
    for (const p of this.getPistes()) {
      const active = this.buildings.some((b) => b.veh.some((v) => v.piste === p && v.state !== "park"));
      if (!active && p.gprog >= 1) p.groom = Math.max(0, p.groom - dt / 420);
      p.setGroom(p.groom || 0, p.gprog || 0, !this.summer);
    }
  }
  lights(v, on) { for (const l of v.m.userData.lights || []) l.material.emissiveIntensity = on ? 2.2 : 0.2; }
  beacon(v, on) { for (const b of v.m.userData.beacons || []) b.material.emissiveIntensity = on ? (Math.sin(this.t * 11 + v.ph) > 0 ? 2.8 : 0.15) : 0.15; }
  spin(v) { const r = v.m.userData.wheels; if (r) for (const w of r) w.rotation.x = v.wheelsRot / (v.kind === "truck" ? 0.62 : 0.34); }

  step(b, v, dt, night) {
    const U = v.m.userData, sl = b.B.slots[v.slot], [sx, sz] = this.local(b, sl[0], sl[1]), fr = this.front(b, v.slot);
    const lights = night > 0.25 || v.state !== "park";
    if (v.kind === "truck") {
      this.lights(v, night > 0.25 && v.state !== "park"); this.beacon(v, v.state !== "park");
      switch (v.state) {
        case "out": { const [ox, oz] = this.local(b, sl[0], b.B.d / 2 + 3); if (this.drive(v, dt, ox, oz, 3.2, 1.2, 1.4)) { v.state = "go"; } break; }
        case "go": { const j = v.job; if (!v.site && !j.patrol && !j.site) { /* le chantier s'installe à l'arrivée */ }
          if (this.drive(v, dt, j.x, j.z, 9, j.patrol ? 6 : 8, 1.2)) { if (j.patrol) { v.state = "back"; } else { v.state = "work"; v.t = 0; j.site = this.site(j.x, j.z); } } break; }
        case "work": { v.t += dt; v.v = 0; const T = v.t, tilt = sm(0.5, 2.2, T) * (1 - sm(5.5, 7, T)) * 0.75;
          U.bed.rotation.x = -tilt;
          if (T > 2.4 && T < 5.5) this.puff(v.x - Math.sin(v.hd) * 3.5, v.y + 1.8, v.z - Math.cos(v.hd) * 3.5, 0, 0.8, 0, 1);
          if (T > 7.2) { v.state = "back"; if (v.job.site) { this.endSite(v.job.site); v.job.site = null; } } break; }
        case "back": { const [ox, oz] = fr; if (this.drive(v, dt, ox, oz, 9, 3, 1.2)) { v.state = "align"; } break; }
        case "align": { const [ox, oz] = this.local(b, sl[0], b.B.d / 2 + 5); const err = wrap(b.yaw - v.hd); v.hd += clamp(err, -1 * dt, 1 * dt); if (Math.abs(err) < 0.05) { v.state = "rev"; } break; }
        case "rev": { if (this.reverseTo(v, dt, sx, sz, 2.6)) { v.state = "park"; v.hd = b.yaw; v.v = 0; U.bed.rotation.x = 0; } break; }
        case "park": break;
      }
      if (v.state === "out") { const t = clamp(sm(0, 1, (v.x - sx) ** 2 + (v.z - sz) ** 2), 0, 1); }
      if (v.state !== "work" && U.bed.rotation.x !== 0) U.bed.rotation.x *= 0.9;
      if (v.state === "out" || v.state === "go" || v.state === "back") this.puff(v.x - Math.sin(v.hd) * 3.6, v.y + 0.3, v.z - Math.cos(v.hd) * 3.6, 0, 0.5, 0, v.v > 4 && Math.random() < 0.4 ? 1 : 0);
    } else if (v.kind === "groomer") {
      this.lights(v, night > 0.25 || v.state !== "park"); this.beacon(v, v.state !== "park");
      switch (v.state) {
        case "out": { const [ox, oz] = this.local(b, sl[0], b.B.d / 2 + 3); if (this.drive(v, dt, ox, oz, 2.8, 1.2, 1.0)) v.state = "go"; break; }
        case "go": { const p = v.piste, s0 = p.start, c = p.nx[0], z0 = p.nz[0]; if (this.drive(v, dt, s0.x, s0.z, 6.5, 3, 0.9)) { v.state = "groom"; v.d = 0; } break; }
        case "groom": {                                                                          // descend la piste en zigzag, laisse des rayures
          const p = v.piste, sp = 3.4; v.d += sp * dt; v.v = sp; v.wheelsRot += sp * dt;
          const off = Math.sin(v.d * 0.045) * 3.4, o = {}; p.at(v.d, off, o);
          const dx = o.x - v.x, dz = o.z - v.z; if (Math.hypot(dx, dz) > 0.01) v.hd += clamp(wrap(Math.atan2(dx, dz) - v.hd), -1.4 * dt, 1.4 * dt);
          v.x = o.x; v.z = o.z; p.gprog = clamp((v.d - 3) / p.len, 0, 1);
          U.blade.position.y = 0.85 - 0.1 + Math.sin(this.t * 3) * 0.02; U.til.rotation.z = Math.sin(this.t * 14) * 0.01;
          if (Math.random() < 0.6) this.puff(v.x - Math.sin(v.hd) * 3.8, v.y + 0.5, v.z - Math.cos(v.hd) * 3.8, 0, 1.2, 0, 1);
          if (v.d >= p.len - 2) { p.gprog = 1; p.groom = 1; v.state = "home"; v.piste = null; } break; }
        case "home": { const [ox, oz] = fr; if (this.drive(v, dt, ox, oz, 7, 3, 0.9)) v.state = "align"; break; }
        case "align": { const err = wrap(b.yaw - v.hd); v.hd += clamp(err, -0.8 * dt, 0.8 * dt); if (Math.abs(err) < 0.05) v.state = "rev"; break; }
        case "rev": if (this.reverseTo(v, dt, sx, sz, 2.2)) { v.state = "park"; v.hd = b.yaw; v.v = 0; } break;
      }
    } else if (v.kind === "mobile") {
      this.lights(v, night > 0.25 && v.state !== "park"); this.beacon(v, v.state !== "park");
      const stf = b.staff, vic = v.victim;
      if (vic && (!this.getSkiers().list.includes(vic))) { v.victim = null; if (v.state !== "park" && v.state !== "back" && v.state !== "align" && v.state !== "rev") v.state = "back"; }
      switch (v.state) {
        case "mount": {                                                                            // les secouristes courent à la motoneige et montent
          v.t += dt; let done = true;
          stf.forEach((st, i) => { const [tx, tz] = this.local(b, sl[0] + (i ? -0.0 : 0), sl[1] - (i ? 0.95 : 0.2)); st.mode = "walk"; const d = this.walkTo(st, dt, tx, tz, 4.2); if (d > 0.5) done = false; });
          if (done || v.t > 5) { stf.forEach((st, i) => { st.mode = "ride"; st.ride = i; }); v.state = "out"; v.t = 0; }
          break; }
        case "out": { const [ox, oz] = this.local(b, sl[0], b.B.d / 2 + 3); if (this.drive(v, dt, ox, oz, 4, 1.2, 1.8)) v.state = "go"; break; }
        case "go": { const s = vic; const ax = s.x - Math.sin(v.hd) * 0, az = s.z; if (this.drive(v, dt, s.x, s.z, 12, 3.2, 1.8)) { v.state = "treat"; v.t = 0; } break;
        }
        case "treat": {                                                                            // les secouristes descendent, soignent
          v.t += dt; v.v = 0; const s = vic;
          stf.forEach((st, i) => { st.mode = "walk"; const ang = v.hd + (i ? 0.9 : -0.9); this.walkTo(st, dt, s.x + Math.sin(ang) * 1.0, s.z + Math.cos(ang) * 1.0, 3.5, true, s); });
          if (v.t > 1.5) s.helped = true;
          if (v.t > 8) { v.state = "load"; v.t = 0; s.st = "carried"; s.m.visible = true; }
          break; }
        case "load": {                                                                             // on installe le blessé sur le traîneau
          v.t += dt; const s = vic, k = sm(0, 2.5, v.t);
          s.x = lerp(s.x, v.sledX, k); s.z = lerp(s.z, v.sledZ, k); s.y = this.h(s.x, s.z) + 0.15;
          stf.forEach((st) => { st.mode = "walk"; this.walkTo(st, dt, v.sledX + (st === stf[0] ? 0.9 : -0.9), v.sledZ, 3.5, true, s); });
          if (v.t > 3) { s.m.visible = false; v.sled.userData.pat.visible = true; v.state = "board"; v.t = 0; }
          break; }
        case "board": {
          v.t += dt; let done = true;
          stf.forEach((st, i) => { const [tx, tz] = [v.x + Math.sin(v.hd) * (-0.2 - i * 0.75), v.z + Math.cos(v.hd) * (-0.2 - i * 0.75)]; st.mode = "walk"; if (this.walkTo(st, dt, tx, tz, 4) > 0.5) done = false; });
          if (done || v.t > 4) { stf.forEach((st, i) => { st.mode = "ride"; st.ride = i; }); v.state = "back"; }
          break; }
        case "back": { const [ox, oz] = fr; if (this.drive(v, dt, ox, oz, 8, 3, 1.4)) v.state = "align"; break; }
        case "align": { const err = wrap(b.yaw - v.hd); v.hd += clamp(err, -0.9 * dt, 0.9 * dt); if (Math.abs(err) < 0.06) v.state = "rev"; break; }
        case "rev": { if (this.reverseTo(v, dt, sx, sz, 2.4)) { v.state = "unload"; v.t = 0; v.hd = b.yaw; v.v = 0; } break; }
        case "unload": {
          v.t += dt;
          if (v.t > 0.5 && v.victim) { const s = v.victim; v.sled.userData.pat.visible = false; this.getSkiers().stats.rescued++; this.getSkiers().removeSkier(s); this.alerts = this.alerts.filter((q) => q !== s); v.victim = null; }
          stf.forEach((st) => { st.mode = "walk"; });
          if (v.t > 1.2) { let done = true; stf.forEach((st) => { if (this.walkTo(st, dt, ...this.local(b, st.home[0], st.home[1]), 3.2) > 0.4) done = false; }); if (done || v.t > 7) { v.state = "park"; stf.forEach((st) => { st.mode = "idle"; }); } }
          break; }
        case "park": break;
      }
      if (v.state === "go" || v.state === "back" || v.state === "out") if (v.v > 3 && Math.random() < 0.7) this.puff(v.x - Math.sin(v.hd) * 1.8, v.y + 0.3, v.z - Math.cos(v.hd) * 1.8, -Math.sin(v.hd) * 2, 1.4, -Math.cos(v.hd) * 2, 1);
      // traîneau : suit derrière avec un peu de retard
      const sd = 3.3, tx = v.x - Math.sin(v.hd) * sd, tz = v.z - Math.cos(v.hd) * sd, dx = tx - v.sledX, dz = tz - v.sledZ;
      v.sledX = tx - dx * 0 + 0; v.sledZ = tz;
      const dh = Math.atan2(v.x - v.sledX, v.z - v.sledZ); v.sledHd = v.sledHd === undefined ? dh : v.sledHd + wrap(v.hd - v.sledHd) * Math.min(1, dt * 3);
      const sy = this.groundY(v, v.sledX, v.sledZ); v.sled.position.set(v.sledX, sy + 0.02, v.sledZ); v.sled.rotation.set(0, v.sledHd, 0);
      if (vic && (v.state === "board" || v.state === "back" || v.state === "align" || v.state === "rev" || v.state === "unload")) { vic.x = v.sledX; vic.z = v.sledZ; vic.y = sy + 0.5; vic.yaw = v.sledHd; }
    }
    this.apply(v, dt); this.spin(v);
    if (v.kind === "mobile") for (const st of b.staff) { if (st.mode === "ride") this.rideStaff(v, st); }
  }
  /* secouristes */
  walkTo(st, dt, tx, tz, sp, face, target) {
    const dx = tx - st.x, dz = tz - st.z, d = Math.hypot(dx, dz);
    if (st.seated) { st.seated = false; st.m.geometry = staffGeo.n; }
    if (d > 0.3) { const k = Math.min(d, sp * dt); st.x += dx / d * k; st.z += dz / d * k; st.hd += wrap(Math.atan2(dx, dz) - st.hd) * Math.min(1, dt * 8); st.moving = true; }
    else { st.moving = false; if (face && target) st.hd += wrap(Math.atan2(target.x - st.x, target.z - st.z) - st.hd) * Math.min(1, dt * 6); }
    st.y = this.h(st.x, st.z); return d;
  }
  rideStaff(v, st) {
    if (!st.seated) { st.seated = true; st.m.geometry = staffGeo.s || (staffGeo.s = bodyGeo(0xd8323b, true, 0xf4f7fb, true)); }
    const o = 0.35 - st.ride * 0.8, s = Math.sin(v.hd), c = Math.cos(v.hd);
    st.x = v.x + s * (-0.15 + -st.ride * 0.7); st.z = v.z + c * (-0.15 + -st.ride * 0.7); st.y = v.y + 0.42; st.hd = v.hd; st.rideY = true;
    st.m.position.set(st.x, st.y, st.z); st.m.rotation.set(v.pitch || 0, v.hd, v.roll || 0, "YXZ");
  }
  staffStep(b, st, dt) {
    if (st.mode === "ride") return;
    st.ph += dt; const bob = st.moving ? Math.abs(Math.sin(st.ph * 9)) * 0.08 : Math.sin(st.ph * 1.6) * 0.012;
    st.m.position.set(st.x, st.y + bob, st.z);
    const treat = st.mode === "walk" && !st.moving && st.bend;
    st.m.rotation.set(st.moving ? 0.08 : 0, st.hd + (st.moving ? 0 : Math.sin(st.ph * 0.8) * 0.15), st.moving ? Math.sin(st.ph * 9) * 0.05 : 0, "YXZ");
    if (st.mode === "walk" && !st.moving) st.m.rotation.x = 0.55 + Math.sin(st.ph * 3) * 0.08;       // penché sur le blessé
  }
}
