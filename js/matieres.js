/* Matières dessinées par le jeu (aucune image à télécharger) : tôle ondulée, bardage bois, bac acier, béton.
   Chaque boîte reçoit des coordonnées en mètres, pour que planches et nervures gardent leur vraie taille. */
import * as THREE from "three";

const rnd = (i) => { const v = Math.sin(i * 127.13 + 11.7) * 43758.5453; return v - Math.floor(v); };
function canvas(draw) {
  const c = document.createElement("canvas"); c.width = c.height = 256; draw(c.getContext("2d"));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
/* nervures verticales de tôle + joints et vis */
const tole = (g) => {
  for (let x = 0; x < 256; x++) { const w = Math.sin((x / 32) * Math.PI * 2), v = Math.round(206 + 46 * w); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, 256); }
  g.fillStyle = "rgba(40,45,55,.5)"; g.fillRect(0, 0, 256, 3);
  for (let x = 8; x < 256; x += 64) for (const y of [12, 244]) { g.beginPath(); g.arc(x, y, 3.2, 0, 6.3); g.fill(); }
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(90,80,70,${rnd(i) * 0.09})`; g.fillRect(rnd(i + 1) * 256, rnd(i + 2) * 256, 1.5, 3 + rnd(i + 3) * 22); }
};
/* planches verticales, veines et nœuds */
const bois = (g) => {
  for (let p = 0; p < 8; p++) {
    const x = p * 32, k = 0.82 + rnd(p) * 0.3; g.fillStyle = `rgb(${Math.round(240 * k)},${Math.round(206 * k)},${Math.round(164 * k)})`; g.fillRect(x, 0, 32, 256);
    for (let i = 0; i < 34; i++) { g.strokeStyle = `rgba(90,52,24,${0.1 + rnd(p * 40 + i) * 0.25})`; g.lineWidth = 0.6 + rnd(i + p) * 1.2; const vx = x + 2 + rnd(p * 90 + i) * 28, y = rnd(p * 7 + i * 3) * 256; g.beginPath(); g.moveTo(vx, y); g.bezierCurveTo(vx + 3, y + 20, vx - 3, y + 45, vx + 1, y + 70); g.stroke(); }
    for (let i = 0; i < 2; i++) { g.fillStyle = "rgba(70,38,18,.75)"; g.beginPath(); g.ellipse(x + 8 + rnd(p + i * 13) * 16, rnd(p * 3 + i * 29) * 256, 2.5, 5, 0, 0, 6.3); g.fill(); }
    g.fillStyle = "rgba(40,22,10,.85)"; g.fillRect(x, 0, 2, 256);
  }
};
const beton = (g) => {
  g.fillStyle = "#d9d9d9"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const v = 120 + rnd(i) * 135; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(rnd(i + 5) * 256, rnd(i + 9) * 256, 1 + rnd(i + 2) * 3, 1 + rnd(i + 3) * 3); }
};
const TEX = {}, MATS = new Map();
const KIND = { metal: [tole, 2.0, 0.42, 0.3, 0.035], bois: [bois, 1.6, 0.8, 0.0, 0.025], toit: [tole, 2.4, 0.38, 0.6, 0.06], beton: [beton, 3.0, 0.95, 0.0, 0.015], acier: [beton, 1.2, 0.35, 0.75, 0.004] };

export function matiere(kind, color) {
  const key = kind + color; let m = MATS.get(key);
  if (!m) {
    const [draw, , rough, metal, bump] = KIND[kind]; const t = (TEX[draw === tole ? "t" : draw === bois ? "b" : "c"] ||= canvas(draw));
    m = new THREE.MeshStandardMaterial({ color, map: t, bumpMap: t, bumpScale: bump * 30, roughness: rough, metalness: metal }); MATS.set(key, m);
  }
  return m;
}
/* boîte texturée à l'échelle du monde */
export function bloc(g, w, h, d, kind, color, x, y, z, rz = 0) {
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, S = KIND[kind][1];
  const dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, (uv.getX(i) * dim[f][0]) / S, (uv.getY(i) * dim[f][1]) / S); }
  const o = new THREE.Mesh(geo, matiere(kind, color)); o.position.set(x, y, z); o.rotation.z = rz; o.castShadow = o.receiveShadow = true; g.add(o); return o;
}
/* pignon triangulaire (toit à deux pentes) */
export function pignon(g, w, h, kind, color, x, y, z) {
  const S = KIND[kind][1], geo = new THREE.BufferGeometry(), P = [-w / 2, 0, 0, w / 2, 0, 0, 0, h, 0];
  geo.setAttribute("position", new THREE.Float32BufferAttribute([...P, ...P.slice(3, 6), ...P.slice(0, 3), ...P.slice(6)], 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, w / S, 0, w / 2 / S, h / S, w / S, 0, 0, 0, w / 2 / S, h / S], 2)); geo.computeVertexNormals();
  const o = new THREE.Mesh(geo, matiere(kind, color)); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o;
}
/* lissage des véhicules : les faces proches sont adoucies, les vraies arêtes restent nettes (fini l'effet carton plié) */
export function lisser(geo, deg = 42) {
  geo.computeVertexNormals();                                   // géométrie non indexée : normales par face
  const p = geo.attributes.position, n = geo.attributes.normal, map = new Map(), min = Math.cos((deg * Math.PI) / 180);
  const key = (i) => Math.round(p.getX(i) * 500) + "," + Math.round(p.getY(i) * 500) + "," + Math.round(p.getZ(i) * 500);
  for (let i = 0; i < p.count; i++) { const k = key(i); let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(i); }
  const out = new Float32Array(p.count * 3);
  for (const a of map.values()) for (const i of a) {
    let x = 0, y = 0, z = 0;
    for (const j of a) if (n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j) > min) { x += n.getX(j); y += n.getY(j); z += n.getZ(j); }
    const l = Math.hypot(x, y, z) || 1; out.set([x / l, y / l, z / l], i * 3);
  }
  geo.setAttribute("normal", new THREE.BufferAttribute(out, 3)); return geo;
}
