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

/* corps debout (jambes rigides du modèle) */
function standing(o, sh = 0) {
  const s = BODY(o.summer), G = [];
  G.push(part(s, "Casque_Tete", o.helmet), part(s, "Masque_Lunettes"), part(s, "Torse_Veste", o.jacket), part(s, "Bras_G", o.summer ? null : o.jacket), part(s, "Bras_D", o.summer ? null : o.jacket));
  for (const n of ["Jambe_G", "Jambe_D", "Chaussure_G", "Chaussure_D", "Genouillere_G", "Genouillere_D"]) if (MODELS[s][n]) G.push(part(s, n));
  if (!o.summer) G.push(part(s, "Sac_A_Dos", o.pack ?? o.jacket));
  G.forEach((g) => g.translate(0, sh, 0)); return G;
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
/* assis sur un télésiège : hanche à 0,6 m du repose-pieds, cuisses à l'horizontale, jambes pendantes */
function seated(o) {
  const s = BODY(o.summer), H = 0.6, G = [], dy = H - 0.98, legC = o.summer ? 0x2a3f5a : MODELS[s].Jambe_G.c;
  G.push(part(s, "Casque_Tete", o.helmet), part(s, "Masque_Lunettes"), part(s, "Torse_Veste", o.jacket));
  for (const n of ["Bras_G", "Bras_D"]) G.push(rotAbout(part(s, n, o.summer ? null : o.jacket), 1.48, 0, -0.45));
  if (!o.summer) G.push(part(s, "Sac_A_Dos", o.pack ?? o.jacket));
  G.forEach((g) => g.translate(0, dy, 0));
  const pants = hex(MODELS[s].Jambe_G.c).getHex();
  for (const x of [-0.12, 0.12]) {
    G.push(limb([H, -0.05], [H, 0.36], 0.16, 0.18, pants, x), limb([H - 0.02, 0.36], [0.22, 0.36], 0.14, 0.16, pants, x));
    for (const side of [x < 0 ? "G" : "D"]) { const sh = part(s, "Chaussure_" + side); sh.translate(0, -0.02, 0.36); G.push(sh); }
  }
  if (!o.summer && !o.noSki) for (const g of skisParts(o, false)) { g.translate(0, -0.08, 0.36); G.push(g); }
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
  return merge([...standing(o, withSki ? 0.08 : 0), ...(withSki ? skisParts(o) : []), ...(o.carry && !o.summer ? carried(o) : [])]);
}
/* pièces du joueur en vue subjective : avant = −z (repère de la caméra) */
export function skiRigGeo(color = 0x1fa6d0) { const g = merge(skisParts({ ski: color })); g.rotateY(Math.PI); return g; }
export function bikeRigGeo(o = {}) {
  const G = bikeParts({ frame: 0x2fae55, fork: 0xf0a020, rim: 0x2f6fb8, ...o }), skin = hex(MODELS.ete.Bras_G.c).getHex();
  for (const sg of [-1, 1]) { G.push(limbXYZ([sg * 0.33, 1.38, -0.1], [sg * 0.33, 0.93, 0.5], 0.1, 0.11, o.sleeve ?? 0x2f6fb8)); const h = new THREE.BoxGeometry(0.1, 0.09, 0.12); h.translate(sg * 0.33, 0.93, 0.5); G.push(paint(h, skin)); }
  const g = merge(G); g.rotateY(Math.PI); return g;
}