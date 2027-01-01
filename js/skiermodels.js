import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MODELS } from "./modeles3d.js";

/* Construit les silhouettes (skieur à pied / assis sur la remontée, vététiste) et les pièces du joueur à partir des modèles fournis.
   Repère : y = haut, z = avant, origine au sol. Chaque pièce porte une couleur par sommet, donc toutes les couleurs sont modifiables. */
const hex = (c) => new THREE.Color(typeof c === "string" ? "#" + c : c);
function raw(set, name) {                                                        // pièce du modèle (géométrie neuve)
  const m = MODELS[set][name], g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(m.p, 3)); g.computeVertexNormals(); return { g, col: m.c };
}
function paint(g, col) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute("uv");
  const c = hex(col), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g;
}
const part = (set, name, col) => { const p = raw(set, name); return paint(p.g, col ?? p.col); };
const rotAbout = (g, py, pz, ang) => { g.translate(0, -py, -pz); g.rotateX(ang); g.translate(0, py, pz); return g; };
function limb(a, b, w, d, col, x = 0) {                                          // boîte orientée de a à b (plan YZ), largeur w, épaisseur d
  const A = new THREE.Vector3(x, a[0], a[1]), B = new THREE.Vector3(x, b[0], b[1]), dir = B.clone().sub(A), len = dir.length() || 0.01;
  const g = new THREE.BoxGeometry(w, len, d); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return paint(g, col);
}
function limbXYZ(A, B, w, d, col) {                                              // idem en 3D (bras)
  const dir = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]), len = dir.length(), g = new THREE.BoxGeometry(w, len, d);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2); return paint(g, col);
}
function knee(hip, ank, a, b) {                                                  // genou d'une jambe à deux segments (le genou plie vers l'avant)
  const dy = ank[0] - hip[0], dz = ank[1] - hip[1], d = Math.min(a + b - 0.01, Math.max(0.2, Math.hypot(dy, dz)));
  const t = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - t * t)), ux = dy / Math.hypot(dy, dz), uz = dz / Math.hypot(dy, dz);
  return [hip[0] + ux * t + uz * h, hip[1] + uz * t - ux * h];                  // (y, z) ; normale tournée vers l'avant (+z)
}
const BODY = (summer) => (summer ? "ete" : "hiver");

/* ---- Skieurs détaillés : formes arrondies (casque, masque, veste bicolore, gants, chaussures à boucles, skis). o.low = version lointaine ---- */
const DARK = 0x171b22, SKIN = 0xe0ac86, METAL = 0xaab2bd;
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
function cap(o, a, b, r, col) {                                                   // membre arrondi de a vers b
  const A = V(a), d = V(b).sub(A), len = d.length(), g = new THREE.CapsuleGeometry(r, len, o.low ? 1 : 2, o.low ? 5 : 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return paint(g, col);
}
function oval(o, c, r, col, k = [1, 1, 1], from = 0, to = Math.PI) {             // sphère étirée (ou calotte)
  const g = new THREE.SphereGeometry(r, o.low ? 7 : 12, o.low ? 5 : 8, 0, Math.PI * 2, from, to - from); g.scale(k[0], k[1], k[2]); g.translate(c[0], c[1], c[2]); return paint(g, col);
}
function box(w, h, d, x, y, z, col, rx = 0) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z); return paint(g, col); }
function arc(r, h, y, z, a0, len, col, seg) { const g = new THREE.CylinderGeometry(r, r, h, seg, 1, true, a0, len); g.translate(0, y, z); return paint(g, col); }
/* tête, torse et bras ; repère debout (hanches à y = 0,98). hands : position des mains [x, y, z] (côté droit) */
function upper(o, hands, bare) {
  const G = [], j = o.jacket, j2 = o.pack ?? o.jacket, lens = o.lens ?? 0xf2a11c, L = o.low;
  G.push(cap(o, [0, 1.08, 0], [0, 1.3, 0], 0.165, j), oval(o, [0, 1.35, 0], 0.185, j2, [1.33, 0.78, 0.92]), oval(o, [0, 1.03, 0], 0.17, j, [1.06, 0.7, 0.86]));
  G.push(cap(o, [0, 1.44, 0], [0, 1.53, 0], 0.07, j2), oval(o, [0, 1.63, 0.005], 0.108, SKIN, [0.95, 1.08, 0.98]));
  G.push(oval(o, [0, 1.66, -0.008], 0.14, o.helmet, [1, 0.95, 1.06], 0, Math.PI * 0.53));                 // casque
  G.push(arc(0.128, 0.068, 1.65, 0.008, -1.25, 2.5, lens, L ? 5 : 14));                                   // masque
  if (!L) {
    G.push(arc(0.132, 0.014, 1.69, 0.008, -1.35, 2.7, DARK, 14), arc(0.132, 0.012, 1.612, 0.008, -1.3, 2.6, DARK, 14), arc(0.141, 0.028, 1.655, -0.008, 1.3, 3.68, DARK, 18));
    G.push(box(0.025, 0.035, 0.03, 0, 1.6, 0.108, SKIN), box(0.055, 0.012, 0.012, 0, 1.56, 0.104, 0x8a4a3c));
    for (const x of [-0.118, 0.118]) G.push(oval(o, [x, 1.6, -0.01], 0.042, o.helmet, [0.6, 1.2, 1]));      // oreillettes
    G.push(box(0.012, 0.42, 0.012, 0, 1.22, 0.163, DARK), box(0.09, 0.01, 0.012, -0.11, 1.17, 0.152, DARK, 0), box(0.09, 0.01, 0.012, 0.11, 1.17, 0.152, DARK));
    G.push(box(0.07, 0.045, 0.012, 0.12, 1.37, 0.168, 0xf4f7fb), oval(o, [0, 1.0, 0], 0.165, DARK, [1.1, 0.18, 0.9]));
    if (o.bag && !o.summer) G.push(cap(o, [0, 1.14, -0.2], [0, 1.34, -0.2], 0.1, DARK), box(0.16, 0.05, 0.03, 0, 1.3, -0.3, j2));
  }
  const [hx, hy, hz] = hands;
  for (const s of [-1, 1]) {
    const sh = [s * 0.235, 1.39, 0], hand = [s * hx, hy, hz], el = [s * ((0.29 + hx) / 2 + 0.02), (1.39 + hy) / 2 - 0.02, hz / 2 - 0.05];
    G.push(cap(o, sh, el, 0.072, j), cap(o, el, hand, 0.058, bare ? SKIN : j2), oval(o, hand, 0.062, bare ? SKIN : DARK, [0.9, 1.15, 1]));
    if (!L && !bare) G.push(cap(o, [hand[0], hand[1] + 0.07, hand[2] - 0.02], [hand[0], hand[1] + 0.05, hand[2] - 0.01], 0.062, DARK));
  }
  return G;
}
function boot(o, x, y, z) {
  const G = [cap(o, [x, y + 0.07, z - 0.05], [x, y + 0.065, z + 0.11], 0.066, DARK), cap(o, [x, y + 0.11, z - 0.01], [x, y + 0.27, z - 0.005], 0.074, o.boot ?? 0x2a2f3a)];
  if (!o.low) G.push(box(0.16, 0.022, 0.035, x, y + 0.2, z + 0.06, METAL), box(0.16, 0.022, 0.035, x, y + 0.13, z + 0.07, METAL), box(0.14, 0.028, 0.29, x, y + 0.006, z + 0.03, 0x0d0f13));
  return G;
}
function skiPair(o, y, z, dz = [0, 0]) {
  const G = [];
  for (const [i, x] of [-0.13, 0.13].entries()) { const z0 = z; z += dz[i];
    G.push(box(0.096, 0.022, 1.52, x, y, z, o.ski), box(0.092, 0.022, 0.2, x, y + 0.035, z + 0.845, o.ski, -0.38), box(0.096, 0.02, 0.06, x, y + 0.004, z - 0.775, DARK));
    if (!o.low) G.push(box(0.025, 0.005, 1.1, x, y + 0.014, z + 0.12, 0xf4f7fb), box(0.075, 0.035, 0.1, x, y + 0.028, z - 0.17, DARK), box(0.075, 0.035, 0.08, x, y + 0.028, z + 0.2, DARK));
    z = z0;
  }
  return G;
}
/* marche : 4 poses, la jambe avance puis se lève ; avec les skis aux pieds, elle glisse seulement */
function gait(o, i) { if (o.step == null) return [0, 0]; const p = (o.step * Math.PI) / 2 + (i ? Math.PI : 0); return [Math.sin(p) * (o.noSki ? 0.25 : 0.18), o.noSki ? Math.max(0, Math.cos(p)) * 0.13 : 0]; }
function standing(o, sh = 0) {
  const G = upper(o, [0.34, 0.94, 0.13], o.summer), pants = o.pants ?? 0x1d2433;
  G.push(oval(o, [0, 0.95, 0], 0.16, pants, [1.05, 0.75, 0.85]));
  for (const [i, x] of [-0.11, 0.11].entries()) { const [dz, dy] = gait(o, i); G.push(cap(o, [x, 0.93, 0], [x * 1.15, 0.6 + dy * 0.5, 0.035 + dz * 0.5 + dy * 0.6], 0.095, pants), cap(o, [x * 1.15, 0.6 + dy * 0.5, 0.035 + dz * 0.5 + dy * 0.6], [x * 1.18, 0.29 + dy, dz], 0.08, pants), ...boot(o, x * 1.18, dy, dz)); }
  if (!o.summer && !o.carry) for (const s of [-1, 1]) {                                               // bâtons en main
    G.push(cap(o, [s * 0.36, 0.98, 0.14], [s * 0.43, -0.04 - sh, -0.12], 0.009, METAL));
    if (!o.low) G.push(box(0.09, 0.012, 0.09, s * 0.424, 0.03 - sh, -0.1, DARK));
  }
  G.forEach((g) => g.translate(0, sh, 0)); return G;
}
/* assis sur un télésiège : hanche à 0,6 m du repose-pieds, cuisses à l'horizontale, jambes pendantes */
function seated(o) {
  const G = upper(o, [0.17, 1.08, 0.3], o.summer), pants = o.pants ?? 0x1d2433;
  G.forEach((g) => g.translate(0, -0.36, -0.02));
  G.push(oval(o, [0, 0.6, -0.02], 0.16, pants, [1.05, 0.7, 0.9]));
  for (const x of [-0.12, 0.12]) G.push(cap(o, [x, 0.6, -0.02], [x, 0.6, 0.38], 0.092, pants), cap(o, [x, 0.6, 0.38], [x, 0.25, 0.36], 0.078, pants), ...boot(o, x, -0.02, 0.37));
  if (!o.summer && !o.noSki) G.push(...skiPair(o, -0.035, 0.5));
  return G;
}
function skisParts(o, batons = true) {
  const G = [];
  for (const side of ["G", "D"]) {
    G.push(part("skis", "Ski_Semelle_" + side), part("skis", "Ski_Dessus_" + side, o.ski), part("skis", "Ski_Spatule_" + side, o.ski), part("skis", "Ski_Fixation_" + side));
    if (batons) G.push(part("skis", "Baton_" + side));
  }
  return G;
}
/* skis et bâtons tenus à la main (pour entrer dans une cabine) */
function carried(o) {
  const G = [];
  for (const [x, z] of [[-0.4, 0.14], [-0.4, 0.21]]) G.push(limbXYZ([x, 0.28, z], [x, 1.88, z], 0.1, 0.03, o.ski), limbXYZ([x, 1.86, z], [x, 2.0, z - 0.07], 0.09, 0.025, o.ski), limbXYZ([x, 0.95, z + 0.02], [x, 1.2, z + 0.02], 0.08, 0.05, 0x1d232c));
  for (const x of [0.38, 0.45]) G.push(limbXYZ([x, 0.05, 0.16], [x, 1.08, 0.16], 0.022, 0.022, 0x9aa3ad), limbXYZ([x, 1.0, 0.16], [x, 1.12, 0.16], 0.04, 0.04, 0x1d232c));
  return G;
}
/* vététiste : vélo + pilote penché, jambes à deux segments qui rejoignent les pédales, bras jusqu'au guidon */
export function bikeParts(o) {
  const G = [], F = { cadre: o.frame, fourche: o.fork, jante: o.rim };
  G.push(part("velo", "Velo_Cadre", F.cadre), part("velo", "Velo_Fourche", F.fourche), part("velo", "Velo_Guidon"), part("velo", "Velo_Selle"));
  for (const n of ["Pneu_Avant", "Pneu_Arriere"]) G.push(part("velo", "Velo_" + n));
  for (const n of ["Jante_Avant", "Jante_Arriere"]) G.push(part("velo", "Velo_" + n, F.rim));
  return G;
}
function rider(o) {
  const s = "ete", G = bikeParts(o), hip = [0.9, -0.34], a = 0.75, skin = hex(MODELS[s].Bras_G.c).getHex(), pants = hex(MODELS[s].Jambe_G.c).getHex();
  const up = (g) => { g.translate(0, hip[0] - 0.98, hip[1]); return rotAbout(g, hip[0], hip[1], a); };            // haut du corps : hanche sur la selle, penché vers l'avant
  G.push(up(part(s, "Torse_Veste", o.jacket)));
  for (const n of ["Casque_Tete", "Masque_Lunettes"]) { const g = part(s, n, n === "Casque_Tete" ? o.helmet : null); up(g); rotAbout(g, 1.27, 0.0, -0.45); G.push(g); }
  const sy = hip[0] + 0.5 * Math.cos(a) - 0.03, sz = hip[1] + 0.5 * Math.sin(a);
  for (const sg of [-1, 1]) G.push(limbXYZ([sg * 0.29, sy, sz], [sg * 0.33, 0.93, 0.5], 0.12, 0.13, skin));
  const ankles = [[0.46, 0.04], [0.64, 0.16]];                                                                          // un pied en bas de la pédale, l'autre en haut
  [-1, 1].forEach((sg, i) => {
    const x = sg * 0.12, an = ankles[i], k = knee(hip, an, 0.36, 0.36);
    G.push(limb(hip, k, 0.17, 0.18, pants, x), limb(k, an, 0.14, 0.15, pants, x));
    const sh = part(s, sg < 0 ? "Chaussure_G" : "Chaussure_D"); sh.translate(0, an[0] - 0.22, an[1]); G.push(sh);
  });
  return G;
}
const merge = (G) => { const g = mergeGeometries(G); G.forEach((x) => x.dispose()); return g; };

/* o : { summer, jacket, helmet, ski, pack, frame, fork, rim, noSki } ; pose : "stand" | "seat" | "bike" */
export function skierGeo(pose, o) {
  if (pose === "bike") return merge(rider(o));
  if (pose === "seat") return merge(seated(o));
  const withSki = !o.summer && !o.noSki;
  return merge([...standing(o, withSki ? 0.05 : 0), ...(withSki ? skiPair(o, 0.02, 0.12, [gait(o, 0)[0], gait(o, 1)[0]]) : []), ...(o.carry && !o.summer ? carried(o) : [])]);
}
/* pièces du joueur en vue subjective : avant = −z (repère de la caméra) */
export function skiRigGeo(color = 0x1fa6d0) { const g = merge(skisParts({ ski: color })); g.rotateY(Math.PI); return g; }
export function bikeRigGeo(o = {}) {
  const G = bikeParts({ frame: 0x2fae55, fork: 0xf0a020, rim: 0x2f6fb8, ...o }), skin = hex(MODELS.ete.Bras_G.c).getHex();
  for (const sg of [-1, 1]) { G.push(limbXYZ([sg * 0.33, 1.38, -0.1], [sg * 0.33, 0.93, 0.5], 0.1, 0.11, o.sleeve ?? 0x2f6fb8)); const h = new THREE.BoxGeometry(0.1, 0.09, 0.12); h.translate(sg * 0.33, 0.93, 0.5); G.push(paint(h, skin)); }
  const g = merge(G); g.rotateY(Math.PI); return g;
}