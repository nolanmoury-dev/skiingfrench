import { Fleet, makeBuilding, isBuilding, BUILDINGS } from "./fleet.js";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Lift, TYPES, lifthooks } from "./lifts.js";
import { makeProp } from "./props.js";
import { Effects } from "./effects.js";
import { Neige } from "./neige.js";
import { Piste, Skiers, LEVELS, SKILLS, levelForSlope } from "./skiers.js";
import { GameAudio } from "./audio.js";
import { Weather, KINDS } from "./weather.js";
import { Race, defCfg, buildCourseVisuals, BIATHLON_COST, GRADIN_COST, MAX_GRADINS } from "./race.js";
import { MiniGame } from "./minigame.js";
import { Tuto } from "./tuto.js";
import { skiRigGeo, bikeRigGeo } from "./skiermodels.js";
import { AVAL_EQ, makeAvalProp, Avalanche } from "./avalanche.js";
import { Construire } from "./construire.js";
import { Graphics, snowMaterial, treeGeometry, treeMaterial } from "./graphics.js";
import { Niveaux, LEVEL_XP, liftLevel, PISTE_LEVEL, BIATHLON_LEVEL, BUILD_LEVEL } from "./niveaux.js";
import { makeModel, MODEL_SIZE } from "./modeles_construction.js";
import { Montagne } from "./montagne.js";
import { SEED_2A, height2A, LIFTS_2A, PISTES_2A, STOPS_2A, EQ_2A } from "./alpes.js";
import { Road, Traffic, STOPS, isStop, makeStop, makeCrosswalk, makePlanSign, makeRestaurant, planCanvas, planTex } from "./town.js";

const $ = (id) => document.getElementById(id);
const SIZE = 1400, SEG = 320, LIM = SIZE / 2 - 8;

/* ---------- Bruit et relief (montagne aléatoire, pentes douces) ---------- */
let offX = 0, offZ = 0;
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let pads = [], padN = 1, bulk = false, station = null, mapName = null;   // bulk : on refait le terrain une seule fois après un gros chargement
function height(x, z) {                                   // relief + plates-formes aplanies (bâtiments, hangars)
  let y = heightRaw(x, z);
  for (let k = 0; k < 2 * pads.length; k++) {           // 1re passe : plates-formes et pistes ; 2e passe : routes (la route l'emporte toujours, rien ne l'écrase)
    const p = pads[k % pads.length]; if (!!p.road !== (k >= pads.length)) continue;
    const dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz > p.R2) continue;
    if (p.pts) {                                        // couloir de piste : terrain lissé le long du tracé, à plat en travers
      let best = 1e9, ty = y;
      for (let j = 0; j < p.pts.length - 1; j++) {
        const a = p.pts[j], b = p.pts[j + 1], sx = b.x - a.x, sz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * sx + (z - a.z) * sz) / (sx * sx + sz * sz || 1)));
        const d2 = (x - a.x - sx * t) ** 2 + (z - a.z - sz * t) ** 2; if (d2 < best) { best = d2; ty = a.y + (b.y - a.y) * t; }
      }
      const w = 1 - smooth(p.hw, p.hw + p.blend, Math.sqrt(best)); if (w > 0) y += (ty - y) * w;
      continue;
    }
    const lx = Math.abs(dx * p.c - dz * p.s) - p.hw, lz = Math.abs(dx * p.s + dz * p.c) - p.hd;
    const d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0)), w = 1 - smooth(0, p.blend, d);
    if (w > 0) y += (p.y - y) * w;
  }
  return y;
}
let mont = null;
function heightRaw(x, z) { return heightBase(x, z) + (mont ? mont.at(x, z) : 0); }
function heightBase(x, z) {
  if (station) { const d = station.rz - z, f = 1 - smooth(60, 250, Math.abs(d)); return height2A(x, d + station.off(x) * f, noise); }
  const X = x + offX, Z = z + offZ;
  let r = 0, s = 0, a = 1, f = 0.0055;
  for (let i = 0; i < 4; i++) { const n = noise(X * f, Z * f); r += a * (1 - Math.abs(n * 2 - 1)); s += a * n; a *= 0.5; f *= 2.1; }
  let peaks = (r * 0.45 + s * 0.55) * 80 - 20;                // montagne plus haute, façonnée en paliers : monter, plat, monter, plat…
  { const T = 22, q = peaks / T, fl = Math.floor(q); peaks = peaks * 0.82 + (fl + smooth(0.3, 1, q - fl)) * T * 0.18; peaks = peaks * 1.18; }   // pentes continues, raides par endroits, très peu de plats
  const valley = 1.5 + noise(x * 0.03, z * 0.03) * 1.5;      // village : fond de vallée presque plat
  return valley + (peaks - valley) * smooth(45, 220, Math.hypot(x, z));
}
height.level = (x, z, yaw, hw, hd, y, blend = 10) => {
  if (y === undefined) { let s = 0, n = 0; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const lx = a * hw, lz = b * hd; s += height(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)); n++; } y = s / n; }
  const p = { id: padN++, x, z, yaw, hw, hd, y, blend, c: Math.cos(yaw), s: Math.sin(yaw), R2: (Math.hypot(hw, hd) + blend) ** 2 };
  pads.push(p); reshape(p); return p;
};
function smoothYs(path, base, passes = 30) {
  const ys = path.map((q) => base(q.x, q.z));
  for (let pass = 0; pass < passes; pass++) for (let i = 1; i < ys.length - 1; i++) ys[i] = ys[i - 1] * 0.25 + ys[i] * 0.5 + ys[i + 1] * 0.25;
  return ys;
}
function mkCorridor(pts, hw, blend) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
  const hd = Math.hypot(x1 - x0, z1 - z0) / 2 + hw + blend;
  return { id: padN++, x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw, hd, blend, pts, R2: hd * hd + 1, c: 1, s: 0, y: 0 };
}
height.corridor = (path, hw = 9, blend = 12, road = false) => {
  const ys = smoothYs(path, (x, z) => height(x, z));
  const p = mkCorridor(path.map((q, i) => ({ x: q.x, z: q.z, y: ys[i] })), hw, blend); p.road = road;
  pads.push(p); reshape(p); return p;
};
height.flatCorridor = (path, y, hw = 9, blend = 12) => { const p = mkCorridor(path.map((q) => ({ x: q.x, z: q.z, y })), hw, blend); pads.push(p); reshape(p); return p; };
height.unlevel = (p) => { if (!p || !pads.includes(p)) return; pads = pads.filter((q) => q !== p); reshape(p); };
const newSeed = () => Math.floor(Math.random() * 1e6);

/* ---------- Scène ---------- */
const canvas = $("scene");
const TOUCH = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
if (TOUCH) document.body.classList.add("is-touch");
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const sky = new THREE.Color(0x9cc6ee);
scene.background = sky;
scene.fog = new THREE.Fog(sky, 350, 1100);
const wx = new Weather(scene), WX_GREY = new THREE.Color(0x8d97a3); let wxApplied = 0;
wx.setGround(height);                                       // les flocons se posent sur le relief
const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 2600);
camera.position.set(90, 70, 130);

const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, maxPolarAngle: Math.PI * 0.48, minDistance: 15, maxDistance: 900, autoRotate: true, autoRotateSpeed: 0.5 });
controls.target.set(0, 12, 0);

const hemi = new THREE.HemisphereLight(0xdcecff, 0x6b7f99, 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
sun.position.set(-160, 220, 90);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 10, far: 800 });
scene.add(sun, sun.target);
const gfx = new Graphics(renderer, scene, camera, sun), sunOff = new THREE.Vector3();

/* ---------- Monde (régénérable) ---------- */
const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
const treeGeo = treeGeometry(TOUCH);
const treeMat = new THREE.MeshStandardMaterial({ color: 0x1f4a47, roughness: 0.9 });
snowMaterial(terrainMat); treeMaterial(treeMat);
let terrain = null, trees = null, treePts = [], mapBase = null, treeM0 = null;
/* Saisons : hiver (neige) / été (herbe, vélo). seasonT : 0 = hiver, 1 = été, avec fondu. */
let season = "hiver", seasonSince = 0, seasonT = 0, seasonGoal = 0, terrainCols = null;
const SEA = { skyW: new THREE.Color(0x9cc6ee), skyS: new THREE.Color(0x6fb6f0), hsW: new THREE.Color(0xdcecff), hsS: new THREE.Color(0xeaf4ff), hgW: new THREE.Color(0x6b7f99), hgS: new THREE.Color(0x7d9560),
  sunW: new THREE.Color(0xfff4e0), sunS: new THREE.Color(0xffe9c4), trW: new THREE.Color(0x1f4a47), trS: new THREE.Color(0x2f7d3a) };
let nightT = 0, fx = null, fleet = null;
const NI = { sky: new THREE.Color(0x070d22), hs: new THREE.Color(0x2b3d70), hg: new THREE.Color(0x10162a), sun: new THREE.Color(0x8aa6e8) };
function nightAmt(min) {                                   // 0 = plein jour, 1 = nuit noire (crépuscule plus tardif en été)
  const d0 = 1050 + 90 * seasonT, d1 = d0 + 120, w0 = 360 - 30 * seasonT, w1 = w0 + 120;
  if (min >= d1 || min < w0) return 1; if (min >= d0) return (min - d0) / 120; if (min < w1) return 1 - (min - w0) / 120; return 0;
}
function applyLight() {
  const t = seasonT, n = nightT;
  sky.copy(SEA.skyW).lerp(SEA.skyS, t).lerp(NI.sky, n * 0.95).lerp(WX_GREY, wx.dark * 0.75 * (1 - n)); scene.fog.color.copy(sky);
  hemi.color.copy(SEA.hsW).lerp(SEA.hsS, t).lerp(NI.hs, n); hemi.groundColor.copy(SEA.hgW).lerp(SEA.hgS, t).lerp(NI.hg, n); hemi.intensity = (gfx.low ? 1.25 : 0.55) * (1 - 0.6 * n) * (1 - 0.25 * wx.dark);
  sun.color.copy(SEA.sunW).lerp(SEA.sunS, t).lerp(NI.sun, n); sun.intensity = (2.7 + 0.2 * t) * (1 - 0.88 * n) * (1 - 0.7 * wx.dark);
}
function blendSeason(t) {
  seasonT = t;
  if (terrainCols && terrain) {
    const a = terrain.geometry.attributes.color, { w, s } = terrainCols;
    for (let i = 0; i < a.array.length; i++) a.array[i] = w[i] + (s[i] - w[i]) * t;
    a.needsUpdate = true;
  }
  treeMat.color.copy(SEA.trW).lerp(SEA.trS, t);
  applyLight();
}
const C_SNOW = new THREE.Color(0xf6fbff), C_ROCK = new THREE.Color(0x6d7684), C_GA = new THREE.Color(0x5a9a42), C_GB = new THREE.Color(0x86bd5c), C_ALP = new THREE.Color(0xa3a98f), _pc = new THREE.Color();
function paint(i, pos, nrm, col, colS) {
  const x = pos.getX(i), z = pos.getZ(i), steep = 1 - nrm.getY(i) + (noise(x * 0.2, z * 0.2) - 0.5) * 0.04, k = station ? smooth(0.13, 0.34, steep) : smooth(0.06, 0.2, steep), c = _pc;
  c.copy(C_SNOW).lerp(C_ROCK, k); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  c.copy(C_GA).lerp(C_GB, noise(x * 0.04 + 9, z * 0.04)).lerp(C_ALP, smooth(50, 85, pos.getY(i))).lerp(C_ROCK, k); colS[i * 3] = c.r; colS[i * 3 + 1] = c.g; colS[i * 3 + 2] = c.b;
}
/* le terrain suit les plates-formes : on remonte les sommets de la zone, puis normales, couleurs et sapins */
function reshape(p) {
  if (!terrain || bulk) return;
  const g = terrain.geometry, pos = g.attributes.position, R = Math.hypot(p.hw, p.hd) + p.blend + 2;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); if (Math.abs(x - p.x) < R && Math.abs(z - p.z) < R) pos.setY(i, height(x, z)); }
  pos.needsUpdate = true; g.computeVertexNormals();
  const nrm = g.attributes.normal, { w, s } = terrainCols, R2 = R + 4;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); if (Math.abs(x - p.x) < R2 && Math.abs(z - p.z) < R2) paint(i, pos, nrm, w, s); }
  g.computeBoundingSphere(); blendSeason(seasonT); clearTrees();
}
let road = null, roadGroup = null, traffic = null;
function buildRoad() {                                  // route d'ouest en est, taillée dans le relief (avant de fabriquer le terrain)
  if (roadGroup) { scene.remove(roadGroup); road.dispose(); roadGroup = null; }
  road = new Road(SIZE);
  station = null;
  if (mapName === "2b") {                                  // Les 2 Alpes : route = rue principale, déplacée pour laisser la place à la montagne côté glacier
    const RZ = 440, z0 = road.pts.reduce((a, q) => (Math.abs(q.x) < Math.abs(a.x) ? q : a)).z;
    road.pts.forEach((q) => (q.z += RZ - z0));
    const tab = []; for (let x = -700; x <= 700; x += 10) tab.push(road.pts.reduce((m, q) => (Math.abs(q.x - x) < Math.abs(m.x - x) ? q : m)).z - RZ);
    station = { rz: RZ, off: (x) => tab[Math.max(0, Math.min(140, Math.round((x + 700) / 10)))] };
  }
  const ys = smoothYs(road.pts, heightBase, 40); road.pts.forEach((q, i) => (q.y = ys[i]));
  const pts = road.pts.map((q) => ({ x: q.x, z: q.z, y: q.y }));
  for (let i = 0; i < pts.length - 1; i += 10) { const c = mkCorridor(pts.slice(i, i + 12), 7.5, 18); c.road = true; pads.push(c); }
}
function buildWorld(seed) {
  pads = [];
  offX = hash(seed, 1.7) * 4000; offZ = hash(seed, 9.3) * 4000;
  buildRoad();
  $("seed").textContent = "#" + seed;
  if (terrain) { scene.remove(terrain); terrain.geometry.dispose(); }
  if (trees) { scene.remove(trees); trees.dispose(); }

  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const col = new Float32Array(pos.count * 3), colS = new Float32Array(pos.count * 3), nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) paint(i, pos, nrm, col, colS);
  terrainCols = { w: col, s: colS };
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(col), 3));
  terrain = new THREE.Mesh(geo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  trees = new THREE.InstancedMesh(treeGeo, treeMat, 4600);
  trees.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  treePts = []; felled = new Set();
  let ra = seed >>> 0;
  const rnd = () => { ra = (ra + 0x6d2b79f5) >>> 0; let t = ra; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let t = 0; t < 24000 && treePts.length < 2600; t++) {
    const x = (rnd() - 0.5) * (SIZE - 40), z = (rnd() - 0.5) * (SIZE - 40);
    if (Math.hypot(x, z) < 30 || road.near(x, z).d < 10) continue;
    if (mont) mont.off = true;
    let y = height(x, z); const slope = Math.abs(height(x + 2, z) - y) + Math.abs(height(x, z + 2) - y);
    if (mont) mont.off = false;
    if (station ? slope > 3.4 || y > 55 || y < -75 : slope > 2 || y > 70 || y < -4) continue;
    const k = 0.7 + rnd() * 0.9;
    m.compose(p.set(x, height(x, z), z), q, s.set(k, k, k));
    trees.setMatrixAt(treePts.length, m);
    treePts.push([x, z, k]);
  }
  baseTrees = treePts.length;
  for (const [x, z, k] of planted) { m.compose(p.set(x, height(x, z), z), q, s.set(k, k, k)); trees.setMatrixAt(treePts.length, m); treePts.push([x, z, k]); }
  trees.count = treePts.length;
  scene.add(trees); treeM0 = trees.instanceMatrix.array.slice();
  roadGroup = road.build(height); scene.add(roadGroup);
  if (skiers) { skiers.road = road; traffic.road = road; traffic.clear(); }
  blendSeason(seasonT);
  buildMap();
}

/* ---------- Carte (touche M) ---------- */
function buildMap() {
  const N = 340, hs = new Float32Array(N * N), cl = (v) => Math.min(N - 1, Math.max(0, v));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hs[j * N + i] = height((i / (N - 1) - 0.5) * SIZE, (j / (N - 1) - 0.5) * SIZE);
  const H = (i, j) => hs[cl(j) * N + cl(i)];
  const img = new ImageData(N, N), cell = SIZE / (N - 1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const h = H(i, j), dx = H(i + 1, j) - H(i - 1, j), dz = H(i, j + 1) - H(i, j - 1);
    const light = Math.min(1.1, Math.max(0.65, 0.86 - (dx + dz) * 0.04));
    const slope = Math.hypot(dx, dz) / (2 * cell), t = Math.min(1, Math.max(0, h / 60)), rk = smooth(0.12, 0.4, slope);
    let r = 206 + 49 * t, g = 226 + 29 * t, b = 246 + 9 * t;
    r += (125 - r) * rk; g += (135 - g) * rk; b += (150 - b) * rk;
    const k = Math.floor(h / 6) !== Math.floor(H(i + 1, j) / 6) || Math.floor(h / 6) !== Math.floor(H(i, j + 1) / 6) ? 0.78 : 1;
    const o = (j * N + i) * 4;
    img.data[o] = r * light * k; img.data[o + 1] = g * light * k; img.data[o + 2] = b * light * k; img.data[o + 3] = 255;
  }
  mapBase = document.createElement("canvas"); mapBase.width = mapBase.height = N;
  mapBase.getContext("2d").putImageData(img, 0, 0);
}
const mctx = $("mapcanvas").getContext("2d"), dirV = new THREE.Vector3();
const mv = { zoom: 1, cx: 0, cz: 0 };
/* Dessine la carte (monde → pixels) : relief, route, pistes, remontées, arrêts, passages piétons, panneaux ; sert à la carte M et aux panneaux « plan des pistes » */
function renderMap(ctx, W, v, o = {}) {
  const S = (W / SIZE) * v.zoom, px = (k) => k / S;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, W); ctx.setTransform(S, 0, 0, S, W / 2 - v.cx * S, W / 2 - v.cz * S);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(mapBase, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
  ctx.fillStyle = "rgba(31,74,71,.7)"; treePts.forEach(([x, z], i) => { if (!trees || trees.instanceMatrix.array[i * 16]) ctx.fillRect(x - px(1), z - px(1), px(2), px(2)); });
  ctx.lineJoin = ctx.lineCap = "round";
  if (road) { ctx.strokeStyle = "#2c3038"; ctx.lineWidth = px(7); ctx.beginPath(); road.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.z) : ctx.moveTo(q.x, q.z))); ctx.stroke();
    ctx.strokeStyle = "#f3f1e2"; ctx.lineWidth = px(1); ctx.setLineDash([px(6), px(6)]); ctx.stroke(); ctx.setLineDash([]); }
  ctx.lineWidth = px(6); for (const p of pistes) { ctx.strokeStyle = LEVELS[p.lv].css; ctx.globalAlpha = 0.9; ctx.beginPath(); p.path.forEach((q, i) => (i ? ctx.lineTo(q.x, q.z) : ctx.moveTo(q.x, q.z))); ctx.stroke(); }
  ctx.globalAlpha = 1;
  ctx.font = `700 ${px(12)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const l of lifts) {                                                       // remontées : trait noir, gares, nom
    const col = l.building ? "#e8821a" : l.running ? "#1fa35c" : "#d8323b";
    ctx.strokeStyle = "#000"; ctx.lineWidth = px(5); ctx.beginPath(); ctx.moveTo(l.A.x, l.A.z); ctx.lineTo(l.B.x, l.B.z); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = px(2.6); ctx.setLineDash(l.building ? [px(5), px(4)] : []); ctx.stroke(); ctx.setLineDash([]);
    for (const q of [l.A, l.B]) { ctx.fillStyle = "#fff"; ctx.strokeStyle = "#000"; ctx.lineWidth = px(1.6); ctx.beginPath(); ctx.arc(q.x, q.z, px(5), 0, 7); ctx.fill(); ctx.stroke(); }
    const mx = (l.A.x + l.B.x) / 2, mz = (l.A.z + l.B.z) / 2; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#0f2a5c"; ctx.lineWidth = px(3); const lab = l.custom ? l.name : l.T.code + " " + (l.name.match(/\d+$/) || [""])[0]; ctx.strokeText(lab, mx, mz - px(11)); ctx.fillText(lab, mx, mz - px(11));
  }
  for (const e of eqs) {
    if (isStop(e.type)) { ctx.fillStyle = "#1f6bd1"; ctx.strokeStyle = "#fff"; ctx.lineWidth = px(1.6); const w = e.type === "arret_bus" ? 7 : 12; ctx.fillRect(e.x - px(w), e.z - px(w * 0.7), px(w * 2), px(w * 1.4)); ctx.strokeRect(e.x - px(w), e.z - px(w * 0.7), px(w * 2), px(w * 1.4)); ctx.fillStyle = "#fff"; ctx.fillText(STOPS[e.type].kind === "car" ? "P" : "BUS", e.x, e.z); }
    else if (e.type === "passage_pieton") { ctx.fillStyle = "#fff"; ctx.strokeStyle = "#000"; ctx.lineWidth = px(1.2); ctx.fillRect(e.x - px(5), e.z - px(5), px(10), px(10)); ctx.strokeRect(e.x - px(5), e.z - px(5), px(10), px(10)); }
    else if (e.type === "plan_pistes") { ctx.fillStyle = "#d8323b"; ctx.beginPath(); ctx.arc(e.x, e.z, px(5), 0, 7); ctx.fill(); }
    else if (isLodge(e.type)) { ctx.fillStyle = isHotel(e.type) ? "#6b3fa0" : "#8a5a33"; ctx.strokeStyle = "#fff"; ctx.lineWidth = px(1.2); ctx.fillRect(e.x - px(7), e.z - px(5), px(14), px(10)); ctx.strokeRect(e.x - px(7), e.z - px(5), px(14), px(10)); ctx.fillStyle = "#fff"; ctx.fillText(isHotel(e.type) ? "H" : "R", e.x, e.z); }
    else if (isBuilding(e.type)) { ctx.fillStyle = "#e8821a"; ctx.strokeStyle = "#000"; ctx.lineWidth = px(1.2); ctx.fillRect(e.x - px(5), e.z - px(5), px(10), px(10)); ctx.strokeRect(e.x - px(5), e.z - px(5), px(10), px(10)); }
  }
  if (o.skiers) for (const s of skiers.list) { ctx.fillStyle = LEVELS[s.skill].css; ctx.fillRect(s.x - px(2), s.z - px(2), px(4), px(4)); }
  ctx.fillStyle = "#0f2a5c"; ctx.strokeStyle = "#fff"; ctx.lineWidth = px(3); ctx.beginPath(); ctx.arc(0, 0, px(8), 0, 7); ctx.stroke(); ctx.fill();
  if (o.player) { camera.getWorldDirection(dirV); ctx.save(); ctx.translate(camera.position.x, camera.position.z); ctx.rotate(Math.atan2(dirV.z, dirV.x)); ctx.scale(1 / S, 1 / S);
    ctx.fillStyle = "#d8323b"; ctx.strokeStyle = "#000"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -6); ctx.lineTo(-7, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (o.title) { ctx.fillStyle = "rgba(15,42,92,.92)"; ctx.fillRect(0, 0, W, 40); ctx.fillStyle = "#fff"; ctx.font = "700 24px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(o.title, 12, 21);
    LEVELS.forEach((L, i) => { ctx.fillStyle = L.css; ctx.fillRect(W - 220 + i * 52, 12, 14, 14); ctx.fillStyle = "#fff"; ctx.font = "600 13px sans-serif"; ctx.fillText(L.name.slice(0, 3) + ".", W - 202 + i * 52, 20); }); }
}
function drawMap() {
  renderMap(mctx, 560, mv, { skiers: true, player: true });
  mctx.fillStyle = "#000"; mctx.font = "700 20px sans-serif"; mctx.textAlign = "left"; mctx.textBaseline = "alphabetic"; mctx.fillText("N ↑", 12, 28); mctx.fillText("×" + mv.zoom.toFixed(1), 12, 52);
}
{                                                                                  // zoom molette / pincement, déplacement au doigt ou à la souris
  const cv = $("mapcanvas"), pts = new Map(); let last = 0;
  const lim = () => { const h = SIZE / 2 * (1 - 1 / mv.zoom); mv.cx = Math.max(-h, Math.min(h, mv.cx)); mv.cz = Math.max(-h, Math.min(h, mv.cz)); };
  const zoomAt = (f, ex, ey) => { const r = cv.getBoundingClientRect(), u = ((ex - r.left) / r.width - 0.5), w = ((ey - r.top) / r.height - 0.5), z0 = mv.zoom; mv.zoom = Math.max(1, Math.min(8, z0 * f)); const k = SIZE * (1 / z0 - 1 / mv.zoom); mv.cx += u * k; mv.cz += w * k; lim(); drawMap(); };
  cv.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY); }, { passive: false });
  cv.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = 0; try { cv.setPointerCapture(e.pointerId); } catch {} });
  cv.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId); if (!p) return; const r = cv.getBoundingClientRect();
    if (pts.size === 2) { const [a, b] = [...pts.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y); p.x = e.clientX; p.y = e.clientY; const [c, d] = [...pts.values()], d1 = Math.hypot(c.x - d.x, c.y - d.y); if (last && d1) zoomAt(d1 / last, (c.x + d.x) / 2, (c.y + d.y) / 2); last = d1; return; }
    mv.cx -= ((e.clientX - p.x) / r.width) * (SIZE / mv.zoom); mv.cz -= ((e.clientY - p.y) / r.height) * (SIZE / mv.zoom); p.x = e.clientX; p.y = e.clientY; lim(); drawMap();
  });
  const up = (e) => { pts.delete(e.pointerId); last = 0; }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  $("map-zin").onclick = () => { const r = cv.getBoundingClientRect(); zoomAt(1.4, r.left + r.width / 2, r.top + r.height / 2); };
  $("map-zout").onclick = () => { const r = cv.getBoundingClientRect(); zoomAt(0.7, r.left + r.width / 2, r.top + r.height / 2); };
  $("map-home").onclick = () => { mv.zoom = 1; mv.cx = mv.cz = 0; drawMap(); };
}
/* panneaux « plan des pistes » : la même carte, centrée sur les pistes et remontées, mise à jour quand on construit */
let planDirty = true, planT = 0; const lastP = { x: 0, z: 0 };
function markPlan() { planDirty = true; }
function updatePlan() {
  if (!planDirty || !eqs.some((e) => e.type === "plan_pistes")) return; planDirty = false;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const add = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
  pistes.forEach((p) => p.path.forEach((q) => add(q.x, q.z))); lifts.forEach((l) => { add(l.A.x, l.A.z); add(l.B.x, l.B.z); }); add(0, 0);
  const span = Math.max(260, x1 - x0, z1 - z0) + 120; renderMap(planCanvas.getContext("2d"), 512, { zoom: Math.min(6, SIZE / span), cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 }, { title: "SkiingFrench · Plan des pistes" }); planTex.needsUpdate = true;
}

/* ---------- Vue à pied (touche C) ---------- */
const player = { x: 0, z: 40, yaw: 0, pitch: 0 };
const keys = new Set();
/* touches modifiables (Options du menu) */
const KB_DEF = { cam: "c", map: "m", tab: ",", skis: "k", con: "e", board: "b", rot: "r", end: "enter", fwd: "z", back: "s", left: "q", right: "d", run: "shift", up: " ", down: "x" };
const KB_LAB = { cam: "Vue à pied / aérienne", map: "Carte", tab: "Tablette", skis: "Enfiler les skis", con: "Pupitre de commande", board: "Embarquer", rot: "Tourner le bâtiment", end: "Terminer la piste", fwd: "Avancer (bâtons)", back: "Reculer / chasse-neige", left: "Gauche", right: "Droite", run: "Courir / vitesse", up: "Caméra : monter", down: "Caméra : descendre" };
const KB = { ...KB_DEF }; let rebind = null;
const keyName = (k) => (k === " " ? "Espace" : k === "shift" ? "Maj" : k === "enter" ? "Entrée" : k.length === 1 ? k.toUpperCase() : k.replace("arrow", "Flèche "));
const kd = (a) => keys.has(KB[a]);
const axF = () => (kd("fwd") || keys.has("arrowup") ? 1 : 0) - (kd("back") || keys.has("arrowdown") ? 1 : 0);
const axR = () => (kd("right") || keys.has("arrowright") ? 1 : 0) - (kd("left") || keys.has("arrowleft") ? 1 : 0);
let mode = "orbit", playing = false;
let skis = false, ride = null, consoleOpen = false;
let bg = false, intro = null;
let sandbox = false; const sbo = { free: false, nocost: false, safe: false, hold: false, crowd: 1 };
const vel = { x: 0, z: 0 }, eye = new THREE.Vector3(), fwd = new THREE.Vector3();
const lock = () => { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
const overlays = [$("tablet"), $("map")];
const overlayOpen = () => consoleOpen || overlays.some((o) => !o.classList.contains("hidden"));
function closeAll() { overlays.forEach((o) => o.classList.add("hidden")); closeConsole(false); }
function toggle(el) {
  const was = !el.classList.contains("hidden");
  closeAll();
  if (!was) { el.classList.remove("hidden"); document.exitPointerLock?.(); keys.clear(); if (el.id === "tablet") showView("home"); }
}
let landing = false, roof = null, dive = null;
function enterFps(at) {
  mode = "fps"; landing = false;
  const t = at || controls.target, from = camera.position.clone();
  player.x = t.x; player.z = t.z;
  camera.getWorldDirection(dirV);
  player.yaw = Math.atan2(-dirV.x, -dirV.z); player.pitch = 0;
  camera.rotation.order = "YXZ";
  camera.position.set(player.x, height(player.x, player.z) + 1.7, player.z);
  dive = at ? { from, to: camera.position.clone(), t: 0 } : null; if (dive) camera.position.copy(from);     // descente animée vers l'endroit choisi
  controls.enabled = false;
  canvas.requestPointerLock?.();
}
function exitFps() {
  camera.fov = 55; camera.updateProjectionMatrix(); ski.roll = 0; ski.tuck = 0;
  mode = "orbit"; ride = null; roof = null; dive = null; closeConsole(false); vel.x = vel.z = 0; skiRig.visible = false; bikeRig.visible = false;
  document.exitPointerLock?.();
  const g = height(player.x, player.z);
  controls.enabled = true;
  controls.target.set(player.x, g, player.z);
  camera.position.set(player.x + 35, g + 28, player.z + 35);
}
const toggleCam = () => {
  if (!playing) return; closeAll();
  if (mode !== "orbit") return exitFps();
  if (landing) return enterFps();                       // 2e appui : on atterrit au centre de la vue
  landing = true; toast("👣 Touche l'endroit où tu veux atterrir.");
};
/* échelle de gare : monter sur la passerelle technique, ou redescendre */
const _lv = new THREE.Vector3();
function nearLadder() {
  if (mode !== "fps" || ride) return null;
  if (roof) return roof;
  for (const l of lifts) for (const c of l.climbs || []) { c.n.localToWorld(_lv.copy(c.foot)); if (Math.hypot(player.x - _lv.x, player.z - _lv.z) < 2.6) return c; }
  return null;
}
function climb(c) {
  const up = roof !== c, p = up ? c.top : c.foot; c.n.updateWorldMatrix(true, false); c.n.localToWorld(_lv.copy(p));
  player.x = _lv.x; player.z = _lv.z; roof = up ? c : null; skis = false; player.pitch = up ? -0.4 : 0; if (up) { c.n.localToWorld(_lv.set(0, c.y, 0)); player.yaw = Math.atan2(player.x - _lv.x, player.z - _lv.z); } vel.x = vel.z = 0;
  toast(up ? "🪜 Tu es sur la passerelle : regarde la mécanique. Rappuie pour redescendre." : "Tu es redescendu.");
}
/* Physique du ski : gravité le long de la pente, carres (la vitesse latérale s'efface),
   chasse-neige (S), position de recherche de vitesse (Maj), poussée des bâtons (Z) et virages (Q/D ou souris). */
const ski = { v: 0, roll: 0, tuck: 0, dist: 0 };
const skiKmh = () => Math.round(Math.hypot(vel.x, vel.z) * 3.6);
const onBike = () => season === "ete" && !neige?.skiableAt(player.x, player.z);     // été : à skis seulement sur une piste enneigée et damée
function walk(dt) {
  if (dive) {
    dive.t = Math.min(1, dive.t + dt / 1.4); const e = dive.t * dive.t * (3 - 2 * dive.t);
    camera.position.lerpVectors(dive.from, dive.to, e); camera.rotation.set(-0.7 * (1 - e), player.yaw, 0, "YXZ");
    if (dive.t >= 1) dive = null; return;
  }
  const run = kd("run");
  const f = Math.max(-1, Math.min(1, axF() + joy.y));
  const r = Math.max(-1, Math.min(1, axR() + joy.x));
  let dx, dz, turnLean = 0;
  if (skis) {
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw), lx = Math.cos(player.yaw), lz = -Math.sin(player.yaw);
    const e = 1.5, gx = (height(player.x + e, player.z) - height(player.x - e, player.z)) / (2 * e), gz = (height(player.x, player.z + e) - height(player.x, player.z - e)) / (2 * e);
    const bk = onBike(), k = (bk ? 8 : 9.81) / (1 + gx * gx + gz * gz);   // composante de la gravité le long de la pente (vélo : un peu moins)
    vel.x -= gx * k * dt; vel.z -= gz * k * dt;
    let vf = vel.x * fx + vel.z * fz, vl = vel.x * lx + vel.z * lz;
    const braking = f < 0, tuck = run && f >= 0 && vf > 3;
    // virages : Q/D tournent les skis (moins vite quand on va vite)
    const speed = Math.hypot(vf, vl);
    if (r) { player.yaw -= r * Math.max(0.55, 1.9 - speed * 0.07) * dt; turnLean = r; }
    // carres : la vitesse latérale est « avalée » (les skis tiennent), un peu moins en chasse-neige
    const grip = bk ? 12 : braking ? 9 : tuck ? 3.2 : 5.5; vl *= Math.exp(-grip * dt);
    // frottements : neige, chasse-neige, air (moins en recherche de vitesse)
    vf -= vf * ((bk ? 0.07 : 0.025) + (braking ? (bk ? 2.2 : 1.6) : 0)) * dt;
    vf -= Math.sign(vf) * (tuck ? 0.0012 : bk ? 0.006 : 0.0042) * vf * vf * dt * (1 + wx.windK * 0);
    if (f > 0 && vf < (bk ? (run ? 11 : 7.5) : 6.5)) vf += (bk ? 3.6 : 3.2) * dt;       // poussée des bâtons / coups de pédale
    if (Math.abs(vf) < 0.05 && !f && Math.hypot(gx, gz) < 0.04) vf = 0;
    if (Math.abs(vf) > (bk ? 24 : 38)) vf = Math.sign(vf) * (bk ? 24 : 38);
    vel.x = fx * vf + lx * vl; vel.z = fz * vf + lz * vl;
    ski.v = Math.hypot(vf, vl);
    dx = vel.x; dz = vel.z;
    ski.tuck += ((tuck ? 1 : 0) - ski.tuck) * Math.min(1, dt * 6);
    // chute : dans le plat, une vitesse latérale trop forte fait un « dérapage » visible, sinon on glisse
  } else { vel.x = vel.z = 0; ski.tuck *= 0.8; ski.v = 0;
    const sp = run ? 18 : 7;
    dx = (-Math.sin(player.yaw) * f + Math.cos(player.yaw) * r) * sp; dz = (-Math.cos(player.yaw) * f - Math.sin(player.yaw) * r) * sp; }
  player.x = Math.max(-LIM, Math.min(LIM, player.x + dx * dt));
  player.z = Math.max(-LIM, Math.min(LIM, player.z + dz * dt));
  const eyeH = roof ? 1 : (skis && onBike() ? 1.5 : 1.7) - 0.45 * ski.tuck; let gy = height(player.x, player.z) + eyeH;
  if (roof) {                                             // on reste sur la passerelle
    if (!roof.n.parent || !lifts.some((l) => l.climbs?.includes(roof))) roof = null;
    else {
      roof.n.worldToLocal(_lv.set(player.x, 0, player.z)); _lv.x = Math.max(roof.x0, Math.min(roof.x1, _lv.x)); _lv.z = Math.max(roof.z0, Math.min(roof.z1, _lv.z)); _lv.y = roof.y;
      roof.n.localToWorld(_lv); player.x = _lv.x; player.z = _lv.z; gy = _lv.y + eyeH;
    }
  }
  camera.position.set(player.x, camera.position.y + (gy - camera.position.y) * Math.min(1, dt * 12), player.z);
  ski.roll += (-turnLean * Math.min(0.12, ski.v * 0.006) - ski.roll) * Math.min(1, dt * 5);
  camera.rotation.set(player.pitch, player.yaw, ski.roll, "YXZ");
  const fov = 55 + (skis ? Math.min(14, ski.v * 0.5) : 0); if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
}
addEventListener("mousemove", (e) => {
  if (mode !== "fps" || document.pointerLockElement !== canvas) return;
  if (ride) ride.yawOff = Math.max(-2.4, Math.min(2.4, ride.yawOff - e.movementX * 0.0022)); else player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - e.movementY * 0.0022));
});
canvas.addEventListener("click", () => { if (mode !== "fps") return; if (consoleOpen) closeConsole(); else if (!overlayOpen() && !document.pointerLockElement) lock(); });

/* ---------- Remontées : construction, sélection, contrôle, sauvegarde ---------- */
/* ---------- Équipements (modèles : canon à neige, lampadaire) ---------- */
const EQ = {
  canon_a_neige: { label: "Canon à neige", cost: 2500 }, lampadaire_piste_ski: { label: "Lampadaire de piste", cost: 700 },
  entrepot: { label: "🚚 Entrepôt à camions", cost: 30000 }, garage: { label: "🚜 Garage de dameuses", cost: 45000 }, poste: { label: "🚑 Poste de secours", cost: 20000 },
  arret_bus: { label: "🚏 Arrêt de bus (25 skieurs/bus)", cost: 6000, snap: "stop" }, gare_routiere: { label: "🚌 Gare routière (80/bus)", cost: 35000, snap: "stop" }, parking: { label: "🅿️ Parking (60 places)", cost: 25000, snap: "stop" },
  parking2: { label: "🏢 Parking double (120 places)", cost: 40000, snap: "stop" }, parking3: { label: "🏢 Parking 3 étages (180 places)", cost: 60000, snap: "stop" }, parking4: { label: "🏢 Parking 4 étages (240 places)", cost: 80000, snap: "stop" }, parking5: { label: "🏢 Parking 5 étages (300 places)", cost: 100000, snap: "stop" },
  restaurant: { label: "🍽️ Restaurant d'altitude (80 couverts)", cost: 40000 }, passage_pieton: { label: "🚸 Passage piéton", cost: 1500, snap: "cw" }, plan_pistes: { label: "🗺️ Plan des pistes (panneau)", cost: 400 },
  route_acces: { label: "🛣️ Route d'accès (18 €/m)", cost: 0 },
};
Object.assign(EQ, AVAL_EQ);                              // paravalanche + déclencheur d'avalanche
/* Restos et hôtels (modèles OBJ) : cap = couverts (resto) ou lits (hôtel) */
const LODGE = { resto_moyen: { kind: "resto", cap: 140, cost: 90000, label: "🍽️ Chalet-restaurant (140 couverts)" }, resto_grand: { kind: "resto", cap: 260, cost: 180000, label: "🍽️ Resto panoramique (260 couverts)" },
  hotel_petit: { kind: "hotel", cap: 30, cost: 120000, label: "🏨 Petit hôtel chalet (30 lits)" }, hotel_moyen: { kind: "hotel", cap: 80, cost: 300000, label: "🏨 Hôtel de ski (80 lits)" }, hotel_grand: { kind: "hotel", cap: 180, cost: 700000, label: "🏨 Grand hôtel de luxe (180 lits)" } };
for (const [k, v] of Object.entries(LODGE)) EQ[k] = { label: v.label, cost: v.cost };
const isLodge = (t) => t in LODGE, isResto = (t) => t === "restaurant" || LODGE[t]?.kind === "resto", isHotel = (t) => LODGE[t]?.kind === "hotel";
let aval = null;
const mk = (t) => (AVAL_EQ[t] ? makeAvalProp(t) : isBuilding(t) ? makeBuilding(t) : isStop(t) ? makeStop(t) : t === "passage_pieton" ? makeCrosswalk(road.W) : t === "plan_pistes" ? makePlanSign() : t === "restaurant" ? makeRestaurant() : LODGE[t] ? makeModel(t) : makeProp(t));
/* route : les arrêts se collent au bord de la route, face à elle ; le passage piéton se pose sur la chaussée */
function spurNear(x, z) {                                // point le plus proche d'une route d'accès construite
  let best = null;
  for (const e of eqs) {
    if (e.type !== "route_acces" || !e.path) continue; const P = e.path;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1; let t = ((x - a.x) * dx + (z - a.z) * dz) / l2; t = Math.max(0, Math.min(1, t));
      const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz);
      if (!best || d < best.d) { const l = Math.sqrt(l2), nx = -dz / l, nz = dx / l; best = { d, px, pz, nx, nz, sd: (x - px) * nx + (z - pz) * nz }; }
    }
  }
  return best;
}
function snapEq(type, x, z) {
  const k = EQ[type].snap; if (!k || !road) return { x, z, yaw: null, ok: true };
  const r0 = road.near(x, z);
  if (k === "cw") { const sc = spurNear(x, z); if (sc && sc.d < r0.d) return { x: sc.px, z: sc.pz, yaw: Math.atan2(sc.nx, sc.nz), ok: sc.d < 45 }; return { x: r0.px, z: r0.pz, yaw: Math.atan2(r0.nx, r0.nz), ok: r0.d < 45 }; }
  const sp = spurNear(x, z), r = sp && sp.d < r0.d ? sp : r0;
  const S = STOPS[type], sg = r.sd >= 0 ? 1 : -1, off = (r === sp ? 3.6 : road.W / 2) + 1 + S.hd;
  return { x: r.px + r.nx * sg * off, z: r.pz + r.nz * sg * off, yaw: Math.atan2(-r.nx * sg, -r.nz * sg), ok: r.d < 90 };
}
let eqs = [], ebuild = null, selObj = null, objEl = null;
const eqName = (e) => e.name || EQ[e.type].label;
const canClose = (e) => isStop(e.type) || e.type === "restaurant" || isLodge(e.type) || e.type === "canon_a_neige";
function setEqClosed(e, v) {
  if (e.type === "canon_a_neige") e.on = !v; else e.closed = !!v;
  if (!e.sign && (isStop(e.type) || e.type === "restaurant" || isLodge(e.type))) { const m = new THREE.Mesh(new THREE.BoxGeometry(5, 1, 0.3), new THREE.MeshBasicMaterial({ color: 0xd8323b })); m.position.set(0, MODEL_SIZE[e.type] ? MODEL_SIZE[e.type].h + 1.5 : 4.5, 0); e.o.add(m); e.sign = m; }
  if (e.sign) e.sign.visible = !!e.closed;
  if (isStop(e.type) && e.stop) traffic.recount?.();
  refreshEq(); updateEquip(); refreshObj();
}
const eqClosed = (e) => (e.type === "canon_a_neige" ? !e.on : !!e.closed);
function delEq(e) { refund(e.type === "route_acces" ? spurCost(e.len) : EQ[e.type].cost, eqName(e)); removeEq(e); }
function addEq(type, x, z, yaw = 0, on = true, user = false, pts = null) {
  if (type === "route_acces") return addSpur(pts || []);
  const o = mk(type); o.position.set(x, height(x, z), z); o.rotation.y = yaw; scene.add(o);
  const e = { type, x, z, yaw, o, on: on !== false && on !== 0 }; eqs.push(e);
  if (isBuilding(type)) { fleet?.addBuilding(e); if (user) fleet?.job(x, z); }
  else if (isStop(type)) { traffic.addStop(e); markPlan(); }
  else if (type === "passage_pieton") { const sc = spurNear(x, z); if (sc && sc.d < road.near(x, z).d) e.spur = true; else e.cw = road.addCrosswalk(x, z); }
  else if (type === "plan_pistes") markPlan();
  else if (type === "restaurant") { e.pad = height.level(x, z, yaw, 9, 8); o.position.y = e.pad ? e.pad.y : o.position.y; }
  else if (isLodge(type)) { const S = MODEL_SIZE[type]; e.pad = height.level(x, z, yaw, S.w / 2 + 3, S.d / 2 + 1.5); o.position.y = e.pad ? e.pad.y : o.position.y; }
  else if (AVAL_EQ[type]) { /* pas d'effet visuel particulier : géré par avalanche.js */ }
  else if (fx) { if (type === "lampadaire_piste_ski") { fx.addLamp(e); fx.setNight(nightT); } else fx.addCannon(e); }
  refreshEq(); updateEquip(); return e;
}
function removeEq(e) { if (selObj?.o === e) closeObj(); if (e.type === "route_acces") { height.unlevel(e.pad); e.o.userData.geo?.dispose(); setTimeout(clearTrees, 0); } if (isBuilding(e.type)) fleet?.removeBuilding(e); else if (isStop(e.type)) height.unlevel(traffic.removeStop(e)); else if (e.cw) road.removeCrosswalk(e.cw); else if (e.type === "restaurant" || isLodge(e.type)) height.unlevel(e.pad); else if (e.type !== "route_acces" && e.type !== "passage_pieton" && !AVAL_EQ[e.type]) fx?.remove(e); scene.remove(e.o); eqs = eqs.filter((x) => x !== e); refreshEq(); updateEquip(); }
function clearEq() { fleet?.reset(); traffic?.clear(); eqs.forEach((e) => { if (isBuilding(e.type)) fleet?.removeBuilding(e); else if (isStop(e.type)) traffic.removeStop(e); else if (e.cw) road?.removeCrosswalk(e.cw); else if (e.type !== "route_acces" && e.type !== "passage_pieton" && !AVAL_EQ[e.type]) fx?.remove(e); scene.remove(e.o); }); eqs = []; refreshEq(); }
/* Effets de jeu : une piste éclairée reste skiable la nuit ; les canons en marche près d'une piste attirent plus de monde */
function updateEquip() {
  if (!skiers) return;
  const lamps = eqs.filter((e) => e.type === "lampadaire_piste_ski"), guns = eqs.filter((e) => e.type === "canon_a_neige" && e.on);
  const near = (e, p, r) => { for (let i = 0; i < p.path.length; i += 2) { const q = p.path[i]; if ((q.x - e.x) ** 2 + (q.z - e.z) ** 2 < r * r) return true; } return false; };
  for (const p of pistes) { p.lit = lamps.some((e) => near(e, p, 30)); p.snowy = guns.some((e) => near(e, p, 60)); }
  skiers.bonus = (1 + Math.min(0.5, 0.1 * guns.filter((e) => pistes.some((p) => near(e, p, 60))).length)) * (1 + 0.08 * Math.min(3, eqs.filter((e) => isResto(e.type) && !e.closed).length)) * (1 + 0.04 * Math.min(3, eqs.filter((e) => isHotel(e.type) && !e.closed).length));
  if (!$("tablet").classList.contains("hidden") || true) refreshPistes();
}
function endEbuild() { if (ebuild) { scene.remove(ebuild.ghost); ebuild = null; } }
function startEq(type) {
  if (type === "route_acces") return startRoad();
  { const c = cons.canBuild(type); if (!c.ok) { toast(c.msg); return; } }
  closeAll(); if (mode === "fps") exitFps(); endBuild(); endPbuild(); endEbuild(); select(null);
  const ghost = mk(type); ghost.visible = false; ghost.traverse((o) => { if (o.isMesh) o.castShadow = false; }); scene.add(ghost);
  ebuild = { type, ghost, yaw: 0 }; toast(`${EQ[type].label} : clic gauche pour poser (Maj + clic : plusieurs) · ${keyName(KB.rot)} : tourner.`);
}
function refreshEq() {
  const box = $("eq-list"); box.replaceChildren();
  if (!eqs.length) box.innerHTML = '<p class="empty">Aucun équipement posé.</p>';
  for (const e of eqs) {
    const r = document.createElement("div"); r.className = "prow";
    const b = document.createElement("button"); b.className = "pname"; b.innerHTML = `<span>${eqName(e)}${e.closed ? " · ⛔ fermé" : ""}${isBuilding(e.type) || e.type === "route_acces" ? (e.len ? " · " + Math.round(e.len) + " m" : "") : e.type === "canon_a_neige" ? (season === "ete" ? " · à l'arrêt (été)" : e.on ? " · en marche" : " · arrêté") : isResto(e.type) || isLodge(e.type) ? "" : " · s'allume la nuit"}</span><span>${Math.round(e.x)} ; ${Math.round(e.z)}</span>`;
    b.onclick = () => { closeAll(); if (mode === "orbit") { controls.target.set(e.x, height(e.x, e.z), e.z); camera.position.set(e.x + 25, height(e.x, e.z) + 18, e.z + 25); } };
    const d = document.createElement("button"); d.className = "btn mini"; d.textContent = "✕"; d.title = "Supprimer"; d.onclick = () => delEq(e);
    const ed = document.createElement("button"); ed.className = "btn mini"; ed.textContent = "✎"; ed.title = "Renommer"; ed.onclick = () => renameEq(e);
    b.onclick = ((f) => () => { f(); openObj("eq", e); })(b.onclick);
    r.append(b, ed);
    if (canClose(e)) { const t = document.createElement("button"); t.className = "btn mini"; t.textContent = e.type === "canon_a_neige" ? (e.on ? "Arrêter" : "Lancer") : e.closed ? "Ouvrir" : "Fermer"; t.onclick = () => setEqClosed(e, !eqClosed(e)); r.append(t); }
    r.append(d);
    box.append(r);
  }
}
/* ---------- Niveaux (niveaux.js) ---------- */
const niv = new Niveaux({ bank: () => bank, free: () => sandbox, up: (lv, news) => { toast(`⭐ Niveau ${lv} !${news ? " Débloqué : " + news + "." : ""}`); audio.sfx("cash"); niveauxUI(); applyCheat(settings.cheat); if (cons.isOpen()) cons.render(); } });
let nivChip = null, nivBox = null;
let montApp = null;
const P_all = () => niv.level >= LEVEL_XP.length;
function niveauxUI() {
  const P = niv.progress();
  if (!montApp) { montApp = document.createElement("button"); montApp.className = "app"; montApp.innerHTML = "<i></i><span></span>"; montApp.onclick = () => (P_all() ? mont.start() : toast("🔒 ???")); $("app-bac").before(montApp); }
  { const ok = P_all(); montApp.children[0].textContent = ok ? "⛰️" : "❔"; montApp.children[1].textContent = ok ? "Montagne" : "???"; montApp.style.opacity = ok ? "" : ".4"; montApp.style.filter = ok ? "" : "grayscale(1)"; }
  if (!nivChip) {
    const m = $("chip-money"); nivChip = document.createElement("button"); nivChip.className = m.className; nivChip.id = "chip-level"; nivChip.style.cursor = "pointer";
    nivChip.onclick = () => { if ($("tablet").classList.contains("hidden")) toggle($("tablet")); showView("objectifs"); }; m.after(nivChip);
  }
  const chip = sandbox ? "⭐ Tout débloqué" : `⭐ Niv. ${P.lv}`; if (nivChip.textContent !== chip) nivChip.textContent = chip;
  const view = document.querySelector('.t-view[data-view="objectifs"]');
  if (view && !nivBox) { nivBox = document.createElement("div"); nivBox.style.cssText = "margin:0 0 12px"; const h = view.querySelector(".t-apphead"); h ? h.after(nivBox) : view.prepend(nivBox); }
  if (nivBox) nivBox.innerHTML = `<div class="frow"><span><b>⭐ Niveau ${P.lv}</b></span><b>${P.text}</b></div><div style="height:8px;border-radius:4px;background:rgba(120,140,170,.3);overflow:hidden"><i style="display:block;height:100%;width:${Math.round(P.frac * 100)}%;background:#1f6bd1"></i></div>`;
  const lock = (b, label, need) => { if (!b) return; const ok = niv.can(need), t = ok ? label : `🔒 ${label} · niv. ${need}`; if (b.textContent !== t) b.textContent = t; b.style.opacity = ok ? "" : ".5"; };
  Object.values(TYPES).forEach((T, i) => lock($("build-types").children[i], T.label, liftLevel(T)));
  LEVELS.forEach((L, i) => lock($("piste-build").children[i], "Piste " + L.name, PISTE_LEVEL[i]));
}
const locked = (need, what) => { if (niv.can(need)) return false; toast(`🔒 ${what} : débloqué au niveau ${need}.`); return true; };
const nextColor = (lv) => { let n = lv; do n = (n + 1) % 4; while (n !== lv && !niv.can(PISTE_LEVEL[n])); return n; };

/* App « Construire » : aperçus 3D et déblocages (construire.js) */
const cons = new Construire({ EQ, mk, start: (t) => startEq(t), toast: (m) => toast(m), ctx: () => ({ season, stops: traffic?.stops || [], peak: skiers?.count || 0, eqs, free: sandbox, level: niv.level }) });

/* ---------- Commandes tactiles : joystick, regard au doigt, boutons d'action ---------- */
const joy = { x: 0, y: 0 }, hold = { up: 0, dn: 0 };
{
  const el = $("joy"), knob = $("joyk"); let pid = null;
  const mv = (e) => { const r = el.getBoundingClientRect(), R = r.width / 2, dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R, d = Math.hypot(dx, dy), k = d > 1 ? 1 / d : 1;
    joy.x = dx * k; joy.y = -dy * k; knob.style.transform = `translate(${dx * k * R * 0.55}px, ${dy * k * R * 0.55}px)`; };
  const end = (e) => { if (e.pointerId !== pid) return; pid = null; joy.x = joy.y = 0; knob.style.transform = ""; };
  el.addEventListener("pointerdown", (e) => { pid = e.pointerId; try { el.setPointerCapture(pid); } catch {} mv(e); e.preventDefault(); });
  el.addEventListener("pointermove", (e) => { if (e.pointerId === pid) mv(e); });
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  const press = (id, key) => { const b = $(id); b.addEventListener("pointerdown", (e) => { hold[key] = 1; try { b.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); }); const up = () => (hold[key] = 0); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); };
  press("tb-up", "up"); press("tb-dn", "dn");
  $("tb-cam").onclick = toggleCam; $("tb-e").onclick = onE; $("tb-b").onclick = tryBoard; $("tb-k").onclick = toggleSkis;
  $("bb-r").onclick = () => { if (ebuild) ebuild.yaw += Math.PI / 4; };
  $("bb-x").onclick = () => { if (ebuild) endEbuild(); else if (pbuild) endPbuild(); else if (build) endBuild(); };
  $("tb-r").onclick = () => { if (ebuild) ebuild.yaw += Math.PI / 4; };
  $("tb-x").onclick = () => { if (ebuild) endEbuild(); else if (pbuild) endPbuild(); else if (build) endBuild(); };
}
let look = null;
canvas.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
canvas.addEventListener("pointermove", (e) => {
  if (!look || look.id !== e.pointerId || e.pointerType === "mouse" || mode !== "fps" || overlayOpen()) return;
  const dx = e.clientX - look.x, dy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY;
  if (ride) ride.yawOff = Math.max(-2.4, Math.min(2.4, ride.yawOff - dx * 0.005)); else player.yaw -= dx * 0.005;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - dy * 0.005));
});
const endLook = (e) => { if (look?.id === e.pointerId) look = null; };
canvas.addEventListener("pointerup", endLook); canvas.addEventListener("pointercancel", endLook);
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
function touchUI(nearCon, nearSta) {                      // montre seulement les boutons utiles
  const t = TOUCH && playing, free = !overlayOpen(), fps = mode === "fps", building = !!(build || pbuild || ebuild);
  $("touch").classList.toggle("hidden", !t);
  tabFab.classList.toggle("hidden", !t || !free || building || mont.active);
  if (!t) return;
  const show = (id, v) => $(id).classList.toggle("hidden", !v);
  $("joy").classList.toggle("hidden", !free || !!ride || !!selected);
  show("tb-cam", free && !building); show("tb-up", free && !fps); show("tb-dn", free && !fps);
  show("tb-k", free && fps && !ride); const lad = fps && !!nearLadder(); show("tb-e", fps && (consoleOpen || !!nearCon || lad)); $("tb-e").textContent = lad ? "🪜" : "🎛"; show("tb-b", free && fps && !ride && !!nearSta);
  show("tb-x", building); show("tb-r", !!ebuild);
  $("tb-cam").textContent = fps ? "🦅" : "👣";
}
/* ---------- Pistes ---------- */
let pistes = [], pbuild = null, neige = null;
const snowTxt = (p) => { if (!neige || !p.sd) return ""; const i = neige.info(p); return ` · ❄ ${i.cm} cm${season !== "ete" && i.bare > 0.03 ? " ⚠ terre" : ""}${season === "ete" && neige.skiable(p) ? " · skiable" : ""}`; };
const pcount = [0, 0, 0, 0];
const _tm = new THREE.Matrix4(), _tq = new THREE.Quaternion(), _ts = new THREE.Vector3(), _tp = new THREE.Vector3();
let felled = new Set();
/* un pylône qui tombe écrase les sapins sur sa trajectoire */
function fellTrees(x, z, dx, dz) {
  let n = 0; treePts.forEach(([tx, tz], i) => { const rx = tx - x, rz = tz - z, along = rx * dx + rz * dz, side = Math.abs(rx * -dz + rz * dx); if ((Math.hypot(rx, rz) < 5 && along > -4) || (along > 0 && along < 18 && side < 4)) { felled.add(i); n++; } });
  if (n) { clearTrees(); fleet?.puff?.(x + dx * 8, height(x, z) + 1, z + dz * 8, 0, 2, 0, 12); }
}
const segDist = (x, z, a, b) => { const sx = b.x - a.x, sz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * sx + (z - a.z) * sz) / (sx * sx + sz * sz || 1))); return Math.hypot(x - a.x - sx * t, z - a.z - sz * t); };
let baseTrees = 0, planted = [], cut = new Set();      // sapins plantés / rasés avec l'app Montagne
function treeBlocked(x, z) {                              // pas de sapin sur les pistes, sous les câbles, autour des gares et des bâtiments
  if (road && road.near(x, z).d < 10) return true;
  for (const p of pads) {
    if (p.road) continue;
    if (p.pts) { if ((x - p.x) ** 2 + (z - p.z) ** 2 > p.R2) continue; for (let i = 0; i < p.pts.length - 1; i++) if (segDist(x, z, p.pts[i], p.pts[i + 1]) < p.hw + 4) return true; }
    else { const dx = x - p.x, dz = z - p.z; if (Math.abs(dx * p.c - dz * p.s) < p.hw + 3 && Math.abs(dx * p.s + dz * p.c) < p.hd + 3) return true; }
  }
  for (const l of lifts) if (segDist(x, z, l.A, l.B) < (l.T.s3 ? 13 : 9.5) || Math.hypot(x - l.A.x, z - l.A.z) < 17 || Math.hypot(x - l.B.x, z - l.B.z) < 17) return true;
  return false;
}
function clearTrees() {                                  // sapins : à la bonne hauteur, ou retirés si la place est prise
  if (!trees || bulk) return;
  const arr = trees.instanceMatrix.array;
  treePts.forEach(([x, z, k], i) => {
    _tm.compose(_tp.set(x, height(x, z), z), _tq, _ts.set(k, k, k)); _tm.toArray(arr, i * 16);
    if (felled.has(i) || cut.has(i) || treeBlocked(x, z)) { arr.fill(0, i * 16, i * 16 + 16); arr[i * 16 + 15] = 1; }
  });
  trees.instanceMatrix.needsUpdate = true; trees.boundingSphere = null;
}
function refreshTrees() { treePts.length = baseTrees; for (const t of planted) treePts.push(t); trees.count = treePts.length; clearTrees(); }
function editTrees(tool, x, z, R) {                       // renvoie true si quelque chose a changé
  let changed = false;
  if (tool === "cut") {
    for (let i = 0; i < baseTrees; i++) if (!cut.has(i) && Math.hypot(treePts[i][0] - x, treePts[i][1] - z) < R) { cut.add(i); changed = true; }
    const keep = planted.filter((t) => Math.hypot(t[0] - x, t[1] - z) >= R); if (keep.length !== planted.length) { planted = keep; changed = true; }
  } else {
    const arr = trees.instanceMatrix.array, near = treePts.filter((t, i) => arr[i * 16] && Math.hypot(t[0] - x, t[1] - z) < R + 6);
    for (let n = 0, added = 0; n < 40 && added < Math.ceil(R / 18) && planted.length < 2000; n++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (Math.abs(px) > LIM || Math.abs(pz) > LIM || treeBlocked(px, pz) || near.some((t) => Math.hypot(t[0] - px, t[1] - pz) < 5)) continue;
      const t = [Math.round(px * 10) / 10, Math.round(pz * 10) / 10, Math.round((0.7 + Math.random() * 0.8) * 100) / 100];
      planted.push(t); near.push(t); added++; changed = true;
    }
  }
  if (changed) refreshTrees();
  return changed;
}
const treeState = () => ({ p: planted.slice(), c: [...cut] });
function setTreeState(s, redraw = true) { planted = (s?.p || []).slice(); cut = new Set(s?.c || []); if (redraw) refreshTrees(); }
function addPiste(lv, pts) {
  const n = ++pcount[lv]; let p = new Piste(nextPiste, lv, pts, height, n);
  const pad = height.corridor(p.path, station ? 5.5 : 9, station ? 9 : 12);                    // la piste aplanit le terrain sous elle (lissée en long, plate en travers)
  p.dispose(); p = new Piste(nextPiste++, lv, pts, height, n); p.pad = pad;
  scene.add(p.group); pistes.push(p); (neige ||= new Neige(scene, height)).attach(p); clearTrees(); updateEquip(); markPlan(); return p;
}
function pistePulse() { for (const p of pistes) if (p.cnt) p.cnt.textContent = skiers.inPiste(p); }
function removePiste(p) { neige?.detach(p); markPlan(); height.unlevel(p.pad); scene.remove(p.group); p.dispose(); pistes = pistes.filter((x) => x !== p); clearTrees(); updateEquip(); }
function clearPistes() { [...pistes].forEach((p) => { neige?.detach(p); scene.remove(p.group); p.dispose(); }); pistes = []; pcount.fill(0); }
let nextPiste = 1;
function endPbuild() { if (pbuild) { scene.remove(pbuild.line); pbuild.line.geometry.dispose(); pbuild = null; } $("pbar").classList.add("hidden"); }
function startPiste(lv) {
  if (locked(PISTE_LEVEL[lv], "Piste " + LEVELS[lv].name)) return;
  closeAll(); if (mode === "fps") exitFps(); endBuild(); endPbuild(); endEbuild(); select(null);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: LEVELS[lv].c === 0x1b1f27 ? 0x000000 : LEVELS[lv].c }));
  line.frustumCulled = false; line.visible = false; scene.add(line);
  pbuild = { lv, pts: [], line, cur: null };
  $("pbar").classList.remove("hidden"); pbarText();
  toast(`Piste ${LEVELS[lv].name} : clique les points du haut vers le bas.`);
}
function pbarText() { const n = pbuild.pts.length; if (pbuild.kind === "bia") { $("pbar-t").textContent = `Biathlon · ${n} point${n > 1 ? "s" : ""} · ${Math.round(plenOf(pbuild.pts))} m · 3 points minimum (fais des virages) · ${keyName(KB.end)} : terminer · ou bouton Annuler`; return; } if (pbuild.kind === "road") { $("pbar-t").textContent = `Route d'accès · ${n} point${n > 1 ? "s" : ""} · ${Math.round(plenOf(pbuild.pts))} m · ${fmt(spurCost(plenOf(pbuild.pts)))} · ${keyName(KB.end)} : terminer · ou bouton Annuler`; return; } $("pbar-t").textContent = `Piste ${LEVELS[pbuild.lv].name} · ${n} point${n > 1 ? "s" : ""} · ${keyName(KB.end)} : terminer · ou bouton Annuler`; }
function pline() {
  const P = [...pbuild.pts, ...(pbuild.cur ? [pbuild.cur] : [])]; if (P.length < 2) { pbuild.line.visible = false; return; }
  pbuild.line.geometry.dispose();
  pbuild.line.geometry = new THREE.BufferGeometry().setFromPoints(P.map((p) => new THREE.Vector3(p.x, height(p.x, p.z) + 1.2, p.z)));
  pbuild.line.visible = true;
}
function finishPiste() {
  if (!pbuild) return;
  if (pbuild.kind === "road") return finishRoad();
  if (pbuild.kind === "bia") return finishBiathlon();
  const pts = pbuild.pts, lv = pbuild.lv;
  if (pts.length < 2 || Math.hypot(pts[0].x - pts.at(-1).x, pts[0].z - pts.at(-1).z) < 40) { toast("Il faut au moins 2 points, et une piste d'au moins 40 m."); return; }
  const plen = pts.reduce((s, q, i) => s + (i ? Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0), 0);
  if (!spend("Constructions", pisteCost(lv, plen), "Piste " + LEVELS[lv].name)) return;
  endPbuild();
  const p = addPiste(lv, pts), want = levelForSlope(p.avg);
  { const m = p.path[p.path.length >> 1]; fleet?.job(m.x, m.z); }
  toast(want === lv ? `${p.name} créée : ${Math.round(p.len)} m, pente moyenne ${Math.round(p.avg * 100)} %.` : `${p.name} : pente moyenne ${Math.round(p.avg * 100)} % (max ${Math.round(p.max * 100)} %), plutôt une piste ${LEVELS[want].name}.`);
}
$("pbar-ok").onclick = finishPiste; $("pbar-no").onclick = endPbuild;
/* ---- Renommer pistes et remontées (fenêtre de saisie intégrée) ---- */
function askName(title, cur, cb) {
  const ov = document.createElement("div"); ov.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px";
  const bx = document.createElement("div"); bx.style.cssText = "background:#0f2a5c;color:#fff;border:1px solid #fff4;border-radius:12px;padding:16px;width:min(340px,100%);font:600 15px sans-serif;display:flex;flex-direction:column;gap:10px";
  const t = document.createElement("div"); t.textContent = title;
  const inp = document.createElement("input"); inp.type = "text"; inp.maxLength = 24; inp.value = cur; inp.style.cssText = "font:600 16px sans-serif;padding:9px;border-radius:8px;border:0;outline:0";
  for (const ev of ["keydown", "keyup", "keypress"]) inp.addEventListener(ev, (e) => e.stopPropagation());
  const row = document.createElement("div"); row.style.cssText = "display:flex;gap:8px;justify-content:flex-end";
  const no = document.createElement("button"); no.className = "btn mini"; no.textContent = "Annuler";
  const ok = document.createElement("button"); ok.className = "btn mini"; ok.textContent = "OK";
  const done = (v) => { ov.remove(); if (v !== null) { v = v.trim().slice(0, 24); if (v) cb(v); } };
  no.onclick = () => done(null); ok.onclick = () => done(inp.value);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") done(inp.value); else if (e.key === "Escape") done(null); });
  ov.addEventListener("pointerdown", (e) => { if (e.target === ov) done(null); });
  row.append(no, ok); bx.append(t, inp, row); ov.append(bx); document.body.append(ov); setTimeout(() => { inp.focus(); inp.select(); }, 30);
}
function setPisteName(p, n) { p.name = n; p.custom = true; }
function renamePiste(p) { askName("Nom de la piste", p.name, (n) => { setPisteName(p, n); refreshPistes(); updateEquip?.(); }); }
function setLiftClosed(l, v) {
  l.closed = !!v;                                       // fermée au public : elle peut tourner (essais, damage…) mais aucun skieur ne l'utilise
  toast(v ? `⛔ ${l.name} fermée au public : elle peut tourner, mais sans clients.` : `✅ ${l.name} rouverte aux skieurs.`); lastSig = ""; refreshUI();
}
let lpX = null;
{
  const lp = $("liftpanel");
  if (lp) {
    const row = document.createElement("div"); row.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;margin-top:8px";
    const rn = document.createElement("button"); rn.className = "btn mini"; rn.textContent = "✎ Renommer"; rn.onclick = () => selected && renameLift(selected);
    const cl = document.createElement("button"); cl.className = "btn mini"; cl.onclick = () => selected && setLiftClosed(selected, !selected.closed);
    row.append(rn, cl); lp.append(row); lpX = { cl };
  }
}
function renameLift(l) { askName("Nom de la remontée", l.name, (n) => { l.setName(n); lastSig = ""; refreshUI(); }); }
function refreshPistes() {
  const box = $("piste-list"); box.replaceChildren();
  if (!pistes.length) box.innerHTML = '<p class="empty">Aucune piste tracée.</p>';
  for (const p of pistes) {
    const r = document.createElement("div"); r.className = "prow";
    const b = document.createElement("button"); b.className = "pname";
    b.innerHTML = `<span><i style="background:${LEVELS[p.lv].css}"></i>${p.name} · ${Math.round(p.len)} m${p.lit ? " 💡" : ""}${p.snowy ? " ❄" : ""}</span><span>pente ${Math.round(p.avg * 100)} %${snowTxt(p)} · <span class="pc">${skiers ? skiers.inPiste(p) : 0}</span> ${season === "ete" ? "vététiste(s)" : "skieur(s)"}</span>`;
    p.cnt = b.querySelector(".pc");
    b.onclick = () => { closeAll(); if (mode === "orbit") { const m = p.path[p.path.length >> 1]; controls.target.set(m.x, m.y, m.z); camera.position.set(m.x + 90, m.y + 80, m.z + 90); } };
    const c = document.createElement("button"); c.className = "btn mini"; c.textContent = "Niveau"; c.title = "Changer la couleur";
    c.onclick = () => { p.setLevel(nextColor(p.lv)); refreshPistes(); };
    const d = document.createElement("button"); d.className = "btn mini"; d.textContent = "✕"; d.title = "Supprimer"; d.onclick = () => { refund(pisteCost(p.lv, p.len), p.name); removePiste(p); };
    const gm = document.createElement("button"); gm.className = "btn mini"; gm.textContent = "Damer"; gm.title = "Envoyer une dameuse";
    gm.onclick = () => { const er = fleet?.groom(p); toast(er || `Une dameuse part damer ${p.name}.`); setTimeout(refreshPistes, 50); };
    if (p.groom > 0.02) b.querySelector("span:last-child").prepend(`🧹 ${Math.round(p.groom * (p.gprog || 0) * 100)} % · `);
    const ed = document.createElement("button"); ed.className = "btn mini"; ed.textContent = "✎"; ed.title = "Renommer"; ed.onclick = () => renamePiste(p);
    r.append(b, ed, gm, c, d); box.append(r);
  }
  refreshOuv();
}
LEVELS.forEach((L, lv) => { const b = document.createElement("button"); b.className = "btn"; b.textContent = "Piste " + L.name; b.style.borderColor = L.css; b.style.color = L.css; b.onclick = () => startPiste(lv); $("piste-build").append(b); });
let skiers = null;

const KEY = "skiingfrench-save-v2";
let lifts = [], selected = null, build = null, nextId = 1, worldSeed = 0, lastSig = "";
const counters = {}, toastEl = $("toast");
let toastT = 0;
function toast(msg) {
  toastEl.textContent = msg; toastEl.classList.remove("hidden");
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.add("hidden"), 3500);
}
/* ---------- Économie ---------- */
const audio = new GameAudio(); lifthooks.clack = (x, y, z, v) => audio.clack(x, y, z, v);
const bank = { money: 250000, today: {}, hist: [], log: [], assets: 0, price: 45, xp: 0, lv: 1 };
const fmt = (n) => Math.round(n).toLocaleString("fr-FR") + " €";
const BASEC = { surface: 15000, belt: 8000, chair: 40000, cabin: 90000, tram: 180000, funi: 220000 }, PERM = { surface: 70, belt: 50, chair: 200, cabin: 380, tram: 650, funi: 750 };
const liftCost = (key, L) => { const T = TYPES[key], np = T.span ? Math.max(0, Math.round(L / T.span) - 1) : 0; return Math.round(((BASEC[T.kind] || 40000) + (PERM[T.kind] || 200) * L + np * 3000 * (T.pw || 1)) * (T.detach ? 1.35 : 1) * (T.s3 ? 2.6 : 1) * (T.mix ? 1.35 : 1) / 100) * 100; };   // + pylônes : plus la remontée est lourde, plus il y en a
const pisteCost = (lv, len) => Math.round((len * (30 + lv * 12)) / 10) * 10;
let dayPeak = 0;
const CROWD = 8;                                                    // chaque skieur affiché représente 8 clients : sinon une station de 100 skieurs ne rembourserait jamais ses remontées
const RUN = { surface: 1.4, belt: 1, chair: 3.2, cabin: 5.6, tram: 9.6, funi: 10.8 };               // € par minute de marche
function earn(cat, v) { bank.money += v; bank.today[cat] = (bank.today[cat] || 0) + v; }
function spend(cat, cost, what) {
  if (settings.cheat || (sandbox && sbo.free)) return true;
  if (bank.money < cost) { audio.sfx("error"); toast(`Pas assez d'argent : ${fmt(cost)} nécessaires, solde ${fmt(bank.money)}.`); return false; }
  earn(cat, -cost); bank.assets += cost; if (cat === "Constructions") niv.add(cost / 1000); bank.log.unshift(`−${fmt(cost)} · ${what}`); bank.log.length = Math.min(bank.log.length, 14); audio?.sfx("cash"); floatMoney("−" + fmt(cost), "neg"); return true;
}
/* montants qui s'envolent : rouge quand on dépense, vert quand on revend (50 % du prix) */
let lastClick = { x: 0, y: 0, t: -9999 };
document.addEventListener("pointerdown", (e) => { lastClick = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
function floatMoney(txt, cls) {
  const el = document.createElement("div"); el.className = "fm " + cls; el.textContent = txt;
  const c = $("chip-money").getBoundingClientRect(), near = performance.now() - lastClick.t < 1500;
  el.style.left = (near ? lastClick.x : c.left + c.width / 2) + "px"; el.style.top = (near ? lastClick.y - 20 : c.bottom + 6) + "px";
  document.body.append(el); setTimeout(() => el.remove(), 1600);
  const chip = $("chip-money"); chip.classList.remove("flash-neg", "flash-pos"); void chip.offsetWidth; chip.classList.add(cls === "neg" ? "flash-neg" : "flash-pos");
}
function refund(cost, what) {
  if (settings.cheat || (sandbox && sbo.free) || !cost) return; const v = Math.round((cost * 0.5) / 10) * 10;
  earn("Remboursements", v); niv.add(-cost / 1000); bank.assets = Math.max(0, bank.assets - cost); bank.log.unshift(`+${fmt(v)} · ${what} (revente)`); bank.log.length = Math.min(bank.log.length, 14);
  audio?.sfx("cash"); floatMoney("+" + fmt(v), "pos");
}
function runningCosts() {
  let r = 0; for (const l of lifts) if (l.running && !l.emergency && !l.building) r += (l.T.s3 ? 9 : RUN[l.T.kind] || 0.8) * (l.speedPct / 100);
  r += 2.8 * (season === "ete" ? 3 : 1) * eqs.filter((e) => e.type === "canon_a_neige" && e.on).length;     // l'été, un canon coûte 3 fois plus
  if (r && !(sandbox && sbo.nocost)) earn("Énergie", -r);
}
function endOfDay() {
  const st = fleet?.stats() || { trucks: 0, groomers: 0, posts: 0 };
  const sal = 270 * st.trucks + 420 * st.groomers + 330 * st.posts, ent = Math.round(bank.assets * 0.0015);
  if (sandbox && sbo.nocost) { /* bac à sable : pas de frais */ } else { if (sal) earn("Salaires", -sal); if (ent) earn("Entretien", -ent); }
  let inc = 0, exp = 0; for (const v of Object.values(bank.today)) v >= 0 ? (inc += v) : (exp -= v);
  bank.hist.push({ d: gameDay, inc: Math.round(inc), exp: Math.round(exp) }); if (bank.hist.length > 7) bank.hist.shift(); bank.today = {};
  { const beds = eqs.filter((e) => isHotel(e.type) && !e.closed).reduce((a, e) => a + LODGE[e.type].cap, 0);        // nuitées : une part des clients du jour dort sur place
    if (beds) { const guests = Math.min(beds, Math.round(dayPeak * CROWD * 0.15)), inc = Math.round(guests * 85 * (season === "ete" ? 0.7 : 1)); if (inc > 0) { earn("Hôtellerie", inc); toast(`🏨 Nuitées : ${guests} clients sur ${beds} lits (+${fmt(inc)})`); } } dayPeak = 0; }
  saveGame("auto", true);
  if (bank.money < 0) toast("⚠ Compte à découvert : tu ne peux plus rien construire.");
}
let finT = 0;
function finUI(force) {
  $("chip-money").textContent = "💶 " + fmt(bank.money);
  if ($("tablet").classList.contains("hidden") && !force) return;
  if (!$("fin-top")) return;
  let inc = 0, exp = 0; for (const v of Object.values(bank.today)) v >= 0 ? (inc += v) : (exp -= v);
  $("fin-top").innerHTML = `<div class="stat"><b>${fmt(bank.money)}</b><span>Solde</span></div><div class="stat"><b>${fmt(inc)}</b><span>Recettes du jour</span></div><div class="stat"><b>${fmt(exp)}</b><span>Dépenses du jour</span></div>`;
  $("fin-lines").innerHTML = Object.entries(bank.today).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="frow"><span>${k}</span><b class="${v < 0 ? "neg" : "pos"}">${v < 0 ? "−" : "+"}${fmt(Math.abs(v))}</b></div>`).join("") || '<p class="empty">Rien pour l\'instant.</p>';
  const mx = Math.max(1, ...bank.hist.map((h) => Math.max(h.inc, h.exp)));
  $("fin-hist").innerHTML = bank.hist.map((h) => `<div class="bcol" title="Jour ${h.d + 1} : +${fmt(h.inc)} / −${fmt(h.exp)}"><i class="up" style="height:${(h.inc / mx) * 80}px"></i><i class="dn" style="height:${(h.exp / mx) * 80}px"></i><small>J${h.d + 1}</small></div>`).join("") || '<p class="empty">Le bilan apparaît à la fin de la première journée.</p>';
  $("fin-log").innerHTML = bank.log.map((t) => `<div class="frow"><span>${t}</span></div>`).join("") || '<p class="empty">Aucune dépense.</p>';
  $("fin-price-v").textContent = bank.price + " € par client · 1 skieur affiché = " + CROWD + " clients";
}
$("fin-price").oninput = (e) => { bank.price = +e.target.value; skiers.price = bank.price; finUI(true); };
function addLift(key, a, b, run = false, sp = 100, sto = 0, bd = 0, nm = "") {
  counters[key] = (counters[key] || 0) + 1;
  const T0 = TYPES[key], ddx = b.x - a.x, ddz = b.z - a.z, LL = Math.hypot(ddx, ddz) || 1, yaw0 = Math.atan2(ddx / LL, ddz / LL);   // gares de départ et d'arrivée : le terrain est aplani dessous
  const dim = T0.detach ? [T0.s3 ? 12 : (T0.sw || 12) / 2 + 3, 0] : T0.kind === "funi" ? [8, 18] : T0.kind === "belt" ? [2.5, 4] : T0.kind === "surface" ? [4, 6] : [(T0.sw || 12) / 2 + 3, 10];
  const pads0 = [a, b].map((p, i) => {                     // gare débrayable : plate-forme décalée vers le quai, avec un talus doux
    if (!T0.detach) return height.level(p.x, p.z, yaw0, dim[0], dim[1], undefined, 16);
    const far = T0.gap * 2.7 + 1, back = 12, c = (i ? -1 : 1) * (far - back) / 2;
    return height.level(p.x + Math.sin(yaw0) * c, p.z + Math.cos(yaw0) * c, yaw0, dim[0], (far + back) / 2, undefined, 30);
  });
  const l = new Lift(nextId++, key, a, b, height, counters[key]);
  l.pads = pads0; l.onCrash = fellTrees; l.sfx = (n, g) => audio.sfx(n, g); l.running = run; l.speedPct = sp; if (sto) l.restoreStored(sto); if (nm) l.setName(nm); scene.add(l.group); lifts.push(l);
  if (bd > 0) startWork(l, bd);
  clearTrees(); markPlan(); return l;
}
/* Chantier : 1 h à 1 jour de jeu selon le type et la longueur ; les camions de l'entrepôt restent sur place tout ce temps */
const nowMin = () => gameDay * 1440 + gameMin;
const BUILD_K = { surface: 0.6, belt: 0.4, chair: 1, cabin: 1.6, tram: 2, funi: 2.2 };
function buildMinutes(l) { return Math.round(Math.max(60, Math.min(1440, (60 + l.L * 0.9) * (BUILD_K[l.T.kind] || 1) * (l.T.detach ? 1.3 : 1) * (l.T.s3 ? 1.6 : 1))) / 5) * 5; }
function startWork(l, minutes) {
  l.building = true; l.buildTotal = buildMinutes(l); l.buildEnd = nowMin() + minutes; l.running = false; l.group.visible = false;
  const a = l.A, b = l.B; fleet?.job(a.x, a.z, { until: l.buildEnd, name: l.name }); fleet?.job(b.x, b.z, { until: l.buildEnd, name: l.name });
}
function liftProgress(l) { return l.building ? Math.max(0, Math.min(1, 1 - (l.buildEnd - nowMin()) / l.buildTotal)) : 1; }
function workTick() {
  for (const c of courses || []) if (!c.built && nowMin() >= c.buildEnd) { c.built = true; c.group.visible = true; toast(`✅ Biathlon terminé sur ${c.piste.name} : gradins et pas de tir prêts.`); refreshCourses(); race?.refreshUI?.(); }
  for (const l of lifts) if (l.repairing && nowMin() >= l.repairEnd) { repairDone(l); toast(`✅ ${l.name} est réparée : tu peux la redémarrer.`); lastSig = ""; refreshUI(); }
  for (const l of lifts) if (l.building && nowMin() >= l.buildEnd) { l.building = false; l.group.visible = true; toast(`🏗 ${l.name} est terminée : tu peux la démarrer.`); lastSig = ""; refreshUI(); }
}
function removeLift(l) { markPlan(); (l.pads || []).forEach((p) => height.unlevel(p)); setTimeout(clearTrees, 0); scene.remove(l.group); l.dispose(); lifts = lifts.filter((x) => x !== l); }
function clearLifts() { ride = null; consoleOpen = false; $("liftpanel").classList.remove("console"); [...lifts].forEach(removeLift); selected = null; nextId = 1; for (const k in counters) delete counters[k]; $("liftpanel").classList.add("hidden"); }
function select(l) {
  if (selected) selected.selected = false;
  selected = l; if (l) { l.selected = true; $("lp-range").value = l.speedPct; }
  $("liftpanel").classList.toggle("hidden", !l); refreshUI();
}
function focusLift(l) {
  select(l); closeAll();
  if (mode === "orbit") { const m = l.line[l.line.length >> 1]; controls.target.copy(m); camera.position.set(m.x + 70, m.y + 50, m.z + 70); }
}
function endBuild() { if (build) { scene.remove(build.line); build.line.geometry.dispose(); build = null; } }
function startBuild(key) {
  if (locked(liftLevel(TYPES[key]), TYPES[key].label)) return;
  closeAll(); if (mode === "fps") exitFps(); endBuild(); endEbuild(); select(null);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x2f6fb8 }));
  line.visible = false; line.frustumCulled = false; scene.add(line);
  build = { key, a: null, line, len: 0 };
  toast(`${TYPES[key].label} : clique sur la station de départ (en bas).`);
}

const rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
const pick = (ev, objs) => { ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1); rc.setFromCamera(ndc, camera); return rc.intersectObjects(objs, true); };
let down = null;
canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, b: e.button }; });
let lastMove = 0;
canvas.addEventListener("pointermove", (e) => {
  if (ebuild && performance.now() - lastMove > 30) { lastMove = performance.now(); const h = pick(e, [terrain])[0]; if (h) { const sn = snapEq(ebuild.type, h.point.x, h.point.z); ebuild.ghost.position.set(sn.x, height(sn.x, sn.z), sn.z); ebuild.ghost.rotation.y = sn.yaw ?? ebuild.yaw; ebuild.ghost.visible = true; ebuild.ok = sn.ok; } return; }
  if (pbuild && performance.now() - lastMove > 50) { lastMove = performance.now(); const h = pick(e, [terrain])[0]; if (h) { pbuild.cur = { x: h.point.x, z: h.point.z }; pline(); } return; }
  if (!build?.a || performance.now() - lastMove < 60) return;
  lastMove = performance.now();
  const h = pick(e, [terrain])[0]; if (!h) return;
  const a = build.a, pa = build.line.geometry.attributes.position;
  pa.setXYZ(0, a.x, height(a.x, a.z) + 3, a.z); pa.setXYZ(1, h.point.x, h.point.y + 3, h.point.z); pa.needsUpdate = true;
  build.line.visible = true; build.len = Math.round(Math.hypot(h.point.x - a.x, h.point.z - a.z));
});
canvas.addEventListener("pointerup", (e) => {
  if (!down || down.b !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  if (!playing || mode === "fps" || overlayOpen()) return;
  if (landing && !build && !pbuild && !ebuild) { const h = pick(e, [terrain])[0]; if (h) enterFps(h.point); return; }
  if (bull) { if (ebuild || pbuild || build) setBull(false); else { dozer(e); return; } }
  if (ebuild) {
    const h = pick(e, [terrain])[0]; if (!h) return;
    const sn = snapEq(ebuild.type, h.point.x, h.point.z); if (!sn.ok) { toast(EQ[ebuild.type].snap === "cw" ? "Pose le passage piéton sur la route." : "Pose-le au bord d'une route."); return; }
    { const c = cons.canBuild(ebuild.type); if (!c.ok) { toast(c.msg); endEbuild(); return; } }
    if (!spend("Constructions", EQ[ebuild.type].cost, EQ[ebuild.type].label)) return;
    addEq(ebuild.type, sn.x, sn.z, sn.yaw ?? ebuild.yaw, true, true); if (!e.shiftKey) endEbuild(); return;
  }
  if (pbuild) {
    const h = pick(e, [terrain])[0]; if (!h) return;
    const p = { x: h.point.x, z: h.point.z }, l = pbuild.pts.at(-1);
    if (!l || Math.hypot(p.x - l.x, p.z - l.z) > 8) { pbuild.pts.push(p); pbuild.cur = null; pline(); pbarText(); }
    return;
  }
  if (build) {
    const h = pick(e, [terrain])[0]; if (!h) return;
    const p = { x: h.point.x, z: h.point.z };
    if (!build.a) { build.a = p; toast("Départ posé. Clique sur la station d'arrivée (en haut)."); return; }
    const T = TYPES[build.key], L = Math.hypot(p.x - build.a.x, p.z - build.a.z);
    if (L < T.min || L > T.max) { toast(`Longueur ${Math.round(L)} m : il faut entre ${T.min} et ${T.max} m pour ce type.`); return; }
    const [a, b] = height(build.a.x, build.a.z) <= height(p.x, p.z) ? [build.a, p] : [p, build.a];   // départ = point le plus bas
    if (!spend("Constructions", liftCost(build.key, L), TYPES[build.key].label)) return;
    const l = addLift(build.key, a, b);
    if (fleet?.buildings.some((q) => q.type === "entrepot")) { const mn = buildMinutes(l); startWork(l, mn); endBuild(); select(l); toast(`${l.name} : chantier lancé, ${mn >= 120 ? Math.round(mn / 60) + " h" : mn + " min"} de travaux (accélère le temps avec ×2 ×3 ×10).`); }
    else { endBuild(); select(l); toast(`${l.name} construite (sans entrepôt, le chantier est instantané). Démarre-la depuis le panneau.`); }
    return;
  }
  const hit = pick(e, lifts.flatMap((l) => l.pick))[0];
  let o = hit?.object; while (o && !o.userData.lift) o = o.parent;
  const eh = pick(e, eqs.map((q) => q.o))[0]; let eo = null;
  if (eh) for (let q = eh.object; q && !eo; q = q.parent) eo = eqs.find((x) => x.o === q) || null;
  if (o && (!eo || hit.distance <= eh.distance)) { closeObj(); select(o.userData.lift); return; }
  if (eo) { select(null); openObj("eq", eo); return; }
  const ph = pick(e, pistes.map((p) => p.ribbon))[0], pp = ph && pistes.find((p) => p.ribbon === ph.object);
  select(null); if (pp) openObj("piste", pp); else closeObj();
});

/* ---------- Survol (ordinateur) : une petite image de la remontée + son état apparaissent près de la souris ---------- */
const ICONS = {};
function liftIcon(key) {
  if (ICONS[key]) return ICONS[key];
  const T = TYPES[key], W = 200, H = 110, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d");
  const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#7fb6ee"); sky.addColorStop(1, "#d7ecff"); c.fillStyle = sky; c.fillRect(0, 0, W, H);
  c.fillStyle = "#c9d4e2"; c.beginPath(); c.moveTo(0, 62); c.lineTo(52, 30); c.lineTo(88, 52); c.lineTo(130, 22); c.lineTo(W, 58); c.lineTo(W, H); c.lineTo(0, H); c.fill();
  c.fillStyle = "#fff"; c.beginPath(); c.moveTo(0, 100); c.lineTo(W, 44); c.lineTo(W, H); c.lineTo(0, H); c.fill();
  const x0 = 16, y0 = 92, x1 = 184, y1 = 46, at = (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], k = T.kind, col = T.detach ? "#0f2a5c" : "#d8323b";
  c.lineCap = "round";
  if (k === "belt") { c.strokeStyle = "#23272e"; c.lineWidth = 9; c.beginPath(); c.moveTo(x0, y0 + 2); c.lineTo(x1, y1 + 2); c.stroke(); c.strokeStyle = "#f4f7fb"; c.lineWidth = 1.5; c.setLineDash([6, 8]); c.stroke(); c.setLineDash([]); }
  else if (k === "funi") { c.strokeStyle = "#555b66"; c.lineWidth = 3; c.beginPath(); c.moveTo(x0, y0 + 3); c.lineTo(x1, y1 + 3); c.stroke(); for (const t of [0.3, 0.72]) { const [x, y] = at(t); c.save(); c.translate(x, y); c.rotate(Math.atan2(y1 - y0, x1 - x0)); c.fillStyle = "#d8323b"; c.fillRect(-22, -13, 44, 13); c.fillStyle = "#9ed0ff"; for (let i = -18; i < 16; i += 12) c.fillRect(i, -11, 9, 6); c.restore(); } }
  else {
    c.strokeStyle = "#23272e"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x0, y0 - 26); c.lineTo(x1, y1 - 26); c.stroke();
    if (k !== "surface") for (const t of [0.04, 0.5, 0.96]) { const [x, y] = at(t); c.fillStyle = "#8d98a8"; c.fillRect(x - 2, y - 28, 4, 30); c.fillRect(x - 6, y - 30, 12, 3); }
    for (const t of k === "tram" ? [0.55] : [0.22, 0.5, 0.78]) {
      const k = T.mix && t === 0.5 ? "cabin" : T.kind;
      const [x, y] = at(t), top = y - 26 + (k === "tram" ? 0 : 0);
      c.strokeStyle = "#23272e"; c.lineWidth = 1.4;
      if (k === "chair") { const n = { ts2: 2, ts4: 4, tsd4: 4, tsd6: 6, tmx: 6 }[key] || 2, w = 4 + n * 4; c.beginPath(); c.moveTo(x, top); c.lineTo(x, top + 16); c.stroke(); c.fillStyle = col; c.fillRect(x - w / 2, top + 16, w, 4); c.fillRect(x - w / 2, top + 9, w, 2.5); for (let i = 0; i < n; i++) { c.fillStyle = ["#f0a020", "#2f6fb8", "#1fa64a", "#d8323b", "#8a3fb8", "#f4f7fb"][i]; c.fillRect(x - w / 2 + 2 + i * 4, top + 11, 3, 5); } }
      else if (k === "cabin") { c.beginPath(); c.moveTo(x, top); c.lineTo(x, top + 8); c.stroke(); c.fillStyle = col; c.fillRect(x - 10, top + 8, 20, 6); c.fillStyle = "#9ed0ff"; c.fillRect(x - 10, top + 14, 20, 9); c.fillStyle = col; c.fillRect(x - 10, top + 23, 20, 3); }
      else if (k === "tram") { c.beginPath(); c.moveTo(x - 7, top); c.lineTo(x - 7, top + 6); c.moveTo(x + 7, top); c.lineTo(x + 7, top + 6); c.stroke(); c.fillStyle = "#d8323b"; c.fillRect(x - 24, top + 20, 48, 11); c.fillStyle = "#9ed0ff"; c.fillRect(x - 24, top + 8, 48, 12); c.fillStyle = "#f4f7fb"; c.fillRect(x - 24, top + 6, 48, 3); }
      else { c.beginPath(); c.moveTo(x, top); c.lineTo(x, top + 22); c.stroke(); c.fillStyle = "#23272e"; c.beginPath(); c.arc(x, top + 23, 4, 0, 7); c.fill(); }
    }
  }
  c.fillStyle = "#0f2a5c"; c.fillRect(0, 0, 44, 16); c.fillStyle = "#fff"; c.font = "700 11px sans-serif"; c.textBaseline = "middle"; c.fillText(T.code, 6, 8.5);
  return (ICONS[key] = cv);
}
let hoverEl = null, hoverT = 0, hoverLift = null;
function hideHover() { hoverLift = null; if (hoverEl) hoverEl.style.display = "none"; }
if (!TOUCH) {
  canvas.addEventListener("pointerleave", hideHover);
  canvas.addEventListener("pointermove", (e) => {
    if (performance.now() - hoverT < 50) return; hoverT = performance.now();
    if (!playing || mode === "fps" || overlayOpen() || ebuild || build || pbuild || bull || e.buttons) return hideHover();
    const h = pick(e, lifts.flatMap((l) => l.pick))[0]; let o = h?.object; while (o && !o.userData.lift) o = o.parent;
    const l = o?.userData.lift; if (!l) return hideHover();
    if (!hoverEl) {
      hoverEl = document.createElement("div"); hoverEl.style.cssText = "position:fixed;z-index:55;pointer-events:none;background:rgba(15,42,92,.96);color:#fff;border:1px solid #fff5;border-radius:10px;padding:6px;font:600 13px sans-serif;box-shadow:0 4px 18px #0007;display:none";
      hoverEl.innerHTML = '<canvas width="200" height="110" style="display:block;border-radius:6px"></canvas><div class="ht-n" style="margin-top:5px;font-size:14px"></div><div class="ht-s" style="font-weight:500;opacity:.85"></div>'; document.body.append(hoverEl);
    }
    if (hoverLift !== l) { hoverLift = l; hoverEl.querySelector("canvas").getContext("2d").drawImage(liftIcon(l.key), 0, 0); }
    hoverEl.querySelector(".ht-n").textContent = l.name; hoverEl.querySelector(".ht-s").textContent = `${l.T.label} · ${Math.round(l.L)} m · ${l.status}`;
    hoverEl.style.display = "block"; const w = hoverEl.offsetWidth, hh = hoverEl.offsetHeight;
    hoverEl.style.left = Math.min(innerWidth - w - 8, e.clientX + 16) + "px"; hoverEl.style.top = Math.min(innerHeight - hh - 8, e.clientY + 16) + "px";
  });
  canvas.addEventListener("pointerdown", hideHover);
}

/* ---------- Panneau d'objet : clic sur un équipement ou une piste → renommer, ouvrir / fermer, supprimer ---------- */
function renameEq(e) { askName("Nom de l'équipement", eqName(e), (n) => { e.name = n; refreshEq(); refreshObj(); }); }
function closeObj() { selObj = null; if (objEl) objEl.style.display = "none"; }
function openObj(k, o) { selObj = { k, o }; refreshObj(); }
function refreshObj() {
  if (!selObj) return;
  if (!objEl) {
    objEl = document.createElement("div"); objEl.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:96px;z-index:60;width:min(380px,92vw);background:rgba(15,42,92,.96);color:#fff;border:1px solid #fff4;border-radius:12px;padding:10px 12px;font:600 14px sans-serif;display:flex;flex-direction:column;gap:8px;box-shadow:0 6px 24px #0008";
    for (const ev of ["pointerdown", "pointerup", "click"]) objEl.addEventListener(ev, (e) => e.stopPropagation());
    document.body.append(objEl);
  }
  const { k, o } = selObj, isP = k === "piste", row = document.createElement("div"); row.style.cssText = "display:flex;gap:6px;flex-wrap:wrap";
  const mkb = (t, f, tt) => { const b = document.createElement("button"); b.className = "btn mini"; b.textContent = t; if (tt) b.title = tt; b.onclick = f; row.append(b); return b; };
  const head = document.createElement("div"); head.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px";
  const nm = document.createElement("span"); nm.style.cssText = "font-size:16px;cursor:pointer"; nm.textContent = (isP ? o.name : eqName(o)) + " ✎"; nm.title = "Renommer"; nm.onclick = () => (isP ? renamePiste(o) : renameEq(o));
  const x = document.createElement("button"); x.className = "btn mini"; x.textContent = "✕"; x.onclick = closeObj; head.append(nm, x);
  const st = document.createElement("div"); st.style.cssText = "font-weight:500;opacity:.85";
  if (isP) {
    st.textContent = `${Math.round(o.len)} m · pente ${Math.round(o.avg * 100)} % · ${skiers ? skiers.inPiste(o) : 0} skieur(s) · ${o.closed ? "⛔ fermée" : "✅ ouverte"}`;
    mkb(o.closed ? "Ouvrir" : "Fermer", () => { o.closed = !o.closed; refreshPistes(); refreshObj(); });
    mkb("Niveau", () => { o.setLevel(nextColor(o.lv)); refreshPistes(); refreshObj(); });
    { const ai = aval.info(o); st.textContent += ` · ❄ risque d'avalanche ${ai.pct} %${ai.prot ? " · 🛡️ protégée" : ""}${ai.gaz ? " · 💥 déclencheur" : ""}`; }
    mkb("Damer", () => { const er = fleet?.groom(o); toast(er || `Une dameuse part damer ${o.name}.`); setTimeout(refreshObj, 50); });
    mkb("Supprimer", () => { refund(pisteCost(o.lv, o.len), o.name); closeObj(); removePiste(o); });
  } else {
    const e = o, c = eqClosed(e);
    st.textContent = e.type === "canon_a_neige" ? (c ? "⛔ Arrêté" : season === "ete" ? "✅ En marche (été : coût ×3)" : "✅ En marche") + ` · tas : ${Math.round((e.heap || 0) * 100 / 3)} %` : canClose(e) ? (c ? "⛔ Fermé" : "✅ Ouvert") : e.type === "lampadaire_piste_ski" ? "S'allume la nuit" : EQ[e.type].label;
    if (isStop(e.type) && STOPS[e.type].kind === "car") st.textContent += ` · ${STOPS[e.type].cap} skieurs max`;
    if (isLodge(e.type)) st.textContent += ` · ${LODGE[e.type].cap} ${isHotel(e.type) ? "lits (nuitées en fin de journée)" : "couverts (service 11 h 30 – 14 h)"}`;
    if (canClose(e)) mkb(e.type === "canon_a_neige" ? (c ? "Lancer" : "Arrêter") : c ? "Ouvrir" : "Fermer", () => setEqClosed(e, !c));
    if (e.type === "gazex") {
      st.textContent = `Pistes à portée : ${pistes.filter((p) => aval.near(p, e, 130)).map((p) => `${p.name} (${aval.info(p).pct} %)`).join(", ") || "aucune"} · Auto : ${e.auto ? "oui" : "non"}`;
      mkb("💥 Déclencher", () => { aval.trigger(e, nowMin()); refreshObj(); }, "Ferme d'abord les pistes concernées !");
      mkb(e.auto ? "Auto : ON" : "Auto : OFF", () => { e.auto = !e.auto; toast(e.auto ? "Déclenchement automatique : seulement sur piste fermée et vide." : "Déclenchement automatique désactivé."); refreshObj(); }, "Déclenche tout seul quand le risque monte (piste fermée et vide)");
    } else if (e.type === "paravalanche") st.textContent = "Protège les pistes dans un rayon de 60 m (2 paravalanches = quasi immunes).";
    mkb("Supprimer", () => delEq(e), "Supprimer (remboursement)");
  }
  objEl.replaceChildren(head, st, row); objEl.style.display = "flex";
}

function refreshUI() {
  $("st-lifts").textContent = `${lifts.filter((l) => l.running && !l.emergency).length} / ${lifts.length}`;
  const sig = lifts.map((l) => l.name + l.status + (l.building ? Math.round(liftProgress(l) * 100) : "")).join("|");
  if (sig !== lastSig) {
    lastSig = sig;
    const box = $("lift-list"); box.replaceChildren();
    if (!lifts.length) box.innerHTML = '<p class="empty">Aucune remontée construite.</p>';
    for (const l of lifts) {
      const b = document.createElement("button"); b.className = "liftrow";
      b.innerHTML = `<span>${l.name} · ${l.T.label}</span><span>${l.building ? "🏗 " + Math.round(liftProgress(l) * 100) + " %" : l.status}</span>`;
      b.onclick = () => focusLift(l);
      const w = document.createElement("div"); w.className = "prow"; w.style.display = "flex"; w.style.gap = "4px"; b.style.flex = "1";
      const ed = document.createElement("button"); ed.className = "btn mini"; ed.textContent = "✎"; ed.title = "Renommer"; ed.onclick = () => renameLift(l);
      w.append(b, ed); box.append(w);
    }
  }
  const l = selected; if (!l) return;
  paintUI(l);
  const T = l.T, fixedKind = T.kind === "tram" || T.kind === "funi" || T.kind === "belt";
  $("lp-name").style.cursor = "pointer"; $("lp-name").title = "Cliquer pour renommer"; $("lp-name").onclick = () => renameLift(l);
  if (lpX) lpX.cl.textContent = l.closed ? "✅ Rouvrir au public" : "⛔ Fermer au public";
  $("lp-name").textContent = l.name; $("lp-type").textContent = T.label; $("lp-status").textContent = l.status;
  $("lp-detach").textContent = fixedKind ? "Sans objet" : T.detach ? "Oui (débrayable)" : "Non (pinces fixes)";
  $("lp-len").textContent = Math.round(l.L) + " m";
  $("lp-speed").textContent = `${(T.speed * l.v).toFixed(1)} m/s (max ${T.speed})`;
  $("lp-reset").classList.toggle("hidden", !l.emergency);
  $("lp-reset").disabled = !!l.repairing;
  $("lp-reset").textContent = l.repairing ? `🚚 Réparation en cours (${Math.max(1, Math.round(l.repairEnd - nowMin()))} min)` : l.fault ? `🔧 Réparer (${fmt(repairCost(l))})` : "Réarmer la remontée";
  $("lp-rev").textContent = `🔧 Révision (${fmt(revCost(l))})`; $("lp-wear").textContent = `Usure : ${Math.min(100, Math.round((l.wear || 0) / 12))} %` + (l.fault ? ` · Panne : ${l.fault}` : "");
  const run = l.running && !l.emergency;
  $("led-run").classList.toggle("on", run); $("led-stop").classList.toggle("on", !run && !l.emergency); $("led-emerg").classList.toggle("on", l.emergency);
  $("lp-pct").textContent = l.speedPct + " %";
  $("lp-hall").classList.toggle("hidden", !l.hall);
  if (l.hall) {
    const c = l.counts();
    $("lp-hallinfo").textContent = `En ligne : ${c.line} · En déplacement : ${c.moving} · Au hangar : ${c.hall} / ${c.total}`
      + (l.mode === "store" ? " — rangement en cours" : l.mode === "unstore" ? " — sortie en cours" : "") + (l.mode !== "off" && !run ? " (remontée à l'arrêt : démarre-la)" : "");
    $("lp-store").classList.toggle("on", l.mode === "store"); $("lp-unstore").classList.toggle("on", l.mode === "unstore");
    $("lp-store").textContent = l.mode === "store" ? "Annuler le rangement" : "Ranger les véhicules";
    $("lp-unstore").textContent = l.mode === "unstore" ? "Annuler la sortie" : "Sortir les véhicules";
    $("lp-store").disabled = l.mode !== "store" && c.line === 0 && c.moving === 0; $("lp-unstore").disabled = l.mode !== "unstore" && c.hall === 0 && c.moving === 0;
  }
}
setInterval(refreshUI, 250);

$("lp-start").onclick = () => { if (!selected) return; if (!selected.running && !selected.emergency && !selected.building) audio.sfx("start"); if (selected.building) return toast("Chantier en cours : " + Math.round(liftProgress(selected) * 100) + " %."); if (selected.emergency) return toast("Arrêt d'urgence actif : réarme d'abord la remontée."); if (wx.windLevel >= 2 && selected.T.kind !== "funi" && !(selected.T.s3 && wx.windLevel < 3)) toast("⚠ Vent " + (wx.windLevel === 3 ? "violent" : "fort") + " : cette remontée risque de se rompre !"); selected.running = true; };
$("lp-stop").onclick = () => { if (selected) { if (selected.running) audio.sfx("stop"); selected.running = false; } };
$("lp-emerg").onclick = () => { if (selected) { selected.emergency = true; audio.sfx("alarm"); } };
function repairDone(l) { l.repairing = false; l.fault = null; l.windBroke = false; l.fixBreak?.(); l.wear = Math.min(l.wear || 0, 300); l.emergency = false; l.running = false; }
function repairSite(l) {                                 // le chantier : au pylône tombé, sinon à la gare de départ
  const p = l.brk?.pg?.position; return p ? { x: p.x, z: p.z } : { x: l.A.x, z: l.A.z };
}
$("lp-reset").onclick = () => {
  const l = selected; if (!l || l.repairing) return;
  if (l.fault) {
    const hasDepot = fleet.buildings.some((b) => b.type === "entrepot");
    if (!spend("Réparations", repairCost(l), "Réparation " + l.name)) return;
    if (!hasDepot) { repairDone(l); toast(`🔧 ${l.name} réparée (sans entrepôt : réparation express, bien plus chère en vrai !).`); return; }
    const mins = l.windBroke ? 240 : 75, p = repairSite(l); l.repairing = true; l.repairEnd = nowMin() + mins;
    fleet.job(p.x, p.z, { until: l.repairEnd, name: "RÉPARATION" }); if (l.windBroke) fleet.job(p.x + 14, p.z + 10, { until: l.repairEnd, name: "RÉPARATION" });
    toast(`🚚 Les camions partent réparer ${l.name} (${Math.round(mins / 60 * 10) / 10} h).`); return;
  }
  l.emergency = false; l.running = false;
};
$("lp-rev").onclick = () => { const l = selected; if (!l) return; if (l.running && !l.emergency) return toast("Arrête la remontée avant la révision."); if (!spend("Réparations", revCost(l), "Révision " + l.name)) return; l.wear = 0; toast("Révision terminée : usure remise à zéro."); refreshUI(); };
$("lp-range").oninput = (e) => { if (selected) selected.speedPct = +e.target.value; };
const hallMode = (m) => { const l = selected; if (!l?.hall) return; if (l.mode === "off" && !(l.running && !l.emergency)) toast("Démarre la remontée : le câble tourne et les véhicules rentrent (ou sortent) un par un."); l.setMode(m); refreshUI(); };
$("lp-store").onclick = () => hallMode("store");
$("lp-unstore").onclick = () => hallMode("unstore");
document.querySelectorAll("[data-pct]").forEach((b) => (b.onclick = () => { if (selected) { selected.speedPct = +b.dataset.pct; $("lp-range").value = selected.speedPct; refreshUI(); } }));
$("lp-start").addEventListener("click", refreshUI); $("lp-stop").addEventListener("click", refreshUI); $("lp-emerg").addEventListener("click", refreshUI); $("lp-reset").addEventListener("click", refreshUI); $("lp-rev").addEventListener("click", refreshUI);
$("lp-range").addEventListener("input", refreshUI);
$("lp-del").onclick = () => { const l = selected; if (l) { refund(liftCost(l.key, l.L), l.name); select(null); removeLift(l); refreshUI(); } };
/* ---- Peinture des cabines / sièges : une remontée à la fois, payante ---- */
const COLORS = [["Rouge", "#d11f1a"], ["Bleu", "#1a61c7"], ["Vert", "#1f9447"], ["Orange", "#e65a14"], ["Jaune", "#f2c014"], ["Violet", "#7a4ac8"], ["Rose", "#d84a9a"], ["Noir", "#1c1f26"], ["Blanc", "#f2f2f4"]];
const paintBox = document.createElement("div"), paintDots = document.createElement("div"), paintBtn = document.createElement("button"), paintReset = document.createElement("button");
let paintPick = null, paintFor = null;
const paintCost = (l) => 2000 + 150 * l.veh.length;
function paintUI(l) {
  paintBox.classList.toggle("hidden", !l || !l.canPaint); if (!l || !l.canPaint) return;
  if (paintFor !== l) { paintFor = l; paintPick = null; }
  [...paintDots.children].forEach((d) => (d.style.boxShadow = d.dataset.c === (paintPick || l.color) ? "0 0 0 3px #2f6fb8" : "none"));
  const chairs = l.T.kind === "chair", what = l.T.mix ? "sièges et cabines" : chairs ? "sièges" : "cabines";
  paintBox.firstChild.textContent = `Couleur des ${what}`;
  paintBtn.disabled = !paintPick || paintPick === l.color; paintBtn.textContent = `🎨 Peindre (${fmt(paintCost(l))})`;
  paintReset.classList.toggle("hidden", !l.color);
}
{
  const h = document.createElement("p"); h.className = "empty";
  paintDots.style.cssText = "display:flex;flex-wrap:wrap;gap:10px;margin:6px 0 10px";
  for (const [n, c] of COLORS) {
    const d = document.createElement("button"); d.title = n; d.setAttribute("aria-label", n); d.dataset.c = c;
    d.style.cssText = `width:34px;height:34px;min-height:34px;border-radius:50%;border:2px solid #888;background:${c};cursor:pointer`;
    d.onclick = () => { paintPick = c; paintUI(selected); }; paintDots.append(d);
  }
  paintBtn.className = "btn wide"; paintReset.className = "btn mini"; paintReset.textContent = "Couleur d'origine";
  paintBtn.onclick = () => { const l = selected; if (!l || !paintPick || paintPick === l.color) return; if (!spend("Peinture", paintCost(l), `Peinture ${l.name}`)) return; l.setColor(paintPick); toast(`🎨 ${l.name} repeinte.`); paintUI(l); };
  paintReset.onclick = () => { const l = selected; if (l) { l.setColor(null); paintPick = null; paintUI(l); } };
  paintBox.append(h, paintDots, paintBtn, paintReset); $("lp-wear").after(paintBox);
}
$("lp-close").onclick = () => (consoleOpen ? closeConsole() : select(null));
for (const [key, T] of Object.entries(TYPES)) {
  const b = document.createElement("button"); b.className = "btn"; b.textContent = T.label; b.title = `${T.min} à ${T.max} m`;
  b.onclick = () => startBuild(key); $("build-types").append(b);
}

const slotKey = (s) => (s === "auto" ? "skiingfrench-auto" : "skiingfrench-slot-" + s);
const readSlot = (s) => { try { const d = JSON.parse(localStorage.getItem(s === "old" ? KEY : slotKey(s))); if (d) d.__slot = s === "old" ? 1 : s; return d; } catch { return null; } };
const allSaves = () => ["auto", 1, 2, 3, "old"].map((s) => ({ s, d: readSlot(s) })).filter((x) => x.d && !(x.s === "old" && ["auto", 1, 2, 3].some((k) => readSlot(k))));
const loadSave = () => allSaves().sort((a, b) => (b.d.at || 0) - (a.d.at || 0))[0]?.d || null;
let curSlot = 1;
function deleteSave(s) { try { localStorage.removeItem(s === "old" ? KEY : slotKey(s)); } catch {} $("btn-cont").disabled = !loadSave(); renderSaves(); if (!loadSave()) menuView("main"); }
function renderSaves() {
  const box = $("saves"); if (!box) return; box.replaceChildren();
  for (const { s, d } of allSaves()) {
    const wrap = document.createElement("div"); wrap.className = "srow";
    const row = document.createElement("button"); row.className = "btn ghost";
    row.textContent = `${d.map === "2b" || d.map === "2a" ? "⛰️ 2 Alpes · " : d.sb ? "🧪 " : ""}${s === "auto" ? "Sauvegarde auto" : "Emplacement " + d.__slot} · Jour ${(d.day || 0) + 1} · ${Math.round(d.bank?.money ?? 0).toLocaleString("fr-FR")} €${d.at ? " · " + new Date(d.at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""}`;
    row.onclick = () => startGame(d);
    const del = document.createElement("button"); del.className = "btn ghost del"; del.textContent = "🗑"; del.title = "Supprimer ce monde";
    let t = 0; del.onclick = () => { if (!del.classList.contains("sure")) { del.classList.add("sure"); del.textContent = "Supprimer ?"; clearTimeout(t); t = setTimeout(() => { del.classList.remove("sure"); del.textContent = "🗑"; }, 3000); } else deleteSave(s); };
    wrap.append(row, del); box.append(wrap);
  }
}
function saveGame(slot = curSlot, quiet = false) {
  try {
    localStorage.setItem(slotKey(slot), JSON.stringify({ v: 3, tr: treeState(), mt: mont.toJSON(), map: mapName, sb: sandbox ? { ...sbo } : null, at: Date.now(), seed: worldSeed, min: gameMin, day: gameDay, season, since: seasonSince, sched, race: race ? race.cfg : null, courses: (courses || []).map((c) => ({ pts: c.pts, loop: c.loop ? 1 : 0, g: c.gradins, left: c.built ? 0 : Math.max(1, c.buildEnd - nowMin()) })), lifts: lifts.map((l) => ({ ...l.toJSON(), bd: l.building ? Math.max(1, l.buildEnd - nowMin()) : 0 })), pistes: pistes.map((p) => ({ ...p.toJSON(), ...(p.custom ? { nm: p.name } : {}), nd: neige?.save(p), sn: Math.round((p.snow ?? 0.15) * 100) / 100, closed: p.closed && !(race?.piste === p && !race.wasClosed) ? 1 : 0 })), cn: cons.toJSON(), eq: eqs.map((e) => [e.type, Math.round(e.x * 10) / 10, Math.round(e.z * 10) / 10, e.yaw, e.on ? 1 : 0, e.pts ? e.pts.map((q) => [Math.round(q.x), Math.round(q.z)]) : 0, e.closed ? 1 : 0, e.name || 0, e.auto ? 1 : 0]), bank: { money: bank.money, hist: bank.hist, assets: bank.assets, price: bank.price, goals: bank.goals, xp: Math.round(bank.xp * 10) / 10, lv: bank.lv } }));
    $("savedAt").textContent = "Dernier enregistrement : " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    if (!quiet) toast("Partie enregistrée (" + (slot === "auto" ? "auto" : "emplacement " + slot) + ").");
  } catch { toast("Enregistrement impossible sur ce navigateur."); }
}
$("btn-save").onclick = () => { curSlot = +$("save-slot").value; saveGame(curSlot); renderSaves(); };
renderSaves();
const menuView = (v) => { document.querySelector("#menu .buttons").classList.toggle("hidden", v !== "main"); $("savepanel").classList.toggle("hidden", v !== "save"); $("optpanel").classList.toggle("hidden", v !== "opt"); $("newchoice").classList.add("hidden"); };
$("btn-cont").onclick = () => { renderSaves(); menuView("save"); };
$("sp-back").onclick = $("op-back").onclick = () => { stopRebind(); menuView("main"); };
$("btn-opt").onclick = () => { renderKeys(); menuView("opt"); };
function stopRebind() { rebind = null; document.querySelectorAll(".keyrow .wait").forEach((b) => b.classList.remove("wait")); }
function renderKeys() {
  const box = $("keylist"); box.replaceChildren();
  for (const a of Object.keys(KB_DEF)) {
    const row = document.createElement("div"); row.className = "keyrow";
    const lab = document.createElement("span"); lab.textContent = KB_LAB[a];
    const b = document.createElement("button"); b.className = "btn mini"; b.textContent = keyName(KB[a]); b.title = "Changer";
    b.onclick = () => { stopRebind(); rebind = a; b.classList.add("wait"); b.textContent = "Appuie…"; };
    row.append(lab, b); box.append(row);
  }
}
addEventListener("keydown", (e) => {
  if (!rebind) return; e.preventDefault(); e.stopImmediatePropagation();
  const k = e.key.toLowerCase(); if (k === "escape") { stopRebind(); renderKeys(); return; }
  if (["control", "alt", "meta", "tab"].includes(k)) return;
  const other = Object.keys(KB).find((x) => x !== rebind && KB[x] === k); if (other) KB[other] = KB[rebind];       // échange si la touche est déjà prise
  KB[rebind] = k; settings.keys = { ...KB }; saveSettings(); stopRebind(); renderKeys(); toast(`${KB_LAB[Object.keys(KB).find((x) => KB[x] === k)]} : ${keyName(k)}`);
}, true);
$("op-reset").onclick = () => { Object.assign(KB, KB_DEF); settings.keys = null; saveSettings(); renderKeys(); };
$("btn-cont").disabled = !loadSave();

/* ---------- Piéton : skis, pupitre de gare, embarquement ---------- */
const skiRig = new THREE.Group(), bikeRig = new THREE.Group();      // skis + bâtons, ou vélo + bras, d'après les modèles 3D fournis (couleurs par sommet, modifiables)
{
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const sm = new THREE.Mesh(skiRigGeo(0x1fa6d0), m), bm = new THREE.Mesh(bikeRigGeo(), m); sm.castShadow = bm.castShadow = true;
  skiRig.add(sm); bikeRig.add(bm);
  for (const r of [skiRig, bikeRig]) { r.rotation.order = "YXZ"; r.visible = false; scene.add(r); }
}
const SKI_KINDS = ["chair", "surface", "belt"];
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function toggleSkis() {
  if (mode !== "fps") return toast("Passe en vue à pied (C) pour enfiler tes skis.");
  if (roof) return toast("Redescends d'abord par l'échelle.");
  if (ride) return toast("Impossible de changer de matériel à bord.");
  skis = !skis; vel.x = vel.z = 0;                                          // « skis » = équipement enfilé : skis en hiver, vélo en été
  if (season === "ete") return toast(skis ? "Vélo enfourché : Z pédaler · Q/D tourner · S freiner · Maj sprint." : "Vélo rangé.");
  toast(skis ? "Skis chaussés : Z bâtons · Q/D virage · S chasse-neige · Maj position de vitesse." : "Skis retirés.");
}
function updateSkis() {
  const seated = ride && ride.l.T.kind === "chair";
  const bk = onBike();
  skiRig.visible = skis && !bk && (!ride || (SKI_KINDS.includes(ride.l.T.kind) && !ride.o.cab)); bikeRig.visible = skis && bk && !ride;
  if (!skiRig.visible && !bikeRig.visible) return;
  const yaw = camera.rotation.y, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const tilt = seated ? 0.25 : Math.atan2(height(camera.position.x + fx * 0.9, camera.position.z + fz * 0.9) - height(camera.position.x - fx * 0.9, camera.position.z - fz * 0.9), 1.8);
  if (bk) { bikeRig.position.set(camera.position.x + Math.sin(yaw) * 0.12, camera.position.y - 1.5, camera.position.z + Math.cos(yaw) * 0.12); bikeRig.rotation.set(tilt, yaw, -ski.roll * 2); return; }
  skiRig.position.set(camera.position.x, camera.position.y - (seated ? 1.8 : 1.7), camera.position.z);
  skiRig.rotation.set(tilt, yaw, 0);
}
function nearby() {
  let con = null, st = null, cpos = null, bd = 3.4, sd = 16;
  for (const l of lifts) {
    for (const c of l.cons) { const d = Math.hypot(player.x - c.x, player.z - c.z); if (d < bd) { bd = d; con = l; cpos = c; } }
    const d = Math.hypot(player.x - l.A.x, player.z - l.A.z); if (d < sd) { sd = d; st = l; }
  }
  return { con, st, cpos };
}
function openConsole(l) {
  consoleOpen = true; select(l); $("liftpanel").classList.add("console");
  document.exitPointerLock?.(); keys.clear();
}
function closeConsole(relock = true) {
  if (!consoleOpen) return;
  consoleOpen = false; $("liftpanel").classList.remove("console"); select(null);
  if (relock && mode === "fps") lock();
}
function onE() {
  if (mode !== "fps" || ride) return;
  if (consoleOpen) return closeConsole();
  if (overlayOpen()) return;
  const lad = nearLadder(); if (lad) return climb(lad);
  const { con, cpos } = nearby();
  if (con) {
    openConsole(con);                                 // la caméra se tourne vers le pupitre
    const dx = cpos.x - camera.position.x, dz = cpos.z - camera.position.z, dy = height(cpos.x, cpos.z) + 1.2 - camera.position.y;
    player.yaw = Math.atan2(-dx, -dz); player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
  } else toast("Approche-toi d'un pupitre de commande, dans une gare (à côté des véhicules).");
}
function tryBoard() {
  if (mode !== "fps" || ride || overlayOpen()) return;
  if (roof) return toast("Redescends d'abord par l'échelle.");
  const { st } = nearby();
  if (!st) return toast("Va dans la gare de départ d'une remontée pour embarquer.");
  if (SKI_KINDS.includes(st.T.kind) && !st.T.mix && !skis) return toast(season === "ete" ? "Enfourche d'abord ton vélo (K)." : "Enfile d'abord tes skis (K).");
  const r = st.boardAt(player.x, player.z, !!st.T.mix && !skis);
  if (!r.o) return toast(r.why);
  fwd.set(0, 0, 1).applyQuaternion(r.o.g.quaternion);
  ride = { l: st, o: r.o, t: 0, from: camera.position.clone(), yawOff: wrapAngle(player.yaw - Math.atan2(-fwd.x, -fwd.z)) };
  vel.x = vel.z = 0; toast(`Embarquement : ${st.name}${st.T.mix ? (r.o.cab ? " (cabine)" : " (siège)") : ""}`);
}
function rideStep(dt) {
  const { l, o } = ride;
  if (!lifts.includes(l)) { ride = null; return; }
  l.rideEye(o, eye);
  ride.t += dt;
  const k = Math.min(1, ride.t / 0.7), w = k * k * (3 - 2 * k);
  camera.position.lerpVectors(ride.from, eye, w);
  fwd.set(0, 0, 1).applyQuaternion(o.g.quaternion);
  const yaw = Math.atan2(-fwd.x, -fwd.z) + ride.yawOff;
  camera.rotation.set(player.pitch, yaw, 0, "YXZ");
  player.x = camera.position.x; player.z = camera.position.z; player.yaw = yaw;
  if (ride.t > 1 && l.arrived(o)) {                // arrivée : on descend dans la gare
    const ex = l.exitFor(o); player.x = ex.x; player.z = ex.z;
    ride = null; vel.x = vel.z = 0; toast(`Arrivée : ${l.name}. Tu peux skier !`);
  }
}
let lastPrompt = "", lastState = "";
function updatePrompt() {
  let t = "", st = "Vue aérienne";
  if (playing && mode === "fps") {
    st = ride ? `À bord · ${ride.l.name}` : skis ? `${season === "ete" ? "Vélo" : "Skis"} · ${skiKmh()} km/h` : "À pied";
    if (!build && !ride && !consoleOpen && !overlayOpen()) {
      const { con, st: sta } = nearby(), parts = [];
      if (con) parts.push(`${TOUCH ? "🎛 Pupitre" : "E : pupitre de commande"} ${con.name}`);
      if (nearLadder()) parts.push(TOUCH ? (roof ? "🪜 Redescendre" : "🪜 Monter voir la mécanique") : "E : échelle");
      if (sta) parts.push(SKI_KINDS.includes(sta.T.kind) && !sta.T.mix && !skis ? (season === "ete" ? (TOUCH ? "🚲 Enfourche ton vélo" : "K : enfourcher le vélo") : TOUCH ? "⛷ Enfile tes skis" : "K : enfiler les skis") : `${TOUCH ? "🚡 Embarquer" : "B : embarquer"} (${sta.name})`);
      t = parts.join("   ·   ");
    }
  }
  { const n = playing && mode === "fps" && !ride && !consoleOpen ? nearby() : {}; touchUI(n.con, n.st); }
  if (t !== lastPrompt) { lastPrompt = t; $("prompt").textContent = t; $("prompt").classList.toggle("hidden", !t); }
  if (st !== lastState) { lastState = st; $("state").textContent = st; }
}

/* ---------- Interface ---------- */
const menu = $("menu"), hud = $("hud");
function startGame(data, kind) {
  if (data?.map === "2a") { data = null; kind = "2a"; setTimeout(() => toast("La carte des 2 Alpes a été refaite : nouvelle partie."), 2500); }
  if (!unlocked) { showGate(); return; }              // pas de partie sans le code d'accès (redemandé à chaque chargement)
  bg = false; if (intro) endIntro(true);
  mapName = data ? data.map || null : kind === "2a" ? "2b" : null; wx.setGround(height); sandbox = data ? !!data.sb : kind === "sb" || kind === "2a"; Object.assign(sbo, { free: false, nocost: false, safe: false, hold: false, crowd: 1 }, (data && data.sb) || {}); sandboxUI();
  curSlot = data?.__slot && data.__slot !== "auto" ? data.__slot : curSlot; $("save-slot").value = curSlot;
  if (data && (data.v || 0) < 3) setTimeout(() => toast("⚠ Ancienne sauvegarde : le terrain, la route et l'économie ont changé. Pose un arrêt de bus pour faire revenir des skieurs."), 1500);
  worldSeed = data?.seed ?? (mapName === "2b" ? SEED_2A : newSeed());
  gameDay = data?.day ?? 0; Object.assign(sched, { auto: false, open: 510, close: 1020, days: [1, 1, 1, 1, 1, 1, 1] }, data?.sched || {}); sched.day = gameDay;
  season = data?.season === "ete" ? "ete" : "hiver"; seasonGoal = seasonT = season === "ete" ? 1 : 0; (neige ||= new Neige(scene, height)).setSummer(season === "ete");
  mont.stop(); mont.load(data?.mt); setTreeState(data?.tr, false);
  lifthooks.spread = mapName === "2b" ? 2.4 : 1;
  buildWorld(worldSeed); clearLifts(); (courses || []).slice().forEach((c) => removeCourse(c, false)); clearPistes(); clearEq(); skiers?.clear(); aval?.clear(); endBuild(); endPbuild(); endEbuild(); revenue0 = 0; skis = false; vel.x = vel.z = 0;
  Object.assign(bank, { money: 250000, today: {}, hist: [], log: [], assets: 0, price: 45, goals: [], xp: 0, lv: 1 }, data?.bank || {}); if (!data && mapName === "2b") bank.money = 5000000; else if (!data && sandbox) { bank.money = 5000000; toast("🧪 Bac à sable : ouvre la tablette (,) → Bac à sable pour tout contrôler."); } else if (!data) { if (!settings.tutoDone) setTimeout(() => { tutoGift = tutoGroom = false; tuto.start(); }, 900); else toast("🎯 Ouvre la tablette (,) → Objectifs pour tes défis."); } skiers.price = bank.price; $("fin-price").value = bank.price;
  gameMin = data?.min ?? 8 * 60; setSeason(season, true); seasonSince = data?.since ?? gameDay; clockUI(); refreshGestion();
  bulk = true;
  const OLD = { ts: "ts2", tsd: "tsd4" };          // anciennes sauvegardes
  for (const j of data?.lifts || []) { const key = OLD[j.t] || j.t; if (TYPES[key]) addLift(key, { x: j.a[0], z: j.a[1] }, { x: j.b[0], z: j.b[1] }, j.run, j.sp, j.sto || 0, j.bd || 0, j.nm || ""); if (j.cl) { lifts[lifts.length - 1].closed = true; } if (j.col) lifts[lifts.length - 1].setColor(j.col); }
  for (const j of data?.pistes || []) { const np = addPiste(j.lv, j.pts.map(([x, z]) => ({ x, z }))); if (j.closed) np.closed = true; if (j.nm) setPisteName(np, j.nm); if (j.sn !== undefined) np.snow = j.sn; if (j.nd) { neige.detach(np); neige.attach(np, j.nd); } }
  cons.load(data?.cn);
  for (const [t, x, z, y, on, pp, cl, nmq, au] of data?.eq || []) if (EQ[t]) { const ne = addEq(t, x, z, y, on, false, pp ? pp.map(([a, b]) => ({ x: a, z: b })) : null); if (ne && ne.o) { if (nmq) ne.name = nmq; if (au) ne.auto = true; if (cl) setEqClosed(ne, true); } }
  if (data && data.bank?.xp === undefined) {                   // partie d'avant les niveaux : niveau selon ce qui existe déjà
    niv.add((bank.assets || 0) / 1000);
    niv.atLeast(Math.max(1, ...lifts.map((l) => liftLevel(l.T)), ...pistes.map((p) => PISTE_LEVEL[p.lv]), ...eqs.map((e) => BUILD_LEVEL[e.type]?.[0] || 1), data.courses?.length ? BIATHLON_LEVEL : 1));
  }
  if (!data && mapName === "2b") build2A();
  bulk = false; reshape({ x: 0, z: 0, hw: SIZE, hd: SIZE, blend: 0 });
  niveauxUI(); applyCheat(!!settings.cheat);
  refreshPistes(); refreshUI();
  for (const j of data?.courses || []) if (j.pts) { const pl = planTrack(j.pts, !!j.loop); if (pl) addCourse(pl, j.pts, !!j.loop, j.g, j.left || 0); }
  if (race) { race.reset(); race.cfg = { ...defCfg(), ...(data?.race || {}) }; race.refreshUI(); }
  menu.classList.add("hidden"); hud.classList.remove("hidden");
  playing = true; mode = "orbit"; controls.enabled = true; controls.autoRotate = false;
  controls.target.set(0, 10, 0); camera.position.set(80, 60, 110);
  if (station) { controls.target.set(0, 30, station.rz - 230); camera.position.set(90, 260, station.rz + 230); }
}
function build2A() {
  const roadZ = (x) => station.rz + station.off(x);
  const P = (x, d) => ({ x, z: station.rz - d + station.off(x) * (1 - smooth(60, 250, Math.abs(d))) });
  for (const [t, x] of STOPS_2A) { const sn = snapEq(t, x, roadZ(x) + 14); addEq(t, sn.x, sn.z, sn.yaw ?? 0); }
  for (const [t, x, d] of EQ_2A) { const q = P(x, d); addEq(t, q.x, q.z, d < 0 ? Math.PI : 0); }
  for (const [key, nm, a, b] of LIFTS_2A) addLift(key, P(...a), P(...b), true, 100, 0, 0, nm);
  for (const [lv, nm, pts] of PISTES_2A) { const np = addPiste(lv, pts.map(([x, d]) => P(x, d))); setPisteName(np, nm); np.snow = 0.8; }
  toast("⛰️ Les 2 Alpes : tout est construit et ouvert. Tablette (,) pour gérer, « Vue à pied » pour skier.");
}
{
  const b = document.createElement("button"); b.className = "btn primary"; b.textContent = "⛰️ Jouer aux 2 Alpes";
  b.onclick = () => { b.textContent = "Chargement de la station…"; b.disabled = true; setTimeout(() => { try { stopRebind(); menuView("main"); startGame(null, "2a"); } finally { bulk = false; b.textContent = "⛰️ Jouer aux 2 Alpes"; b.disabled = false; } }, 60); };
  $("optpanel").querySelector("h2").after(b);
}
function backToMenu() {
  if (mode === "fps") exitFps();
  mont.stop(); closeAll(); endBuild(); select(null); playing = false; $("btn-cont").disabled = !loadSave(); renderSaves(); menuView("main");
  hud.classList.add("hidden"); menu.classList.remove("hidden"); controls.autoRotate = true;
}
const toggleFullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
$("btn-new").onclick = () => $("newchoice").classList.toggle("hidden");
$("btn-camp").onclick = () => { $("newchoice").classList.add("hidden"); startGame(); };
$("btn-sand").onclick = () => { $("newchoice").classList.add("hidden"); startGame(null, "sb"); };
$("btn-menu").onclick = backToMenu;
$("btn-fs").onclick = $("btn-fs-menu").onclick = toggleFullscreen;
{
  const inst = $("btn-install"), standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const show = () => inst.classList.toggle("hidden", !window.__bip || standalone);
  show(); document.addEventListener("bip", show);
  inst.onclick = async () => { const p = window.__bip; if (!p) return; p.prompt(); await p.userChoice.catch(() => {}); window.__bip = null; show(); };
  addEventListener("appinstalled", () => { window.__bip = null; show(); toast("Application installée !"); });
  if (!standalone && /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1 && !standalone)) $("ios-hint").classList.remove("hidden");
  if (standalone || !document.fullscreenEnabled) $("btn-fs").classList.add("hidden"), $("btn-fs-menu").classList.add("hidden");
}
$("btn-cam").onclick = toggleCam;
$("btn-map").onclick = () => toggle($("map"));
$("btn-tab").onclick = () => toggle($("tablet"));
/* Sur téléphone, la barre du haut peut déborder (alerte vent…) : bouton tablette toujours accessible */
const tabFab = document.createElement("button"); tabFab.id = "tab-fab"; tabFab.className = "hidden"; tabFab.textContent = "📱"; tabFab.title = "Tablette"; tabFab.setAttribute("aria-label", "Ouvrir la tablette");
tabFab.style.cssText = "position:absolute;right:max(12px,env(safe-area-inset-right));top:calc(70px + env(safe-area-inset-top));width:58px;height:58px;border-radius:50%;border:3px solid #fff;background:rgba(0,0,0,.65);font-size:27px;line-height:1;z-index:4;touch-action:manipulation";
tabFab.onclick = () => toggle($("tablet")); $("hud").append(tabFab);
$("btn-tab").parentElement.style.overflowX = "auto";        // et la barre du haut peut se faire glisser
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = closeAll));

addEventListener("keydown", (e) => {
  if (rebind) return;
  if (e.target.closest?.("input, textarea, select")) { if (e.key === "Escape") e.target.blur(); return; }       // on tape dans l'application Appel : pas de raccourcis
  const k = e.key.toLowerCase();
  keys.add(k);
  if (!playing || e.repeat || e.ctrlKey || e.metaKey) return;
  if (k === KB.cam) toggleCam();
  else if (k === KB.map) toggle($("map"));
  else if (k === KB.tab) toggle($("tablet"));
  else if (k === KB.skis) toggleSkis();
  else if (k === KB.con) onE();
  else if (k === KB.board) tryBoard();
  else if (k === KB.end) finishPiste();
  else if (k === KB.rot && ebuild) ebuild.yaw += Math.PI / 4;
  else if (k === "escape") { if (ebuild) endEbuild(); else if (pbuild) endPbuild(); else if (build) endBuild(); else closeAll(); }
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());
document.addEventListener("click", (e) => e.target.closest?.("button")?.blur());
addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "f" && !playing && !e.ctrlKey && !e.metaKey) toggleFullscreen(); });

let gameMin = 8 * 60, gameDay = 0, revenue0 = 0, timeScale = 1, tickTimer = null;
const DAYS = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."], DAYS_LONG = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const sched = { autoGroom: false, auto: false, open: 510, close: 1020, days: [1, 1, 1, 1, 1, 1, 1], day: 0 };
const hhmm = (v) => String(Math.floor(v / 60)).padStart(2, "0") + ":" + String(v % 60).padStart(2, "0");
function startAll() { const n = lifts.filter((l) => !l.emergency && !l.building).length; lifts.forEach((l) => { if (!l.emergency && !l.building) l.running = true; }); refreshUI(); return n; }
function stopAll() { lifts.forEach((l) => (l.running = false)); refreshUI(); }
function openNow() { return !!sched.days[gameDay % 7] && gameMin >= sched.open && gameMin < sched.close; }
function scheduleTick() {
  if (gameMin === sched.close && sched.autoGroom && fleet) { const n = fleet.groomAll(); if (n) toast(`Damage de nuit : ${n} piste(s) à damer.`); }
  if (!sched.auto || !lifts.length) return;
  if (gameMin === sched.open) { if (sched.days[gameDay % 7]) { startAll(); toast(`Ouverture du domaine : ${hhmm(sched.open)}, remontées démarrées.`); } else stopAll(); }
  else if (gameMin === sched.close) { stopAll(); toast(`Fermeture du domaine : ${hhmm(sched.close)}, remontées arrêtées.`); }
}
function flotteUI() {
  if (!fleet || !$("fl-box")) return; const s = fleet.stats(), a = skiers.stats;
  $("fl-box").innerHTML = `<div class="stat"><b>${s.trucksBusy} / ${s.trucks}</b><span>Camions en chantier</span></div><div class="stat"><b>${s.groomersBusy} / ${s.groomers}</b><span>Dameuses en service</span></div><div class="stat"><b>${s.rescuersBusy} / ${s.posts}</b><span>Postes en intervention</span></div><div class="stat"><b>${a.accidents} · ${a.rescued} · ${a.unattended}</b><span>Accidents · secourus · sans secours</span></div>`;
}
function dayChanged() {
  if (gameDay - seasonSince >= 5) { setSeason(season === "ete" ? "hiver" : "ete"); toast(season === "ete" ? "☀ L'été est arrivé : la neige a fondu, place aux vététistes !" : "❄ Retour de l'hiver : la neige est de retour !"); }
}
function clockUI() {
  const t = hhmm(gameMin); $("clock").textContent = t; $("t-clock").textContent = t;
  $("t-day").textContent = `Jour ${gameDay + 1} · ${DAYS[gameDay % 7]}`;
  if (!$("tablet").classList.contains("hidden")) refreshGestion();
}
function minuteTick(quiet) {
  if (!playing) return;
  gameMin++;
  dayPeak = Math.max(dayPeak, skiers?.count || 0); runningCosts(); restoTick(1); cons.tick({ season, stops: traffic.stops, peak: skiers?.count || 0, eqs, free: sandbox, level: niv.level }); niv.add(((skiers?.count || 0) / 600) * (rating.v / 3)); race?.minuteTick(gameMin, { open: openNow(), storm: wx.storm, pistes });
  if (gameMin >= 1440) { endOfDay(); gameMin = 0; gameDay++; sched.day = gameDay; if (skiers) skiers.revenue = 0; dayChanged(); }
  scheduleTick();
  if (!quiet) clockUI();
}
function advance(n) { for (let i = 0; i < n; i++) minuteTick(true); clockUI(); }
function setTimeScale(n) {
  timeScale = n; clearInterval(tickTimer); tickTimer = setInterval(() => minuteTick(), 1000 / n);
  document.querySelectorAll("[data-ts]").forEach((b) => b.classList.toggle("on", +b.dataset.ts === n)); $("btn-speed").textContent = "×" + n;
}
setTimeScale(1);
$("btn-speed").onclick = () => { const L = [1, 2, 3, 10], i = L.indexOf(timeScale); setTimeScale(L[(i + 1) % L.length]); toast(`Temps ×${timeScale}`); };

/* ---------- Tablette : applications ---------- */
function showView(n) {
  document.querySelectorAll(".t-view").forEach((v) => v.classList.toggle("hidden", v.dataset.view !== n));
  document.querySelector(".t-screen").scrollTop = 0;
  if (n === "gestion") refreshGestion();
  if (n === "finances") finUI(true);
  if (n === "objectifs") goalsTick();
  if (n === "ouverture") refreshOuv();
  if (n === "construire") cons.open(); else cons.stopLive();
  if (n === "appel") setTimeout(() => $("ph-input").focus(), 380);
}
document.querySelectorAll("[data-app]").forEach((b) => (b.onclick = () => showView(b.dataset.app)));
document.querySelectorAll(".t-back, #t-homebar").forEach((b) => (b.onclick = () => showView("home")));
$("dock-map").onclick = () => { closeAll(); toggle($("map")); };

/* Gestion : horaires et jours d'ouverture */
const gDays = $("g-days");
DAYS.forEach((d, i) => { const b = document.createElement("button"); b.textContent = d.replace(".", ""); b.onclick = () => { sched.days[i] = sched.days[i] ? 0 : 1; refreshGestion(); }; gDays.append(b); });
function refreshGestion() {
  race?.refreshUI?.();
  $("g-open-t").textContent = hhmm(sched.open); $("g-close-t").textContent = hhmm(sched.close);
  $("g-open").value = sched.open; $("g-close").value = sched.close; $("g-auto").checked = sched.auto; $("g-autogroom").checked = !!sched.autoGroom;
  [...gDays.children].forEach((b, i) => b.classList.toggle("on", !!sched.days[i]));
  const wd = gameDay % 7, od = !!sched.days[wd];
  $("g-now").textContent = `${DAYS_LONG[wd]}, ${hhmm(gameMin)} · ${od ? `ouvert de ${hhmm(sched.open)} à ${hhmm(sched.close)}` : "fermé aujourd'hui"} · domaine ${openNow() ? "OUVERT" : "FERMÉ"}`;
}
$("g-autogroom").onchange = (e) => { sched.autoGroom = e.target.checked; };
$("fl-groom").onclick = () => { if (fleet.buildings.some((b) => b.type === "garage") && season !== "ete") tutoGroom = true; if (!fleet.buildings.some((b) => b.type === "garage")) return toast("Construis d'abord un garage de dameuses."); if (season === "ete" && !pistes.some((p) => neige.info(p).cm > 2)) return toast("Pas de neige à damer : lance des canons."); const n = fleet.groomAll(); toast(n ? `${n} piste(s) envoyée(s) au damage.` : "Rien à damer."); };
$("g-auto").onchange = (e) => {
  sched.auto = e.target.checked;
  if (sched.auto && lifts.length) { if (openNow()) { startAll(); toast("Automatique activé : le domaine est ouvert, remontées démarrées."); } else { stopAll(); toast("Automatique activé : remontées arrêtées jusqu'à l'ouverture."); } }
  refreshGestion();
};
$("g-open").oninput = (e) => { sched.open = Math.min(+e.target.value, sched.close - 120); refreshGestion(); };
$("g-close").oninput = (e) => { sched.close = Math.max(+e.target.value, sched.open + 120); refreshGestion(); };
$("g-startall").onclick = () => { if (!lifts.length) return toast("Aucune remontée construite."); toast(`${startAll()} remontée(s) démarrée(s).`); };
$("g-stopall").onclick = () => { stopAll(); toast("Toutes les remontées sont arrêtées."); };

/* Saison */
function setSeason(n, instant) {
  if (n !== season && !instant && n === "ete" && eqs.some((e) => e.type === "canon_a_neige" && e.on)) {   // pas de facture surprise : les canons s'arrêtent à l'arrivée de l'été
    for (const e of eqs) if (e.type === "canon_a_neige") e.on = false; toast("Canons arrêtés pour l'été. Relance-les si tu veux produire (coût ×3), puis dame la piste.");
  }
  neige?.setSummer(n === "ete");
  season = n; seasonGoal = n === "ete" ? 1 : 0; seasonSince = gameDay;
  if (instant) blendSeason(seasonGoal);
  if (skiers) skiers.setSeason(n === "ete");
  if (fx) fx.summer = n === "ete";
  if (fleet) fleet.summer = n === "ete";
  refreshEq(); updateEquip();
  skis = false;
  const ete = n === "ete";
  $("t-season").textContent = ete ? "☀ Été" : "❄ Hiver";
  weatherUI();
  $("st-skisub").textContent = (ete ? "Vététistes" : "Skieurs") + " sur le domaine";
  refreshPistes();
}

/* Météo : texte, vent (les remontées s'arrêtent en tempête), pannes et usure des remontées */
function weatherUI() { const t = wx.label(season === "ete"); $("weather").textContent = t; $("st-weather").textContent = t; }
/* Vent : logo de vigilance jaune / orange / rouge. En orange et rouge, une remontée qui tourne risque de se rompre (blessés parmi les passagers). */
let windLast = 0;
function windUI() {
  const lv = wx.windLevel, c = $("chip-wind"); c.className = "chip wind" + (lv ? " w" + lv : " hidden"); c.textContent = ["", "⚠ Vent · jaune", "⚠ Vent fort · orange", "⚠ Tempête · rouge"][lv];
  if (lv > windLast) {
    if (lv === 3) toast("🔴 Vigilance ROUGE : vent violent. Arrête les remontées, elles peuvent se rompre !"); else if (lv === 2) toast("🟠 Vigilance ORANGE : vent fort. Risque de rupture si les remontées tournent."); else toast("🟡 Vigilance jaune : le vent se lève.");
    if (lv >= 2) audio.sfx("alarm");
  }
  windLast = lv;
}
function windRisk(gm) {
  if (sandbox && sbo.safe) return;
  const lv = wx.windLevel; if (lv < 2) return; const p = gm / (lv === 3 ? 700 : 5000);
  for (const l of lifts) if (l.running && !l.emergency && !l.building && l.T.kind !== "funi" && !(l.T.s3 && lv < 3) && Math.random() < p * (l.T.s3 ? 0.3 : 1)) windBreak(l);   // le 3S ne risque rien en vent orange
}
function windBreak(l) {
  l.emergency = true; l.running = false; l.fault = "rupture sous l'effet du vent"; l.windBroke = true;
  l.breakAnim?.(); const n = skiers.injureRiders(l); earn("Amendes", -(5000 + 1500 * n));
  toast(`💥 ${l.name} s'est rompue à cause du vent !` + (n ? ` ${n} blessé${n > 1 ? "s" : ""}.` : "") + " Il faudra la réparer."); audio.sfx("alarm");
}
const PANNES = ["défaut du variateur", "capteur de tension du câble", "usure du frein de service", "surchauffe du moteur", "défaut de la sécurité de gare", "capteur de pince"];
const repairCost = (l) => Math.round((600 + 3 * l.L + (l.T.detach ? 600 : 0) + (l.T.kind === "cabin" ? 900 : 0)) * (l.windBroke ? 3 : 1) / 50) * 50, revCost = (l) => Math.round(repairCost(l) * 0.5 / 50) * 50;
/* Objectifs (guide de départ puis défis récompensés) et avis des clients */
const GOALS = [
  ["Pose un arrêt de bus, une gare routière ou un parking au bord de la route (Construire)", () => traffic.stops.length > 0, 5000],
  ["Construis une remontée (Remontées)", () => lifts.length > 0, 5000],
  ["Trace une piste desservie par ta remontée (Pistes)", () => pistes.length > 0, 5000],
  ["Démarre la remontée depuis son pupitre", () => lifts.some((l) => l.running && !l.building), 5000],
  ["Pose un passage piéton sur la route", () => road?.crosswalks.length > 0, 3000],
  ["Accueille 50 skieurs en même temps", () => skiers.count >= 50, 15000],
  ["Construis un restaurant d'altitude", () => eqs.some((e) => e.type === "restaurant"), 8000],
  ["Installe un entrepôt, un garage et un poste de secours", () => ["entrepot", "garage", "poste"].every((t) => eqs.some((e) => e.type === t)), 12000],
  ["Éclaire une piste pour le ski de nuit", () => pistes.some((p) => p.lit), 8000],
  ["Atteins 100 skieurs en même temps", () => skiers.count >= 100, 30000],
  ["Obtiens 4 étoiles d'avis clients", () => rating.v >= 4, 25000],
  ["Atteins 200 skieurs en même temps", () => skiers.count >= 200, 80000],
];
const rating = { v: 3, why: [] };
function rate() {
  let v = 3.2, why = [];
  const q = lifts.filter((l) => !l.building && l.running).map((l) => skiers.queued(l));
  const avgQ = q.length ? q.reduce((a, b) => a + b, 0) / q.length : 0;
  if (avgQ > 8) { v -= Math.min(1.4, (avgQ - 8) / 14); why.push("➖ Files d'attente trop longues"); } else if (q.length) { v += 0.3; why.push("➕ Peu d'attente aux remontées"); }
  if (eqs.some((e) => isResto(e.type))) { v += 0.5; why.push("➕ Restaurant d'altitude"); } else why.push("➖ Pas de restaurant");
  if (eqs.some((e) => isHotel(e.type) && !e.closed)) { v += 0.3; why.push("➕ Hôtel sur place"); }
  const lv = new Set(pistes.map((p) => p.lv)); if (lv.size >= 3) { v += 0.4; why.push("➕ Pistes pour tous les niveaux"); } else why.push("➖ Pistes peu variées (vise 3 niveaux)");
  const gm = pistes.length ? pistes.reduce((a, p) => a + (p.groom || 0) * (p.gprog || 0), 0) / pistes.length : 0; if (gm > 0.5) { v += 0.3; why.push("➕ Pistes damées"); }
  if (skiers.stats.unattended) { v -= Math.min(1, 0.25 * skiers.stats.unattended); why.push("➖ Blessés laissés sans secours"); }
  if (lifts.some((l) => l.fault)) { v -= 0.4; why.push("➖ Remontée en panne"); }
  if (bank.money < 0) { v -= 0.3; why.push("➖ Compte à découvert"); }
  v = Math.max(1, Math.min(5, v)); rating.v += (v - rating.v) * 0.2; rating.why = why;
  skiers.rate = 0.7 + 0.1 * rating.v;                                   // 3 étoiles = fréquentation normale
}
const stars = (v) => "★".repeat(Math.round(v)) + "☆".repeat(5 - Math.round(v));
bank.goals = [];
function goalsTick() {
  rate();
  niveauxUI();
  for (let i = 0; i < GOALS.length; i++) if (!bank.goals.includes(i) && GOALS[i][1]()) { bank.goals.push(i); earn("Objectifs", GOALS[i][2]); niv.add(GOALS[i][2] / 500); toast(`🎯 Objectif atteint : +${fmt(GOALS[i][2])}`); audio.sfx("cash"); }
  if ($("tablet").classList.contains("hidden") || !$("go-list")) return;
  $("go-rate").innerHTML = `<b style="font-size:26px;color:#f0a020">${stars(rating.v)}</b> <span>${rating.v.toFixed(1)} / 5</span>`;
  $("go-why").innerHTML = rating.why.map((t) => `<div class="frow"><span>${t}</span></div>`).join("");
  const next = GOALS.findIndex((_, i) => !bank.goals.includes(i));
  $("go-list").innerHTML = GOALS.map(([t, , r], i) => { const d = bank.goals.includes(i); return `<div class="frow" style="${d ? "opacity:.5" : i === next ? "font-weight:700" : ""}"><span>${d ? "✅" : i === next ? "👉" : "⬜"} ${t}</span><b class="pos">+${fmt(r)}</b></div>`; }).join("");
}
setInterval(() => { if (playing) goalsTick(); }, 1000);

/* Restaurants : à midi, une partie des skieurs déjeune (≈ 56 € de recette par skieur et par jour, plafonné par les couverts) */
function restoTick(gm) {
  const cap = eqs.filter((e) => isResto(e.type) && !e.closed).reduce((a, e) => a + (e.type === "restaurant" ? 80 : LODGE[e.type].cap), 0); if (!cap || !skiers.count || gameMin < 690 || gameMin > 840) return;
  const guests = Math.min(cap, skiers.count * 0.5); earn("Restauration", (guests / 150) * 14 * CROWD * gm);
}
function faultTick(gm) {
  if (sandbox && sbo.safe) return;
  for (const l of lifts) {
    if (l.building || l.fault) continue;
    if (l.running && !l.emergency && l.v > 0.3) {
      l.wear = (l.wear || 0) + gm;
      if (Math.random() < (gm / 7000) * (1 + l.wear / 1500)) { l.emergency = true; l.fault = PANNES[Math.floor(Math.random() * PANNES.length)]; toast(`🔧 Panne sur ${l.name} : ${l.fault}. Répare-la depuis le pupitre.`); audio.sfx("alarm"); }
    }
  }
}

/* Appel : codes secrets ETE / HIVER */
const calls = [];
const norm = (t) => t.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "");
function answer(code) {
  if (code === "ETE") { if (season === "ete") return "Service météo : « Il fait déjà beau, c'est déjà l'été ! »"; setSeason("ete"); return "Service météo : « Compris, l'été arrive ! La neige fond… »"; }
  if (code === "HIVER") { if (season === "hiver") return "Service météo : « Il neige déjà, c'est l'hiver ! »"; setSeason("hiver"); return "Service météo : « Compris, la neige revient ! »"; }
  if (code === "MIAOU" || code === "WOUFF" || code === "WOUF") {
    const v = code === "MIAOU" ? 50000 : 500000; earn("Cadeaux", v); floatMoney("+" + fmt(v), "pos"); audio.sfx("cash");
    return code === "MIAOU" ? "Chat du village : « Miaou ! +50 000 € versés sur ton compte. »" : "Chien de traîneau : « Wouff ! +500 000 € versés sur ton compte. »";
  }
  if (code === "ALLDOUDOU") {
    if (!traffic.stops.length) return "Office du tourisme : « Aucun arrêt de bus ni parking sur la route : personne ne peut venir ! »";
    const late = skiers.min >= skiers.sched.close - 180;
    skiers.addExtra(250);
    return late ? "Office du tourisme : « Compris, +250 skieurs demain dès l'ouverture ! »" : "Office du tourisme : « Compris, +250 skieurs arrivent en bus et en voiture ! »";
  }
  const WXC = { SOLEIL: "clair", VENT: "vent", NUAGES: "nuageux", NEIGE: "neige", BROUILLARD: "brouillard", TEMPETE: "tempete", PLUIE: "pluie", ORAGE: "orage" };
  if (code in WXC) {
    const k = WXC[code], ete = season === "ete";
    if (ete && (k === "neige" || k === "tempete")) return "Service météo : « Pas de neige en été ! »";
    if (!ete && (k === "pluie" || k === "orage")) return "Service météo : « En hiver, ça tombe en neige. »";
    wx.set(k, nowMin() + 240); weatherUI(); return "Service météo : « Compris : " + KINDS[k].label.toLowerCase() + " pour quelques heures. »";
  }
  if (code === "112") return "Centre de secours : aucun accident signalé sur le domaine.";
  if (code === "15") return "SAMU : pas d'urgence en cours sur le domaine.";
  if (code === "18") return "Pompiers : tout est calme sur les pistes.";
  if (code === "") return null;
  return "Ce numéro n'est pas attribué.";
}
let calling = false;
$("ph-form").onsubmit = (e) => {
  e.preventDefault(); if (calling) return;
  const raw = $("ph-input").value.trim(); if (!raw) return;
  calling = true; $("ph-call").disabled = true; $("ph-screen").classList.add("ring");
  $("ph-state").textContent = "Appel en cours…"; $("ph-line").textContent = raw.toUpperCase();
  setTimeout(() => {
    const res = answer(norm(raw));
    $("ph-screen").classList.remove("ring"); $("ph-state").textContent = "Appel terminé"; $("ph-line").textContent = res;
    calls.unshift([hhmm(gameMin), raw.toUpperCase(), res]); calls.length = Math.min(calls.length, 5);
    const box = $("ph-log"); box.replaceChildren();
    for (const [t, n, r] of calls) { const d = document.createElement("div"); d.className = "liftrow"; d.style.cursor = "default"; d.innerHTML = `<span><b>${n.replace(/[<>&]/g, "")}</b> · ${t}</span><span>${r.replace(/^[^:]+: /, "").replace(/[«»]/g, "").trim()}</span>`; box.append(d); }
    $("ph-input").value = ""; calling = false; $("ph-call").disabled = false; $("ph-input").focus();
  }, 1500);
};

/* Réglages : couleur de la tablette, mode triche */
const SET_KEY = "skiingfrench-settings", DEF_ACCENT = "#2f6fb8";
let settings = { accent: DEF_ACCENT, cheat: false, sound: true, vol: 60, music: true };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SET_KEY)) || {}); } catch {}
if (settings.keys) Object.assign(KB, settings.keys);
const saveSettings = () => { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch {} };
function applyAccent(hex) {
  settings.accent = hex; const r = document.documentElement.style;
  if (hex.toLowerCase() === DEF_ACCENT) ["--navy", "--blue", "--ice"].forEach((v) => r.removeProperty(v));
  else { const c = new THREE.Color(hex), o = {}; c.getHSL(o, THREE.SRGBColorSpace); const h = Math.round(o.h * 360), s = Math.round(Math.min(o.s, 0.85) * 100);
    r.setProperty("--navy", `hsl(${h} ${s}% 22%)`); r.setProperty("--blue", `hsl(${h} ${s}% 46%)`); r.setProperty("--ice", `hsl(${h} ${Math.min(s, 60)}% 94%)`); }
  $("s-color").value = hex;
  document.querySelectorAll("#s-colors button").forEach((b) => b.classList.toggle("on", b.dataset.c.toLowerCase() === hex.toLowerCase()));
  saveSettings();
}
for (const [n, c] of [["Bleu", "#2f6fb8"], ["Rouge", "#d8323b"], ["Vert", "#1fa64a"], ["Orange", "#e8821a"], ["Violet", "#7a4ac8"], ["Rose", "#d84a9a"], ["Noir", "#2b2f38"]]) {
  const b = document.createElement("button"); b.style.background = c; b.dataset.c = c; b.title = n; b.onclick = () => applyAccent(c); $("s-colors").append(b);
}
$("s-color").oninput = (e) => applyAccent(e.target.value);
const cheatHint = document.createElement("p"); cheatHint.className = "empty"; $("s-cheat").closest("label").after(cheatHint);
const allUnlocked = () => niv.level >= LEVEL_XP.length;
function applyCheat(on) {
  on = on && allUnlocked(); $("s-cheat").disabled = !allUnlocked(); cheatHint.textContent = allUnlocked() ? "" : "🔒 Débloque tout pour utiliser le mode triche.";
  settings.cheat = on; $("s-cheat").checked = on; $("cheats").classList.toggle("hidden", !on); $("t-cheat").classList.toggle("hidden", !on);
  if (!on && timeScale > 10) setTimeScale(1);
  saveSettings();
}
$("s-cheat").onchange = (e) => { applyCheat(e.target.checked); toast(e.target.checked ? "Mode triche activé." : "Mode triche désactivé."); };
document.querySelectorAll("[data-ts]").forEach((b) => (b.onclick = () => setTimeScale(+b.dataset.ts)));
$("c-hour").onclick = () => { advance(60); toast("+1 heure : " + hhmm(gameMin)); };
$("c-day").onclick = () => { advance(1440 - gameMin + 8 * 60); toast(`Jour suivant : ${DAYS_LONG[gameDay % 7]}, ${hhmm(gameMin)}.`); };
$("c-crowd").onclick = () => { if (!playing) return; if (traffic.stops.length) { skiers.addExtra(300); toast("+300 clients en route (bus et voitures)."); } else { skiers.force(300); toast("+300 clients arrivés au village."); } };
$("c-empty").onclick = () => { skiers.clear(); toast("Domaine vidé."); };
$("c-season").onclick = () => { setSeason(season === "ete" ? "hiver" : "ete"); toast(season === "ete" ? "Passage à l'été." : "Passage à l'hiver."); };
$("c-runall").onclick = () => { if (!lifts.length) return toast("Aucune remontée construite."); toast(`${startAll()} remontée(s) démarrée(s).`); };
applyAccent(settings.accent); applyCheat(!!settings.cheat);
const applySound = () => { audio.set(settings.sound, settings.vol / 100, settings.music); $("s-sound").checked = settings.sound; $("s-music").checked = settings.music; $("s-vol").value = settings.vol; };
$("s-sound").onchange = (e) => { settings.sound = e.target.checked; saveSettings(); applySound(); };
$("s-music").onchange = (e) => { settings.music = e.target.checked; saveSettings(); applySound(); };
$("s-vol").oninput = (e) => { settings.vol = +e.target.value; saveSettings(); applySound(); audio.sfx("click"); };
applySound();
for (const ev of ["pointerdown", "keydown", "touchstart"]) addEventListener(ev, () => audio.init(), { passive: true });
document.addEventListener("click", (e) => { if (e.target.closest?.("button, .app")) audio.sfx("click"); }, true);

let lastHelp = "";
function help() {
  let t = ebuild ? `Clic gauche = poser (Maj + clic : plusieurs) · ${keyName(KB.rot)} : tourner · ou bouton ✕ Annuler` : pbuild ? (pbuild.kind === "road" ? "Route d'accès : clic = poser un point · Entrée : terminer · boutons Terminer / Annuler" : `Tracé de piste : clic = poser un point (du haut vers le bas) · Entrée : terminer · boutons Terminer / Annuler`) : build ? `Construction : clic pour poser la station · bouton ✕ pour annuler${build.len ? " · " + build.len + " m" : ""}` : mode === "fps"
    ? (ride ? "À bord : souris pour regarder · C : vue aérienne" : consoleOpen ? "Pupitre ouvert : clique sur les boutons · E ou clic sur la scène : fermer" : document.pointerLockElement ? "ZQSD : marcher · Maj : courir · K : skis · E : pupitre · B : embarquer · C : vue aérienne · M : carte · , : tablette" : "Clique sur la scène pour reprendre le contrôle · C : vue aérienne")
    : "ZQSD : déplacer la caméra · Espace / X : monter / descendre · Maj : accélérer · Clic gauche : tourner · Molette : zoom · C : vue à pied · M : carte · , : tablette";
  if (TOUCH && !(ebuild || pbuild || build)) t = "";
  { const bb = !!(ebuild || build) && !TOUCH; $("bbar").classList.toggle("hidden", !bb); $("bb-r").classList.toggle("hidden", !ebuild); }
  if (t !== lastHelp) { $("help").textContent = t; lastHelp = t; }
  $("help").classList.toggle("hidden", !t);
}

/* ---------- Boucle ---------- */
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
lifthooks.eye = camera.position;                                                                 // mécanismes des gares affichés seulement de près
/* ---------- App Montagne ---------- */
function freeAmount(x, z) {                               // 0 sous les constructions, 1 en pleine montagne
  let d = road.near(x, z).d - 20;
  for (const p of pads) {
    if (d <= 0) return 0;
    if ((x - p.x) ** 2 + (z - p.z) ** 2 > (Math.sqrt(p.R2) + 30) ** 2) continue;
    if (p.pts) { for (let i = 0; i < p.pts.length - 1; i++) d = Math.min(d, segDist(x, z, p.pts[i], p.pts[i + 1]) - p.hw - p.blend); }
    else { const dx = x - p.x, dz = z - p.z, lx = Math.abs(dx * p.c - dz * p.s) - p.hw, lz = Math.abs(dx * p.s + dz * p.c) - p.hd; d = Math.min(d, Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) - p.blend); }
  }
  for (const l of lifts) d = Math.min(d, segDist(x, z, l.A, l.B) - 16);
  for (const e of eqs) { if (e.path) { for (let i = 0; i < e.path.length - 1; i++) d = Math.min(d, segDist(x, z, e.path[i], e.path[i + 1]) - 10); } else if (e.x !== undefined) d = Math.min(d, Math.hypot(x - e.x, z - e.z) - 16); }
  return smooth(0, 18, d);
}
function rayGround(ev) {                                  // point du sol visé (plus rapide qu'un test sur tous les triangles)
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1); rc.setFromCamera(ndc, camera);
  const o = rc.ray.origin, v = rc.ray.direction; let a = 0;
  for (let t = 4; t < 2200; t += 6) {
    if (o.y + v.y * t <= height(o.x + v.x * t, o.z + v.z * t)) {
      let lo = a, hi = t; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (o.y + v.y * m <= height(o.x + v.x * m, o.z + v.z * m)) hi = m; else lo = m; }
      const x = o.x + v.x * hi, z = o.z + v.z * hi; return Math.abs(x) < SIZE / 2 && Math.abs(z) < SIZE / 2 ? { x, z } : null;
    }
    a = t;
  }
  return null;
}
function reliefRefresh(b) {                               // b = zone modifiée (rapide) ; null = fin du geste (sapins, limites)
  const g = terrain.geometry;
  if (!b) { clearTrees(); g.computeBoundingSphere(); return; }
  const pos = g.attributes.position, nrm = g.attributes.normal, col = g.attributes.color, W = SEG + 1, c = SIZE / SEG;
  const cl = (v) => Math.max(0, Math.min(SEG, v)), i0 = cl(Math.floor((b.x0 + SIZE / 2) / c)), i1 = cl(Math.ceil((b.x1 + SIZE / 2) / c)), j0 = cl(Math.floor((b.z0 + SIZE / 2) / c)), j1 = cl(Math.ceil((b.z1 + SIZE / 2) / c));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * W + i; pos.setY(k, height(pos.getX(k), pos.getZ(k))); }
  const n = new THREE.Vector3(), { w, s } = terrainCols;
  for (let j = cl(j0 - 1); j <= cl(j1 + 1); j++) for (let i = cl(i0 - 1); i <= cl(i1 + 1); i++) {
    const k = j * W + i;
    n.set((pos.getY(j * W + cl(i - 1)) - pos.getY(j * W + cl(i + 1))) / (2 * c), 1, (pos.getY(cl(j - 1) * W + i) - pos.getY(cl(j + 1) * W + i)) / (2 * c)).normalize();
    nrm.setXYZ(k, n.x, n.y, n.z); paint(k, pos, nrm, w, s);
    for (let q = k * 3; q < k * 3 + 3; q++) col.array[q] = w[q] + (s[q] - w[q]) * seasonT;
  }
  pos.needsUpdate = nrm.needsUpdate = col.needsUpdate = true;
  const arr = trees.instanceMatrix.array;
  treePts.forEach(([x, z], i) => { if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && arr[i * 16]) arr[i * 16 + 13] = height(x, z); });
  trees.instanceMatrix.needsUpdate = true;
}
mont = new Montagne({
  SIZE, canvas, height, pick: rayGround, blocked: freeAmount, refresh: reliefRefresh, toast: (m) => toast(m),
  trees: editTrees, treeState, setTreeState,
  start: () => { closeAll(); if (mode === "fps") exitFps(); setBull(false); endBuild(); endPbuild(); endEbuild(); select(null); },
  done: () => { buildMap(); markPlan(); },
});
buildWorld(newSeed());

skiers = new Skiers(scene, height, () => lifts.filter((l) => !l.building), () => pistes);
skiers.eye = camera.position;
skiers.neige = (neige ||= new Neige(scene, height));
aval = new Avalanche(scene, height, { pistes: () => pistes, eqs: () => eqs, skiers: () => skiers, toast: (m) => toast(m), refresh: () => refreshPistes() });
skiers.sched = sched;
skiers.road = road; skiers.onTicket = (v) => earn("Forfaits", v * CROWD); skiers.exitFor = (s) => traffic.exitPoint(s); skiers.onExit = (st, s) => traffic.board(st, s);
traffic = new Traffic(scene, height, road, skiers, (x, z, yaw, hw, hd) => height.level(x, z, yaw, hw, hd)); traffic.onIncome = (c, v) => earn(c, v * 4); traffic.onArrive = (x, z) => audio.sfx("horn", Math.exp(-Math.hypot(camera.position.x - x, camera.position.z - z) / 90));
fx = new Effects(scene, height, TOUCH ? 2 : 3);
fleet = new Fleet(scene, height, () => pistes, () => skiers);
fleet.hasSnow = (p) => !!p.sd && neige.info(p).cm > 2;
fleet.level = (x, z, yaw, hw, hd) => height.level(x, z, yaw, hw, hd); fleet.unlevel = (p) => height.unlevel(p);
let lastAlert = 0;
fleet.onHeli = () => { earn("Hélicoptère", -1200); toast("🚁 Évacuation par hélicoptère (−1 200 €)."); };
skiers.onAccident = (s, p) => { fleet.alert(s, p); audio.sfx("alarm", 0.7); if (performance.now() - lastAlert > 15000) { lastAlert = performance.now(); toast(fleet.buildings.some((b) => b.type === "poste") ? "🚑 Accident sur " + p.name + " : les secouristes interviennent." : "⚠ Accident sur " + p.name + " ! Construis un poste de secours."); } };
skiers.onUnattended = () => { earn("Amendes", -1500); toast("⚠ Un blessé est parti sans secours : −1 500 €"); };
let uiT = 0, simT = 0;
const clock = new THREE.Clock();
function frame(dt) {
  if (intro) introStep(dt);
  if (mode === "fps") { if (ride) rideStep(dt); else if (!overlayOpen()) walk(dt); updateSkis(); }
  else {
    if (playing && !overlayOpen()) {
      const f = Math.max(-1, Math.min(1, axF() + joy.y));
      const r = Math.max(-1, Math.min(1, axR() + joy.x));
      const u = (kd("up") ? 1 : 0) - (kd("down") ? 1 : 0) + hold.up - hold.dn;
      if (f || r || u) {
        camera.getWorldDirection(dirV); dirV.y = 0; dirV.normalize();
        const sp = Math.max(30, camera.position.distanceTo(controls.target) * 0.7) * (kd("run") ? 3 : 1) * dt;
        const mx = (dirV.x * f - dirV.z * r) * sp, my = u * sp, mz = (dirV.z * f + dirV.x * r) * sp;
        const t = controls.target;
        const cx = Math.max(-LIM, Math.min(LIM, t.x + mx)) - t.x, cz = Math.max(-LIM, Math.min(LIM, t.z + mz)) - t.z;
        camera.position.add({ x: cx, y: my, z: cz }); t.add({ x: cx, y: my, z: cz });
      }
    }
    if (!intro) controls.update();
    const g = height(camera.position.x, camera.position.z) + 6;
    if (camera.position.y < g) camera.position.y = g;
  }
  const c0 = mode === "fps" ? camera.position : controls.target;
  sun.target.position.set(c0.x, c0.y, c0.z); gfx.sunOffset(gameMin, season === "ete", sunOff); sun.position.set(c0.x + sunOff.x, c0.y + sunOff.y, c0.z + sunOff.z);
  { const n = nightAmt(gameMin); if (Math.abs(n - nightT) > 0.002) { nightT = n; applyLight(); fx?.setNight(n); fleet?.setNight(n); if (skiers) skiers.dark = n > 0.5; } }
  if (playing) {
    wx.update(dt, camera.position, nowMin(), seasonT > 0.5);      // la neige entoure la caméra, pas le point visé if (wx.changed) { wx.changed = false; weatherUI(); }
    if (Math.abs(wx.dark - wxApplied) > 0.01) { wxApplied = wx.dark; applyLight(); }
    fleet.windy = wx.windLevel >= 3; for (const l of lifts) l.wind = wx.windK; skiers.wmul = wx.crowd * (sandbox ? sbo.crowd : 1); skiers.storm = wx.storm; if (wx.windLevel !== windLast) windUI(); windRisk(dt * (timeScale || 1)); faultTick(dt * (timeScale || 1));
  }
  if (seasonT !== seasonGoal) { const d = seasonGoal - seasonT; blendSeason(Math.abs(d) < 0.002 ? seasonGoal : seasonT + Math.sign(d) * Math.min(Math.abs(d), dt * 0.45)); }
  {                                                    // la vitesse du temps accélère tout : remontées, hangars, skieurs, véhicules
    const ts = playing ? timeScale : 1, sub = Math.min(Math.ceil(ts), 10), sdt = (dt * ts) / sub;
    if (playing) { fleet.now = nowMin(); workTick(); }
    for (let i = 0; i < sub; i++) {
      simT += sdt; lifts.forEach((l) => { if (l.building) l.running = false; l.update(sdt, simT); });
      if (playing || bg) { fleet.update(sdt); skiers.stopMode = traffic.stops.length > 0; skiers.stopCap = traffic.capacity; traffic.update(sdt, gameMin); skiers.update(sdt, gameMin); aval?.update(sdt, nowMin(), { winter: season !== "ete", snowing: /neig|blizzard|temp/i.test(wx.label(false) || ""), storm: !!wx.storm }); if (playing || bg) race?.update(sdt); }
    }
  }
  if (playing) {
    fx.update(dt, mode === "fps" ? camera.position : controls.target);
    neige.update(dt, { now: nowMin(), minute: gameMin, snowing: /neige/i.test(wx.label(false)), guns: eqs.filter((e) => e.type === "canon_a_neige") });
    { const veh = [];
      for (const b of fleet.buildings) for (const v of b.veh) veh.push({ x: v.x, z: v.z, v: v.v || 0, active: v.state !== "park", rev: v.state === "rev", siren: v.kind === "mobile" && ["out", "mount", "go", "treat", "load", "board", "back"].includes(v.state) });
      for (const v of traffic.veh) veh.push({ x: v.m.position.x, z: v.m.position.z, v: v.v || 0, active: true, rev: false, siren: false });
      const pm = Math.hypot(player.x - lastP.x, player.z - lastP.z) / Math.max(dt, 1e-3); lastP.x = player.x; lastP.z = player.z;
      audio.update(dt, { playing, cam: camera.position, mode, hub: { x: 0, z: 20 }, skiers: skiers.count, night: nightT > 0.5, summer: season === "ete", storm: wx.windK,  lifts: lifts.filter((l) => !l.building).map((l) => ({ x: (l.A.x + l.B.x) / 2, z: (l.A.z + l.B.z) / 2, running: l.running && !l.emergency, speed: l.speedPct / 100 * (l.T.speed || 2) })), veh, moving: pm > 0.8, skiing: mode === "fps" && skis && Math.hypot(vel.x, vel.z) > 1.5, speed: Math.hypot(vel.x, vel.z), cannons: eqs.filter((e) => e.type === "canon_a_neige" && e.on && season !== "ete") }); }
    if (planDirty && (planT += dt) > 1.5) { planT = 0; updatePlan(); }
    if ((uiT += dt) > 0.5) {
      finUI();
      uiT = 0; const bl = skiers.byLevel(), noun = season === "ete" ? "Vététistes" : "Skieurs";
      $("st-ski").textContent = skiers.count; $("st-rev").textContent = skiers.revenue + " €";
      $("st-skisub").textContent = skiers.count ? `${noun} : ${bl.map((n, i) => n + " " + LEVELS[i].name.slice(0, 3) + ".").join(" · ")}` : noun + " sur le domaine";
      if (!$("tablet").classList.contains("hidden")) { pistePulse(); flotteUI(); }
    }
  }
  if (!$("map").classList.contains("hidden")) drawMap();
  help(); updatePrompt(); if (mont.active && (mode === "fps" || build || pbuild || ebuild)) mont.stop(); mont.tick(dt);
  gfx.update(dt, { skyColor: sky, sunColor: sun.color, night: nightT, storm: wx.dark, summer: seasonT > 0.5, focus: c0, dist: mode === "fps" ? 70 : camera.position.distanceTo(controls.target) });
  renderer.render(scene, camera);
}
/* Une erreur dans le jeu ne doit plus figer l'image : on dessine quand même et on affiche le message. */
let errBox = null;
function gameAlert(text, reload) {
  if (!errBox) {
    errBox = document.createElement("div");
    errBox.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:400;background:#7a1220;color:#fff;border-radius:10px;padding:10px 12px;font:12px system-ui,sans-serif;word-break:break-word";
    document.body.append(errBox);
  }
  errBox.textContent = text; errBox.onclick = reload ? () => location.reload() : () => { errBox.remove(); errBox = null; };
}
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  try { frame(dt); } catch (e) {
    console.error(e);
    gameAlert("Erreur du jeu (fais une capture) : " + e.message + " | " + String(e.stack || "").split("\n").slice(0, 3).join(" ").replace(/https?:\/\/[^/]+\//g, ""));
    renderer.render(scene, camera);
  }
});
renderer.domElement.addEventListener("webglcontextlost", (e) => {
  e.preventDefault(); try { localStorage.setItem("sf_gfx_low", "1"); } catch {}
  gameAlert("La carte graphique du téléphone a lâché. Touche ici pour recharger : les graphismes seront allégés.", true);
});


/* ---------- Tutoriel guidé : arrêt de bus → remontée → piste → démarrage ---------- */
const tabletOpen = () => !$("tablet").classList.contains("hidden"), curView = () => document.querySelector(".t-view:not(.hidden)")?.dataset.view;
const _tv = new THREE.Vector3();
const scr = (p) => { _tv.set(p.x, height(p.x, p.z), p.z).project(camera); return { x: ((_tv.x + 1) / 2) * innerWidth, y: ((1 - _tv.y) / 2) * innerHeight }; };
const holeAt = (p, s = 200) => { const q = scr(p); return { x: q.x - s / 2, y: q.y - s / 2, w: s, h: s }; };
let tp = null;
function tutoPts() {
  if (tp) return tp;
  const c = controls.target, r = road.near(c.x, c.z), R = { x: r.px, z: r.pz }, A = { x: R.x + 10, z: R.z + 75 }, B = { x: A.x + 95, z: A.z + 190 };
  return (tp = { R, A, B, M: { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2 } });
}
function tutoCam() { const { R, B } = tutoPts(), mx = (R.x + B.x) / 2, mz = (R.z + B.z) / 2, y = height(mx, mz); controls.target.set(mx, y, mz); camera.position.set(mx - 110, y + 250, mz - 200); controls.update(); }
const appGet = (app, text, final) => {                     // chemin guidé : tablette → accueil → app → bouton voulu
  if (!tabletOpen()) return { el: $("btn-tab"), text: "Ouvre la tablette de gestion." };
  const v = curView();
  if (v === app) return final ? final() : null;
  if (v !== "home") return { el: document.querySelector(".t-view:not(.hidden) .t-back"), text: "Retourne à l'accueil de la tablette." };
  return { el: document.querySelector(`.app[data-app="${app}"]`), text };
};
const scrolled = new WeakSet(), btn = (el, text) => { if (el && !scrolled.has(el)) { scrolled.add(el); el.scrollIntoView?.({ block: "center" }); } return { el, text }; };
const canvasHole = (pt, text) => () => (tabletOpen() ? { el: document.querySelector("#tablet [data-close]"), text: "Ferme la tablette pour poser ça sur la montagne." } : { rect: holeAt(pt()), text });
const eqBtn = (e) => { const k = Object.keys(EQ).find((q) => EQ[q].label.startsWith(e)); return k ? cons.cardFor(k) : null; };
let tutoGift = false, tutoGroom = false;
const speedEl = () => { const b = $("btn-speed"); return b && b.getBoundingClientRect().width > 0 ? b : document.querySelector("[data-ts]") || b; };   // bouton de vitesse du temps (haut gauche)
const has = (t) => !!fleet?.buildings.some((q) => q.type === t);
function eqTuto(type, emoji, label, ptFn, pick) {
  const ok = () => has(type);
  return [
    { ok: () => ok() || (tabletOpen() && curView() === "eq") || ebuild?.type === type, get: () => appGet("eq", "Ouvre l'app Construire.") },
    { ok: () => ok() || ebuild?.type === type, get: () => appGet("eq", "Ouvre l'app Construire.", () => btn(eqBtn(emoji), pick)) },
    { enter: tutoCam, requires: () => ok() || ebuild?.type === type, ok, get: canvasHole(() => ptFn(tutoPts().M), `Clique ici pour poser : ${label}.`) },
  ];
}
const tutoSteps = [
  { info: "C'est parti", get: () => ({ text: "Bienvenue à SkiingFrench ! Je te guide pour ouvrir ta station : un arrêt de bus, un entrepôt à camions, une remontée, une piste, puis on démarre. Tout sera assombri sauf l'endroit où cliquer." }) },
  { ok: () => tabletOpen() || ebuild || build || pbuild || traffic.stops.length, get: () => ({ el: $("btn-tab"), text: "Ouvre la tablette de gestion (bouton « Tablette » ou touche , )." }) },
  { ok: () => (tabletOpen() && curView() === "eq") || ebuild || traffic.stops.length, get: () => appGet("eq", "Ouvre l'app Construire.") },
  { ok: () => ebuild?.type === "arret_bus" || traffic.stops.length, get: () => appGet("eq", "Ouvre l'app Construire.", () => btn(eqBtn("🚏"), "Choisis « Arrêt de bus ». Les skieurs arrivent par la route.")) },
  { enter: () => { tp = null; tutoPts(); tutoCam(); }, requires: () => ebuild?.type === "arret_bus" || traffic.stops.length, ok: () => traffic.stops.length > 0,
    get: canvasHole(() => tutoPts().R, "Clique sur la route : l'arrêt se colle au bord, face à la route.") },
  { info: "Compris", get: () => ({ text: "Avant toute remontée, il faut un entrepôt : ses camions vont sur chaque chantier et construisent la remontée. Sans entrepôt, pas de remontée ! On le pose d'abord." }) },
  ...eqTuto("entrepot", "🚚", "Entrepôt à camions", (M) => ({ x: M.x - 95, z: M.z + 20 }), "Choisis « Entrepôt à camions »."),
  { ok: () => (tabletOpen() && curView() === "lifts") || build || lifts.length, get: () => appGet("lifts", "Ouvre l'app Remontées.") },
  { ok: () => build?.key === "ts4" || lifts.length, get: () => appGet("lifts", "Ouvre l'app Remontées.", () => btn($("build-types").children[Object.keys(TYPES).indexOf("ts4")], "Choisis « Télésiège fixe 4 places ».")) },
  { enter: tutoCam, requires: () => build?.key === "ts4" || lifts.length, ok: () => build?.a || lifts.length, get: canvasHole(() => tutoPts().A, "Clique ici : ce sera la gare du bas.") },
  { enter: tutoCam, requires: () => build?.a || lifts.length, ok: () => lifts.length > 0, get: canvasHole(() => tutoPts().B, "Clique ici : la gare du haut (la remontée doit faire 150 à 1000 m).") },
  { info: "Compris", requires: () => lifts.length, get: () => ({ text: "Les camions de l'entrepôt construisent ta remontée : c'est un chantier qui prend du temps. Tu peux faire passer le temps plus vite avec le bouton de vitesse, en haut à gauche : ×1, ×2, ×3 puis ×10." }) },
  { requires: () => lifts.length, ok: () => timeScale >= 2 || lifts.every((l) => !l.building), get: () => ({ el: speedEl(), text: "Clique sur le bouton de vitesse (en haut à gauche) pour passer en ×2. Clique encore pour aller jusqu'à ×10." }) },
  { ok: () => (tabletOpen() && curView() === "pistes") || pbuild || pistes.length, get: () => appGet("pistes", "Ouvre l'app Pistes.") },
  { ok: () => pbuild || pistes.length, get: () => appGet("pistes", "Ouvre l'app Pistes.", () => btn($("piste-build").children[0], "Choisis « Piste verte » (facile).")) },
  { enter: tutoCam, requires: () => pbuild || pistes.length, ok: () => (pbuild?.pts.length || 0) >= 1 || pistes.length, get: canvasHole(() => ({ x: tutoPts().B.x - 22, z: tutoPts().B.z - 10 }), "Pose le 1er point de la piste, en haut (à côté de la remontée).") },
  { enter: tutoCam, requires: () => pbuild || pistes.length, ok: () => (pbuild?.pts.length || 0) >= 2 || pistes.length, get: canvasHole(() => ({ x: tutoPts().M.x - 22, z: tutoPts().M.z }), "2e point, au milieu.") },
  { enter: tutoCam, requires: () => pbuild || pistes.length, ok: () => (pbuild?.pts.length || 0) >= 3 || pistes.length, get: canvasHole(() => ({ x: tutoPts().A.x - 22, z: tutoPts().A.z + 6 }), "3e point, en bas.") },
  { requires: () => pbuild || pistes.length, ok: () => pistes.length > 0, get: () => ({ el: $("pbar-ok"), text: "Clique sur « Terminer » pour créer la piste." }) },
  { requires: () => lifts.length, ok: () => lifts.every((l) => !l.building), get: () => ({ el: speedEl(), text: "Le chantier n'est pas fini : mets le temps en ×10 avec ce bouton (en haut à gauche) et attends que les camions terminent." }) },
  { enter: () => { tutoCam(); if (timeScale > 1) { setTimeScale(1); toast("Temps remis à ×1."); } }, requires: () => lifts.length, ok: () => selected || lifts.some((l) => l.running), get: canvasHole(() => tutoPts().A, "Clique sur la gare du bas de ta remontée : son pupitre s'ouvre.") },
  { requires: () => lifts.length, ok: () => lifts.some((l) => l.running),
    get: () => { const b = $("lp-start"); return b.getBoundingClientRect().width > 0 && !tabletOpen() ? { el: b, text: "Appuie sur « Démarrer » : la remontée tourne et les skieurs arrivent en bus." } : canvasHole(() => tutoPts().A, "Reclique sur la gare du bas pour rouvrir le pupitre.")(); } },
  /* — suite : dameuses, secouristes, camions — */
  { info: "Compris", enter: () => { if (!tutoGift) { tutoGift = true; earn("Cadeau du tuto", 100000); floatMoney("+" + fmt(100000), "pos"); audio.sfx("cash"); } },
    get: () => ({ text: "Un skieur râle : « Cette piste n'est pas damée, personne n'y va ! » Il te faut un garage avec des dameuses. Je t'offre 100 000 € pour équiper ta station." }) },
  ...eqTuto("garage", "🚜", "Garage de dameuses", (M) => ({ x: M.x + 80, z: M.z - 30 }), "Choisis « Garage de dameuses » : les dameuses y sont rangées."),
  { requires: () => has("garage"), ok: () => tutoGroom, get: () => appGet("flotte", "Ouvre l'app Flotte et secours.", () => btn($("fl-groom"), "Clique « Damer toutes les pistes » : les dameuses sortent et damment.")) },
  { info: "Compris", get: () => ({ text: "Oups, un skieur vient de tomber : il est blessé ! Sans secours, il reste couché et tu paies une amende. Il te faut un poste de secours : une motoneige et 2 secouristes." }) },
  ...eqTuto("poste", "🚑", "Poste de secours", (M) => ({ x: M.x + 80, z: M.z + 50 }), "Choisis « Poste de secours »."),
  { info: "Terminer", get: () => ({ text: "Bravo, ta station ouvre ! Tablette → Objectifs te donne la suite (restaurant, pistes de nuit…), avec des récompenses. Surveille aussi le vent : en vigilance orange ou rouge, arrête les remontées." }) },
];
const tuto = new Tuto(tutoSteps, (skipped) => { settings.tutoDone = true; saveSettings(); if (!skipped) { toast("🎓 Tutoriel terminé !"); audio.sfx("cash"); } });
$("btn-tuto").onclick = () => { if (!playing) return; closeAll(); endBuild(); endPbuild(); endEbuild(); select(null); tp = null; tutoGift = tutoGroom = false; tuto.start(); };

/* ---------- Bac à sable : app de la tablette ---------- */
function sandboxUI() {
  wx.free = sandbox;
  $("app-bac").classList.toggle("hidden", !sandbox); $("t-sand").classList.toggle("hidden", !sandbox);
  $("bo-free").checked = sbo.free; $("bo-nocost").checked = sbo.nocost; $("bo-safe").checked = sbo.safe; $("bo-hold").checked = sbo.hold;
  document.querySelectorAll("#bo-crowd [data-bk]").forEach((b) => b.classList.toggle("on", +b.dataset.bk === sbo.crowd));
}
const BIG = 1e7;
document.querySelectorAll("[data-bm]").forEach((b) => (b.onclick = () => { if (!sandbox) return; const v = +b.dataset.bm; if (v < 0) { bank.money = 0; toast("Solde remis à 0."); } else { earn("Bac à sable", v); floatMoney("+" + fmt(v), "pos"); audio.sfx("cash"); } finUI(true); }));
$("bo-free").onchange = (e) => (sbo.free = e.target.checked);
$("bo-nocost").onchange = (e) => (sbo.nocost = e.target.checked);
$("bo-safe").onchange = (e) => (sbo.safe = e.target.checked);
document.querySelectorAll("#bo-wx [data-w]").forEach((b) => (b.onclick = () => { if (!sandbox) return; wx.set(b.dataset.w, nowMin() + (sbo.hold ? BIG : 240)); weatherUI(); toast("Météo : " + KINDS[b.dataset.w].label.toLowerCase()); }));
$("bo-hold").onchange = (e) => { sbo.hold = e.target.checked; wx.until = sbo.hold ? nowMin() + BIG : nowMin() + 120; };
$("bo-season").onclick = () => { if (!sandbox) return; setSeason(season === "ete" ? "hiver" : "ete"); toast(season === "ete" ? "Passage à l'été." : "Passage à l'hiver."); };
document.querySelectorAll("[data-bc]").forEach((b) => (b.onclick = () => { if (!sandbox || !playing) return; const n = +b.dataset.bc; if (traffic.stops.length) { skiers.addExtra(n); toast(`+${n} clients en route.`); } else { skiers.force(n); toast(`+${n} clients arrivés au village.`); } }));
$("bo-empty").onclick = () => { skiers.clear(); toast("Domaine vidé."); };
document.querySelectorAll("#bo-crowd [data-bk]").forEach((b) => (b.onclick = () => { sbo.crowd = +b.dataset.bk; sandboxUI(); toast("Affluence ×" + sbo.crowd); }));
$("bo-hour").onclick = () => { advance(60); toast("+1 heure : " + hhmm(gameMin)); };
$("bo-day").onclick = () => { advance(1440 - gameMin + 8 * 60); toast(`Jour suivant : ${hhmm(gameMin)}.`); };
$("bo-start").onclick = () => toast(lifts.length ? `${startAll()} remontée(s) démarrée(s).` : "Aucune remontée construite.");
$("bo-stop").onclick = () => { stopAll(); toast("Toutes les remontées sont à l'arrêt."); };
$("bo-fix").onclick = () => { for (const l of lifts) { l.fault = null; l.emergency = false; l.wear = 0; l.windBroke = false; l.repairing = false; l.fixBreak?.(); } refreshUI(); toast("Toutes les remontées sont réparées."); };

/* ---------- Intro cinématique : survol de la station au lancement ---------- */
function startDemo() {
  bg = true; gameDay = 0; gameMin = 10 * 60 + 30; season = "hiver"; seasonGoal = seasonT = 0; setSeason("hiver", true);
  race?.reset(); (courses || []).slice().forEach((c) => removeCourse(c, false)); clearLifts(); clearPistes(); clearEq(); skiers.clear();
  const r = road.near(0, 20), R = { x: r.px, z: r.pz }, A = { x: R.x + 10, z: R.z + 75 }, B = { x: A.x + 95, z: A.z + 190 }, M = { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2 };
  const sn = snapEq("arret_bus", R.x, R.z); addEq("arret_bus", sn.x, sn.z, sn.yaw ?? 0, true);
  addPiste(0, [{ x: B.x - 22, z: B.z - 10 }, { x: M.x - 22, z: M.z }, { x: A.x - 22, z: A.z + 6 }]);
  addPiste(1, [{ x: B.x + 24, z: B.z - 8 }, { x: M.x + 30, z: M.z }, { x: A.x + 26, z: A.z + 8 }]);
  addLift("ts4", A, B, true, 100); refreshPistes?.();
  skiers.force(70);
  const C = { x: A.x - 175, z: A.z + 5 }, bp = [0, 1, 2, 3, 4, 5].map((k) => { const a = (k / 6) * Math.PI * 2, rr = k % 2 ? 60 : 78; return { x: C.x + Math.cos(a) * rr * 1.1, z: C.z + Math.sin(a) * rr * 0.8 }; });
  addCourse(planTrack(bp, true), bp, true, 3, 0);
  demoPts = { A, B, C };
}
let demoPts = null;
const introEl = $("intro"), introCap = $("intro-cap");
const INTRO_T = 40, INTRO_CAPS = [[0.8, 5.5, "SkiingFrench", "Resort Management"], [6.5, 11.5, "Construis tes remontées", "télésièges, télécabines, funiculaires…"], [12.5, 17.5, "Gère tes pistes et tes skieurs", "damage, secours, restaurants, économie"], [18.5, 23, "Affronte la météo", "neige, brouillard, vent… la montagne décide"], [27.5, 34, "Organise des courses", "biathlon, gradins, stands de tir… et participe toi-même !"], [35, 39, "À toi de jouer !", "construis la station de tes rêves"]];
function startIntro() {
  if (!demoPts || intro) return;
  const { A, B, C } = demoPts, L = Math.hypot(B.x - A.x, B.z - A.z), d = { x: (B.x - A.x) / L, z: (B.z - A.z) / L }, n = { x: -d.z, z: d.x };
  const P = (s, q, y) => new THREE.Vector3(A.x + d.x * s + n.x * q, height(A.x + d.x * s + n.x * q, A.z + d.z * s + n.z * q) + y, A.z + d.z * s + n.z * q);
  const cam = [P(-190, -190, 100), P(-50, -80, 50), P(15, -16, 14), P(110, -12, 15), P(L - 25, -22, 28), P(L + 70, -120, 95), P(L * 0.5, -240, 150), new THREE.Vector3(C.x + 200, height(C.x, C.z) + 90, C.z - 150), new THREE.Vector3(C.x + 118, height(C.x, C.z) + 26, C.z + 105), new THREE.Vector3(C.x - 10, height(C.x, C.z) + 40, C.z + 150)];
  const look = [P(60, 0, 0), P(40, 0, 10), P(90, 0, 12), P(175, 0, 14), P(L, 0, 8), P(L * 0.5, -20, 0), P(L * 0.5, 0, 0), new THREE.Vector3(C.x, height(C.x, C.z), C.z), new THREE.Vector3(C.x + 70, height(C.x, C.z) + 3, C.z - 5), new THREE.Vector3(C.x + 20, height(C.x, C.z) + 3, C.z - 20)];
  intro = { t: 0, cp: new THREE.CatmullRomCurve3(cam, false, "centripetal"), lp: new THREE.CatmullRomCurve3(look, false, "centripetal"), cap: -1 };
  intro.sound = false; const ready = audio.ctx && audio.ctx.state === "running" && audio.on;
  if (ready) { audio.introMusic(0, INTRO_T); intro.sound = true; } else if (!audio.on) intro.sound = true;
  introEl.querySelector("em").textContent = intro.sound ? "Clique ou appuie sur une touche pour passer" : "🔊 Clique pour activer le son";
  menu.classList.add("hidden"); introEl.classList.remove("hidden"); introEl.classList.add("on"); controls.enabled = false; controls.autoRotate = false;
}
function introStep(dt) {
  intro.t += dt; const u = Math.min(1, intro.t / INTRO_T), e = u * u * (3 - 2 * u) * 0.35 + u * 0.65;   // départ et arrivée doux
  camera.position.copy(intro.cp.getPoint(e)); controls.target.copy(intro.lp.getPoint(e));
  camera.position.y = Math.max(camera.position.y, height(camera.position.x, camera.position.z) + 5);
  camera.lookAt(controls.target);
  const ci = INTRO_CAPS.findIndex(([a, b]) => intro.t >= a && intro.t < b);
  if (ci !== intro.cap) { intro.cap = ci; introCap.classList.remove("show"); if (ci >= 0) { setTimeout(() => { if (intro?.cap === ci) { introCap.innerHTML = `<b>${INTRO_CAPS[ci][2]}</b><span>${INTRO_CAPS[ci][3]}</span>`; introCap.classList.add("show"); } }, 350); } }
  introEl.style.setProperty("--fade", intro.t > INTRO_T - 1.2 ? String((intro.t - (INTRO_T - 1.2)) / 1.2) : intro.t < 0.8 ? String(1 - intro.t / 0.8) : "0");
  if (!intro.race && intro.t >= 22) { intro.race = true; race?.begin({ demo: true }); }
  if (intro.t >= INTRO_T) endIntro();
}
function endIntro(quick) {
  if (!intro) return; audio.stopIntro(); race?.reset(); intro = null; introEl.classList.remove("on"); introEl.classList.add("hidden"); introCap.classList.remove("show");
  if (!quick) { showGate(); menu.classList.remove("hidden"); controls.enabled = true; controls.autoRotate = true; controls.target.set(demoPts ? (demoPts.A.x + demoPts.B.x) / 2 : 0, 10, demoPts ? (demoPts.A.z + demoPts.B.z) / 2 : 0); camera.position.set(controls.target.x - 150, 90, controls.target.z - 200); }
}
for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => {
  if (!intro || intro.t < 0.3) return;
  if (!intro.sound) { intro.sound = true; audio.init(); audio.introMusic(intro.t, INTRO_T); introEl.querySelector("em").textContent = "Clique ou appuie sur une touche pour passer"; return; }
  endIntro();
}, true);
$("btn-intro").onclick = () => { startDemo(); startIntro(); };

/* ---------- Routes d'accès construites par le joueur ---------- */
const plenOf = (pts) => pts.reduce((s, q, i) => s + (i ? Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0), 0);
const spurCost = (len) => Math.round((len * 18) / 10) * 10;
function startRoad() {
  closeAll(); if (mode === "fps") exitFps(); endBuild(); endPbuild(); endEbuild(); select(null);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xf2c200 }));
  line.frustumCulled = false; line.visible = false; scene.add(line);
  pbuild = { lv: 0, kind: "road", pts: [], line, cur: null };
  $("pbar").classList.remove("hidden"); pbarText();
  toast("Route d'accès : clique les points du tracé (par ex. de la route principale vers ton parking ou ton restaurant).");
}
function finishRoad() {
  const pts = pbuild.pts, len = plenOf(pts);
  if (pts.length < 2 || len < 20) { toast("Il faut au moins 2 points et une route d'au moins 20 m."); return; }
  if (!spend("Constructions", spurCost(len), "Route d'accès")) return;
  endPbuild(); const e = addSpur(pts); fleet?.job(e.x, e.z);
  toast(`🛣️ Route d'accès créée : ${Math.round(len)} m.`);
}
function addSpur(pts) {
  if (pts.length < 2) return null;
  const cur = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.z))), n = Math.max(2, Math.round(cur.getLength() / 5));
  const path = cur.getSpacedPoints(n).map((v) => ({ x: v.x, z: v.z })), len = cur.getLength();
  const pad = height.corridor(path, 4.5, 11, true);                    // aplanit le terrain sous la route (lissée en long)
  const hw = 3.6, pos = [], idx = [];
  path.forEach((q, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
    const lx = q.x - tz * hw, lz = q.z + tx * hw, rx = q.x + tz * hw, rz = q.z - tx * hw;
    pos.push(lx, height(lx, lz) + 0.1, lz, rx, height(rx, rz) + 0.1, rz); if (i) { const k = (i - 1) * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x3b4049, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); o.receiveShadow = true;
  const g = new THREE.Group(); g.add(o); scene.add(g); g.userData.geo = geo;
  const mid = path[path.length >> 1], e = { type: "route_acces", x: mid.x, z: mid.z, yaw: 0, o: g, on: true, pts: pts.map((p) => ({ x: p.x, z: p.z })), pad, len, path }; eqs.push(e);
  clearTrees(); refreshEq(); markPlan(); return e;
}


/* ---------- Bulldozer : un clic démolit ce qu'on touche (remboursé à 50 %) ---------- */
var bull = false, bullBtn = null;
function setBull(on) {
  bull = on; if (bullBtn) bullBtn.classList.toggle("on", on);
  canvas.style.cursor = on ? "crosshair" : "";
  if (on) { closeAll(); if (mode === "fps") exitFps(); endBuild(); endPbuild(); endEbuild(); select(null); toast("🚜 Bulldozer : clique sur ce que tu veux démolir (remontée, piste, bâtiment, arrêt, route d'accès…). Échap ou le bouton pour arrêter."); }
}
function dozer(ev) {
  const targets = [...eqs.map((e) => ({ k: "eq", o: e, g: e.o })), ...lifts.map((l) => ({ k: "lift", o: l, g: l.group })), ...(courses || []).filter((c) => c.built).map((c) => ({ k: "course", o: c, g: c.group })), ...pistes.map((p) => ({ k: "piste", o: p, g: p.group }))].filter((t) => t.g);
  const hits = pick(ev, targets.map((t) => t.g));
  for (const h of hits) {
    let n = h.object, t = null; while (n && !(t = targets.find((x) => x.g === n))) n = n.parent;
    if (!t) continue;
    if (t.k === "eq") { const e = t.o; refund(e.type === "route_acces" ? spurCost(e.len) : EQ[e.type].cost, EQ[e.type].label); removeEq(e); toast("🚜 " + EQ[e.type].label + " démoli."); }
    else if (t.k === "course") { const c = t.o; removeCourse(c, true); toast("🚜 Biathlon démoli (piste conservée)."); }
    else if (t.k === "lift") { const l = t.o; refund(liftCost(l.key, l.L), l.name); if (selected === l) select(null); removeLift(l); refreshUI(); toast("🚜 " + l.name + " démolie."); }
    else { const p = t.o; refund(pisteCost(p.lv, p.len), p.name); removePiste(p); refreshPistes(); toast("🚜 " + p.name + " démolie."); }
    return;
  }
  toast("Rien à démolir ici.");
}
(() => {
  const dm = $("dock-map"); if (!dm || !dm.parentElement) return;
  bullBtn = dm.cloneNode(true); bullBtn.id = "dock-bull"; bullBtn.title = "Bulldozer";
  const leaves = [...bullBtn.querySelectorAll("*")].filter((x) => !x.children.length);
  if (leaves.length >= 2) { leaves[0].textContent = "🚜"; leaves[leaves.length - 1].textContent = "Bulldozer"; } else bullBtn.textContent = "🚜 Bulldozer";
  bullBtn.onclick = () => setBull(!bull); dm.parentElement.append(bullBtn);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && bull) setBull(false); });
})();

/* ---------- App « Ouverture » : ouvrir / fermer les pistes ---------- */
var ouvBox = null;
function refreshOuv() {
  if (!ouvBox) return; ouvBox.replaceChildren();
  const top = document.createElement("div"); top.className = "prow";
  for (const [txt, v] of [["✅ Tout ouvrir", false], ["⛔ Tout fermer", true]]) { const b = document.createElement("button"); b.className = "btn"; b.textContent = txt; b.onclick = () => { pistes.forEach((p) => (p.closed = v)); updateEquip(); }; top.append(b); }
  ouvBox.append(top);
  if (!pistes.length) { const p = document.createElement("p"); p.className = "empty"; p.textContent = "Aucune piste tracée."; ouvBox.append(p); return; }
  for (const p of pistes) {
    const r = document.createElement("div"); r.className = "prow";
    const n = document.createElement("span"); n.className = "pname"; n.innerHTML = `<span><i style="background:${LEVELS[p.lv].css}"></i>${p.name} · ${Math.round(p.len)} m</span><span>${p.closed ? "⛔ fermée" : "✅ ouverte"} · ${skiers ? skiers.inPiste(p) : 0} skieur(s)</span>`;
    const b = document.createElement("button"); b.className = "btn mini"; b.textContent = p.closed ? "Ouvrir" : "Fermer";
    b.onclick = () => { p.closed = !p.closed; toast(`${p.name} ${p.closed ? "fermée : plus de skieurs n'y entrent." : "ouverte."}`); updateEquip(); };
    r.append(n, b); ouvBox.append(r);
  }
}
(() => {
  const g = document.querySelector('.app[data-app="gestion"]'), gv = document.querySelector('.t-view[data-view="gestion"]'); if (!g || !gv) return;
  const a = g.cloneNode(true); a.dataset.app = "ouverture";
  const leaves = [...a.querySelectorAll("*")].filter((x) => !x.children.length);
  if (leaves.length >= 2) { leaves[0].textContent = "🚦"; leaves[leaves.length - 1].textContent = "Ouverture"; } else a.textContent = "🚦 Ouverture";
  a.onclick = () => showView("ouverture"); g.parentElement.append(a);
  const v = document.createElement("div"); v.className = gv.className; v.dataset.view = "ouverture"; v.classList.add("hidden");
  const back = gv.querySelector(".t-back")?.cloneNode(true) || Object.assign(document.createElement("button"), { className: "t-back", textContent: "‹ Accueil" });
  back.onclick = () => showView("home"); const h = document.createElement("h2"); h.textContent = "Ouverture des pistes";
  ouvBox = document.createElement("div"); v.append(back, h, ouvBox); gv.parentElement.append(v); refreshOuv();
})();

/* ---------- Courses (biathlon) : voir race.js ---------- */
var race = null;
(() => {
  race = new Race(scene, height);
  const mini = new MiniGame();
  race.onJoin = () => { race.hold = true; closeAll(); mini.play().then((res) => { race.hold = false; if (res) race.addPlayer(res); }); };
  race.getCourses = () => (courses || []).filter((c) => c.built); race.onSpend = (c, v, w) => spend(c, v, w); race.onEarn = (c, v) => earn(c, v); race.onToast = toast; race.onSfx = (n, g) => audio.sfx(n, g);
  const gv = document.querySelector('.t-view[data-view="gestion"]');
  if (gv) race.buildUI(gv, (p) => { closeAll(); if (mode === "orbit") { const q = p.path[p.path.length >> 1]; controls.target.set(q.x, q.y, q.z); camera.position.set(q.x + 90, q.y + 80, q.z + 90); } });
})();

/* ---------- Biathlon : Équipements → Courses → on trace une piste de biathlon PLATE, avec virages, stands de tir et gradins ---------- */
var courses = [], courseList = null, courseSeq = 0;
const courseCost = (len, g) => BIATHLON_COST + Math.round((len * 25) / 10) * 10 + g * GRADIN_COST;
function planTrack(pts, loop) {                              // trace lissée (virages), hauteur plate = moyenne du terrain sous le tracé
  const cur = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.z)), loop, "catmullrom", 0.5), len = cur.getLength(), n = Math.max(40, Math.round(len / 5));
  const sp = cur.getSpacedPoints(n); let s = 0, lo = 1e9, hi = -1e9; for (const v of sp) { const hh = height(v.x, v.z); s += hh; lo = Math.min(lo, hh); hi = Math.max(hi, hh); }
  const y = s / sp.length, path = sp.map((v) => ({ x: v.x, z: v.z, y })), nx = [], nz = [];
  path.forEach((q, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; nx.push(-(b.z - a.z) / l); nz.push((b.x - a.x) / l); });
  return { path, nx, nz, len, ds: len / n, y, dev: Math.max(hi - y, y - lo) };
}
function rebuildCourse(c) {
  if (c.group) { scene.remove(c.group); c.group.traverse((o) => o.geometry?.dispose()); }
  const v = buildCourseVisuals(c.piste, height, c.gradins); c.group = v.group; c.seats = v.seats; c.group.visible = c.built; scene.add(c.group);
}
function addCourse(pl, pts, loop, g, left = 0) {
  const pad = height.flatCorridor(pl.path, pl.y, 15, 14); clearTrees(); markPlan();
  const track = { id: -(++courseSeq), name: `Biathlon ${courseSeq}`, len: pl.len, ds: pl.ds, path: pl.path, nx: pl.nx, nz: pl.nz, slope: pl.path.map(() => 0), closed: false, loop, ribbon: true };
  const c = { piste: track, pts: pts.map((p) => ({ x: p.x, z: p.z })), loop, pad, gradins: g, built: left <= 0, buildEnd: nowMin() + left, group: null, seats: [] };
  rebuildCourse(c); courses.push(c); refreshCourses(); race?.refreshUI?.(); return c;
}
function removeCourse(c, refundIt) {
  if (race?.course === c) race.finishUp(true);
  scene.remove(c.group); c.group.traverse((o) => o.geometry?.dispose()); courses = courses.filter((x) => x !== c); height.unlevel(c.pad); setTimeout(clearTrees, 0); markPlan();
  if (refundIt) refund(courseCost(c.piste.len, c.gradins), c.piste.name); refreshCourses(); race?.refreshUI?.();
}
function setGradins(c, n) {
  if (n < 0 || n > MAX_GRADINS || n === c.gradins || race?.course === c) return;
  if (n > c.gradins) { if (!spend("Constructions", (n - c.gradins) * GRADIN_COST, "Gradin")) return; } else refund((c.gradins - n) * GRADIN_COST, "Gradin");
  c.gradins = n; rebuildCourse(c); refreshCourses(); race?.refreshUI?.();
}
function refreshCourses() {
  if (!courseList) return; courseList.replaceChildren();
  if (!courses.length) { const p = document.createElement("p"); p.className = "empty"; p.textContent = "Aucun biathlon. Clique « Biathlon » puis trace la piste avec des virages."; courseList.append(p); return; }
  for (const c of courses) {
    const r = document.createElement("div"); r.className = "prow"; r.style.cssText = "display:flex;gap:6px;align-items:center;margin:6px 0;flex-wrap:wrap";
    const n = document.createElement("button"); n.className = "pname"; n.innerHTML = `<span>🏁 ${c.piste.name} · ${Math.round(c.piste.len)} m</span><span>${c.built ? "prêt" : "🏗 en chantier"} · ${c.gradins} gradin(s) · ${c.gradins * 39} places</span>`;
    n.onclick = () => { closeAll(); if (mode === "orbit") { const q = c.piste.path[c.piste.path.length >> 1]; controls.target.set(q.x, q.y, q.z); camera.position.set(q.x + 90, q.y + 80, q.z + 90); } };
    const mk = (t, f) => { const b = document.createElement("button"); b.className = "btn mini"; b.textContent = t; b.onclick = f; return b; };
    r.append(n, mk("−", () => setGradins(c, c.gradins - 1)), mk("+", () => setGradins(c, c.gradins + 1)), mk("✕", () => removeCourse(c, true)));
    courseList.append(r);
  }
}
function startBiathlon() {
  if (locked(BIATHLON_LEVEL, "Biathlon")) return;
  closeAll(); if (mode === "fps") exitFps(); endBuild(); endPbuild(); endEbuild(); select(null); setBull(false);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x2f6fd0 }));
  line.frustumCulled = false; line.visible = false; scene.add(line);
  pbuild = { lv: 0, kind: "bia", pts: [], line, cur: null }; $("pbar").classList.remove("hidden"); pbarText();
  toast("🏁 Biathlon : clique les points du tracé sur un endroit assez plat. Fais des virages (3 points minimum), puis Terminer.");
}
function finishBiathlon() {
  const pts = pbuild.pts;
  if (pts.length < 3) { toast("Il faut au moins 3 points pour faire des virages."); return; }
  if (plenOf(pts) < 250) { toast("Le tracé est trop court (250 m minimum)."); return; }
  courseDialog(pts);
}
function courseDialog(pts) {
  let g = 2, loop = true, pl = planTrack(pts, loop);
  const ov = document.createElement("div"); ov.style.cssText = "position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center";
  const card = document.createElement("div"); card.style.cssText = "background:#0f1722;color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:14px;padding:18px;width:min(92vw,380px);font:14px system-ui,sans-serif";
  card.innerHTML = `<h3 style="margin:0 0 8px">🏁 Piste de biathlon</h3><p style="opacity:.75;margin:0 0 12px">Piste plate et damée avec virages, arches de départ et d'arrivée, 2 stands de tir et des gradins (39 places chacun). Les camions viennent la construire.</p>`;
  const lab = document.createElement("label"); lab.style.cssText = "display:flex;gap:8px;align-items:center;margin:6px 0"; const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = true; lab.append(cb, "Fermer le tracé en boucle");
  const rg = document.createElement("input"); rg.type = "range"; rg.min = 0; rg.max = MAX_GRADINS; rg.value = g; rg.style.width = "100%";
  const info = document.createElement("p"), sum = () => { pl = planTrack(pts, loop); info.innerHTML = `${Math.round(pl.len)} m · <b>${g} gradin(s)</b> (${g * 39} places)<br>Coût : <b>${courseCost(pl.len, g).toLocaleString("fr-FR")} €</b>` + (pl.dev > 22 ? `<br><span style="color:#ff8a8a">Terrain trop pentu ici : choisis un endroit plus plat.</span>` : ""); };
  rg.oninput = () => { g = +rg.value; sum(); }; cb.onchange = () => { loop = cb.checked; sum(); }; sum();
  const bt = document.createElement("div"); bt.style.cssText = "display:flex;gap:8px;justify-content:flex-end;margin-top:10px";
  const ok = document.createElement("button"), no = document.createElement("button"); for (const [b, t, c] of [[ok, "Construire", "#2a8d3f"], [no, "Retour au tracé", "#555"]]) { b.textContent = t; b.style.cssText = `padding:8px 14px;border:0;border-radius:8px;background:${c};color:#fff;font:600 14px system-ui`; }
  no.onclick = () => ov.remove();
  ok.onclick = () => {
    sum(); if (pl.dev > 22) { toast("Terrain trop pentu : choisis un endroit plus plat."); return; }
    if (!spend("Constructions", courseCost(pl.len, g), "Piste de biathlon")) return;
    const depot = !!fleet && fleet.buildings.some((b) => b.type === "entrepot"), left = depot ? 240 : 0, c = addCourse(pl, pts, loop, g, left);
    if (depot) { const P = c.piste.path, N = P.length - 1; for (const f of [0, 0.25, 0.5, 0.75]) fleet.job(P[Math.round(f * N)].x, P[Math.round(f * N)].z, { until: c.buildEnd, name: "BIATHLON" }); toast("🏗 Les camions partent construire la piste de biathlon (environ 4 h de jeu)."); }
    else toast("🏁 Piste de biathlon construite (sans entrepôt à camions, c'est instantané).");
    ov.remove(); endPbuild();
  };
  bt.append(no, ok); card.append(lab, rg, info, bt); ov.append(card); document.body.append(ov);
}
(() => {
  const eb = $("eq-build"); if (!eb) return;
  const box = document.createElement("div"); box.style.cssText = "margin-top:12px"; const h = document.createElement("h3"); h.textContent = "🏁 Courses";
  const b = document.createElement("button"); b.className = "btn"; b.textContent = "Biathlon (piste plate + stands + gradins)"; b.onclick = startBiathlon; courseList = document.createElement("div"); box.append(h, b, courseList); eb.after(box); refreshCourses();
})();

/* ---------- Bêta : code d'accès anticipé (popup impossible à fermer) ---------- */
const ACCESS_CODE = "42460", ACCESS_KEY = "sf_beta_ok";
var unlocked = false, gateEl = null;          // le code est redemandé à chaque chargement de la page (rien n'est mémorisé)
try { localStorage.removeItem(ACCESS_KEY); } catch {}
function showGate() {
  if (unlocked || gateEl) return;
  const ov = (gateEl = document.createElement("div")); ov.style.cssText = "position:fixed;inset:0;z-index:300;background:rgba(5,10,18,.86);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px";
  const card = document.createElement("div"); card.style.cssText = "background:#0f1722;color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:16px;padding:22px;width:min(94vw,400px);font:15px system-ui,sans-serif;text-align:center;box-shadow:0 18px 60px rgba(0,0,0,.6)";
  card.innerHTML = '<div style="font-size:40px">🚧</div><h2 style="margin:6px 0 10px">Oups…</h2><p style="margin:0 0 14px;opacity:.85;line-height:1.45">Il me semble que le jeu est en bêta. Merci de bien vouloir taper votre code d\'accès anticipé.</p>';
  const inp = document.createElement("input"); inp.type = "text"; inp.inputMode = "numeric"; inp.autocomplete = "off"; inp.placeholder = "Code d'accès anticipé"; inp.style.cssText = "width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:#18222f;color:#fff;font:600 18px system-ui;text-align:center;letter-spacing:3px";
  const err = document.createElement("p"); err.style.cssText = "min-height:20px;margin:8px 0;color:#ff8a8a;font-size:13px";
  const go = document.createElement("button"); go.textContent = "Valider"; go.style.cssText = "width:100%;padding:12px;border:0;border-radius:10px;background:#2a8d3f;color:#fff;font:700 16px system-ui;cursor:pointer";
  const kd = (e) => { if (e.target !== inp) { e.preventDefault(); e.stopPropagation(); } };
  const check = () => {
    if (inp.value.trim() === ACCESS_CODE) { unlocked = true; removeEventListener("keydown", kd, true); ov.remove(); gateEl = null; toast("✅ Accès anticipé validé. Bon jeu !"); audio.sfx("cash"); }
    else { err.textContent = "Code incorrect. Réessaie."; inp.select(); audio.sfx("error"); }
  };
  inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") check(); }); go.onclick = check;
  ov.addEventListener("pointerdown", (e) => { if (e.target !== inp && e.target !== go) setTimeout(() => inp.focus(), 0); });
  addEventListener("keydown", kd, true);
  card.append(inp, err, go); ov.append(card); document.body.append(ov); setTimeout(() => inp.focus(), 100);
}
startDemo(); startIntro(); if (!intro) showGate();
