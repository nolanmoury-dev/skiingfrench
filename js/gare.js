/* Gares débrayables « haute définition » : remplace Lift.shell (télésièges débrayables, télécabines, 3S) */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Lift } from "./lifts.js";

const SOLID = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.5, side: THREE.DoubleSide });
const GLASS = new THREE.MeshStandardMaterial({ color: 0x35587a, metalness: 0.8, roughness: 0.08, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
const LIGHT = new THREE.MeshBasicMaterial({ color: 0xfff6dd });
const WHEEL = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.8 });
const HUB = new THREE.MeshStandardMaterial({ color: 0xc9d0d8, metalness: 0.7, roughness: 0.3 });
const BLUE = 0x1f4f96, DARK = 0x1b2028, STEEL = 0xaab3bd, SNOW = 0xf3f7fc;

function paint(g, col) {
  const o = g.index ? g.toNonIndexed() : g, c = new THREE.Color(col), n = o.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  o.deleteAttribute("uv"); o.setAttribute("color", new THREE.BufferAttribute(a, 3)); return o;
}
const box = (w, h, d, x, y, z, col) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);
const tube = (a, b, r, col) => {
  const v = new THREE.Vector3().subVectors(b, a), g = new THREE.CylinderGeometry(r, r, v.length(), 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()));
  return paint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), col);
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const tri = (list) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(list, 3)); g.computeVertexNormals(); return g; };
const quad = (out, a, b, c, d) => out.push(...a, ...b, ...c, ...a, ...c, ...d);

Lift.prototype.shell = function (n, P, Z, own) {
  const wood = this.T.kind === "cabin", W = P + 0.75, H = 2.6, y0 = 5.05, L = Z + 0.4, nose = 3.2, N = 24;
  const solid = [], glass = [], lights = [];
  /* profil du toit : arche arrondie, qui plonge vers l'arrière de la gare */
  const prof = (i, z, k = 1) => {
    const t = (i / N) * Math.PI, c = Math.cos(t), s = Math.max(0, Math.sin(t)), u = Math.max(0, (z - (L - nose)) / nose), f = Math.sqrt(Math.max(0.03, 1 - u * u));
    return [Math.sign(c) * Math.abs(c) ** 0.5 * W * (0.88 + 0.12 * f) * k, y0 + s ** 0.62 * H * f * k, z];
  };
  const zs = []; for (let z = -L; z < L - nose; z += 1.25) zs.push(z); for (let j = 0; j <= 10; j++) zs.push(L - nose + (nose * j) / 10);
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < N; i++) {
    const a = zs[j], b = zs[j + 1], q = [], roof = i > 7 && i < 16;
    quad(q, prof(i, a), prof(i + 1, a), prof(i + 1, b), prof(i, b));
    solid.push(paint(tri(q), roof ? SNOW : wood ? (i % 2 ? 0xb9834c : 0xc8945c) : i % 2 ? 0xbfc6ce : 0xd5dae0));
  }
  /* joints verticaux du bardage et jonc noir des pignons */
  for (const z of [...zs.filter((z, j) => j % 2 === 0 && z < L - 0.5), -L]) for (let i = 0; i < N; i++)
    solid.push(tube(V(...prof(i, z, 1.008)), V(...prof(i + 1, z, 1.008)), z === -L ? 0.17 : 0.022, DARK));
  /* pignon vitré avec meneaux, côté ligne */
  const zg = -L + 0.12, base = 6.05;
  for (let i = 0; i < N; i++) {
    const a = prof(i, zg, 0.96), b = prof(i + 1, zg, 0.96);
    if (Math.max(a[1], b[1]) <= base) continue;
    quad(glass, [a[0], base, zg], [b[0], base, zg], [b[0], Math.max(base, b[1]), zg], [a[0], Math.max(base, a[1]), zg]);
    if (i % 2 === 0 && a[1] > base) solid.push(box(0.07, a[1] - base, 0.08, a[0], (a[1] + base) / 2, zg, STEEL));
  }
  solid.push(box(1.9 * W, 0.2, 0.18, 0, base, zg, DARK), box(1.7 * W, 0.08, 0.1, 0, 6.8, zg, STEEL));
  /* charpente bleue visible sous le toit */
  for (const s of [-1, 1]) {
    solid.push(box(0.22, 0.32, 2 * L - 0.6, s * (P - 0.05), 5.55, 0, BLUE), box(0.16, 0.2, 2 * L, s * W, y0 - 0.02, 0, DARK));
    for (let z = -Z + 0.4; z < Z - 1; z += 1.5) solid.push(tube(V(s * (P - 0.05), 5.6, z), V(s * 0.75, 6.05, z + 0.75), 0.05, BLUE), tube(V(s * 0.75, 6.05, z + 0.75), V(s * (P - 0.05), 5.6, z + 1.5), 0.05, BLUE));
  }
  for (let z = -Z + 0.4; z <= Z - 0.4; z += 0.75) solid.push(box(2 * P, 0.14, 0.14, 0, 6.05, z, BLUE));
  /* plafond central blanc avec réglettes, colonne et échelle */
  const len = 2 * Z - 4.4, cz = -1.4;
  solid.push(box(1.7, 0.16, len, 0, 3.92, cz, 0xe9eef3), box(1.76, 0.05, len + 0.06, 0, 3.86, cz, DARK), tube(V(0, 0.4, -1), V(0, 5.6, -1), 0.24, STEEL));
  for (let z = cz - len / 2 + 0.7; z < cz + len / 2 - 0.4; z += 1.1) lights.push(box(1.1, 0.02, 0.12, 0, 3.825, z, 0xffffff));
  for (const x of [-0.18, 0.18]) solid.push(box(0.04, 3.4, 0.04, x, 2.15, -0.68, STEEL));
  for (let y = 0.65; y < 3.8; y += 0.3) solid.push(box(0.36, 0.035, 0.035, 0, y, -0.68, STEEL));
  /* quai : tapis à lames, garde-corps, bardage bois */
  const edge = Math.max(3.12, this.T.model === "ts6" ? 3.45 : 0);
  for (const s of [-1, 1]) {
    solid.push(box(0.95, 0.04, 2 * Z - 1.6, s * 0.75, 0.43, 0, DARK), box(0.09, 0.05, 2 * Z - 1.6, s * 1.3, 0.44, 0, 0xf2c014));
    for (let z = -Z + 1; z < Z - 1; z += 0.45) solid.push(box(0.9, 0.05, 0.04, s * 0.75, 0.445, z, 0x8a929d));
    for (let z = -Z + 0.3; z <= Z - 0.3; z += 1.1) solid.push(box(0.06, 0.62, 0.06, s * edge, 0.7, z, STEEL));
    for (const y of [0.7, 1.02]) solid.push(box(0.05, 0.05, 2 * Z - 0.6, s * edge, y, 0, STEEL));
    for (let z = -Z + 0.1; z <= Z - 0.1; z += 0.24) solid.push(box(0.1, 0.62, 0.13, s * (edge + 0.12), 0.08, z, 0x70492a));
    solid.push(box(0.5, 0.1, 2 * Z, s * (edge + 0.1), 0.42, 0, SNOW));
    /* rampe de galets inclinée à l'entrée de la gare */
    solid.push(tube(V(s * (P - 0.4), 4.75, -L), V(s * (P - 0.4), 5.3, -1), 0.09, DARK));
  }
  /* mât météo sur le toit et caméra sous le bord */
  const top = y0 + H;
  solid.push(tube(V(0, top - 0.1, 0), V(0, top + 1.3, 0), 0.05, DARK), box(0.9, 0.05, 0.05, 0, top + 1.2, 0, DARK), box(0.26, 0.14, 0.03, -0.45, top + 1.3, 0, DARK), box(0.12, 0.12, 0.12, 0.45, top + 1.3, 0, DARK),
    tube(V(W - 0.5, y0, -L + 0.3), V(W - 0.5, y0 - 0.5, -L + 0.3), 0.03, STEEL), box(0.16, 0.16, 0.42, W - 0.5, y0 - 0.55, -L + 0.3, 0xe9eef3));

  const add = (geo, mat, shadow = true) => { const o = new THREE.Mesh(geo, mat); o.castShadow = shadow; this.own.push(geo); n.add(o); return o; };
  own(add(mergeGeometries(solid), SOLID));
  add(tri(glass), GLASS, false);
  add(mergeGeometries(lights), LIGHT, false);

  /* galets qui tournent avec le câble (moyeu visible) */
  const tyre = new THREE.CylinderGeometry(0.2, 0.2, 0.11, 16).rotateZ(Math.PI / 2), hub = new THREE.BoxGeometry(0.13, 0.3, 0.05);
  this.own.push(tyre, hub);
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) {
    const t = i / 7, w = new THREE.Mesh(tyre, WHEEL); w.add(new THREE.Mesh(hub, HUB));
    w.position.set(s * (P - 0.4), 4.75 + 0.55 * t, -L + 0.25 + (L - 1.25) * t); n.add(w); this.spin.push({ o: w, a: "x", k: s / 0.2 });
  }
  /* enseigne sur les deux flancs */
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 64;
  const c = cv.getContext("2d"); c.fillStyle = "#fff"; c.font = "italic 700 44px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("SKIINGFRENCH", 256, 34);
  const tex = new THREE.CanvasTexture(cv), sm = new THREE.MeshBasicMaterial({ map: tex, transparent: true }), sg = new THREE.PlaneGeometry(4.6, 0.58);
  this.own.push(tex, sm, sg);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(sg, sm); p.position.set(s * (W + 0.03), 5.6, -2); p.rotation.y = (s * Math.PI) / 2; n.add(p); }
};
