import * as THREE from "three";
import { makeModel, EYE, PAINT, drawName } from "./models.js";
import { PARTS } from "./parts.js";

/* Types de remontées (vitesses en m/s, longueurs en m) */
export const TYPES = {
  tk:    { code: "TK",    label: "Téléski (tire-fesses)", kind: "surface", detach: false, speed: 2.8, gap: 2.6, spacing: 14, min: 60, max: 600 },
  ts2:   { code: "TS2",   label: "Télésiège fixe 2 places",         kind: "chair", model: "ts2", detach: false, speed: 2.0, gap: 4.2, spacing: 16, span: 64, pw: 0.85, min: 100, max: 800 },
  ts4:   { code: "TS4",   label: "Télésiège fixe 4 places",         kind: "chair", model: "ts4", detach: false, speed: 2.5, gap: 4.8, spacing: 20, span: 54, pw: 1.0, min: 150, max: 1000 },
  tsd4:  { code: "TSD4",  label: "Télésiège débrayable 4 places",   kind: "chair", model: "ts4", detach: true,  speed: 5.0, gap: 4.8, spacing: 22, span: 48, pw: 1.05, min: 200, max: 1200 },
  tsd6:  { code: "TSD6",  label: "Télésiège débrayable 6 places",   kind: "chair", model: "ts6", detach: true,  speed: 5.5, gap: 5.8, spacing: 26, span: 40, pw: 1.2, min: 250, max: 1400, sw: 13.5 },
  tmx:   { code: "TMX",   label: "Télémix (sièges + cabines)",     kind: "chair", model: "ts6", mix: true, detach: true, speed: 5.5, gap: 5.8, spacing: 26, span: 36, pw: 1.25, min: 250, max: 1400, sw: 13.5 },
  tc:    { code: "TC",    label: "Télécabine",            kind: "cabin",   model: "cabin", detach: true, speed: 6.0, gap: 5.0, spacing: 30, span: 36, pw: 1.25, min: 250, max: 1300 },
  s3:    { code: "3S",    label: "Télécabine 3S (32 places)", kind: "cabin", model: "cabin3s", detach: true, s3: true, speed: 8.0, gap: 8.0, spacing: 80, span: 170, pw: 2.2, min: 400, max: 1700, sw: 17 },
  tph:   { code: "TPH",   label: "Téléphérique",          kind: "tram",    detach: false, speed: 9.0, gap: 5.6,              span: 44, pw: 1.4, min: 250, max: 1300 },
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
  green: mat(0x1fa64a, { emissive: 0x1fa64a, emissiveIntensity: 0.5 }), orange: mat(0xf0a020, { emissive: 0xf0a020, emissiveIntensity: 0.4 }),
};
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const cyl = (r, h, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const grp = (...c) => { const g = new THREE.Group(); g.add(...c); return g; };
/* Pièces animées : pince (jaw), barre de sécurité (bar), porte coulissante (door) */
const door = (x, y, h, w) => { const d = box(0.06, h, w, M.white, x, y, 0); d.userData.door = { w }; return d; };
const TPL = {
  surface: grp(cyl(0.025, 2.0, M.steel, 0, -1), cyl(0.22, 0.04, M.dark, 0, -2)),
  tram:    grp(cyl(0.05, 1.2, M.steel, 0, -0.6, 1.6), cyl(0.05, 1.2, M.steel, 0, -0.6, -1.6), box(3, 0.3, 6, M.steel, 0, -1.3), box(2.8, 1.5, 5.6, M.glass, 0, -2.2), box(2.8, 0.9, 5.6, M.red, 0, -3.4), door(1.43, -2.2, 1.3, 1.3), door(-1.43, -2.2, 1.3, 1.3)),
  funi:    grp(box(3, 0.8, 9.5, M.red, 0, 1.0), box(3, 1.1, 9.5, M.glass, 0, 2.0), box(3, 0.25, 9.6, M.white, 0, 2.65), door(1.53, 2.0, 1.0, 1.8), door(-1.53, 2.0, 1.0, 1.8)),
  belt:    grp(box(1.1, 0.05, 0.22, M.white, 0, 0.1)),
};
/* Position de l'œil du piéton à bord (repère du véhicule : x gauche, y haut, z avant) */
const RIDE = { tram: [0, -1.75, 0], funi: [0, 2.2, 0] };
const TAGGEO = new THREE.BoxGeometry(0.22, 0.22, 0.22);

/* Pièces fournies (pylône, gares) : géométries partagées, pièces tournantes centrées sur leur axe */
const PM = {
  steel: mat(0x9aa3ad, { metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide }), dark: mat(0x2a2e35, { metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide }),
  rubber: mat(0x15171c, { roughness: 0.9, side: THREE.DoubleSide }), concrete: mat(0xb9bec6, { roughness: 0.9 }), white: mat(0xf4f7fb, { roughness: 0.5 }),
  navy: mat(0x0f2a5c, { roughness: 0.5 }), red: mat(0xd8323b, { roughness: 0.5 }),
};
const PGEO = {};
function part(set, name) {
  const k = set + name; if (PGEO[k]) return PGEO[k];
  const d = PARTS[set].find((x) => x[0] === name)[1], g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(d, 3)); g.computeVertexNormals(); g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3()), gc = g.clone().translate(-c.x, -c.y, -c.z);
  return (PGEO[k] = { g, gc, c });
}
function pmesh(set, name, m, centered) {
  const p = part(set, name), o = new THREE.Mesh(centered ? p.gc : p.g, m);
  if (centered) o.position.copy(p.c); o.castShadow = true; return o;
}
const BOXG = new THREE.BoxGeometry(1, 1, 1);
const TEL = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const SHELL = new THREE.MeshStandardMaterial({ emissive: 0x0b0e13, vertexColors: true, metalness: 0.2, roughness: 0.55, side: THREE.DoubleSide });
const SHELL_GLASS = new THREE.MeshStandardMaterial({ color: 0x27405e, metalness: 0.75, roughness: 0.08, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });
const quadGeo = (a, b, c, d) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(12, 2)); g.computeVertexNormals(); return g; };
/* ---- Pylône de télésiège réaliste : un seul maillage fusionné (couleurs par sommet) + galets qui tournent ---- */
export const lifthooks = { clack: null, eye: null };                 // appelé quand un véhicule passe sur un pylône : (x, y, z, vitesse m/s)
const PYM = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide });
function mergeParts(parts) {
  const gs = parts.map(({ g }) => (g.index ? g.toNonIndexed() : g)); let n = 0; for (const g of gs) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color(); let o = 0;
  gs.forEach((g, i) => {
    const k = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); c.set(parts[i].col);
    for (let j = 0; j < k; j++) { col[(o + j) * 3] = c.r; col[(o + j) * 3 + 1] = c.g; col[(o + j) * 3 + 2] = c.b; } o += k;
  });
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); out.setAttribute("color", new THREE.BufferAttribute(col, 3)); return out;
}
const gBox = (w, h, d, x, y, z, col) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return { g, col }; };
const gCyl = (r0, r1, h, x, y, z, col, seg = 16) => { const g = new THREE.CylinderGeometry(r1, r0, h, seg); g.translate(x, y, z); return { g, col }; };
function gBar(a, b, t, col) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = new THREE.BoxGeometry(t, d.length(), t);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return { g, col };
}
let _SHG = null;
const MECH = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.55, emissive: 0x363b43, side: THREE.DoubleSide }), LAMP = new THREE.MeshBasicMaterial({ color: 0xfff3d6 });
function sheaveGeo() {                                    // galet : bandage noir, moyeu clair, 3 bras (on voit qu'il tourne)
  if (_SHG) return _SHG; const parts = [], cylX = (r, w, col) => { const g = new THREE.CylinderGeometry(r, r, w, 20); g.rotateZ(Math.PI / 2); return { g, col }; };
  parts.push(cylX(0.22, 0.1, 0x1b1d22), cylX(0.14, 0.118, 0xcfd6de));
  for (let k = 0; k < 3; k++) { const g = new THREE.BoxGeometry(0.126, 0.27, 0.035); g.rotateX((k * Math.PI) / 3); parts.push({ g, col: 0x3a3f47 }); }
  return (_SHG = mergeParts(parts));
}

const pbox = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(BOXG, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = true; return o; };

const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
function tyreGeo() {
  const cyl = (r, w, x, col, seg) => { const g = new THREE.CylinderGeometry(r, r, w, seg); g.rotateZ(Math.PI / 2); g.translate(x, 0, 0); return { g, col }; };
  const tor = new THREE.TorusGeometry(0.122, 0.048, TEL ? 5 : 7, TEL ? 12 : 16); tor.rotateY(Math.PI / 2);
  const parts = [{ g: tor, col: 0x16181c }, cyl(0.095, 0.07, 0, 0xc9d0d8, 14), cyl(0.03, 0.12, 0, 0x2a2e35, 8), cyl(0.09, 0.03, -0.11, 0x6a727e, 12)];
  for (let i = 0; i < 3; i++) { const g = new THREE.BoxGeometry(0.075, 0.03, 0.17); g.rotateX((i * Math.PI) / 3); parts.push({ g, col: 0x3a4049 }); }
  return mergeParts(parts);
}
const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _qx = new THREE.Quaternion(), _p4 = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _yAxis = new THREE.Vector3(0, 1, 0), _xAxis = new THREE.Vector3(1, 0, 0);
const DROP = 0.55;
/* tête de pince : plaque sur laquelle les pneus appuient, ressorts et galets de guidage */
let _head = null;
function gripHead() {
  if (!_head) {
    const parts = [gBox(0.6, 0.035, 0.62, 0, 0.33, 0, 0x8d96a2), gBox(0.62, 0.012, 0.64, 0, 0.352, 0, 0x2a2e35), gBox(0.12, 0.1, 0.4, 0, 0.27, 0, 0x2a2e35)];
    for (const z of [-0.22, 0.22]) {
      for (let i = 0; i < 4; i++) { const g = new THREE.TorusGeometry(0.055, 0.014, 5, 10); g.rotateX(Math.PI / 2); g.translate(0, 0.16 + i * 0.035, z); parts.push({ g, col: 0xe0a81c }); }
      for (const x of [-0.22, 0.22]) { const g = new THREE.CylinderGeometry(0.055, 0.055, 0.05, 10); g.rotateZ(Math.PI / 2); g.translate(x, 0.24, z * 1.25); parts.push({ g, col: 0x16181c }, gBox(0.16, 0.025, 0.04, x * 0.6, 0.27, z * 1.25, 0x8d96a2)); }
    }
    _head = mergeParts(parts);
  }
  const m = new THREE.Mesh(_head, MECH); m.userData.head = true; return m;
}                                   // la cabine débrayée descend sur le rail de gare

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

function cableGeo(pts, r, sides = 4) {
  const n = pts.length, pos = new Float32Array(n * sides * 3), nor = new Float32Array(n * sides * 3), idx = [], t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    t.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(); a.crossVectors(t, up).normalize(); b.crossVectors(a, t);
    for (let j = 0; j < sides; j++) {
      const q = (j / sides) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), k = (i * sides + j) * 3, x = a.x * c + b.x * s, y = a.y * c + b.y * s, z = a.z * c + b.z * s;
      pos[k] = pts[i].x + x * r; pos[k + 1] = pts[i].y + y * r; pos[k + 2] = pts[i].z + z * r; nor[k] = x; nor[k + 1] = y; nor[k + 2] = z;
      if (i < n - 1) { const v = i * sides + j, w = i * sides + ((j + 1) % sides); idx.push(v, w, v + sides, w, w + sides, v + sides); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

export class Lift {
  constructor(id, key, A, B, h, n) {
    Object.assign(this, { id, key, A, B, h, T: TYPES[key], name: `${TYPES[key].code} ${n}` });
    Object.assign(this, { running: false, emergency: false, speedPct: 100, v: 0, dwell: 25, dirSign: 1, p: 0, veh: [], pick: [], markers: [], own: [], selected: false, mode: "off", hall: null, relT: 0 });
    this.group = new THREE.Group();
    this.build();
    this.update(0, 0);
  }

  build() {
    const { T, A, B, h } = this, k = T.kind, hang = k === "chair" || k === "cabin" || k === "tram";
    const L0 = Math.hypot(B.x - A.x, B.z - A.z), ux = (B.x - A.x) / L0, uz = (B.z - A.z) / L0;
    this.perp = new THREE.Vector3(-uz, 0, ux);
    this.yaw = Math.atan2(ux, uz);
    this.camYaw = Math.atan2(-ux, -uz);              // cap de la caméra à pied dans le sens de la montée
    this.fwd = new THREE.Vector3(ux, 0, uz); this.r = T.gap / 2;   // sens du câble, rayon de la poulie
    this.details = []; this.cons = []; this.exits = []; this.tags = []; this.spin = []; this.cables = []; this.pyl = []; this.rollers = []; this.phys = null; this.wind = 0; this.brk = null;
    this.screen = new THREE.MeshStandardMaterial({ color: 0x0b0e13, emissive: 0x2f6fb8, emissiveIntensity: 0.2, roughness: 0.3 });
    this.own.push(this.screen);
    this.flat = hang || k === "surface";           // véhicules suspendus : toujours à la verticale
    const seg = T.s3 ? 24 : 16;                      // points de câble par travée (plus fin pour les longues portées du 3S)
    const at = (t) => [A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t];
    const line = [], tops = [];

    if (!hang) {                                    // tracé qui épouse le terrain
      const off = { surface: 3.4, belt: 0.35, funi: 0.6 }[k], n = Math.max(2, Math.ceil(L0 / 4)), ys = [];
      for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); ys.push(h(x, z) + off); }
      for (let pass = 0; pass < (k === "belt" ? 1 : 4); pass++) for (let i = 1; i < n; i++) ys[i] = ys[i - 1] * 0.25 + ys[i] * 0.5 + ys[i + 1] * 0.25;
      for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); line.push(new THREE.Vector3(x, ys[i], z)); }
      if (k === "surface") for (let i = 8; i < n; i += 8) tops.push(line[i].clone());
    } else {                                        // pylônes, câbles avec flèche
      const span = T.span || 48, n = Math.max(1, Math.round(L0 / span)), ys = [];
      for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); ys.push(h(x, z) + (i === 0 || i === n ? (T.s3 ? 4.65 : 4.4) : T.s3 ? 26 : 10)); }
      for (let pass = 0; pass < 4; pass++) for (let i = 0; i < n; i++) for (let j = 1; j < 8; j++) {
        const t = (i + j / 8) / n, [x, z] = at(t), y = ys[i] + ((ys[i + 1] - ys[i]) * j) / 8, need = h(x, z) + Math.min(6, 2.8 + (Math.min(t, 1 - t) * L0) / 6) - y;
        if (need > 0) { ys[i] += need; ys[i + 1] += need; }   // garde au sol minimale
      }
      for (let i = 0; i <= n; i++) {
        const [x, z] = at(i / n);
        if (i > 0 && i < n) tops.push(new THREE.Vector3(x, ys[i], z));
        if (i < n) for (let j = 0; j < seg; j++) {
          const f = j / seg, [px, pz] = at((i + f) / n), sag = Math.sin(Math.PI * f) * (L0 / n) * 0.016;
          line.push(new THREE.Vector3(px, ys[i] + (ys[i + 1] - ys[i]) * f - sag, pz));
        }
      }
      line.push(new THREE.Vector3(B.x, ys[n], B.z));
    }
    if (hang) {                                     // le câble arrive de niveau dans la gare : il passe SOUS le toit, puis remonte vers le premier pylône
      const sc = this.r / (T.detach ? 2.1 : 1.85), ext = (T.detach ? 4.2 + 6.7 : 1.5 + 4.2) * sc + 2, y0 = line[0].y, y1 = line[line.length - 1].y;
      for (const p of line) {
        const dA = Math.hypot(p.x - A.x, p.z - A.z), dB = Math.hypot(p.x - B.x, p.z - B.z);
        if (dA < ext + 24) p.y = y0 + (p.y - y0) * sm((dA - ext) / 24);
        if (dB < ext + 24) p.y = y1 + (p.y - y1) * sm((dB - ext) / 24);
      }
    }
    this.flatS = (10.9 * this.r) / 2.1;              // longueur de câble couverte par la gare
    this.line = line; this.cum = [0];
    for (let i = 1; i < line.length; i++) this.cum.push(this.cum[i - 1] + line[i].distanceTo(line[i - 1]));
    this.L = this.cum[this.cum.length - 1];
    this.pylS = hang ? tops.map((_, i) => this.cum[Math.min(this.cum.length - 1, (i + 1) * seg)]) : [];

    /* câbles, rails, tapis */
    const shifted = (s) => line.map((p) => p.clone().addScaledVector(this.perp, s));
    const tube = (pts, r, m = M.cable, keep = false, side = 0) => {
      const o = new THREE.Mesh(cableGeo(pts, r), m);
      o.castShadow = true; this.own.push(o.geometry); this.group.add(o); if (keep) this.cables.push({ mesh: o, pts, r, m, side });
    };
    if (k === "belt") { const r = ribbon(line, this.perp, 0.7, M.dark); this.own.push(r.geometry); this.group.add(r); }
    else if (k === "funi") for (const s of [-1, 1]) {
      const r = ribbon(shifted((s * T.gap) / 2), this.perp, 1.2, M.dark); this.own.push(r.geometry); this.group.add(r);
      for (const d of [-0.7, 0.7]) tube(shifted((s * T.gap) / 2 + d), 0.09, M.steel);
    } else for (const s of [-1, 1]) tube(shifted((s * T.gap) / 2), k === "tram" ? 0.08 : 0.055, M.cable, true, s);
    if (T.s3) for (const s of [-1, 1]) for (const d of [-0.55, 0.55]) tube(shifted((s * T.gap) / 2 + d).map((p) => p.setY(p.y + 0.25)), 0.09, M.steel, true, s);   // porteurs

    /* rails de gare (débrayables) : la pince s'ouvre sous le toit, roule sur le rail ; la came pousse le levier */
    if (T.detach) { const e = this.flatS, arc = (Math.PI * this.r) / 2;
      for (const [s0, dir] of [[0, 1], [this.L, -1]]) for (const side of [-1, 1]) {
        const rail = [], cam = [];
        for (let i = 0; i <= 14; i++) { const d = (e * i) / 14; rail.push(this.at(new THREE.Vector3(), s0 + dir * d, side).addScaledVector(this.perp, -side * 0.14).add(_v.set(0, -DROP - 0.22, 0))); }
        for (let i = 0; i <= 24; i++) { const d = e - 6 + (6.4 * i) / 24, g = this.grip(d + arc); cam.push(this.at(new THREE.Vector3(), s0 + dir * d, side).addScaledVector(this.perp, side * 0.27).add(_v.set(0, 0.29 - 0.2 * Math.sin(0.6 * g.jaw) - g.drop + (d > e - 0.6 ? (d - e + 0.6) * 0.25 : 0), 0))); }
        if (!T.s3) tube(rail, 0.07, M.steel); tube(cam, 0.035, M.orange);
      }
    }

    if (T.s3) for (const [p, e] of [[line[0], -1], [line[line.length - 1], 1]]) for (const d of [-0.55, 0.55]) {   // demi-tour : les rails prolongent les porteurs
      const R = this.r + d, pts = [];
      for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI; pts.push(p.clone().addScaledVector(this.perp, e * R * Math.cos(a)).addScaledVector(this.fwd, e * R * Math.sin(a)).add(_v.set(0, 0.25, 0))); }
      tube(pts, 0.09, M.steel);
    }

    /* pylônes */
    for (const [ti, top] of tops.entries()) {
      const at0 = (ti + 1) * (hang ? seg : 8), mid = line[at0];
      top.y = mid.y;                                        // le câble a pu être abaissé près des gares
      const slope = (p) => (p ? (p.y - mid.y) / (Math.hypot(p.x - mid.x, p.z - mid.z) || 1) : 0), sb = slope(line[at0 - 1]), sf = slope(line[at0 + 1]);
      const dy = (z) => (z < 0 ? -z * sb : z * sf);         // hauteur du câble de part et d'autre du sommet
      const g0 = h(top.x, top.z), H = top.y - g0, g = new THREE.Group();
      g.position.set(top.x, g0, top.z); g.rotation.y = this.yaw;
      if (k === "surface") {
        const mast = cyl(0.12, H, M.steel, 0, H / 2);
        mast.userData.lift = this; this.pick.push(mast);
        g.add(mast, box(1.4, 0.6, 1.4, M.dark, 0, 0.3), box(T.gap + 1.6, 0.3, 0.5, M.steel, 0, H - 0.6));
        for (const s of [-1, 1]) { const o = new THREE.Mesh(sheaveGeo(), PYM); o.position.set((s * T.gap) / 2, H - 0.25, 0); g.add(o, box(0.1, 0.4, 0.1, M.steel, (s * T.gap) / 2 - s * 0.16, H - 0.4)); this.spin.push({ o, a: "x", k: -s / 0.22 }); }
      } else if (T.s3) this.pylon3s(g, H, dy);
      else this.pylon(g, H, dy);
      g.rotation.order = "YXZ"; this.pyl.push(g);
      this.group.add(g);
    }

    this.buildGates();

    /* gares + étiquette + balise de sélection */
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 64;
    const c = cv.getContext("2d");
    c.fillStyle = "#0f2a5c"; c.fillRect(0, 0, 256, 64); c.strokeStyle = "#fff"; c.lineWidth = 4; c.strokeRect(2, 2, 252, 60);
    const ltex = new THREE.CanvasTexture(cv); this._lab = { c, tex: ltex }; this.own.push(ltex);
    this.drawLabel();
    const label = new THREE.SpriteMaterial({ map: ltex, depthWrite: false });
    const hollow = k === "chair" || k === "cabin" || k === "tram" || k === "funi";     // gares ouvertes : on voit les véhicules
    const loopy = k === "chair" || k === "cabin" || k === "surface";
    const cosY = Math.cos(this.yaw), sinY = Math.sin(this.yaw);
    for (const [p, top, end] of [[A, line[0].y, -1], [B, line[line.length - 1].y, 1]]) {
      const gy = h(p.x, p.z), hl = top - gy;
      const w = hang ? T.sw || 12 : k === "funi" ? 10 : k === "belt" ? 1.6 : 4, d = k === "funi" ? 16 : hang ? 13 : k === "belt" ? 1.6 : 4;
      const hh = hang ? hl + 1.9 : k === "funi" ? 6 : k === "belt" ? 1.2 : 3.2;
      const g = new THREE.Group();
      g.position.set(p.x, gy, p.z); g.rotation.y = this.yaw;
      const mdl = k === "chair" || k === "cabin" || k === "tram" ? (T.detach ? "deb" : "fixe") : null;
      if (mdl) this.stationModel(g, mdl, end, hl);
      else if (hollow) {
        for (const s of [-1, 1]) {
          const wall = box(0.4, hh + 2, d, M.white, s * (w / 2 - 0.2), (hh - 4) / 2);
          wall.userData.lift = this; this.pick.push(wall);
          g.add(wall, box(0.46, 1.4, d * 0.6, M.glass, s * (w / 2 - 0.2), hh * 0.55 - 1));
        }
        g.add(box(w + 1.4, 0.5, d + 1.4, M.navy, 0, hh - 0.75));
      } else {
        const body = box(w, hh, d, k === "belt" ? M.navy : M.white, 0, hh / 2 - 1);
        body.userData.lift = this; this.pick.push(body);
        g.add(body, box(w + 0.05, 1.2, d + 0.05, M.dark, 0, 0.2), box(w + 1.4, 0.5, d + 1.4, M.navy, 0, hh - 0.75));
        if (k !== "belt") g.add(box(w + 0.06, 1.4, d * 0.6, M.glass, 0, hh * 0.55 - 1));
      }
      if (loopy) {                                     // poulie de gare : le câble et les véhicules font demi-tour
        const r = this.r; if (!mdl) g.add(cyl(r - 0.4, 0.2, M.dark, 0, hl - 0.1, 0));
        const ring = (y, rad, m) => {
          const t = new THREE.Mesh(new THREE.TorusGeometry(r, rad, 6, 24, Math.PI), m);
          t.rotation.x = end * Math.PI / 2; t.position.y = y; this.own.push(t.geometry); g.add(t);
        };
        ring(hl, 0.045, M.cable);
        if (T.detach) ring(hl - 0.62, 0.07, M.steel);
      }
      const sp = new THREE.Sprite(label); sp.scale.set(8, 2, 1); sp.position.y = hh + 2; g.add(sp);
      const mk = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3, 12), M.beacon);
      mk.rotation.x = Math.PI; mk.position.y = hh + 6; mk.userData.y = hh + 6; mk.visible = false;
      g.add(mk); this.markers.push(mk);

      /* pupitre de commande : dans la gare (contre le mur), ou à côté pour les petites gares */
      const lx = hollow ? w / 2 - 0.85 : w / 2 + 1.3, lz = hollow ? -d / 2 + 3.2 : 0, cons = new THREE.Group();
      cons.position.set(lx, 0, lz); cons.rotation.y = hollow ? -Math.PI / 2 : Math.PI / 2;
      const ped = box(0.9, 1.15, 0.55, M.navy, 0, 0.575, 0);
      ped.userData.lift = this; this.pick.push(ped);
      const scr = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.48, 0.05), this.screen);
      scr.position.set(0, 1.32, 0.1); scr.rotation.x = -0.45;
      const btns = [[M.green, -0.28], [M.orange, 0], [M.red, 0.28]].map(([m, x]) => { const b = cyl(0.07, 0.05, m, x, 1.0, 0.29); b.rotation.x = Math.PI / 2; return b; });
      cons.add(ped, box(0.94, 0.1, 0.59, M.white, 0, 1.15, 0), scr, ...btns, box(0.08, 0.5, 0.08, M.steel, 0, 1.3, -0.22));
      g.add(cons);
      this.cons.push({ x: p.x + lx * cosY + lz * sinY, z: p.z - lx * sinY + lz * cosY });
      const ex = hollow ? [0, -3] : [-(w / 2 + 3.5), 0];  // point de sortie : couloir entre les véhicules, ou côté opposé au pupitre
      this.exits.push({ x: p.x + ex[0] * cosY + ex[1] * sinY, z: p.z - ex[0] * sinY + ex[1] * cosY });
      this.group.add(g);
    }

    /* véhicules (avec leurs pièces animées) */
    const add = (cab = false) => {
      const g = T.model ? makeModel(cab ? "cabin" : T.model) : TPL[k].clone(); this.group.add(g); this.nameCabin(g);
      if (T.detach && !T.s3) g.add(gripHead());
      if (TEL) g.traverse((c) => { c.castShadow = false; });   // téléphone : pas d'ombre pour chaque véhicule
      const o = { g, cab, u: 0, open: 0, jaws: [], bars: [], doors: [], leaves: [], wheels: [], rolls: [], pa: 0, pw: 0 };
      g.traverse((c) => { if (c.userData.jaw) o.jaws.push(c); if (c.userData.bar) o.bars.push(c); if (c.userData.door) o.doors.push(c); if (c.userData.leaf) o.leaves.push(c); if (c.userData.wheel) o.wheels.push(c); if (c.userData.roll) o.rolls.push(c); });
      return o;
    };
    if (k === "tram" || k === "funi") this.veh = [add(), add()];
    else {
      const loop = this.loopLen, N = Math.max(2, Math.floor(loop / (T.spacing * (lifthooks.spread || 1))));
      for (let i = 0; i < N; i++) { const o = add(T.mix && i % 4 === 3); o.u = (i * loop) / N; this.veh.push(o); }
    }

    /* repères blancs sur le câble : ils montrent la vitesse du câble pendant que les véhicules débrayent */
    if (k === "chair" || k === "cabin") {
      const loop = this.loopLen, N = Math.max(2, Math.floor(loop / 37));
      for (let i = 0; i < N; i++) { const m = new THREE.Mesh(TAGGEO, M.white); this.group.add(m); this.tags.push({ m, u: (i * loop) / N }); }
    }
    if (T.detach && (k === "chair" || k === "cabin")) this.buildHangar();
  }


  /* ---- Pylône : fût conique galvanisé avec échelle, plateforme à garde-corps, balanciers à 8 galets sous chaque câble ---- */
  pylon(g, H, dy = () => 0) {
    const hw = this.T.gap / 2, pw = this.T.pw || 1, half = { ts2: 0.6, ts4: 1.15, ts6: 1.7, cabin: 1.1 }[this.T.model] || 1.5;
    const top = H, hm = Math.max(2.2, top - 0.75), S = 0xb7bec7, D = 0x474d57, G = 0x8c939d, parts = []; g.userData.H = H;
    const hv = Math.max(0.7, hw - half - 0.25), xa = hw - 0.28, r0 = 0.5 * pw, r1 = 0.32 * pw;
    /* tout reste entre les deux lignes (|x| < hw - demi-largeur véhicule) : les sièges passent sans toucher la structure */
    parts.push(gBox(2.2 * pw, 0.26, 2.2 * pw, 0, 0.13, 0, 0x9a9fa6), gCyl(r0 + 0.1, r0 + 0.1, 0.34, 0, 0.43, 0, 0x7b828b, 18), gCyl(r0, r1, hm - 0.6, 0, 0.6 + (hm - 0.6) / 2, 0, S, 20));
    if (hm > 2.6) {                                       // échelle sur la face côté ligne
      const y1 = top - 1.7, zAt = (y) => -(r0 + 0.04 - ((r0 - r1) * (y - 0.6)) / Math.max(1, hm - 0.6));
      for (const x of [-0.2, 0.2]) parts.push(gBar([x, 0.9, zAt(0.9)], [x, y1, zAt(y1)], 0.045, G));
      for (let y = 1.1; y < y1; y += 0.34) parts.push(gBox(0.44, 0.035, 0.035, 0, y, zAt(y), G));
    }
    const yb = top - 0.58;                                // traverse + haubans, uniquement entre les câbles
    parts.push(gBox(2 * xa, 0.3, 0.34, 0, yb, 0, S), gBar([0, hm - 0.5, 0], [xa, yb, 0], 0.07, S), gBar([0, hm - 0.5, 0], [-xa, yb, 0], 0.07, S));
    const yd = top - 1.6;                                 // petite plateforme de service au centre (garde-corps)
    parts.push(gBox(2 * hv, 0.06, 1.3, 0, yd, 0, D));
    for (const z of [-0.65, 0.65]) { parts.push(gBox(2 * hv, 0.04, 0.04, 0, yd + 1.0, z, G), gBox(2 * hv, 0.04, 0.04, 0, yd + 0.5, z, G)); for (const x of [-hv, 0, hv]) parts.push(gBox(0.05, 1.0, 0.05, x, yd + 0.5, z, G)); }
    for (const s of [-1, 1]) {                            // balancier sous chaque câble : poutre à l'intérieur, flasque fine, supports de galets
      parts.push(gBox(0.12, 0.12, 3.3, s * xa, yb - 0.04, 0, D));
      const P = (z, o) => [s * (hw - 0.19), top + o + dy(z), z];
      parts.push(gBar(P(-1.65, -0.42), P(0, -0.42), 0.13, D), gBar(P(0, -0.42), P(1.65, -0.42), 0.13, D));        // longeron qui suit le câble
      for (const z of [-1.2, -0.4, 0.4, 1.2]) parts.push(gBar(P(z - 0.2, -0.24), P(z + 0.2, -0.24), 0.09, 0xd8a013), gBar(P(z, -0.42), P(z, -0.24), 0.08, D), gCyl(0.07, 0.07, 0.07, s * (hw - 0.19), top - 0.3 + dy(z), z, 0x2a2e35, 8));   // balanciers 2 à 2
      for (const z of [-1.5, -0.5, 0.5, 1.5]) parts.push(gBar([s * xa, yb - 0.05, z], P(z, -0.4), 0.05, D));
    }
    const mesh = new THREE.Mesh(mergeParts(parts), PYM); mesh.castShadow = true; this.own.push(mesh.geometry); mesh.userData.lift = this; this.pick.push(mesh); g.add(mesh);
    for (const s of [-1, 1]) for (let i = 0; i < 8; i++) {
      const o = new THREE.Mesh(sheaveGeo(), PYM), z = (i - 3.5) * 0.4; o.position.set(s * hw, top - 0.22 + dy(z), z); g.add(o); this.spin.push({ o, a: "x", k: (-s) / 0.22 });
      (this.rollers[this.pyl.length] ||= []).push({ o, z, y: o.position.y, side: -s });
    }
  }

  /* ---- Pylône 3S : tour en treillis à 4 pieds ; tout reste entre les deux voies pour laisser passer les cabines ---- */
  pylon3s(g, H, dy = () => 0) {
    const r = this.r, S = 0xb7bec7, D = 0x474d57, parts = [], n = Math.max(2, Math.round(H / 5)); g.userData.H = H;
    const wx = (y) => 3.4 - 2.1 * (y / H), wz = (y) => 3.0 - 1.9 * (y / H), Y = H - 0.6;
    const corner = (y, sx, sz) => [sx * wx(y), y, sz * wz(y)];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { parts.push(gBox(1.3, 0.8, 1.3, sx * wx(0), 0.2, sz * wz(0), 0x9a9fa6), gBar(corner(0, sx, sz), corner(Y, sx, sz), 0.38, S)); }
    for (let i = 0; i < n; i++) {
      const a = (Y * i) / n, b = (Y * (i + 1)) / n;
      for (const s of [-1, 1]) {
        parts.push(gBar(corner(b, -1, s), corner(b, 1, s), 0.16, S), gBar(corner(b, s, -1), corner(b, s, 1), 0.16, S));
        parts.push(gBar(corner(a, -1, s), corner(b, 1, s), 0.1, D), gBar(corner(a, 1, s), corner(b, -1, s), 0.1, D));
        parts.push(gBar(corner(a, s, -1), corner(b, s, 1), 0.1, D), gBar(corner(a, s, 1), corner(b, s, -1), 0.1, D));
      }
    }
    parts.push(gBox(2 * (r - 1.0), 0.6, 1.2, 0, H - 0.7, 0, S), gBox(3.6, 0.12, 3.2, 0, H - 0.2, 0, D));          // traverse et passerelle
    for (const x of [-1.8, 1.8]) parts.push(gBox(0.08, 0.08, 3.2, x, H + 0.9, 0, S), gBox(0.08, 1.1, 0.08, x, H + 0.35, -1.55, S), gBox(0.08, 1.1, 0.08, x, H + 0.35, 1.55, S));
    for (const s of [-1, 1]) {                            // sabots sous les porteurs, train de galets sous le tracteur
      for (const [a, b] of [[-3.5, 0], [0, 3.5]]) parts.push(gBar([s * (r - 0.14), H - 0.5 + dy(a), a], [s * (r - 0.14), H - 0.5 + dy(b), b], 0.2, D));
      for (const z of [-2.2, 0, 2.2]) parts.push(gBar([s * (r - 1.0), H - 0.7, z * 0.2], [s * r, H - 0.45, z], 0.14, D));
      for (const d of [-0.55, 0.55]) { for (const [a, b] of [[-2.8, 0], [0, 2.8]]) parts.push(gBar([s * r + d, H + 0.09 + dy(a), a], [s * r + d, H + 0.09 + dy(b), b], 0.15, S)); for (const z of [-2.4, 0, 2.4]) parts.push(gBox(Math.abs(d), 0.12, 0.2, s * r + d / 2, H - 0.3 + dy(z), z, D), gBox(0.1, 0.4, 0.2, s * r + d, H - 0.1 + dy(z), z, D)); }
    }
    const mesh = new THREE.Mesh(mergeParts(parts), PYM); mesh.castShadow = true; this.own.push(mesh.geometry); mesh.userData.lift = this; this.pick.push(mesh); g.add(mesh);
    for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const o = new THREE.Mesh(sheaveGeo(), PYM); o.position.set(s * r, H - 0.22 + dy((i - 3.5) * 0.55), (i - 3.5) * 0.55); g.add(o); this.spin.push({ o, a: "x", k: -s / 0.22 }); (this.rollers[this.pyl.length] ||= []).push({ o, z: (i - 3.5) * 0.55, y: o.position.y, side: -s }); }
  }

  /* ---- Renommage : réécrit l'étiquette des gares et l'enseigne du hangar ---- */
  fitText(c, txt, maxW, px) { let f = px; do { c.font = `700 ${f}px sans-serif`; f -= 2; } while (c.measureText(txt).width > maxW && f > 12); }
  drawLabel() {
    const { c, tex } = this._lab; c.fillStyle = "#0f2a5c"; c.fillRect(0, 0, 256, 64); c.strokeStyle = "#fff"; c.lineWidth = 4; c.strokeRect(2, 2, 252, 60);
    c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; this.fitText(c, this.name, 236, 38); c.fillText(this.name, 128, 34); tex.needsUpdate = true;
  }
  drawHangarSign() {
    const { c, tex } = this._hsign; c.fillStyle = "#000"; c.fillRect(0, 0, 384, 64); c.strokeStyle = "#2f6fb8"; c.lineWidth = 4; c.strokeRect(2, 2, 380, 60);
    c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; const t = "HANGAR " + this.name; this.fitText(c, t, 364, 34); c.fillText(t, 192, 34); tex.needsUpdate = true;
  }
  /* une texture par format et par remontée, partagée par toutes ses cabines et gares */
  nameTex(key, cw, ch) {
    const all = (this._names ||= {});
    if (!all[key]) {
      const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch; drawName(cv, this.name);
      const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4; const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      all[key] = { cv, tex, mat }; this.own.push(tex, mat);
    }
    return all[key].mat;
  }
  nameCabin(g) { g.traverse((c) => { const n = c.userData.nameSign; if (n) c.material = this.nameTex(n.join("x"), 512, Math.round((512 * n[1]) / n[0])); }); }
  /* couleur des cabines / sièges de cette remontée seulement (null = couleur d'origine) */
  get canPaint() { return ["chair", "cabin", "tram", "funi"].includes(this.T.kind); }
  setColor(hex) {
    if (!this.canPaint) return;
    this.color = hex || null;
    if (hex && !this._paint) { this._paint = new THREE.MeshStandardMaterial({ roughness: 0.45 }); this.own.push(this._paint); }
    if (hex) this._paint.color.set(hex);
    for (const o of this.veh) o.g.traverse((c) => {
      if (!c.isMesh) return; const base = c.userData.base || c.material;
      if (!PAINT.includes(base) && base !== M.red) return;
      c.userData.base = base; c.material = hex ? this._paint : base;
    });
  }
  setName(n) { n = String(n || "").trim().slice(0, 24); if (!n) return; this.name = n; this.custom = true; for (const n of Object.values(this._names || {})) { drawName(n.cv, this.name); n.tex.needsUpdate = true; } if (this._lab) this.drawLabel(); if (this._hsign) this.drawHangarSign(); }

  /* « tac-tac-tac » : un véhicule franchit un pylône (position relevée à l'image précédente) */
  passTick() {
    if (!lifthooks.clack || !this.pyl.length || this.v < 0.03 || this.brk || this.building) return;
    const lim = this.T.gap / 2 + 1.5, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), sp = this.T.speed * this.v;
    for (const o of this.veh) {
      if ((o.st && o.st !== "line") || o.fall) { o.pd = null; continue; }
      const p = o.g.position; if (!o.pd || o.pd.length !== this.pyl.length) o.pd = new Float32Array(this.pyl.length);
      for (let i = 0; i < this.pyl.length; i++) {
        const q = this.pyl[i], H = q.userData.H; if (!H) continue;
        const dx = p.x - q.position.x, dz = p.z - q.position.z, a = dx * sy + dz * cy, l = dx * cy - dz * sy, prev = o.pd[i]; o.pd[i] = a;
        if (prev !== 0 && Math.abs(a) < 6 && Math.abs(prev) < 6 && prev < 0 !== a < 0 && Math.abs(l) < lim) lifthooks.clack(q.position.x, q.position.y + H, q.position.z, sp);
      }
    }
  }

  /* ---- Gare fournie : quai, toit sur poteaux, poulie, pneus d'entraînement (gare débrayable) ---- */
  stationModel(g, set, end, hl) {
    const r = this.r, deb = set === "deb", R0 = deb ? 2.1 : 1.85, z0 = deb ? 4.2 : 1.5, sc = r / R0, half = { ts2: 0.6, ts4: 1.15, ts6: 1.7, cabin: 1.1, cabin3s: 1.7 }[this.T.model] || 1.2;
    const n = new THREE.Group(); n.scale.set(sc, hl / 4.3, sc); n.position.z = -end * z0 * sc; n.rotation.y = end < 0 ? Math.PI : 0;
    const P = R0 + (half + 0.9) / sc, Z = deb ? 6.7 : 4.2, own = (o) => { o.userData.lift = this; this.pick.push(o); return o; };
    n.add(own(pmesh(set, deb ? "GareDebrayable_Quai" : "GareFixe_Quai", PM.concrete)));
    if (deb) this.shell(n, P, Z, own);
    else n.add(own(pbox(2 * P + 0.8, 0.3, 2 * Z, PM.white, 0, 5.95, 0)), pbox(2 * P + 0.9, 0.12, 2 * Z + 0.1, PM.navy, 0, 5.77, 0));        // toit au-dessus du câble
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) n.add(own(pbox(0.3, deb ? 5.5 : 5.75, 0.3, PM.steel, sx * P, deb ? 2.75 : 2.87, sz * (Z - 0.4))));
    if (deb && this.T.s3) for (const nm of PARTS.deb.map((x) => x[0]).filter((x) => x.startsWith("Pneu"))) {
      const o = pmesh(set, nm, PM.rubber, true); o.position.x = (nm.includes("_L_") ? -1 : 1) * R0; n.add(o);     // pneus sous les pinces : leur vitesse = celle du véhicule en gare
      this.spin.push({ o, a: "x", k: 0.16 / (0.24 * sc) });
    } else if (!deb) {
      for (const nm of ["Poulie_Renvoi_L", "Poulie_Renvoi_R"]) { const o = pmesh(set, nm, PM.steel, true); o.position.x = (nm.endsWith("L") ? -1 : 1) * R0; n.add(o); this.spin.push({ o, a: "y", k: 1 / (0.45 * sc) }); }
      const cab = pmesh(set, "GareFixe_CabaneOperateur", PM.red); cab.position.x = -(P + 1.2) + 2.1; n.add(own(cab)); n.add(pmesh(set, "Tapis_Embarquement", PM.dark));
    }
    this.mechanism(n, { deb, end, R0, z0, P, Z, sc });
    this.casing(n, { end, R0, z0, P, Z });
    if (deb && !this.T.s3) this.tyreTrain(n, { R0, z0, Z });
    g.add(n);
  }

  shell(n, P, Z, own) {
    const wood = this.T.kind === "cabin", W = P + 0.6, N = 28, y0 = 4.75, H = this.T.s3 ? 3.9 : 2.95, L = Z + 0.25, R0 = 2.1;
    const prof = (t, k = 1) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 0.5) * W * k, y0 + Math.pow(Math.max(0, s), 0.7) * H * k]; };
    const lean = (y, z) => (z > 0 ? z + Math.max(0, y - y0) * 0.42 * (z / L) : z);        // face extérieure inclinée
    const geo = (pos) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute((pos.length / 3) * 2, 2)); g.computeVertexNormals(); return g; };
    const parts = [], glass = [];
    const quad = (a, b, c, d, col) => parts.push({ g: geo([...a, ...b, ...c, ...a, ...c, ...d]), col });
    const at = (t, z, k = 1) => { const [x, y] = prof(t, k); return [x, y, lean(y, z)]; };
    const strip = (a, b, z0, z1, col, k = 1) => quad(at(a, z0, k), at(b, z0, k), at(b, z1, k), at(a, z1, k), col);
    const BLACK = 0x161b22, BLUE = 0x3672cc, DARKBLUE = 0x2857a0, STEEL = 0x9aa3ad, TYRE = 0x121418;
    const planks = 12;
    for (let i = 0; i < N; i++) {                                      // capot : lames de bois (ou tôle grise), joints, neige au sommet, doublure sombre
      const a = (i / N) * Math.PI, b = ((i + 1) / N) * Math.PI, top = i >= 11 && i < 17;
      for (let j = 0; j < planks; j++) {
        const z0 = -L + (2 * L * j) / planks, z1 = -L + (2 * L * (j + 1)) / planks - 0.035, v = (j * 7 + (i >> 2)) % 3;
        strip(a, b, z0, z1, top ? (v ? 0xf2f6fb : 0xe4ecf5) : wood ? [0x956535, 0x9d6d3b, 0x8c5e31][v] : [0xc6cdd5, 0xd0d6dd, 0xbcc4cd][v]);
        strip(a, b, z1, z1 + 0.035, top ? 0xdce4ee : 0x3a2c1e);
      }
      strip(a, b, -L, L, 0x8e9aab, 0.945);
      for (const z of [-L, L]) {                                       // jonc noir épais sur les deux bouts
        quad(at(a, z, 1.035), at(b, z, 1.035), at(b, z, 0.93), at(a, z, 0.93), BLACK);
        strip(a, b, z - 0.11, z + 0.11, BLACK, 1.035);
      }
      for (const z of [-L * 0.33, L * 0.33]) strip(a, b, z - 0.02, z + 0.02, 0xeef3f8, 1.006);
    }
    for (const s of [-1, 1]) {
      parts.push(gBox(0.2, 0.3, 2 * L, s * W * 0.995, y0 - 0.02, 0, BLACK), gBox(0.05, 0.05, 2 * L, s * (W + 0.1), y0 + 0.16, 0, 0xdfe6ee));
      for (const [x, y] of [[P - 0.05, 5.5], [1.55, 5.82], [P - 0.05, 6.0]]) parts.push(gBox(0.16, 0.26, 2 * Z - 0.2, s * x, y, 0, BLUE), gBox(0.26, 0.05, 2 * Z - 0.2, s * x, y + 0.14, 0, DARKBLUE), gBox(0.26, 0.05, 2 * Z - 0.2, s * x, y - 0.14, 0, DARKBLUE));
      for (let z = -Z + 0.3; z < Z - 1.3; z += 1.2) parts.push(gBar([s * (P - 0.05), 5.5, z], [s * (P - 0.05), 6.0, z + 0.6], 0.07, BLUE), gBar([s * (P - 0.05), 6.0, z + 0.6], [s * (P - 0.05), 5.5, z + 1.2], 0.07, BLUE));
      // train de galets sur poutre inclinée à l'entrée de la ligne
      const a = [s * R0, 5.55, -Z - 0.55], b = [s * R0, 4.95, -Z + 2.3];
      if (this.T.s3 || !this.T.detach) { parts.push(gBar(a, b, 0.17, STEEL), gBar([s * R0, 6.0, -Z + 0.2], [s * R0, 5.3, -Z + 0.6], 0.13, STEEL), gBar([s * R0, 6.0, -Z + 2.2], [s * R0, 5.0, -Z + 2.0], 0.13, STEEL));
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.25) / 5.6, z = a[2] + (b[2] - a[2]) * t, y = a[1] + (b[1] - a[1]) * t - 0.3;
        const o = new THREE.Mesh(sheaveGeo(), PYM); o.position.set(s * R0, y, z); n.add(o); this.spin.push({ o, a: "x", k: (s * 1.2) / 0.22 });
        parts.push(gBox(0.07, 0.3, 0.09, s * (R0 - 0.13), y + 0.15, z, BLACK));
      }
      }
      for (let z = -Z + 2.8; this.T.s3 && z < Z - 2.9; z += 0.62) {                 // pneus du lanceur au-dessus du rail
        const t = new THREE.TorusGeometry(0.18, 0.085, 6, 12); t.rotateY(Math.PI / 2); t.translate(s * (R0 + 0.3), 5.02, z); parts.push({ g: t, col: TYRE }, gBox(0.2, 0.07, 0.07, s * (R0 + 0.42), 5.02, z, STEEL), gBox(0.05, 0.4, 0.05, s * (R0 + 0.52), 5.22, z, BLUE));
      }
    }
    for (let z = -Z + 0.5; z <= Z - 0.3; z += 1.3) parts.push(gBox(2 * P - 0.1, 0.13, 0.13, 0, 6.02, z, BLUE), gBox(0.12, 0.12, 0.6, 0, 6.0, z, DARKBLUE));
    for (const [rad, th, col] of [[R0 + 0.28, 0.075, 0xb3202a], [R0 + 0.1, 0.05, BLACK]]) { const g = new THREE.TorusGeometry(rad, th, 7, 28, Math.PI); g.rotateX(Math.PI / 2); g.translate(0, 4.72, 4.2); parts.push({ g, col }); }   // arceaux autour de la grande poulie

    /* verrière des deux pignons : vitres et quadrillage */
    for (const z of [-L + 0.14, L - 0.14]) {
      const base = 6.05;
      for (let i = 0; i < N; i++) {
        const [x0, ya] = prof((i / N) * Math.PI, 0.95), [x1, yb] = prof(((i + 1) / N) * Math.PI, 0.95), h0 = Math.max(base, ya), h1 = Math.max(base, yb);
        if (h0 === base && h1 === base) continue;
        glass.push(x0, base, lean(base, z), x1, base, lean(base, z), x1, h1, lean(h1, z), x0, base, lean(base, z), x1, h1, lean(h1, z), x0, h0, lean(h0, z));
      }
      const topAt = (x) => prof(Math.acos(Math.sign(x) * Math.pow(Math.min(1, Math.abs(x) / (W * 0.95)), 2)), 0.95)[1];
      for (let x = -W * 0.8; x <= W * 0.81; x += W * 0.229) { const t = topAt(x); if (t > base + 0.2) parts.push(gBar([x, base, lean(base, z)], [x, t, lean(t, z)], 0.07, STEEL)); }
      for (const y of [base, 6.8]) { let x = 0; while (x < W && topAt(x + 0.1) > y) x += 0.1; parts.push(gBar([-x, y, lean(y, z)], [x, y, lean(y, z)], y === base ? 0.2 : 0.07, y === base ? BLACK : STEEL)); }
      parts.push(gBar([-0.9, 6.05, lean(6.05, z)], [-0.2, 5.0, z - Math.sign(z) * 0.1], 0.16, STEEL), gBar([0.9, 6.05, lean(6.05, z)], [0.2, 5.0, z - Math.sign(z) * 0.1], 0.16, STEEL));
    }
    const g0 = geo(glass); this.own.push(g0); n.add(new THREE.Mesh(g0, SHELL_GLASS));

    /* colonne centrale, auvent bas avec réglettes, échelle, panneau d'interdiction */
    const cz = 4.2;
    parts.push(gCyl(0.3, 0.26, 4.0, 0, 2.4, cz, 0x8d96a2), gCyl(0.42, 0.34, 0.3, 0, 0.55, cz, STEEL), gCyl(0.34, 0.34, 0.12, 0, 4.35, cz, BLACK));
    const slab = (w, len, th, y, col, zc) => {
      const s = new THREE.Shape(), x = w / 2, l = len / 2, r = 0.55;
      s.moveTo(-x + r, -l); s.lineTo(x - r, -l); s.quadraticCurveTo(x, -l, x, -l + r); s.lineTo(x, l - r); s.quadraticCurveTo(x, l, x - r, l); s.lineTo(-x + r, l); s.quadraticCurveTo(-x, l, -x, l - r); s.lineTo(-x, -l + r); s.quadraticCurveTo(-x, -l, -x + r, -l);
      const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 6 }); g.rotateX(Math.PI / 2); g.translate(0, y + th, zc); parts.push({ g: g.index ? g.toNonIndexed() : g, col });
    };
    const len = Z + 2.6, mid = cz + 1.1 - len / 2;
    slab(2.55, len, 0.13, 3.55, 0xcfd6de, mid); slab(2.68, len + 0.13, 0.05, 3.57, 0x1d232c, mid); slab(2.5, len - 0.1, 0.06, 3.69, 0xf3f7fb, mid);
    for (let z = mid - len / 2 + 0.7; z < mid + len / 2 - 0.5; z += 0.95) for (const x of [-0.65, 0.65]) { const lamp = new THREE.Mesh(BOXG, LAMP); lamp.scale.set(0.07, 0.025, 0.55); lamp.position.set(x, 3.54, z); n.add(lamp); }
    for (const x of [-0.19, 0.19]) parts.push(gBox(0.04, 3.3, 0.04, x, 2.05, cz - 0.4, STEEL));
    for (let y = 0.6; y < 3.6; y += 0.28) parts.push(gBox(0.4, 0.03, 0.03, 0, y, cz - 0.4, STEEL));
    const disc = (r, y, z, col) => { const g = new THREE.CylinderGeometry(r, r, 0.02, 20); g.rotateX(Math.PI / 2); g.translate(0, y, z); parts.push({ g, col }); };
    parts.push(gBox(0.55, 0.62, 0.02, 0, 2.3, cz - 0.45, 0xf5f7fa)); disc(0.22, 2.34, cz - 0.465, 0xd8323b); disc(0.165, 2.34, cz - 0.477, 0xf5f7fa); disc(0.04, 2.45, cz - 0.49, 0x161b22);
    parts.push(gBox(0.07, 0.17, 0.02, 0, 2.31, cz - 0.49, 0x161b22), gBar([-0.14, 2.48, cz - 0.5], [0.14, 2.2, cz - 0.5], 0.035, 0xd8323b));

    /* quai : bardage bois vertical, bord enneigé, garde-corps tubulaires, massif béton */
    const edge = Math.max(3.14, this.T.model === "ts6" ? 3.46 : 0);
    const rail = (pts, r, col) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.08), pts.length * 8, r, 6); parts.push({ g: g.index ? g.toNonIndexed() : g, col }); };
    for (const s of [-1, 1]) {
      for (let z = -7, i = 0; z <= 7; z += 0.17, i++) parts.push(gBox(0.1, 0.78, 0.11, s * (edge + 0.14), 0.03 + (i % 3) * 0.008, z, [0x6e4a2a, 0x7d5632, 0x5f3f24][i % 3]));
      parts.push(gBox(edge - 3.2 + 0.3, 0.1, 14, s * (3.2 + (edge - 3.2) / 2), 0.36, 0, 0x8f98a5));
      for (let i = 0; i < 9; i++) { const g = new THREE.SphereGeometry(1, 9, 5); g.scale(0.19, 0.085 + (i % 3) * 0.02, 0.62 + (i % 2) * 0.2); g.translate(s * (edge + 0.1), 0.43, -6.2 + i * 1.55); parts.push({ g, col: 0xf6f9fd }); }
      for (const [a, b] of [[-6.6, -2.4], [-1.6, 2.4], [3.2, 6.6]]) {
        for (const y of [1.18, 0.82]) rail([[s * (edge - 0.02), 0.4, a], [s * (edge - 0.02), y - 0.1, a], [s * (edge - 0.02), y, a + 0.16], [s * (edge - 0.02), y, b - 0.16], [s * (edge - 0.02), y - 0.1, b], [s * (edge - 0.02), 0.4, b]], 0.032, 0xcdd5de);
        for (let z = a + 0.7; z < b - 0.3; z += 0.7) parts.push(gCyl(0.02, 0.02, 0.78, s * (edge - 0.02), 0.79, z, 0xb6bfc9, 6));
      }
      parts.push(gBox(0.95, 0.04, 2 * Z - 1.6, s * 0.95, 0.43, 0, 0x1b1e24), gBox(0.09, 0.05, 2 * Z - 1.6, s * 1.5, 0.44, 0, 0xf2c014), gBox(0.05, 0.05, 2 * Z - 1.6, s * 0.42, 0.44, 0, STEEL));
      for (let z = -Z + 1; z < Z - 1; z += 0.36) parts.push(gBox(0.9, 0.05, 0.05, s * 0.95, 0.44, z, 0x454b55));
    }
    for (let x = -edge; x <= edge; x += 0.17) parts.push(gBox(0.11, 0.72, 0.1, x, 0.03, 7.06, 0x6e4a2a));
    parts.push(gBox(2 * edge, 0.09, 0.3, 0, 0.42, 6.95, 0xf6f9fd));
    for (const s of [-1, 1]) parts.push(gBox(1.3, 0.34, 1.3, s * (edge + 1.05), 0.12, 5.4, 0x7b838e), gCyl(0.36, 0.36, 0.12, s * (edge + 1.05), 0.34, 5.4, 0x3a4049, 14), gBox(0.16, 0.4, 0.1, s * (edge + 1.05), 0.55, 5.4, STEEL));

    /* mât météo sur le toit (anémomètre qui tourne) et caméra */
    const mz = -L * 0.3, mt = y0 + H;
    parts.push(gCyl(0.035, 0.035, 1.3, 0.6, mt + 0.6, mz, STEEL, 6), gBox(0.9, 0.04, 0.04, 0.6, mt + 1.15, mz, STEEL), gBox(0.26, 0.14, 0.02, 0.15, mt + 1.17, mz, BLACK), gBox(0.04, 0.04, 0.5, 0.15, mt + 1.17, mz, STEEL));
    const cups = [gBox(0.46, 0.02, 0.02, 0, 0, 0, BLACK), gBox(0.02, 0.02, 0.46, 0, 0, 0, BLACK)];
    for (const [x, z] of [[0.23, 0], [-0.23, 0], [0, 0.23], [0, -0.23]]) { const g = new THREE.SphereGeometry(0.065, 8, 6); g.translate(x, 0, z); cups.push({ g, col: BLACK }); }
    const an = new THREE.Mesh(mergeParts(cups), PYM); an.position.set(1.05, mt + 1.24, mz); n.add(an); this.own.push(an.geometry); this.spin.push({ o: an, a: "y", k: 1.6 });
    parts.push(gBar([W * 0.8, y0 - 0.1, -L + 0.2], [W * 0.8, y0 - 0.55, -L - 0.1], 0.07, STEEL), gBox(0.16, 0.14, 0.42, W * 0.8, y0 - 0.62, -L - 0.1, 0xe8edf2), gBox(0.09, 0.08, 0.03, W * 0.8, y0 - 0.62, -L - 0.32, BLACK));

    if (this.T.s3) {                                                  // façades vitrées sur l'arrière du terminal, bandeau bois, escalier d'accès
      const x = edge + 0.3, z0 = -1.5, z1 = Z - 0.5, len = z1 - z0, mid = (z0 + z1) / 2;
      for (const sd of [-1, 1]) {
        const wall = new THREE.BoxGeometry(0.04, 3.9, len); this.own.push(wall); const w = new THREE.Mesh(wall, SHELL_GLASS); w.position.set(sd * x, 2.45, mid); n.add(w);
        for (let z = z0; z <= z1 + 0.01; z += len / 6) parts.push(gBox(0.09, 4.0, 0.07, sd * x, 2.45, z, 0x8d96a2));
        for (const y of [0.5, 2.5, 3.6]) parts.push(gBox(0.11, 0.07, len, sd * x, y, mid, 0x8d96a2));
        for (let z = z0, i = 0; z < z1 - 0.05; z += 0.4, i++) parts.push(gBox(0.1, 0.55, Math.min(0.37, z1 - z), sd * x, 4.55, z + Math.min(0.37, z1 - z) / 2, [0x956535, 0x9d6d3b, 0x8c5e31][i % 3]));
      }
      for (let i = 0; i < 4; i++) parts.push(gBox(2.6, 0.1 * (4 - i), 0.34, 0, 0.05 * (4 - i) - 0.05, 7.25 + i * 0.34, 0x7b838e));
    }
    const g = mergeParts(parts); this.own.push(g); const o = new THREE.Mesh(g, SHELL); o.castShadow = o.receiveShadow = true; n.add(own(o));
    const tm = this.nameTex("station", 512, 64), pg = new THREE.PlaneGeometry(4.6, 0.58);       // nom de la remontée sur les flancs de gare
    this.own.push(pg);
    for (const s of [-1, 1]) { const t = new THREE.Mesh(pg, tm); t.position.set(s * (W * 1.0 + 0.04), 5.65, 0.8); t.rotation.y = (s * Math.PI) / 2; n.add(t); }
  }

  /* ---- Mécanique visible à pied sous le toit : moteur et frein (gare haute), vérins de tension (gare basse),
     rayons de la poulie, transmission des pneus et galets de compression. Affichée seulement de près. ---- */
  mechanism(n, { deb, end, R0, z0, P, Z, sc }) {
    const d = new THREE.Group(), parts = [], r = this.r, D = 0x474d57, S = 0xb7bec7, Y = 0xe0a81c, B = 0x2563a8, C = 0xe8edf2, Rd = 0xc8323b;
    const cylZ = (rad, len, x, y, z, col) => { const g = new THREE.CylinderGeometry(rad, rad, len, 14); g.rotateX(Math.PI / 2); g.translate(x, y, z); return { g, col }; };
    const spinner = (geoParts, x, y, z, axis, k) => { const o = new THREE.Mesh(mergeParts(geoParts), MECH); o.position.set(x, y, z); d.add(o); this.own.push(o.geometry); this.spin.push({ o, a: axis, k }); return o; };
    for (const x of [-0.75, 0.75]) parts.push(gBox(0.2, 0.22, 2 * Z - 0.4, x, 5.6, 0, D));                 // poutres porteuses
    for (const z of [-Z + 0.6, 0, z0, Z - 0.4]) parts.push(gBox(2 * P, 0.16, 0.16, 0, 5.64, z, D));
    parts.push(gCyl(0.16, 0.16, 1.3, 0, 4.9, z0, C));                                                        // arbre de la grande poulie
    const rim = new THREE.TorusGeometry(R0 - 0.1, 0.11, 8, 40); rim.rotateX(Math.PI / 2);          // grande poulie : jante + rayons, on voit à travers
    const spokes = [{ g: rim, col: S }]; for (let i = 0; i < 6; i++) { const g = new THREE.BoxGeometry(0.13, 0.1, R0 * 2 - 0.3); g.rotateY((i * Math.PI) / 6); spokes.push({ g, col: i % 3 === 0 ? Y : S }); }
    spokes.push(gCyl(0.34, 0.34, 0.22, 0, 0, 0, D));
    spinner(spokes, 0, deb && !this.T.s3 ? 4.74 : 4.32, z0, "y", 1 / r);
    if (end > 0) {                                        // gare motrice : réducteur, moteur électrique, frein à disque
      parts.push(gBox(1.0, 0.62, 0.95, 0, 5.12, z0, B), gBox(1.12, 0.08, 1.07, 0, 5.45, z0, D));
      parts.push(cylZ(0.11, 0.7, 0, 5.12, z0 - 0.8, C), cylZ(0.4, 1.1, 0, 5.12, z0 - 1.9, Y));
      for (let i = 0; i < 6; i++) parts.push(cylZ(0.44, 0.05, 0, 5.12, z0 - 2.35 + i * 0.18, D));
      parts.push(gBox(0.95, 0.1, 2.6, 0, 4.66, z0 - 1.5, D), gBox(0.18, 0.3, 0.24, 0.42, 5.12, z0 - 0.82, Rd), gBox(0.3, 0.22, 0.5, 0.45, 4.6, z0 + R0 - 0.2, Rd));
      spinner([cylZ(0.42, 0.07, 0, 0, 0, C), gBox(0.1, 0.7, 0.09, 0, 0, 0, D), gBox(0.7, 0.1, 0.09, 0, 0, 0, D)], 0, 5.12, z0 - 0.82, "z", 14 / r);
    } else {                                              // gare retour-tension : chariot tiré par deux vérins
      parts.push(gBox(1.7, 0.3, 0.9, 0, 5.05, z0, B));
      for (const x of [-0.55, 0.55]) parts.push(cylZ(0.16, 1.7, x, 5.05, z0 - 2.9, Y), cylZ(0.075, 1.7, x, 5.05, z0 - 1.25, C), gBox(0.4, 0.45, 0.25, x, 5.15, z0 - 3.8, D));
      parts.push(gBox(0.55, 0.45, 0.35, 0, 5.2, z0 - 3.4, Rd), gBar([0.2, 5.2, z0 - 3.4], [0.55, 5.05, z0 - 2.9], 0.06, D), gBar([-0.2, 5.2, z0 - 3.4], [-0.55, 5.05, z0 - 2.9], 0.06, D));
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {                       // galets de compression à l'entrée de la gare
        const z = -Z + 0.5 + i * 0.55;
        spinner([{ g: sheaveGeo().clone(), col: 0x2a2e35 }], s * R0, 4.3 + 0.27, z, "x", (s * sc) / 0.22);
        parts.push(gBar([s * (R0 - 0.2), 4.57, z], [s * 0.75, 5.55, z], 0.07, D));
      }
      parts.push(gBox(0.08, 0.14, 2.3, s * (R0 - 0.18), 4.57, -Z + 1.32, D));
      if (deb && this.T.s3) {                             // transmission : une poulie par pneu, reliées par des courroies
        const zs = PARTS.deb.map((x) => x[0]).filter((x) => x.startsWith("Pneu") && x.includes("_L_")).map((x) => part("deb", x).c.z);
        zs.forEach((z, i) => {
          spinner([{ g: new THREE.CylinderGeometry(0.19, 0.19, 0.09, 14).rotateZ(Math.PI / 2), col: C }, gBox(0.11, 0.3, 0.05, 0, 0, 0, D)], s * (R0 - 0.2), 4.95, z, "x", 0.8 / sc);
          parts.push(gBar([s * (R0 - 0.2), 4.95, z], [s * R0, 4.36, z], 0.07, D), gBar([s * (R0 - 0.2), 4.95, z], [s * 0.75, 5.55, z], 0.08, S));
          if (i) for (const o of [-0.19, 0.19]) parts.push(gBar([s * (R0 - 0.2), 4.95 + o, zs[i - 1]], [s * (R0 - 0.2), 4.95 + o, z], 0.035, 0x15171c));
        });
      }
    }
    parts.push(gBox(0.5, 1.5, 0.9, -P + 0.1, 0.75 + 0.4, Z - 1.3, 0xdfe4ea), gBox(0.04, 0.12, 0.12, -P + 0.37, 1.6, Z - 1.5, 0x1fa64a), gBox(0.04, 0.12, 0.12, -P + 0.37, 1.6, Z - 1.2, Rd));   // armoire électrique
    for (const x of [-1.3, 1.3]) { const lamp = new THREE.Mesh(BOXG, LAMP); lamp.scale.set(0.14, 0.05, 2 * Z - 2); lamp.position.set(x, 5.68, 0); d.add(lamp); }   // réglettes sous le toit
    const m = new THREE.Mesh(mergeParts(parts), MECH); this.own.push(m.geometry); d.add(m); n.add(d); this.details.push(d);
  }

  /* capot sous la mécanique : d'en bas on ne voit que le rail et le câble ; l'échelle monte sur la passerelle, d'où on voit tout */
  casing(n, { end, R0, z0, P, Z }) {
    const y = this.T.s3 ? 5.16 : 4.66, x = R0 + 0.55, lz = Z - 0.75, S = 0xb7bec7, parts = [];
    const in0 = x - 0.05, out = P - 0.3, mid = (in0 + out) / 2, wide = out - in0;                  // passerelle ouverte : la mécanique reste visible
    for (let z = -Z + 0.4; z < Z - 0.3; z += 0.55) parts.push(gBox(wide, 0.025, 0.06, mid, y, z, 0x8f98a5));
    for (const xx of [in0, out]) parts.push(gBox(0.06, 0.09, 2 * Z - 0.6, xx, y - 0.04, 0, 0x1d232c));
    parts.push(gBox(0.04, 0.04, 2 * Z - 0.6, in0, y + 0.95, 0, 0xf2c014));
    for (let z = -Z + 0.4; z <= Z - 0.4; z += 1.5) parts.push(gBox(0.035, 0.95, 0.035, in0, y + 0.47, z, 0xf2c014));
    parts.push(gBox(P - out + 0.1, 0.07, 0.9, (P + out) / 2 - 0.05, y, lz - 0.2, 0x8f98a5));      // palier en haut de l'échelle
    for (const dx of [-0.28, 0.02]) parts.push(gBox(0.05, y + 1.0, 0.05, P + dx, (y + 1.0) / 2, lz, S));
    for (let h = 0.5; h < y; h += 0.33) parts.push(gBox(0.3, 0.035, 0.035, P - 0.13, h, lz, 0xf2c014));
    const g = mergeParts(parts); this.own.push(g); const o = new THREE.Mesh(g, SHELL); o.receiveShadow = true; o.userData.lift = this; this.pick.push(o); n.add(o);
        (this.climbs ||= []).push({ n, y: y + 0.04, foot: new THREE.Vector3(P - 0.13, 0, lz - 0.5), top: new THREE.Vector3(mid, 0, lz - 0.8), x0: in0 + 0.15, x1: out - 0.1, z0: -Z + 0.5, z1: Z - 0.5 });
  }

  /* ---- Train de pneus des gares débrayables : il freine la cabine à l'arrivée, la fait tourner, puis la relance.
     Chaque pneu suit la hauteur de la pince, tourne à sa propre vitesse et entraîne le suivant par courroie. ---- */
  tyreTrain(n, { R0, z0, Z }) {
    const X = R0 - 0.17, pts = [];                                        // position locale (x, z), côté, angle
    for (let z = -Z + 0.35; z < z0 - 0.1; z += 0.44) for (const s of [-1, 1]) pts.push({ x: s * X, z, yaw: s < 0 ? Math.PI : 0 });
    const N = Math.round((Math.PI * X) / 0.44);
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI; pts.push({ x: Math.cos(a) * X, z: z0 + Math.sin(a) * X, yaw: -a }); }
    this.trains ||= []; this.trains.push({ n, pts, ready: false });
  }
  buildTrain(t) {
    const { n, pts } = t, red = this.T.kind === "chair", FRAME = red ? 0xb3202a : 0x2857a0, parts = [];
    n.updateWorldMatrix(true, false);
    const c = new THREE.Vector3().setFromMatrixPosition(n.matrixWorld), isA = Math.hypot(c.x - this.A.x, c.z - this.A.z) < Math.hypot(c.x - this.B.x, c.z - this.B.z), C = isA ? this.A : this.B;
    const cable = this.at(new THREE.Vector3(), isA ? 0 : this.L, 0).y, w = new THREE.Vector3(), ax = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), tr = new THREE.Vector3();
    for (const p of pts) {
      w.set(p.x, 0, p.z).applyMatrix4(n.matrixWorld); w.x -= C.x; w.z -= C.z;
      const qp = w.x * this.perp.x + w.z * this.perp.z, qf = w.x * this.fwd.x + w.z * this.fwd.z, into = isA ? qf : -qf;   // distance parcourue vers la ligne
      const drop = this.grip(Math.max(0, into) + (Math.PI * this.r) / 2).drop, turnF = into < 0 ? qf : 0;
      tr.copy(this.fwd).multiplyScalar(qp).addScaledVector(this.perp, -turnF).normalize();                                   // sens de marche sous ce pneu
      ax.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw)).transformDirection(n.matrixWorld);
      p.dir = Math.sign(tr.dot(ax.cross(down))) || 1;
      p.spd = 0.16 + 0.84 * Math.min(1, Math.max(0, 1 - drop / DROP));                                                       // rapide côté ligne, lent sur le quai
      w.set(p.x, 0, p.z).applyMatrix4(n.matrixWorld); w.y = cable - drop + 0.52; p.y = n.worldToLocal(w).y; p.a = Math.random() * 6;
    }
    /* châssis : longerons, suspentes des axes et courroies d'un pneu au suivant */
    const inner = (p, d, dy) => [p.x - d * Math.cos(p.yaw), p.y + dy, p.z + d * Math.sin(p.yaw)];   // décalé vers le centre de la gare
    const rows = [pts.filter((p) => p.yaw === 0 && p.x > 0), pts.filter((p) => p.yaw === Math.PI), pts.filter((p) => p.yaw <= 0 && p.z >= pts[pts.length - 1].z - 0.01)];
    for (const row of rows) for (let i = 0; i < row.length; i++) {
      const p = row[i], q = row[i - 1];
      parts.push(gBar(inner(p, 0.16, 0), inner(p, 0.36, 0.42), 0.06, FRAME), gCyl(0.035, 0.035, 0.02, ...inner(p, 0.16, 0), 0xb7bec7, 6));
      if (!q) continue;
      parts.push(gBar(inner(q, 0.36, 0.42), inner(p, 0.36, 0.42), 0.12, FRAME), gBar(inner(q, 0.36, 0.62), inner(p, 0.36, 0.62), 0.07, FRAME));
      for (const o of [-0.085, 0.085]) parts.push(gBar(inner(q, 0.11, o), inner(p, 0.11, o), 0.022, 0x14161a));
      if (i % 3 === 0) parts.push(gBar(inner(p, 0.36, 0.42), inner(p, 0.36, 0.95), 0.08, FRAME), gBar(inner(p, 0.36, 0.95), inner(q, 0.36, 0.42), 0.04, 0xb7bec7));
    }
    const g = mergeParts(parts); this.own.push(g); const m = new THREE.Mesh(g, MECH); m.userData.lift = this; this.pick.push(m); n.add(m); t.frame = m;
    const tg = tyreGeo(); this.own.push(tg);
    t.im = new THREE.InstancedMesh(tg, MECH, pts.length); t.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); n.add(t.im);
    t.ready = true; this.spinTrain(t, 0);
    t.im.computeBoundingSphere();
  }
  spinTrain(t, move) {
    const M4 = _m4, q = _q4, qx = _qx;
    t.pts.forEach((p, i) => {
      p.a = (p.a + (move * p.spd * p.dir) / 0.23) % (Math.PI * 2);          // 0,23 m : rayon réel du pneu
      q.setFromAxisAngle(_yAxis, p.yaw).multiply(qx.setFromAxisAngle(_xAxis, p.a));
      t.im.setMatrixAt(i, M4.compose(_p4.set(p.x, p.y, p.z), q, _one));
    });
    t.im.instanceMatrix.needsUpdate = true;
  }
  trainStep(move) {                                    // construit à l'approche, caché au loin (la fluidité sur téléphone)
    const e = lifthooks.eye, far = TEL ? 110 : 220;
    for (const t of this.trains || []) {
      if (!t.center) { t.n.updateWorldMatrix(true, false); t.center = new THREE.Vector3().setFromMatrixPosition(t.n.matrixWorld); t.center.y += 4.5; }
      const d = e ? Math.hypot(e.x - t.center.x, e.y - t.center.y, e.z - t.center.z) : 0;
      if (t.ready) t.im.visible = t.frame.visible = d < far;
      if (d >= far) continue;
      if (!t.ready) this.buildTrain(t); else if (d < 80) this.spinTrain(t, move);
    }
  }

  /* ---- Portillons de la file (gare de départ) et tapis d'embarquement des 6 places ---- */
  buildGates() {
    const T = this.T, k = T.kind; if (k !== "chair" && k !== "cabin") return;
    const f = this.fwd, p = this.perp, r = this.r, A = this.A, q0 = (this.queueStart = Math.max(4.6, r + 3.2));
    const at = (back, side, y = 0) => { const x = A.x - f.x * back + p.x * side, z = A.z - f.z * back + p.z * side; return new THREE.Vector3(x, this.h(x, z) + y, z); };
    const parts = [], yaw = this.yaw, post = (back, side) => { const a = at(back, side); parts.push(gCyl(0.05, 0.05, 1.1, a.x, a.y + 0.55, a.z, 0xb7bec7, 8), gCyl(0.09, 0.09, 0.06, a.x, a.y + 1.12, a.z, 0x2563a8, 8)); };
    this.gates = [];
    for (let i = 0; i <= 5; i++) {
      const side = i - 2.5, b = q0 - 0.65; post(b, side);
      for (let j = 0; j < 4; j++) { post(b + 1.3 * (j + 1), side); parts.push(gBar(at(b + 1.3 * j, side, 0.92).toArray(), at(b + 1.3 * (j + 1), side, 0.92).toArray(), 0.035, i % 5 ? 0x2563a8 : 0xd8323b)); }
      if (i === 5) continue;
      const box = at(b, side + 0.08); parts.push(gBox(0.16, 0.5, 0.3, box.x, box.y + 0.75, box.z, 0x1d232c));
      const wing = new THREE.Group(); wing.position.copy(at(b, side + 0.08)); const base = Math.atan2(-p.z, p.x); wing.rotation.y = base;
      const wg = mergeParts([gBox(0.82, 0.05, 0.05, 0.43, 0.95, 0, 0xd8323b), gBox(0.82, 0.05, 0.05, 0.43, 0.6, 0, 0xd8323b), gBox(0.05, 0.4, 0.05, 0.83, 0.775, 0, 0xd8323b), gBox(0.5, 0.18, 0.02, 0.45, 0.775, 0, 0xe8edf2)]); this.own.push(wg);
      wing.add(new THREE.Mesh(wg, PYM)); this.group.add(wing); this.gates.push({ o: wing, base, side: side + 0.5, t: 0, a: 0 });
    }
    const g = mergeParts(parts); this.own.push(g); const m = new THREE.Mesh(g, PYM); m.castShadow = true; this.group.add(m);
    if ((this.key === "tsd6" || this.key === "tmx") && this.id % 2 === 1) {                     // tapis d'embarquement (une gare sur deux)
      const cv = document.createElement("canvas"); cv.width = 32; cv.height = 64; const c = cv.getContext("2d");
      c.fillStyle = "#181b20"; c.fillRect(0, 0, 32, 64); c.fillStyle = "#555d69"; c.fillRect(0, 0, 32, 7);
      const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set(1, 6);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), len = 3.4, mid = at(r + 0.9, 0), top = this.h(A.x, A.z) + 0.47;
      const bg = new THREE.BoxGeometry(4.6, 0.5, len), belt = new THREE.Mesh(bg, [M.dark, M.dark, mat, M.dark, M.dark, M.dark]);
      belt.position.set(mid.x, top - 0.25, mid.z); belt.rotation.y = yaw; belt.receiveShadow = true; this.group.add(belt); this.own.push(bg, mat, tex);
      for (const s of [-1, 1]) { const eg = new THREE.BoxGeometry(0.14, 0.09, len), e = new THREE.Mesh(eg, M.orange); e.position.set(mid.x + p.x * s * 2.36, top, mid.z + p.z * s * 2.36); e.rotation.y = yaw; this.group.add(e); this.own.push(eg); }
      this.belt = tex;
    }
  }
  openGate(side) { let best = null; for (const g of this.gates || []) if (!best || Math.abs(g.side - side) < Math.abs(best.side - side)) best = g; if (best) best.t = 1.4; }
  gateStep(dt) {
    for (const g of this.gates || []) { g.t = Math.max(0, g.t - dt); g.a += ((g.t > 0 ? 1.45 : 0) - g.a) * Math.min(1, dt * 8); g.o.rotation.y = g.base + g.a; }
    if (this.belt) this.belt.offset.y = (this.belt.offset.y + dt * this.v * 1.4) % 1;
  }

  /* ---- Hangar : télésièges débrayables et cabines se rangent petit à petit (rail de garage), puis ressortent ---- */
  buildHangar() {
    const T = this.T, k = T.kind, N = this.veh.length, half = { ts2: 0.6, ts4: 1.15, ts6: 1.7, cabin: 1.1, cabin3s: 1.7 }[T.model] || 1.2;
    const R = 2.2, sf = 11, X0 = this.r, w = T.sw || 12;                    // rayon des virages, rail de raccordement, ligne de descente
    const rowSp = half * 2 + 0.9, zsp = T.s3 ? 5.2 : k === "cabin" || T.mix ? 3.2 : 1.15;
    const xr0 = Math.max(w / 2 + 2.4, X0 + 2 * R + 0.6), C = Math.floor(30 / zsp) + 1, rows = Math.ceil(N / C);
    const zFar = sf - R - 0.6 - (C - 1) * zsp;
    const p0 = this.line[0], p1 = this.at(new THREE.Vector3(), Math.min(30, this.L * 0.5), 0);
    const pitch = Math.atan2(p1.y - p0.y, Math.hypot(p1.x - p0.x, p1.z - p0.z));
    const hg = new THREE.Group();                                           // repère du hangar : suit la pente de la ligne
    hg.position.copy(p0); hg.rotation.order = "YXZ"; hg.rotation.y = this.yaw; hg.rotation.x = 0;      // hangar de niveau : le terrain est aplani dessous
    this.group.add(hg); hg.updateMatrixWorld(true);
    const H = (this.hall = { hg, R, sf, X0, rows, C, slots: [] });
    const q = (Math.PI * R) / 2;
    for (let i = 0; i < rows; i++) for (let j = 0; j < C && H.slots.length < N; j++) {
      const xr = xr0 + i * rowSp, zs = zFar + j * zsp, Lf = xr - X0 - 2 * R, Ld = sf - R - zs;
      H.slots.push({ xr, zs, q, Lf, Ld, tot: 2 * q + Lf + Ld, o: null, row: i, j });
    }
    H.outOrder = H.slots.slice().sort((a, b) => a.row - b.row || b.j - a.j);
    this.uDiv = 2 * this.L + Math.PI * this.r - (sf + R); this.uMerge = 2 * this.L + Math.PI * this.r - (sf - R); this.sMerge = sf - R;

    /* bâtiment : toit, parois vitrées, piliers, enseigne, rails de garage */
    const xMin = xr0 - rowSp / 2 - 0.8, xMax = xr0 + (rows - 1) * rowSp + rowSp / 2 + 0.8, zMin = zFar - 1.5, zMax = sf + 3.2;
    const wid = xMax - xMin, len = zMax - zMin, cx = (xMin + xMax) / 2, cz = (zMin + zMax) / 2;
    { const w0 = hg.localToWorld(new THREE.Vector3(cx, 0, cz)); this.pad = this.h.level?.(w0.x, w0.z, this.yaw, wid / 2 + 0.5, len / 2 + 0.5, p0.y - (T.s3 ? 4.87 : 4.62), 8); }   // plate-forme sous le hangar
    const wh = T.s3 ? 7 : 6.2, wy = T.s3 ? -1.95 : -1.55, deco = [gBox(wid + 0.5, 0.16, len + 0.5, cx, 1.42, cz, 0x1b212a), gBox(wid + 0.4, 0.16, len + 0.4, cx, 2.06, cz, 0x1b212a), gBox(wid + 0.1, 0.08, len + 0.1, cx, 2.2, cz, 0xf4f8fc)];
    for (let z = zMin, i = 0; z < zMax - 0.05; z += 0.6, i++) for (const x of [xMin - 0.18, xMax + 0.18]) deco.push(gBox(0.08, 0.5, Math.min(0.57, zMax - z), x, 1.74, z + Math.min(0.57, zMax - z) / 2, [0x956535, 0x9d6d3b, 0x8c5e31][i % 3]));
    for (let x = xMin, i = 0; x < xMax - 0.05; x += 0.6, i++) for (const z of [zMin - 0.18, zMax + 0.18]) deco.push(gBox(Math.min(0.57, xMax - x), 0.5, 0.08, x + Math.min(0.57, xMax - x) / 2, 1.74, z, [0x956535, 0x9d6d3b, 0x8c5e31][i % 3]));
    for (let z = zMin; z <= zMax; z += len / Math.ceil(len / 2.2)) deco.push(gBox(0.12, wh, 0.09, xMax + 0.04, wy, z, 0x8d96a2));
    for (let x = xMin; x <= xMax; x += wid / Math.ceil(wid / 2.2)) deco.push(gBox(0.09, wh, 0.12, x, wy, zMin - 0.04, 0x8d96a2));
    for (const y of [wy - wh / 2, wy, wy + wh / 2 - 0.05]) deco.push(gBox(0.14, 0.09, len, xMax + 0.04, y, cz, 0x8d96a2), gBox(wid, 0.09, 0.14, cx, y, zMin - 0.04, 0x8d96a2));
    const dg = mergeParts(deco); this.own.push(dg); const dm = new THREE.Mesh(dg, SHELL); dm.castShadow = true; hg.add(dm);
    hg.add(box(0.06, wh, len, SHELL_GLASS, xMax, wy, cz), box(wid, wh, 0.06, SHELL_GLASS, cx, wy, zMin));
    const cv = document.createElement("canvas"); cv.width = 384; cv.height = 64;
    const c = cv.getContext("2d");
    c.fillStyle = "#000"; c.fillRect(0, 0, 384, 64); c.strokeStyle = "#2f6fb8"; c.lineWidth = 4; c.strokeRect(2, 2, 380, 60);
    const htex = new THREE.CanvasTexture(cv); this._hsign = { c, tex: htex }; this.drawHangarSign();
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: htex, depthWrite: false }));
    sign.scale.set(10, 1.7, 1); sign.position.set(cx, 3.6, cz); hg.add(sign); this.own.push(sign.material.map);
    const px = [xMin + 0.3, xMax - 0.3]; for (let i = 0; i < rows - 1; i++) px.push(xr0 + (i + 0.5) * rowSp);
    for (const x of px) for (const z of [zMin + 0.4, zMax - 0.25]) {
      const top = hg.localToWorld(new THREE.Vector3(x, 1.35, z)), g0 = this.h(top.x, top.z) - 1;
      this.group.add(box(0.4, top.y - g0, 0.4, M.white, top.x, (top.y + g0) / 2, top.z));
    }
    const P = { x: 0, z: 0, hx: 0, hz: 0 };
    for (const row of Array.from({ length: rows }, (_, i) => H.slots.find((s) => s.row === i && s.j === 0)).filter(Boolean)) {
      const pts = [];                                                       // rail de garage : virage, rail d'alimentation, virage, rangée
      for (let l = 0; l <= row.tot; l += 1.5) { this.storePos(row, l, P); pts.push(new THREE.Vector3(P.x, this.T.s3 ? 0.22 : -0.62, P.z)); }
      this.storePos(row, row.tot, P); pts.push(new THREE.Vector3(P.x, this.T.s3 ? 0.22 : -0.62, P.z));
      const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(300, pts.length * 3), 0.06, 5), M.steel);
      this.own.push(t.geometry); hg.add(t);
    }
    const u = [];                                                           // virage de retour vers la ligne
    for (let l = 0; l <= q; l += q / 8) u.push(new THREE.Vector3(X0 + R - R * Math.sin(l / R), this.T.s3 ? 0.22 : -0.62, sf - R + R * Math.cos(l / R)));
    const tu = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(u), 24, 0.06, 5), M.steel);
    this.own.push(tu.geometry); hg.add(tu);
  }
  hp(out, x, z) { return this.hall.hg.localToWorld(out.set(x, this.hallY, z)); }
  storePos(s, l, o) {                                                        // entrée : ligne → virage → rail d'alimentation → virage → rangée
    const { R, sf, X0 } = this.hall, q = s.q;
    if (l < q) { const a = l / R; o.x = X0 + R - R * Math.cos(a); o.z = sf + R - R * Math.sin(a); o.hx = Math.sin(a); o.hz = -Math.cos(a); }
    else if (l < q + s.Lf) { o.x = X0 + R + (l - q); o.z = sf; o.hx = 1; o.hz = 0; }
    else if (l < 2 * q + s.Lf) { const a = (l - q - s.Lf) / R; o.x = s.xr - R + R * Math.sin(a); o.z = sf - R + R * Math.cos(a); o.hx = Math.cos(a); o.hz = -Math.sin(a); }
    else { o.x = s.xr; o.z = sf - R - (l - 2 * q - s.Lf); o.hx = 0; o.hz = -1; }
    return o;
  }
  outPos(s, m, o) {                                                          // sortie : rangée → virage → rail d'alimentation → virage → ligne
    const { R, sf, X0 } = this.hall, q = s.q;
    if (m < s.Ld) { o.x = s.xr; o.z = s.zs + m; o.hx = 0; o.hz = 1; }
    else if (m < s.Ld + q) { const a = (m - s.Ld) / R; o.x = s.xr - R + R * Math.cos(a); o.z = sf - R + R * Math.sin(a); o.hx = -Math.sin(a); o.hz = Math.cos(a); }
    else if (m < s.Ld + q + s.Lf) { o.x = s.xr - R - (m - s.Ld - q); o.z = sf; o.hx = -1; o.hz = 0; }
    else { const a = (m - s.Ld - q - s.Lf) / R; o.x = X0 + R - R * Math.sin(a); o.z = sf - R + R * Math.cos(a); o.hx = -Math.cos(a); o.hz = -Math.sin(a); }
    return o;
  }
  counts() {
    let line = 0, hall = 0, moving = 0;
    for (const o of this.veh) { if (!o.st || o.st === "line") line++; else if (o.st === "stored") hall++; else moving++; }
    return { line, hall, moving, total: this.veh.length };
  }
  setMode(m) { if (!this.hall) return false; this.mode = this.mode === m ? "off" : m; this.relT = 0; return true; }
  toHall(o) {
    const s = this.hall.slots.find((x) => !x.o); if (!s) return;
    s.o = o; o.slot = s; o.st = "in"; o.lam = 0; o.hd = Math.PI;
    this.storePos(s, 0, (this._hp ||= { x: 0, z: 0, hx: 0, hz: 0 })); this.hp(_w, this._hp.x, this._hp.z);
    o.dy = o.g.position.y - _w.y;
  }
  mergeFree() {
    const lp = this.loopLen, clr = this.T.s3 ? 13 : this.T.kind === "cabin" ? 9 : 5.5;      // dégagement nécessaire de part et d'autre
    for (const q of this.veh) { if (q.st && q.st !== "line") continue; const du = (q.u - this.uMerge + lp) % lp; if (du < clr || du > lp - clr) return false; }
    return true;
  }
  toLine(o) {
    o.st = "line"; o.u = this.uMerge; o.slot = null;
    const yL = this.at(_w, this.sMerge, -1).y - this.grip(this.apexDist(this.uMerge)).drop;
    o.dy = o.g.position.y - yL;
  }
  hallStep(o, dt) {
    const s = o.slot, P = (this._hp ||= { x: 0, z: 0, hx: 0, hz: 0 }), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    if (o.st === "stored") { this.anim(o, 0, 1, dt); return; }
    if (o.st === "wait") { this.anim(o, 0, 1, dt); if (this.mergeFree()) this.toLine(o); return; }
    const vh = 1.9 * this.v;                                               // lent : on voit les véhicules rentrer un par un
    if (o.st === "in") { o.lam = Math.min(s.tot, o.lam + vh * dt); this.storePos(s, o.lam, P); }
    else { o.vr = Math.min(1, o.vr + dt * 0.4); o.lam = Math.min(s.tot, o.lam + vh * o.vr * dt); this.outPos(s, o.lam, P); }
    o.hd += Math.max(-2 * dt, Math.min(2 * dt, wrap(Math.atan2(P.hx, P.hz) - o.hd)));   // le véhicule tourne en douceur
    const g = o.g; this.hp(g.position, P.x, P.z);
    g.position.y += o.dy * (1 - sm(o.lam / 8));
    this.hp(_w, P.x + Math.sin(o.hd), P.z + Math.cos(o.hd));
    g.lookAt(_w.x, g.position.y, _w.z);
    this.anim(o, 0, 1, dt);
    if (o.lam >= s.tot) o.st = o.st === "in" ? "stored" : "wait";
  }
  releaseStep(dt) {                                                        // sortie : un véhicule toutes les quelques secondes
    this.relT -= dt * this.v;
    if (this.relT > 0 || this.veh.some((o) => o.st === "wait")) return;
    const s = this.hall.outOrder.find((x) => x.o && x.o.st === "stored"); if (!s) return;
    const o = s.o; s.o = null; o.st = "out"; o.lam = 0; o.vr = 0; o.dy = 0; this.relT = 8;
  }
  restoreStored(n) {                                                       // chargement d'une sauvegarde : n véhicules déjà au hangar
    if (!this.hall) return;
    const P = (this._hp ||= { x: 0, z: 0, hx: 0, hz: 0 });
    for (let i = 0; i < Math.min(n, this.veh.length); i++) {
      const o = this.veh[i], s = this.hall.slots[i];
      s.o = o; o.slot = s; o.st = "stored"; o.hd = Math.PI; o.lam = s.tot; o.dy = 0;
      this.storePos(s, s.tot, P); this.hp(o.g.position, P.x, P.z); this.hp(_w, P.x, P.z - 1); o.g.lookAt(_w.x, o.g.position.y, _w.z);
      this.anim(o, 0, 1, 1);
    }
  }

  /* ---- Boucle continue : montée, demi-tour autour de la poulie d'arrivée, descente, demi-tour au départ ---- */
  get loopLen() { return this.T.kind === "belt" ? this.L : 2 * this.L + 2 * Math.PI * this.r; }
  get uTop() { return this.L + (Math.PI * this.r) / 2; }                 // sommet du demi-tour à l'arrivée
  get uBottom() { return 2 * this.L + 1.5 * Math.PI * this.r; }          // sommet du demi-tour au départ
  apexDist(u) {
    const lp = this.loopLen, a = Math.abs(u - this.uTop), b = Math.abs(u - this.uBottom);
    return Math.min(a, lp - a, b, lp - b);
  }
  place(g, u) {
    const L = this.L, r = this.r, arc = Math.PI * r;
    if (u < L) this.put(g, u, 1, 1);
    else if (u < L + arc) this.turn(g, L, (u - L) / r, 1);
    else if (u < 2 * L + arc) this.put(g, 2 * L + arc - u, -1, -1);
    else this.turn(g, 0, (u - 2 * L - arc) / r, -1);
  }
  turn(g, s0, phi, e) {                                // demi-cercle horizontal de rayon gap/2, e = +1 arrivée, -1 départ
    const r = this.r, c = Math.cos(phi), sn = Math.sin(phi);
    this.at(g.position, s0, 0).addScaledVector(this.perp, e * r * c).addScaledVector(this.fwd, e * r * sn);
    _v.set(0, 0, 0).addScaledVector(this.perp, -e * sn).addScaledVector(this.fwd, e * c);
    g.lookAt(g.position.x + _v.x, g.position.y, g.position.z + _v.z);
  }

  /* ---- Piéton : embarquement, position à bord, arrivée ---- */
  boardAt(px, pz, cabOnly = false) {
    const A = this.A, k = this.T.kind;
    if (Math.hypot(px - A.x, pz - A.z) > 16) return { why: "Place-toi dans la gare de départ." };
    if (!this.running || this.emergency) return { why: "La remontée est à l'arrêt : démarre-la depuis le pupitre de commande (E)." };
    if (k === "tram" || k === "funi") {
      if (this.dwell <= 0) return { why: "Le véhicule vient de partir : attends le suivant." };
      return { o: this.veh[this.p < this.L - this.p ? 0 : 1] };
    }
    const lp = this.loopLen;
    let best = null, bd = 99;
    for (const o of this.veh) {                        // véhicule le plus proche du sommet du demi-tour de départ
      if ((o.st && o.st !== "line") || (cabOnly && !o.cab)) continue;
      const dl = k === "belt" ? o.u : ((o.u - this.uBottom + lp + 8) % lp) - 8;
      if (dl >= -8 && dl <= 14 && Math.abs(dl) < bd) { bd = Math.abs(dl); best = o; }
    }
    return best ? { o: best } : { why: this.hall && this.counts().hall ? "Les véhicules sont au hangar : sors-les depuis le pupitre (E)." : cabOnly ? "Attends la prochaine cabine (ou enfile tes skis pour un siège)." : "Attends le prochain véhicule." };
  }
  rideEye(o, out) {
    const k = this.T.kind;
    if (k === "surface") { out.copy(o.g.position); out.y = this.h(out.x, out.z) + 1.7; return out; }
    if (k === "belt") { out.copy(o.g.position); out.y += 1.65; return out; }
    const r = this.T.model ? EYE[o.cab ? "cabin" : this.T.model] : RIDE[k];
    return out.set(r[0], r[1], r[2]).applyQuaternion(o.g.quaternion).add(o.g.position);
  }
  arrived(o) {
    const k = this.T.kind, L = this.L;
    if (k === "tram" || k === "funi") return this.dwell > 0 && (this.veh[1] === o ? L - this.p : this.p) > L - 3;
    if (k === "belt") return o.u >= L - 3 && o.u < L;
    return Math.abs(o.u - this.uTop) < 4;
  }
  exitFor() { return this.exits[1]; }

  get status() {
    if (this.building) return "En construction";
    if (this.closed) return this.running && !this.emergency ? "⛔ Fermée au public (tourne à vide)" : "⛔ Fermée au public";
    if (this.repairing) return "Réparation en cours (camions sur place)";
    if (this.fault) return "Panne : " + this.fault;
    if (this.emergency) return this.v > 0.01 ? "Arrêt d'urgence (freinage)" : "Arrêt d'urgence";
    if (this.running) return this.v < 0.98 * (this.speedPct / 100) ? "Démarrage" : "En service";
    return this.v > 0.01 ? "Arrêt en cours" : "À l'arrêt";
  }

  at(out, s, side) {                                // point du câble à l'abscisse s, côté montée (+1) ou descente (-1)
    s = Math.max(0, Math.min(this.L, s));
    const c = this.cum; let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] > s) hi = m; else lo = m; }
    this._a = this.line[lo]; this._b = this.line[hi];
    return out.lerpVectors(this._a, this._b, (s - c[lo]) / (c[hi] - c[lo] || 1)).addScaledVector(this.perp, (side * this.T.gap) / 2);
  }
  put(g, s, side, sign) {
    this.at(g.position, s, side);
    _v.subVectors(this._b, this._a).normalize();
    g.lookAt(g.position.x + _v.x * sign, g.position.y + (this.flat ? 0 : _v.y * sign), g.position.z + _v.z * sign);
  }
  anim(o, openTarget, det, dt) {                    // pince, barre de sécurité, portes
    o.open += (openTarget - o.open) * Math.min(1, dt * 3.5);
    for (const j of o.jaws) j.rotation.z = det * 0.6;
    for (const b of o.bars) b.rotation.x = -o.open * 1.35;
    for (const d of o.leaves) d.scale.z = 1 - 0.88 * o.open;
    for (const d of o.doors) { const w = d.userData.door.w, s = 1 - 0.9 * o.open; d.scale.z = s; d.position.z = -w / 2 + (w * s) / 2; }
  }

  update(dt, time) {
    if (lifthooks.eye) { const e = lifthooks.eye, lim = 120 * 120; this.details.forEach((d, i) => { const p = i ? this.B : this.A; d.visible = (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < lim && e.y - this.h(p.x, p.z) < 60; }); }
    if (lifthooks.eye && TEL) { const e = lifthooks.eye; for (const o of this.veh || []) { const q = o.g.position; o.g.visible = (e.x - q.x) ** 2 + (e.y - q.y) ** 2 + (e.z - q.z) ** 2 < 330 * 330; } }   // téléphone : véhicules lointains non dessinés
    if (this.brk) this.brkStep(dt); else this.passTick();
    this.gateStep(dt);
    const { T, L } = this, k = T.kind, target = this.running && !this.emergency ? this.speedPct / 100 : 0;
    const rate = this.emergency ? 0.9 : target > this.v ? 0.1 : 0.2;     // arrêt d'urgence : freinage brutal
    this.v += Math.max(-rate * dt, Math.min(rate * dt, target - this.v));
    const sp = T.speed * this.v;
    this.trainStep(sp * dt);
    for (const s of this.spin) s.o.rotation[s.a] += sp * s.k * dt;                    // galets, poulies, pneus : v / r
    this.physStep(dt, sp);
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
      this.veh.forEach((o, i) => this.sway(o, time, 40, i ? L - this.p : this.p));
      if (this.phys) this.veh.forEach((o, i) => this.ride(o, { side: i ? -1 : 1, s: i ? L - this.p : this.p }, sp * Math.min(1, 0.1 + Math.min(this.p, L - this.p) / 40), dt));
      for (const o of this.veh) this.anim(o, this.dwell > 0 ? 1 : 0, 0, dt);   // portes ouvertes à quai
    } else {                                       // boucle continue
      const loop = this.loopLen;
      for (const o of this.veh) {
        if (o.st && o.st !== "line") { this.hallStep(o, dt); continue; }   // véhicule en route vers / dans le hangar
        const d = k === "belt" ? 99 : this.apexDist(o.u);
        const E = this.dEnt, f = T.detach ? 0.16 + 0.84 * sm((d - E * 0.3) / (E * 0.6)) : 1;   // débrayable : ralentit en gare, une fois lâché
        if (o.fall) { this.fallStep(o, dt); continue; }
        const u0 = o.u;
        o.u = (o.u + sp * f * dt) % loop;
        if (k === "belt") this.put(o.g, o.u, 0, 1); else this.place(o.g, o.u);
        this.sway(o, time, d);
        const ls = this.phys && k !== "belt" && k !== "surface" ? this.lineS(o.u) : null;
        if (ls) this.ride(o, ls, sp, dt);                                  // câble qui plie, balancement, passage des pylônes
        if (k === "chair" || k === "cabin") {
          const near = 1 - sm(d / (this.dEnt * 1.1)), g = T.detach ? this.grip(d) : { jaw: 0, drop: 0 };
          o.g.position.y -= g.drop;
          this.anim(o, near > 0.55 ? 1 : 0, g.jaw, dt);                    // barre relevée, portes ouvertes en gare
          for (const w of o.rolls) w.rotation.x += (sp * f * dt) / 0.16;          // roues du chariot 3S
          if (g.jaw > 0.3) for (const w of o.wheels) w.rotation.x += (sp * f * dt) / 0.06;
        }
        if (o.dy) { o.g.position.y += o.dy; o.dy *= Math.exp(-4 * dt); if (Math.abs(o.dy) < 0.005) o.dy = 0; }
        if (this.hall && this.mode === "store" && u0 < this.uDiv && o.u >= this.uDiv) this.toHall(o);   // aiguillage vers le hangar
      }
      if (this.hall && this.mode !== "off") {
        if (this.mode === "unstore") this.releaseStep(dt);
        const cn = this.counts();
        if ((this.mode === "store" && cn.line === 0 && cn.moving === 0) || (this.mode === "unstore" && cn.hall === 0 && cn.moving === 0)) this.mode = "off";
      }
      for (const t of this.tags) {                                         // repères : le câble défile à pleine vitesse
        t.u = (t.u + sp * dt) % loop;
        this.place(t.m, t.u);
        const ls = this.phys && this.lineS(t.u); if (ls) t.m.position.y += this.defl(ls.side, ls.s);
      }
    }
    if (this.pyl.length && !this.brk) {                                    // tempête : les pylônes oscillent (penchent le long de la ligne)
      const a = Math.min(1, Math.max(0, (this.wind - 0.35) / 0.65));
      if (a > 0 || this._pyS) this.pyl.forEach((g, i) => {
        if (!g.userData.H) return; const ph = i * 1.7;
        g.rotation.x = a * 0.008 * (Math.sin(time * 1.1 + ph) + 0.4 * Math.sin(time * 2.3 + ph * 2));
        g.rotation.z = a * 0.008 * Math.sin(time * 1.7 + ph * 1.3);
      });
      this._pyS = a > 0;
    }
    const sc = this.screen;                                                // écran du pupitre selon l'état
    if (this.emergency) { sc.emissive.setHex(0xd8323b); sc.emissiveIntensity = 0.5 + 0.5 * Math.sin(time * 8); }
    else { sc.emissive.setHex(0x2f6fb8); sc.emissiveIntensity = this.running ? 0.9 : 0.2; }
    this.markers.forEach((m, i) => { m.visible = this.selected; m.position.y = m.userData.y + Math.sin(time * 3 + i) * 0.6; });
  }

  /* ---- Pince : distance au sommet du demi-tour → ouverture de la mâchoire et descente sur le rail ---- */
  get dEnt() { return this.flatS + (Math.PI * this.r) / 2; }
  grip(d) { const det = 1 - sm((d - (this.dEnt - 5)) / 4); return { jaw: sm(det * 2.5), drop: this.T.s3 ? 0 : DROP * sm((det - 0.35) / 0.65) }; }
  get hallY() { return this.T.s3 ? -0.05 : -0.6; }              // hauteur des véhicules au hangar

  /* ---- Physique du câble : flèche sous le poids de chaque véhicule, vibration après les pylônes, arrêts et vent ---- */
  lineS(u) {                                              // position dans la boucle → côté du câble et abscisse
    const L = this.L, arc = Math.PI * this.r;
    return u < L ? { side: 1, s: u } : u > L + arc && u < 2 * L + arc ? { side: -1, s: 2 * L + arc - u } : null;
  }
  spanOf(s) { const S = this.phys.sup; if (s <= S[0] || s >= S[S.length - 1]) return -1; let i = 0; while (s > S[i + 1]) i++; return i; }
  defl(side, s) {
    const P = this.phys; if (!P || !P.on) return 0; const i = this.spanOf(s); if (i < 0) return 0;
    const len = P.sup[i + 1] - P.sup[i], x = (s - P.sup[i]) / len, k = side > 0 ? 0 : 1, l = P.load[k][i];
    let y = 0; for (let j = 0; j < l.length; j += 2) { const a = l[j]; y += l[j + 1] * 4 * (x < a ? x * (1 - a) : a * (1 - x)); }
    return -Math.min(y, P.max[i] * 1.7) - P.vy[k][i] * Math.sin(Math.PI * x) * Math.min(1, len / 20);
  }
  initPhys() {
    const e = this.flatS, sup = [e, ...this.pylS.filter((s) => s > e + 4 && s < this.L - e - 4), this.L - e], n = sup.length - 1;
    const mass = this.T.s3 ? 0.55 : this.T.kind === "tram" ? 1.6 : this.T.kind === "cabin" ? 1 : 0.7;
    const two = (f) => [Array.from({ length: n }, f), Array.from({ length: n }, f)];
    return { sup, mass, n, on: false, max: Array.from({ length: n }, (_, i) => Math.min(0.75, (sup[i + 1] - sup[i]) * 0.012) * mass), load: two(() => []), vy: two(() => 0), vv: two(() => 0), last: 0 };
  }
  physStep(dt, sp) {
    const k = this.T.kind; if (this.brk || this.building || !(k === "chair" || k === "cabin" || k === "tram")) return;
    const P = (this.phys ||= this.initPhys()), e = lifthooks.eye, A = this.A, B = this.B;
    let near = true;
    if (e) { const dx = B.x - A.x, dz = B.z - A.z, t = Math.max(0, Math.min(1, ((e.x - A.x) * dx + (e.z - A.z) * dz) / (dx * dx + dz * dz || 1))); near = (e.x - A.x - dx * t) ** 2 + (e.z - A.z - dz * t) ** 2 < 300 * 300; }
    const was = P.on; P.on = near; if (!near) { if (was) this.bendCables(); return; }
    const h = Math.min(dt, 0.08), acc = h > 0 ? Math.max(-3, Math.min(3, (sp - P.last) / h)) : 0; P.last = sp; P.acc = acc;
    for (let s = 0; s < 2; s++) for (let i = 0; i < P.n; i++) {
      P.load[s][i].length = 0;
      const len = P.sup[i + 1] - P.sup[i], w = 6.283 * Math.max(0.45, Math.min(1.5, 40 / len));
      if (acc) P.vv[s][i] += acc * h * 0.5;                                       // à-coup au démarrage et à l'arrêt
      if (this.wind > 0.2) P.vv[s][i] += (Math.random() - 0.5) * this.wind * h * 5;
      P.vv[s][i] += (-w * w * P.vy[s][i] - 0.11 * w * P.vv[s][i]) * h;
      P.vy[s][i] = Math.max(-0.5, Math.min(0.5, P.vy[s][i] + P.vv[s][i] * h));
    }
    const load = (side, s) => { const i = this.spanOf(s); if (i < 0) return; const a = (s - P.sup[i]) / (P.sup[i + 1] - P.sup[i]); P.load[side > 0 ? 0 : 1][i].push(a, P.max[i]); };
    const pos = [];
    if (k === "tram") { load(1, this.p); load(-1, this.L - this.p); }
    else for (const o of this.veh) { if ((o.st && o.st !== "line") || o.fall) continue; const ls = this.lineS(o.u); if (ls) { load(ls.side, ls.s); pos.push(ls); } }
    this.bendCables(); this.rollPylons(pos);
  }
  bendCables() {                                           // déforme le maillage des câbles sans le reconstruire
    for (const c of this.cables) {
      const a = c.mesh.geometry.attributes.position, arr = a.array; c.base ||= arr.slice();
      for (let i = 0; i < c.pts.length; i++) { const y = this.defl(c.side, this.cum[i]); for (let j = 0; j < 4; j++) { const q = (i * 4 + j) * 3 + 1; arr[q] = c.base[q] + y; } }
      a.needsUpdate = true;
    }
  }
  rollPylons(pos) {                                        // les galets s'enfoncent l'un après l'autre sous la pince
    this.rollers.forEach((list, i) => {
      if (!list) return; const s0 = this.pylS[i];
      for (const r of list) { let d = 0; for (const v of pos) { if (v.side !== r.side) continue; const dz = v.s - s0; if (dz > -3 && dz < 3) d = Math.max(d, Math.exp(-((r.z - dz) ** 2) / 0.12)); } r.o.position.y = r.y - 0.07 * d; }
    });
  }
  ride(o, ls, sp, dt) {                                    // le véhicule suit le câble et se balance (freinage, pylône)
    const P = this.phys; if (!P.on) return;
    o.g.position.y += this.defl(ls.side, ls.s);
    const i = this.spanOf(ls.s), h = Math.min(dt, 0.08);
    if (i >= 0 && o.spanI >= 0 && i !== o.spanI) {          // passage d'un pylône : secousse
      o.pw += 0.06 * Math.sign(sp); const k = ls.side > 0 ? 0 : 1; P.vv[k][i] += 0.6 * P.mass; if (o.spanI < P.n) P.vv[k][o.spanI] -= 0.7 * P.mass;
    }
    o.spanI = i;
    o.pw += (-3.2 * o.pa - 0.6 * o.pw + (P.acc || 0) * 0.11) * h; o.pa = Math.max(-0.22, Math.min(0.22, o.pa + o.pw * h));
    const free = Math.min(1, Math.max(0, Math.min(ls.s, this.L - ls.s) - this.flatS) / 12);   // en gare, guidé : pas de balancement
    o.g.rotateX(o.pa * free);
  }

  /* le vent fait tanguer les sièges et cabines (balancement autour du câble) */
  sway(o, time, d, s) {
    const w = this.wind; if (!this.flat || w < 0.1 || this.T.kind === "surface") return;
    let k = Math.min(1, d / 40);
    if (s === undefined && o.u !== undefined) s = o.u < this.L + Math.PI * this.r / 2 ? o.u : 2 * this.L + Math.PI * this.r - o.u;   // abscisse le long de la ligne
    if (s !== undefined) for (const ps of this.pylS) { const dd = Math.abs(s - ps); if (dd < 10) k = Math.min(k, 0.22 + 0.78 * sm(dd / 10)); }   // le siège ne balance presque plus près d'un pylône
    const amp = (w - 0.05) * (this.T.s3 ? 0.1 : 0.42) * k * (1 + 0.45 * Math.sin(time * 0.6 + 1.3)), ph = (o.u || 0) * 0.06;
    o.g.rotateZ(amp * (Math.sin(time * 1.6 + ph) + 0.35 * Math.sin(time * 3.1 + ph * 2)));
    o.g.rotateX(amp * 0.45 * Math.sin(time * 1.2 + ph * 1.7));
  }
  /* ---- rupture : pylône qui tombe, câbles qui lâchent, véhicules de la travée qui chutent ---- */
  breakAnim() {
    if (this.brk || !this.cables.length) return;
    const n = this.line.length; let jb = Math.floor(n / 2), pg = null;
    if (this.pyl.length) {
      pg = this.pyl[Math.floor(this.pyl.length / 2)]; let bd = 1e9;
      for (let i = 1; i < n - 1; i++) { const d = Math.hypot(this.line[i].x - pg.position.x, this.line[i].z - pg.position.z); if (d < bd) { bd = d; jb = i; } }
    }
    const W = this.T.s3 ? 14 : 28, cab = this.cables.map((c) => ({ c, pts: c.pts.map((p) => p.clone()), vy: c.pts.map(() => 0), mesh: null }));
    for (const b of cab) { b.c.mesh.visible = false; b.mesh = new THREE.Mesh(b.c.mesh.geometry, b.c.m); b.mesh.castShadow = true; this.group.add(b.mesh); }
    const sb = this.cum[jb], span = (this.L / n) * W;
    if (this.phys) this.phys.on = false;
    this.brk = { t: 0, pg, jb, W, dir: Math.random() < 0.5 ? -1 : 1, rot: 0, w: 0, cab, settled: false, hit: false, snap: false };
    for (const o of this.veh) {
      if (o.st && o.st !== "line") continue; const arc = Math.PI * this.r; let s = null;
      if (this.T.kind === "tram" || this.T.kind === "funi") s = null;
      else if (o.u < this.L) s = o.u; else if (o.u > this.L + arc && o.u < 2 * this.L + arc) s = 2 * this.L + arc - o.u;
      if (s !== null && Math.abs(s - sb) < span) o.fall = { vy: 0, t: Math.abs(s - sb) * 0.03, tilt: (Math.random() - 0.5) * 2.4, y0: null };
    }
    this.sfx?.("alarm", 0.8);
  }
  fixBreak() {
    const b = this.brk; if (!b) return;
    if (b.pg) b.pg.rotation.z = 0;
    for (const c of b.cab) { this.group.remove(c.mesh); if (c.mesh.geometry !== c.c.mesh.geometry) c.mesh.geometry.dispose(); c.c.mesh.visible = true; }
    for (const o of this.veh) delete o.fall;
    this.brk = null;
  }
  fallStep(o, dt) {
    const f = o.fall; if (f.t > 0) { f.t -= dt; return; }
    const g = o.g, gy = this.h(g.position.x, g.position.z) + 1.0;
    if (g.position.y > gy) { f.vy -= 9.8 * 1.3 * dt; g.position.y = Math.max(gy, g.position.y + f.vy * dt); g.rotateZ(f.tilt * dt * 1.4); g.rotateX(0.4 * dt); if (g.position.y <= gy && !f.hit) { f.hit = true; this.sfx?.("thud", 0.5); } }
  }
  brkStep(dt) {
    const b = this.brk; b.t += dt;
    if (!b.snap && b.t > 0.15) { b.snap = true; this.sfx?.("clack", 1.5); }
    if (b.pg && !b.landed) {                                  // le pylône bascule de plus en plus vite puis rebondit
      const th = Math.abs(b.rot);
      b.w += (2.2 * (0.12 + Math.sin(Math.min(th, 1.5)))) * dt * (b.t > 0.4 ? 1 : 0);
      b.rot += b.dir * b.w * dt;
      if (Math.abs(b.rot) >= 1.5) { b.rot = b.dir * 1.5; if (!b.hit) { b.hit = true; this.sfx?.("crash", 1); const sg = Math.sign(b.rot), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw); this.onCrash?.(b.pg.position.x, b.pg.position.z, -sg * cy, sg * sy); } if (b.w > 0.6) b.w *= -0.22; else b.landed = true; }
      b.pg.rotation.z = b.rot;
    }
    if (b.settled) return;
    let moving = false;
    for (const c of b.cab) {
      const P = c.pts;
      for (let j = Math.max(1, b.jb - b.W); j <= Math.min(P.length - 2, b.jb + b.W); j++) {
        if (b.t < Math.abs(j - b.jb) * 0.045 + 0.2) { moving = true; continue; }
        const gy = this.h(P[j].x, P[j].z) + 0.25; if (P[j].y <= gy + 0.01) continue;
        c.vy[j] -= 9.8 * 1.2 * dt; P[j].y = Math.max(gy, P[j].y + c.vy[j] * dt); moving = true;
      }
      c.mesh.geometry.dispose(); c.mesh.geometry = cableGeo(P, c.c.r);
    }
    if (!moving && b.t > 1) b.settled = true;
  }
  toJSON() { return { t: this.key, a: [this.A.x, this.A.z], b: [this.B.x, this.B.z], run: this.running, sp: this.speedPct, sto: this.hall ? this.counts().hall : 0, ...(this.custom ? { nm: this.name } : {}), ...(this.closed ? { cl: 1 } : {}), ...(this.color ? { col: this.color } : {}) }; }
  dispose() { this.own.forEach((g) => g.dispose()); if (this.brk) for (const c of this.brk.cab) c.mesh.geometry.dispose(); }
}
