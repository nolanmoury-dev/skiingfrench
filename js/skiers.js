import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { propParts, POLE } from "./props.js";
import { skierGeo } from "./skiermodels.js";
import { Reseau } from "./parcours.js";
let pisteSeq = 0;
const TEL = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
/* peinture au sol : traits pulvérisés (grain irrégulier, bords doux) */
let paintTex = null;
function sprayTex() {
  if (paintTex) return paintTex;
  const c = document.createElement("canvas"); c.width = 32; c.height = 128; const g = c.getContext("2d");
  for (let i = 0; i < 1500; i++) {
    const r = (k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
    const x = 16 + (r(1) + r(2) + r(3) - 1.5) * 13, y = 10 + r(4) * 74;
    g.fillStyle = `rgba(255,255,255,${(0.35 + 0.6 * r(5)) * Math.min(1, (y - 10) / 12, (84 - y) / 12)})`; g.beginPath(); g.arc(x, y, 0.8 + 1.8 * r(6), 0, 6.3); g.fill();
  }
  paintTex = new THREE.CanvasTexture(c); paintTex.wrapS = paintTex.wrapT = THREE.RepeatWrapping; paintTex.colorSpace = THREE.SRGBColorSpace; paintTex.anisotropy = 4;
  return paintTex;
}
/* jalon léger (téléphone) : mât coloré et tête orange, 40 triangles au lieu de plusieurs centaines */
const lightPole = {};
function markerParts(lv) {
  if (!lightPole[lv]) {
    const a = new THREE.CylinderGeometry(0.09, 0.09, 1.9, 5, 1, true); a.translate(0, 0.95, 0);
    const b = new THREE.CylinderGeometry(0.16, 0.16, 0.5, 5); b.translate(0, 2.1, 0);
    const geo = mergeGeometries([paint(a, LEVELS[lv].c), paint(b, 0xff7a1a)]);
    lightPole[lv] = [{ geo, mat: new THREE.MeshLambertMaterial({ vertexColors: true }) }];
  }
  return lightPole[lv];
}

/* ---------- Niveaux de pistes et de skieurs ---------- */
export const LEVELS = [
  { name: "verte", css: "#2fae55", c: 0x2fae55 },
  { name: "bleue", css: "#2f6fb8", c: 0x2f6fb8 },
  { name: "rouge", css: "#d8323b", c: 0xd8323b },
  { name: "noire", css: "#14181f", c: 0x1b1f27 },
];
export const SKILLS = ["Débutant", "Intermédiaire", "Bon skieur", "Expert"];
const SLOPE_MAX = [0.15, 0.25, 0.38, 9];                 // pente moyenne conseillée par couleur
export const levelForSlope = (s) => SLOPE_MAX.findIndex((m) => s <= m);

const DS = 3, PW = 14;                                    // pas d'échantillonnage (m), largeur de piste (m)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------- Piste : tracé lissé, pente, ruban peint sur le terrain, balises ---------- */
export class Piste {
  constructor(id, lv, pts, h, n) {
    if (h(pts[0].x, pts[0].z) < h(pts[pts.length - 1].x, pts[pts.length - 1].z)) pts = [...pts].reverse();   // départ = point le plus haut
    Object.assign(this, { id, lv, h, ctrl: pts, n });
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, "centripetal");
    const total = curve.getLength(), N = Math.max(2, Math.ceil(total / DS));
    this.len = total; this.ds = total / N;
    this.path = curve.getSpacedPoints(N).map((v) => ({ x: v.x, z: v.z, y: h(v.x, v.z) }));
    const P = this.path;
    this.nx = []; this.nz = [];
    for (let i = 0; i <= N; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(N, i + 1)], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1;
      this.nx.push(-dz / d); this.nz.push(dx / d);
    }
    const sl = P.map((p, i) => (P[Math.max(0, i - 2)].y - P[Math.min(N, i + 2)].y) / (Math.max(0, i - 2) === Math.min(N, i + 2) ? 1 : (Math.min(N, i + 2) - Math.max(0, i - 2)) * this.ds));
    this.slope = sl;
    this.avg = Math.max(0, (P[0].y - P[N].y) / total); this.max = Math.max(...sl);
    this.group = new THREE.Group();
    this.rmat = new THREE.MeshBasicMaterial({ color: LEVELS[lv].c, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.pmat = new THREE.MeshStandardMaterial({ color: LEVELS[lv].c, roughness: 0.6 });
    const pos = [], idx = [], C = 7;                                       // 7 points en travers pour bien épouser le relief
    P.forEach((p, i) => {
      for (let c = 0; c < C; c++) { const s = (c / (C - 1) - 0.5) * PW, x = p.x + this.nx[i] * s, z = p.z + this.nz[i] * s; pos.push(x, h(x, z) + 0.5, z); }
      if (i) for (let c = 0; c < C - 1; c++) { const a = (i - 1) * C + c, b = i * C + c; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.ribbon = new THREE.Mesh(g, this.rmat); this.ribbon.renderOrder = 2; this.group.add(this.ribbon);
    { // velours de dameuse : un léger relief éclairé comme la neige, bords fondus (aucun surlignage)
      const gg = g.clone(), uv = [], col = []; P.forEach((p, i) => { for (let c = 0; c < C; c++) { uv.push((c / (C - 1)) * 18, i * 0.2); col.push(1, 1, 1, c === 0 || c === C - 1 ? 0 : 1); } });
      gg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); gg.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); gg.computeVertexNormals(); this.cols = C;
      const cv = document.createElement("canvas"); cv.width = 32; cv.height = 4; const cx = cv.getContext("2d");
      for (let x = 0; x < 32; x++) { const w = Math.sin((x / 32) * Math.PI * 2), v = Math.round(232 + 18 * w); cx.fillStyle = `rgba(${v - 6},${v},${Math.min(255, v + 10)},${(0.18 + 0.12 * Math.abs(w)).toFixed(2)})`; cx.fillRect(x, 0, 1, 4); }
      const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
      this.gmat = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      this.groomMesh = new THREE.Mesh(gg, this.gmat); this.groomMesh.renderOrder = 3; this.groomMesh.visible = false; this.group.add(this.groomMesh); this._gg = gg;
      this.groom = 0; this.gprog = 0;
    }
    this.geos = [g, this._gg]; this.inst = []; this.uid = ++pisteSeq; this.rmat.visible = false;   // le ruban sert seulement à cliquer sur la piste
    const poles = [], danger = [];                                          // piquets de couleur (bord gauche) et piquets danger
    const gap = total / Math.max(1, Math.round(total / 42));                   // jalons réguliers (≈ 42 m), des deux côtés
    for (let k = 0; k * gap <= total + 0.1; k++) {
      const f = clamp((k * gap) / this.ds, 0, N - 0.001), i = Math.floor(f), t = f - i, o = PW / 2 + 0.5;
      const x = lerp(P[i].x, P[i + 1].x, t), z = lerp(P[i].z, P[i + 1].z, t), nx = lerp(this.nx[i], this.nx[i + 1], t), nz = lerp(this.nz[i], this.nz[i + 1], t);
      poles.push([x + nx * o, z + nz * o, Math.atan2(-nx, -nz)], [x - nx * o, z - nz * o, Math.atan2(nx, nz)]);
      if (sl[i] > 0.4 && k % 2 === 1) danger.push([x - nx * (o + 0.8), z - nz * (o + 0.8), Math.atan2(nx, nz)]);
    }
    const e = N; for (const sg of [1, -1]) danger.push([P[e].x + this.nx[e] * (PW / 2 + 0.7) * sg, P[e].z + this.nz[e] * (PW / 2 + 0.7) * sg, Math.atan2(-this.nx[e] * sg, -this.nz[e] * sg)]);
    this.poles = poles; this.danger = danger; this.buildPoles();
    { // marquage peint sur les deux bords : net vu du ciel, discret au ras du sol
      const pos = [], uv = [], idx = [], W2 = 0.9;
      [-1, 1].forEach((sg, side) => {
        P.forEach((p, i) => {
          for (const e of [-W2, W2]) { const o = sg * (PW / 2 - 0.8) + e, x = p.x + this.nx[i] * o, z = p.z + this.nz[i] * o; pos.push(x, h(x, z) + 0.6, z); uv.push(e < 0 ? 0 : 1, (i * this.ds) / 11); }
          if (i) { const a = side * P.length * 2 + (i - 1) * 2, b = a + 2; idx.push(a, a + 1, b, a + 1, b + 1, b); }
        });
      });
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); pg.setIndex(idx); pg.computeVertexNormals(); pg.computeBoundingSphere();
      this.paintMat = new THREE.MeshLambertMaterial({ map: sprayTex(), color: LEVELS[lv].c, emissive: LEVELS[lv].c, emissiveIntensity: 0.25, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
      const pm = new THREE.Mesh(pg, this.paintMat); pm.renderOrder = 3; pm.frustumCulled = false; this.group.add(pm); this.geos.push(pg);
      const bs = pg.boundingSphere;
      pm.onBeforeRender = (r, sc, cam) => {                                    // selon la caméra : peinture plus forte de haut, jalons masqués au loin
        const e = cam.position, up = clamp((e.y - h(e.x, e.z) - 12) / 110, 0, 1);
        this.paintMat.opacity = 0.14 + 0.66 * up;
        const near = e.distanceTo(bs.center) - bs.radius < (TEL ? 260 : 650);
        for (const m of this.inst) m.visible = near;
      };
    }
    const sx = P[0].x + this.nx[0] * (PW / 2 + 1.5), sz = P[0].z + this.nz[0] * (PW / 2 + 1.5), sy = h(sx, sz);   // panneau de départ
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 6), new THREE.MeshStandardMaterial({ color: 0x23272e }));
    post.position.set(sx, sy + 1.6, sz);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.1, 20), this.pmat);
    disc.rotation.x = Math.PI / 2; disc.position.set(sx, sy + 3.0, sz);
    disc.rotation.z = Math.atan2(P[1].x - P[0].x, P[1].z - P[0].z);
    this.group.add(post, disc); this.geos.push(post.geometry, disc.geometry);
    this.sign = disc;
    this.setLevel(lv);
  }
  buildPoles() {
    for (const m of this.inst) { this.group.remove(m); m.dispose(); }
    this.inst = [];
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3();
    for (const [name, list] of [[POLE[this.lv], this.poles], ["piquet_danger_noir_orange", this.danger]]) {
      if (!list.length) continue;
      for (const { geo, mat } of TEL && list === this.poles ? markerParts(this.lv) : propParts(name)) {
        const im = new THREE.InstancedMesh(geo, mat, list.length); im.castShadow = !TEL && list.length < 40;
        S.setScalar(list === this.poles ? 1.35 : 1);                              // plus grands : on les voit de loin
        list.forEach(([x, z, yaw], i) => { Q.setFromAxisAngle(Y, yaw); M.compose(V.set(x, this.h(x, z), z), Q, S); im.setMatrixAt(i, M); });
        im.computeBoundingSphere();
        this.group.add(im); this.inst.push(im);
      }
    }
  }
  /* damage : niveau (0..1, s'use avec le temps) et avancement de la dameuse (0..1) ; show = hiver */
  setGroom(level, prog, show = true) {
    this.groom = level; this.gprog = prog;
    const n = this.path.length - 1, on = show && level > 0.02 && prog > 0.001;
    this.groomMesh.visible = on; if (!on) return;
    this.groomMesh.geometry.setDrawRange(0, Math.floor(prog * n) * (this.cols - 1) * 6); this.gmat.opacity = level;
  }
  setLevel(lv) {
    const ch = this.lv !== lv; this.lv = lv; if (ch && this.poles) this.buildPoles(); this.rmat.color.setHex(LEVELS[lv].c); this.pmat.color.setHex(LEVELS[lv].c); this.paintMat?.color.setHex(LEVELS[lv].c); this.paintMat?.emissive.setHex(LEVELS[lv].c);
    this.rmat.opacity = 0.1;                                                 // simple voile : la piste ne « bave » plus sur la neige
    if (!this.custom) this.name = `Piste ${LEVELS[lv].name} ${this.n}`;      // un nom choisi par le joueur est conservé quand la couleur change
  }
  /* point à l'abscisse d (m), décalé latéralement de off (m) */
  at(d, off, out) {
    const f = clamp(d / this.ds, 0, this.path.length - 1.001), i = Math.floor(f), t = f - i, a = this.path[i], b = this.path[i + 1];
    const nx = lerp(this.nx[i], this.nx[i + 1], t), nz = lerp(this.nz[i], this.nz[i + 1], t);
    out.x = lerp(a.x, b.x, t) + nx * off; out.z = lerp(a.z, b.z, t) + nz * off; out.s = lerp(this.slope[i], this.slope[i + 1], t);
    return out;
  }
  get start() { return this.path[0]; }
  get end() { return this.path[this.path.length - 1]; }
  toJSON() { return { ...(this.custom ? { nm: this.name } : {}), lv: this.lv, pts: this.ctrl.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10]) }; }
  dispose() { this.gmat.map.dispose(); this.geos.forEach((g) => g.dispose()); this.rmat.dispose(); this.pmat.dispose(); this.paintMat.dispose(); this.gmat.dispose(); }
}

/* ---------- Silhouette de skieur (géométrie fusionnée, couleurs par sommet) ---------- */
const SKI_COL = [0x1fa6d0, 0xd8323b, 0xf0a020, 0x23272e, 0x2fae55, 0x8a3fb8, 0xf4f7fb, 0x2f6fb8];
const JACKETS = [0xd8323b, 0x2f6fb8, 0xf0a020, 0x1fa64a, 0xf4f7fb, 0x8a3fb8, 0x0f2a5c, 0xe8e83a];
function paint(g, color) {
  g = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  g.deleteAttribute("uv"); return g;
}
function part(w, h, d, x, y, z, color, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z);
  return paint(g, color);
}
function bikeGeo(jacket, helmet) {                                    // vététiste (été) : vélo + pilote penché, origine au sol, avant = +z
  const P = 0x1b2230, SKIN = 0xe3b894, F = 0x23272e, G = [];
  for (const z of [-0.55, 0.55]) { const w = new THREE.TorusGeometry(0.33, 0.045, 5, 14); w.rotateY(Math.PI / 2); w.translate(0, 0.38, z); G.push(paint(w, 0x15171c)); }
  G.push(part(0.05, 0.05, 1.1, 0, 0.62, 0, 0x2f6fb8), part(0.05, 0.4, 0.05, 0, 0.7, -0.3, F), part(0.05, 0.55, 0.05, 0, 0.62, 0.55, F, 0.25), part(0.5, 0.04, 0.04, 0, 0.98, 0.5, F));
  G.push(part(0.18, 0.18, 0.5, -0.1, 0.9, -0.05, P), part(0.16, 0.5, 0.16, -0.1, 0.55, 0.2, P), part(0.18, 0.18, 0.5, 0.1, 0.9, -0.05, P), part(0.16, 0.5, 0.16, 0.1, 0.55, 0.2, P));
  G.push(part(0.46, 0.62, 0.28, 0, 1.28, 0.05, jacket, 0.55), part(0.11, 0.5, 0.13, -0.28, 1.15, 0.3, jacket, 1.1), part(0.11, 0.5, 0.13, 0.28, 1.15, 0.3, jacket, 1.1));
  G.push(part(0.23, 0.23, 0.23, 0, 1.62, 0.3, SKIN), part(0.28, 0.13, 0.32, 0, 1.74, 0.3, helmet));
  const g = mergeGeometries(G); G.forEach((x) => x.dispose()); return g;
}
export function bodyGeo(jacket, seated, helmet, noSki) {
  const P = 0x1b2230, SKIN = 0xe3b894, SKI = 0x23272e, G = [];
  if (!seated) {
    G.push(part(0.2, 0.82, 0.26, -0.13, 0.43, 0, P), part(0.2, 0.82, 0.26, 0.13, 0.43, 0, P));      // jambes
    G.push(part(0.5, 0.6, 0.3, 0, 1.13, 0, jacket), part(0.12, 0.52, 0.14, -0.32, 1.12, 0.05, jacket), part(0.12, 0.52, 0.14, 0.32, 1.12, 0.05, jacket));
    G.push(part(0.23, 0.24, 0.24, 0, 1.58, 0, SKIN), part(0.28, 0.14, 0.3, 0, 1.7, 0, helmet));
    G.push(part(0.1, 0.04, 1.5, -0.13, 0.02, 0.1, SKI), part(0.1, 0.04, 1.5, 0.13, 0.02, 0.1, SKI));
  } else {                                                                                            // assis : hanche à 0,5 m du repose-pieds
    G.push(part(0.2, 0.2, 0.55, -0.13, 0.5, 0.28, P), part(0.2, 0.5, 0.2, -0.13, 0.25, 0.5, P), part(0.2, 0.2, 0.55, 0.13, 0.5, 0.28, P), part(0.2, 0.5, 0.2, 0.13, 0.25, 0.5, P));
    G.push(part(0.5, 0.6, 0.3, 0, 0.85, 0, jacket), part(0.12, 0.5, 0.14, -0.32, 0.8, 0.12, jacket, -0.5), part(0.12, 0.5, 0.14, 0.32, 0.8, 0.12, jacket, -0.5));
    G.push(part(0.23, 0.24, 0.24, 0, 1.3, 0, SKIN), part(0.28, 0.14, 0.3, 0, 1.42, 0, helmet));
    if (!noSki) G.push(part(0.1, 0.04, 1.4, -0.13, 0.02, 0.9, SKI), part(0.1, 0.04, 1.4, 0.13, 0.02, 0.9, SKI));
  }
  const g = mergeGeometries(G); G.forEach((x) => x.dispose()); return g;
}

/* ---------- Capacités et gabarits des remontées ---------- */
const SEATS = { ts2: 2, ts4: 4, tsd4: 4, tsd6: 6, tmx: 6, s3: 32, tc: 8, tk: 1, tapis: 1, tph: 40, funi: 60 };
const SEATX = { ts2: 0.58, ts4: 0.56, tsd4: 0.56, tsd6: 0.54, tmx: 0.54 };               // écart entre deux places
const CAP = { tk: 14, tapis: 8, ts2: 22, ts4: 30, tsd4: 40, tsd6: 50, tmx: 55, s3: 80, tc: 55, tph: 45, funi: 45 };   // skieurs que la remontée « attire »
const WEIGHT = [0.3, 0.35, 0.25, 0.1];                                         // part de chaque niveau parmi les clients
const VMAX = [7, 10, 13, 16];
// Horaires : arrivées de l'ouverture à (fermeture − 3 h) ; départs dans l'heure avant la fermeture ; tout le monde est parti 2 h 30 après
const PASS = 45;                                                                // prix du forfait journée (€)
/* cabines : porte (demi-largeur), hauteur du plancher sous la pince, places debout (colonnes, écarts) */
const CABS = { cabin: { door: 0.97, y: -3.06, cols: 2, dx: 0.75, dz: 0.4 }, cabin3s: { door: 1.56, y: -3.83, cols: 4, dx: 0.6, dz: 0.5 }, tram: { door: 1.43, y: -3.5, cols: 4, dx: 0.6, dz: 0.55 }, funi: { door: 1.53, y: 1.0, cols: 4, dx: 0.6, dz: 0.6 } };
const cabOf = (l, o) => (o?.cab ? CABS.cabin : l.T.kind === "cabin" ? CABS[l.T.model] || CABS.cabin : CABS[l.T.kind] || null);
const seatsOf = (l, o) => (o.cab ? 8 : SEATS[l.key] || 1);
const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const _d = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _o = { x: 0, z: 0, s: 0 };

export class Skiers {
  constructor(scene, h, getLifts, getPistes) {
    this.stats = { accidents: 0, rescued: 0, unattended: 0 };
    Object.assign(this, { h, getLifts, getPistes, list: [], acc: 0, revenue: 0, queues: new Map(), lastMin: -1, price: PASS, road: null, stopMode: false, stopCap: 0, lastA: [1, 1, 1, 1] });
    this.group = new THREE.Group(); scene.add(this.group); this.reseau = new Reseau(h);
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    this.summer = false; this.dark = false; this.bonus = 1;
    this.sched = { auto: false, open: 510, close: 1020, days: [1, 1, 1, 1, 1, 1, 1], day: 0 };     // horaires du domaine (modifiés depuis la tablette)
    this.kit = []; this.frames = new Map();
    this.geo = JACKETS.map((j, i) => {                                // silhouettes issues des modèles 3D : couleurs de veste, casque, skis et vélo variées
      const n = JACKETS.length, h = JACKETS[(i + 3) % n], k = { pants: [0x1d2433, 0x23272e, 0x2b3a55, 0x3a2f2a][i % 4], lens: [0xf2a11c, 0x1ad9f2, 0xc24bd6, 0x2b3038][(i + 1) % 4], bag: i % 3 === 0, jacket: j, helmet: h, ski: SKI_COL[i % SKI_COL.length], pack: JACKETS[(i + 5) % n], frame: JACKETS[(i + 5) % n], fork: JACKETS[(i + 2) % n], rim: SKI_COL[(i + 3) % SKI_COL.length] };
      this.kit[i] = k;
      return { stand: skierGeo("stand", k), walk: skierGeo("stand", { ...k, noSki: true, carry: true }), seat: skierGeo("seat", k), bike: skierGeo("bike", { ...k, summer: true }), seatS: skierGeo("seat", { ...k, summer: true }),
        lo: { stand: skierGeo("stand", { ...k, low: true }), walk: skierGeo("stand", { ...k, low: true, noSki: true, carry: true }), seat: skierGeo("seat", { ...k, low: true }) } };
    });
  }
  frame(ji, carry, low, n) {                                  // poses de marche, créées au besoin
    const key = `${ji}${carry ? "c" : ""}${low ? "l" : ""}${n}`; let g = this.frames.get(key);
    if (!g) this.frames.set(key, (g = skierGeo("stand", { ...this.kit[ji], low, step: n, ...(carry ? { noSki: true, carry: true } : {}) })));
    return g;
  }
  geoFor(s, seated) {
    const summer = this.summer && !s.snow;                     // été : à skis sur une piste enneigée et damée, sinon à vélo
    if (!seated && !summer && s.gait != null) return this.frame(s.ji, !!s.walk, !!s.far, s.gait); const G = this.geo[s.ji], g = s.far ? { ...G, ...G.lo } : G; return summer ? (seated ? g.seatS : g.bike) : seated ? g.seat : s.walk ? g.walk : g.stand; }
  setSeason(summer) { this.summer = summer; for (const s of this.list) s.m.geometry = this.geoFor(s, s.seated); }
  get openToday() { return !!this.sched.days[this.sched.day % 7]; }
  /* rupture d'une remontée : les passagers tombent et deviennent blessés au sol */
  injureRiders(l) {
    let n = 0;
    for (const s of this.list) {
      if ((s.st !== "ride" && s.st !== "board") || s.lift !== l) continue;
      const pax = s.veh?.pax; if (pax) { const k = pax.indexOf(s); if (k >= 0) pax.splice(k, 1); }
      s.y = this.h(s.x, s.z); s.st = "down"; s.downT = 0; s.v = 0; s.helped = false; s.serious = true; s.lean = 0; s.veh = null; s.lift = null; this.pose(s, false);
      this.stats.accidents++; this.onAccident?.(s, { name: l.name }); n++;
    }
    return n;
  }
  clear() { for (const s of this.list) this.group.remove(s.m); this.list = []; this.queues.clear(); this.acc = 0; }
  dispose() { this.clear(); this.geo.forEach(({ lo, ...g }) => [...Object.values(g), ...Object.values(lo)].forEach((x) => x.dispose())); this.mat.dispose(); this.frames.forEach((g) => g.dispose()); this.frames.clear(); }
  get count() { return this.list.length; }
  byLevel() { const r = [0, 0, 0, 0]; this.list.forEach((s) => r[s.skill]++); return r; }
  queued(l) { return this.queues.get(l)?.length || 0; }
  removeSkier(s) { const i = this.list.indexOf(s); if (i >= 0) { this.list.splice(i, 1); this.group.remove(s.m); } }
  inPiste(p) { return this.list.filter((s) => s.piste === p).length; }

  /* ---- Choix de la clientèle : un niveau vient s'il existe une piste de ce niveau desservie par une remontée en marche ---- */
  served(p, lifts) { if (p.closed || (this.dark && !p.lit)) return false; return lifts.some((l) => l.running && !l.emergency && !l.closed && Math.hypot(l.B.x - p.start.x, l.B.z - p.start.z) < 110); }
  attraction(lifts, pistes) {
    const a = [0, 0, 0, 0];
    for (const p of pistes) if (this.served(p, lifts)) a[p.lv] = 1;
    return a;
  }
  target(lifts, a) {
    let cap = 0; for (const l of lifts) if (l.running && !l.emergency && !l.closed) cap += CAP[l.key] || 20;
    const share = a.reduce((s, v, i) => s + v * WEIGHT[i], 0), wd = this.sched.day % 7;
    const n = cap * share * (wd >= 5 ? 1.3 : wd === 4 ? 1 : 0.85) * this.bonus * Math.pow(PASS / this.price, 0.9);     // week-end plus chargé ; un forfait cher décourage
    return Math.round(Math.min(200, 10 + 2.2 * this.stopCap, Math.round(n)) * (this.wmul ?? 1) * (this.rate ?? 1));                          // le nombre de skieurs dépend de la capacité des arrêts de bus et parkings
  }

  addExtra(n) { this.extra = (this.extra || 0) + n; }                 // n skieurs de plus, qui arriveront en bus / voiture
  force(n) { for (let i = 0; i < n; i++) this.spawn([1, 1, 1, 1], true); }
  arrive(x, z) { return this.spawn(this.lastA, false, { x, z }); }
  spawn(a, free, at) {
    const counts = this.byLevel(), tot = a.reduce((s, v, i) => s + v * WEIGHT[i], 0);
    if (!tot) return false;
    let r = Math.random() * tot, skill = 0;
    for (let i = 0; i < 4; i++) { r -= a[i] * WEIGHT[i]; if (r <= 0) { skill = i; break; } }
    const cap = Math.ceil(this.tgt * (WEIGHT[skill] / tot)) + 1; if (!free && !at && counts[skill] >= cap) return false;
    const x = at ? at.x : rnd(-14, 14), z = at ? at.z : rnd(12, 30), ji = Math.floor(Math.random() * JACKETS.length);
    const m = new THREE.Mesh(this.summer ? this.geo[ji].bike : this.geo[ji].stand, this.mat); m.scale.setScalar(rnd(0.92, 1.06)); m.frustumCulled = true; m.castShadow = true;
    this.group.add(m);
    const s = { m, ji, skill, x, z, y: this.h(x, z), yaw: rnd(0, 6.28), st: "choose", t: 0, v: 0, leaveAt: rnd(this.sched.close - 60, this.sched.close), seated: false, wait: 0, seatI: 0, off: 0, ph: rnd(0, 6.28), fq: rnd(0.25, 0.5) };
    this.list.push(s); this.revenue += this.price; this.onTicket?.(this.price, s); return true;
  }
  pose(s, seated, walk = false) { if (s.seated !== seated || !!s.walk !== walk) { s.seated = seated; s.walk = walk; s.m.geometry = this.geoFor(s, seated); } }
  drop(s) { this.group.remove(s.m); }

  /* ---- Décisions ---- */
  pistesFor(s, pistes, near) {                               // pistes accessibles à ce niveau, départ proche de near
    const out = [];
    for (const p of pistes) {
      if (p.closed || (this.dark && !p.lit)) continue;            // piste fermée, ou la nuit : seulement les pistes éclairées
      const w = (p.lv === s.skill ? 3 : p.lv === s.skill - 1 ? 1 : p.lv < s.skill ? 0.2 : 0) * (1 + 0.6 * (p.groom || 0) * (p.gprog || 0));
      if (!w || (near && Math.hypot(p.start.x - near.x, p.start.z - near.z) > 110)) continue;
      out.push([p, w]);
    }
    return out;
  }
  pickLift(s, lifts, pistes) {
    let best = null, bs = 1e9;
    for (const l of lifts) {
      if (!l.running || l.emergency || l.closed || s.avoid === l) continue;
      if (this.road && !this.road.crosswalks.length && this.road.side(s.x, s.z) !== this.road.side(l.A.x, l.A.z)) continue;           // pas de passage piéton : on ne traverse pas la route
      if (!this.pistesFor(s, pistes, l.B).length) continue;
      const q = this.queues.get(l)?.length || 0, sc = Math.hypot(s.x - l.A.x, s.z - l.A.z) + q * (12 / (SEATS[l.key] > 8 ? 4 : SEATS[l.key] || 1)) + rnd(0, 25);
      if (sc < bs) { bs = sc; best = l; }
    }
    return best;
  }
  choose(s, lifts, pistes) {
    if (this.min >= s.leaveAt || this.min < this.sched.open - 30) { s.st = "leave"; return; }
    const here = this.pistesFor(s, pistes, s);                // piste qui démarre ici (en haut d'une remontée) ?
    if (s.atTop && here.length) {
      let r = Math.random() * here.reduce((a, [, w]) => a + w, 0), pick = here[0][0];
      for (const [p, w] of here) { r -= w; if (r <= 0) { pick = p; break; } }
      s.atTop = false; s.piste = pick; s.d = 0; s.v = 1; s.st = "go"; s.goal = { x: pick.start.x, z: pick.start.z, then: "ski" }; return;
    }
    const l = this.pickLift(s, lifts, pistes);
    s.avoid = null;
    if (l) { s.lift = l; s.wait = 0; s.st = "go"; s.goal = { lift: l, then: "queue" }; return; }
    s.t += 1; s.st = "idle"; s.idle = 0;
  }

  slot(l, i, out) {                                           // place dans la file d'attente
    const col = i % 5, row = Math.floor(i / 5), f = l.fwd, p = l.perp, q0 = l.queueStart || 4.5;
    out.x = l.A.x - f.x * (q0 + row * 1.2) + p.x * (col - 2) * 1.0; out.z = l.A.z - f.z * (q0 + row * 1.2) + p.z * (col - 2) * 1.0;
    return out;
  }
  move(s, tx, tz, sp, dt) {                                    // déplacement vers (tx,tz) ; renvoie la distance restante
    const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
    if (d > 0.05) { const st = Math.min(d, sp * dt); s.x += (dx / d) * st; s.z += (dz / d) * st; s.yaw += wrapA(Math.atan2(dx, dz) - s.yaw) * Math.min(1, dt * 6); }
    s.y = this.h(s.x, s.z);
    return d;
  }
  /* aller à (tx,tz) sans hors-piste : on rejoint la piste la plus proche et on la suit ; renvoie la distance au but */
  travel(s, tx, tz, sp, dt) {
    const R = this.reseau; let t = s.rt;
    if (!t || t.sig !== R.sig || Math.hypot(t.tx - tx, t.tz - tz) > 20) {
      const pts = R.route(s.x, s.z, tx, tz); if (pts === undefined) { s.slide = false; return 1e4; }      // son itinéraire sera calculé à une image suivante
      t = s.rt = { sig: R.sig, tx, tz, pts, i: 0, off: rnd(-PW / 4, PW / 4) };
    }
    t.tx = tx; t.tz = tz; s.slide = false;
    const pts = t.pts;
    if (pts && t.i < pts.length) {
      const n = pts[t.i], m = pts[t.i + 1] || pts[t.i - 1] || n, dx = m.x - n.x, dz = m.z - n.z, l = Math.hypot(dx, dz) || 1, sg = pts[t.i + 1] ? 1 : -1;
      const wx = n.x - (dz / l) * sg * t.off, wz = n.z + (dx / l) * sg * t.off;                 // chacun sa trace dans la largeur de la piste
      const slope = this.h(s.x, s.z) - this.h(wx, wz), dist = Math.hypot(wx - s.x, wz - s.z);
      s.slide = !this.summer && slope > dist * 0.035 && dist > 0.5;                            // ça descend : il glisse à skis
      const v = s.slide ? 7.5 : slope < -dist * 0.06 ? 2.4 : sp;
      if (this.move(s, wx, wz, v, dt) < 2.5 + v * dt) t.i++;
      return Math.hypot(tx - s.x, tz - s.z) + 5;
    }
    return this.move(s, tx, tz, sp, dt);
  }
  seatPos(l, o, s, out) {                                     // position d'une place sur un véhicule
    const k = l.T.kind, c = cabOf(l, o);
    if (c) {                                                   // debout sur le plancher de la cabine
      const rows = Math.ceil((s.seatN || 1) / c.cols), col = s.seatI % c.cols, row = Math.floor(s.seatI / c.cols);
      out.set((col - (c.cols - 1) / 2) * c.dx, c.y, (row - (rows - 1) / 2) * c.dz).applyQuaternion(o.g.quaternion).add(o.g.position);
    } else if (k === "chair") out.set((s.seatI - (s.seatN - 1) / 2) * (SEATX[l.key] || 0.55), -2.8, -0.2).applyQuaternion(o.g.quaternion).add(o.g.position);
    else { out.copy(o.g.position); out.y = k === "belt" ? o.g.position.y : this.h(out.x, out.z); }
    return out;
  }
  doorPos(c, o, side, out) {                                  // devant la porte, sur le quai
    out.set(side * (c.door + 0.5), 0, 0).applyQuaternion(o.g.quaternion).add(o.g.position); out.y = this.h(out.x, out.z); return out;
  }
  nearSide(c, o, x, z) {                                      // porte du côté le plus proche
    const a = this.doorPos(c, o, 1, _d), da = Math.hypot(a.x - x, a.z - z), b = this.doorPos(c, o, -1, _d);
    return da <= Math.hypot(b.x - x, b.z - z) ? 1 : -1;
  }
  face(s, x, z, dt) { if (Math.hypot(x - s.x, z - s.z) > 0.02) s.yaw += wrapA(Math.atan2(x - s.x, z - s.z) - s.yaw) * Math.min(1, dt * 10); }
  step(s, x, y, z, dt) { this.face(s, x, z, dt); s.x = x; s.y = y; s.z = z; }

  /* entrée : marche jusqu'à la porte puis entre (cabine), ou se place devant le siège qui arrive puis s'assoit */
  boarding(s, dt) {
    const l = s.lift, o = s.veh, c = cabOf(l, o), surface = l.T.kind !== "chair" && !c;
    s.t += dt / (c ? 1.9 : surface ? 1 : 1.5);
    this.seatPos(l, o, s, _a);
    if (surface) { const e = sm(s.t); this.pose(s, false); this.step(s, lerp(s.sx, _a.x, e), lerp(s.sy, _a.y, e), lerp(s.sz, _a.z, e), dt); }
    else if (c) {
      this.pose(s, false, true);
      s.side ||= this.nearSide(c, o, s.sx, s.sz);
      const d = this.doorPos(c, o, s.side, _d);
      if (s.t < 0.6) { const e = sm(s.t / 0.6); this.step(s, lerp(s.sx, d.x, e), lerp(s.sy, d.y, e), lerp(s.sz, d.z, e), dt); }
      else { const e = sm((s.t - 0.6) / 0.4); this.step(s, lerp(d.x, _a.x, e), lerp(d.y, _a.y, e), lerp(d.z, _a.z, e), dt); }
    } else {
      const gy = this.h(_a.x, _a.z);
      if (s.t < 0.65) { const e = sm(s.t / 0.65); this.pose(s, false); this.step(s, lerp(s.sx, _a.x, e), lerp(s.sy, gy, e), lerp(s.sz, _a.z, e), dt); }
      else { const e = sm((s.t - 0.65) / 0.35); this.pose(s, true); s.x = _a.x; s.z = _a.z; s.y = lerp(gy, _a.y, e); }
    }
    if (s.t >= 1) { s.st = "ride"; s.side = 0; }
  }

  /* sortie : sort par la porte puis marche (cabine), ou se lève du siège puis glisse hors de la gare */
  exiting(s, dt) {
    const l = s.lift, o = s.veh;
    s.t += dt;
    if (s.t < 0) { if (l && o) { this.seatPos(l, o, s, _a); s.x = _a.x; s.y = _a.y; s.z = _a.z; } return; }
    const c = l && o ? cabOf(l, o) : null;
    if (!s.from) {
      const ex = l.exitFor() || l.B;
      s.from = { x: s.x, y: s.y, z: s.z }; s.exitX = ex.x + rnd(-2.5, 2.5); s.exitZ = ex.z + rnd(-2.5, 2.5);
      if (c) { const d = this.doorPos(c, o, this.nearSide(c, o, s.exitX, s.exitZ), _d); s.via = { x: d.x, z: d.z }; }
      else s.via = { x: s.x + l.fwd.x * 1.6, z: s.z + l.fwd.z * 1.6 };
      s.k = c ? 0.35 : 0.3;
      s.dur = clamp(0.8 + Math.hypot(s.exitX - s.via.x, s.exitZ - s.via.z) / 3, 1.5, 4);
    }
    const t = clamp(s.t / s.dur, 0, 1), vy = this.h(s.via.x, s.via.z);
    if (c) this.pose(s, false, true); else this.pose(s, l.T.kind === "chair" && t < s.k * 0.5);
    if (t < s.k) {
      const e = sm(t / s.k), x = lerp(s.from.x, s.via.x, e), z = lerp(s.from.z, s.via.z, e);
      if (c) this.step(s, x, lerp(s.from.y, vy, e), z, dt); else { s.x = x; s.z = z; s.y = lerp(s.from.y, vy, e); }
    } else {
      const e = (t - s.k) / (1 - s.k), x = lerp(s.via.x, s.exitX, e), z = lerp(s.via.z, s.exitZ, e);
      this.step(s, x, this.h(x, z), z, dt);
    }
    if (t >= 1) { this.pose(s, false); s.st = "choose"; s.atTop = true; s.veh = null; s.lift = null; s.from = null; }
  }

  /* ---- Remontées : chargement et déchargement ---- */
  runLifts(dt, lifts) {
    for (const l of lifts) {
      const k = l.T.kind, q = this.queues.get(l);
      for (const o of l.veh) {                                // déchargement
        if (!o.pax?.length || !l.arrived(o)) continue;
        o.pax.forEach((s, i) => { s.st = "exit"; s.t = -i * Math.min(0.3, 6 / o.pax.length); s.from = null; s.gone = o; });
        o.pax = [];
      }
      if (!q?.length || !l.running || l.emergency || l.v < 0.05) continue;
      for (let vi = 0; vi < l.veh.length; vi++) {
        const o = l.veh[vi];
        if (o.st && o.st !== "line") continue;
        let ok = false;
        if (k === "tram" || k === "funi") ok = l.dwell > 0 && (vi === 0 ? l.p : l.L - l.p) < 3;
        else { const lp = l.loopLen, dl = k === "belt" ? o.u : ((o.u - l.uBottom + lp + 8) % lp) - 8; ok = k === "belt" ? dl >= 0 && dl < 2 : dl > -1.5 && dl < 1.5; }
        const n = seatsOf(l, o);
        if (!ok || (o.pax?.length || 0) >= n) continue;
        o.pax = o.pax || [];
        const take = [];
        for (const s of q) { if (take.length + o.pax.length >= n) break; if (s.ready) take.push(s); else break; }
        take.forEach((s) => { l.openGate?.((s.x - l.A.x) * l.perp.x + (s.z - l.A.z) * l.perp.z); q.splice(q.indexOf(s), 1); s.st = "board"; s.t = 0; s.veh = o; s.seatN = n; s.seatI = o.pax.length; s.side = 0; s.sx = s.x; s.sy = s.y; s.sz = s.z; s.lift = l; o.pax.push(s); });
      }
    }
  }

  update(dt, min) {
    const lifts = this.getLifts(), pistes = this.getPistes();
    this.min = min; this.reseau.sync(pistes); this.reseau.budget = TEL ? 1 : 3;
    const { open, close } = this.sched, NIGHT = Math.min(1439, close + 150), CLOSE = Math.max(open + 60, close - 180), OPEN = open;
    const day = min >= OPEN && min < NIGHT;
    const a = this.attraction(lifts, pistes); this.lastA = a;
    this.tgt = this.target(lifts, a);
    if (!this.stopMode && this.openToday && min >= OPEN && min <= CLOSE && this.list.length < Math.min(this.tgt, 12)) {      // sans arrêt de bus : quelques piétons du village seulement                    // arrivées étalées dans la matinée
      this.acc += dt * rnd(0.15, 0.4);
      while (this.acc >= 1) { this.acc--; this.spawn(a); }
    } else this.acc = 0;
    if (!day) { if (this.list.length) this.clear(); return; }                              // la nuit : plus personne
    for (const [l, q] of this.queues) if (!lifts.includes(l) || l.closed) { q.forEach((s) => (s.st = "choose")); this.queues.delete(l); }
    this.runLifts(dt, lifts);

    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i], m = s.m;
      if (s.lift && !lifts.includes(s.lift) && (s.st === "queue" || s.st === "board" || s.st === "ride")) { s.st = "choose"; s.veh = null; this.pose(s, false); s.y = this.h(s.x, s.z); }
      if ((min >= NIGHT - 60 || this.storm) && s.st !== "leave" && s.st !== "ride" && s.st !== "board" && s.st !== "exit" && s.st !== "busw" && s.st !== "tobus") s.st = "leave";     // dernière heure : tout le monde rentre
      switch (s.st) {
        case "choose": this.choose(s, lifts, pistes); break;
        case "idle": {                                                                    // rien à faire ici : patiente, puis rentre
          s.idle += dt; if (s.idle > 3) { s.idle = 0; this.choose(s, lifts, pistes); if (s.st === "idle" && ++s.t > 30) s.st = "leave"; }
          break;
        }
        case "go": {
          const g = s.goal; let tx, tz;
          if (g.lift) { this.slot(g.lift, (this.queues.get(g.lift)?.length || 0), _o); tx = _o.x; tz = _o.z; } else { tx = g.x; tz = g.z; }
          if (g.lift && (!lifts.includes(g.lift) || !g.lift.running || g.lift.emergency)) { s.st = "choose"; break; }
          let d;
          if (this.road && !s.cw) { const sS = this.road.side(s.x, s.z), sT = this.road.side(tx, tz); if (sS !== sT) { const cw = this.road.nearestCw(s.x, s.z); if (!cw) { s.avoid = g.lift || null; s.st = "choose"; break; } s.cw = { a: cw.end(sS), b: cw.end(sT), stage: 0, tgt: sT }; } }
          if (s.cw) {                                                                      // traverse la route par le passage piéton
            const c = s.cw, p = c.stage ? c.b : c.a; d = this.move(s, p.x, p.z, 3.4, dt);
            if (d < 0.8) { if (!c.stage) c.stage = 1; else s.cw = null; }
            break;
          }
          d = this.travel(s, tx, tz, 3.4, dt);
          if (d < 1.2) {
            s.rt = null; s.slide = false;
            if (g.then === "queue") { const q = this.queues.get(g.lift) || []; this.queues.set(g.lift, q); q.push(s); s.st = "queue"; s.lift = g.lift; s.ready = false; s.wait = 0; }
            else { s.st = "ski"; s.d = 0; s.v = 1.5; s.off = rnd(-3, 3); }
          }
          break;
        }
        case "queue": {
          const l = s.lift, q = this.queues.get(l); const idx = q ? q.indexOf(s) : -1;
          if (idx < 0) { s.st = "choose"; break; }
          this.slot(l, idx, _o); const d = this.move(s, _o.x, _o.z, 2.6, dt);
          s.ready = idx < SEATS[l.key] + 5 && d < 1.5;                                    // les premiers de la file sont prêts à embarquer
          s.wait += dt; if (!l.running || l.emergency) s.wait += dt * 2;
          if (s.wait > 260 && (!l.running || l.emergency || s.wait > 480)) { q.splice(idx, 1); s.avoid = l; s.st = "choose"; }
          break;
        }
        case "board": this.boarding(s, dt); break;
        case "ride": {
          const l = s.lift, o = s.veh, k = l.T.kind; this.seatPos(l, o, s, _a);
          s.x = _a.x; s.y = _a.y; s.z = _a.z;
          this.pose(s, k === "chair" && !o.cab, !!cabOf(l, o));
          if (!o.pax?.includes(s)) { s.st = "exit"; s.t = 0; s.from = null; }
          break;
        }
        case "exit": this.exiting(s, dt); break;
        case "ski": this.ski(s, dt); break;
        case "down":                                                                       // blessé : attend les secours
          s.downT += dt;
          if (!s.helped && s.downT > 200) { s.st = "leave"; this.stats.unattended++; this.revenue -= 250; this.onUnattended?.(s); }
          break;
        case "carried": break;                                                             // position pilotée par la flotte (traîneau)
        case "leave": {
          const ex = this.exitFor?.(s) || { x: 0, z: 24 }, d = this.travel(s, ex.x, ex.z, 4.5, dt);
          if (d < 3) { if (ex.st) { s.st = "busw"; s.wt = 0; s.st0 = ex.st; this.onExit?.(ex.st, s); break; } this.drop(s); this.list.splice(i, 1); continue; }
          break;
        }
        case "busw": s.wt += dt; if (s.wt > 600) { this.drop(s); this.list.splice(i, 1); continue; } break;          // attend le bus / sa voiture, visible à l'arrêt
        case "tobus": {                                                                    // monte dans le bus ou la voiture
          const t = s.tgt;
          if (!t || !t.m.parent) { this.drop(s); this.list.splice(i, 1); continue; }
          const d = this.move(s, t.m.position.x, t.m.position.z, 3.6, dt);
          if (d < 2.2) { t.pend--; this.drop(s); this.list.splice(i, 1); continue; }
          break;
        }
      }
      /* affichage */
      const moved = Math.hypot(s.x - (s.px ?? s.x), s.z - (s.pz ?? s.z)); s.px = s.x; s.pz = s.z;
      const afoot = s.st === "go" || s.st === "queue" || s.st === "leave" || s.st === "tobus" || s.st === "board" || s.st === "exit";
      const dest = s.st === "go" ? s.goal?.lift : s.st === "queue" ? s.lift : null;
      if (s.st !== "go" && s.st !== "leave") s.slide = false;
      if (s.st === "go" || s.st === "queue") this.pose(s, false, !s.slide && !!dest && !!cabOf(dest, null));          // vers une cabine : skis à la main
      if (afoot && !s.slide && !s.seated && moved > dt * 0.4) { s.stride = (s.stride || 0) + Math.min(moved, 0.4) * 2.7; s.gait = Math.floor(s.stride) % 4; } else s.gait = null;
      const aboard = (s.st === "ride" || (s.st === "exit" && s.t < 0)) && s.veh && cabOf(s.lift, s.veh);
      const e = this.eye, far = !!e && (e.x - s.x) ** 2 + (e.y - s.y) ** 2 + (e.z - s.z) ** 2 > 1300;   // loin : modèle allégé, sans ombre
      if (far !== !!s.far) { s.far = far; m.geometry = this.geoFor(s, s.seated); m.castShadow = !far; }
      const want = this.geoFor(s, s.seated); if (m.geometry !== want) m.geometry = want;
      m.visible = !aboard || !far || s.veh.open > 0.2;             // cabines vitrées : on voit les passagers de près, portes fermées aussi
      m.position.set(s.x, s.y + (s.gait != null ? (s.gait % 2) * 0.035 : 0), s.z);
      if (s.st === "ride" && s.veh) { if (s.seated) m.quaternion.copy(s.veh.g.quaternion); else m.rotation.set(0, s.lift.yaw, 0); }
      else if ((s.st === "board" || s.st === "exit") && s.seated && s.veh) m.quaternion.copy(s.veh.g.quaternion);
      else if (s.st === "down" || s.st === "carried") { _e.set(-1.5, s.yaw, 0, "YXZ"); m.quaternion.setFromEuler(_e); m.position.y += 0.22; }
      else { _e.set(s.slide ? 0.22 : s.st === "go" ? 0 : s.lean || 0, s.yaw, 0, "YXZ"); m.quaternion.setFromEuler(_e); }
    }
    this.lastMin = min;
  }

  ski(s, dt) {
    const p = s.piste; if (!p) { s.st = "choose"; return; }
    p.at(s.d, 0, _o);
    const gm = (p.groom || 0) * (p.gprog || 0);
    const vmax = VMAX[s.skill] * (0.8 + 0.25 * (s.skill === p.lv ? 1 : 0)) * (1 + 0.12 * gm), tv = clamp(2.6 + _o.s * 34, 2.2, vmax);
    s.v += (tv - s.v) * Math.min(1, dt * 1.6);
    s.d += s.v * dt;
    this.neige?.wear(p, s.d, s.v * dt); s.snow = this.summer && !!this.neige?.skiable(p);
    s.ph += dt * s.fq * (0.6 + s.v * 0.12);
    const amp = clamp(1.6 + s.skill * 1.1, 1, 5), off = clamp(s.off * 0.97 + Math.sin(s.ph) * amp * (1 - 0.15 * s.skill), -PW / 2 + 1, PW / 2 - 1);
    p.at(s.d, off, _o);
    const nx = _o.x, nz = _o.z, dx = nx - s.x, dz = nz - s.z;
    if (Math.hypot(dx, dz) > 0.01) s.yaw += wrapA(Math.atan2(dx, dz) - s.yaw) * Math.min(1, dt * 8);
    s.x = nx; s.z = nz; s.y = this.h(nx, nz);
    s.lean = this.summer ? 0.06 : 0.28 + Math.min(0.2, s.v * 0.012);
    this.pose(s, false);
    if (this.accidents !== false) {                                   // chute : plus probable sur une piste trop dure, moins sur piste damée
      const mis = s.skill < p.lv ? 3 + 3 * (p.lv - s.skill) : s.skill > p.lv ? 0.5 : 1, risk = 0.00022 * (s.v / 10) * mis * (1 - 0.6 * gm) * dt * 60 / 60;
      if (Math.random() < risk && this.list.filter((q) => q.st === "down" || q.st === "carried").length < 3) {
        s.st = "down"; s.downT = 0; s.v = 0; s.helped = false; s.lean = 0; this.pose(s, false); this.stats.accidents++; this.onAccident?.(s, p); return;
      }
    }
    if (s.d >= p.len - 2) { s.snow = false; s.st = "choose"; s.lean = 0; s.piste = null; s.atTop = false; }
  }
}

