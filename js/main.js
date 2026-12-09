import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const $ = (id) => document.getElementById(id);
const SIZE = 560, SEG = 220;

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
function height(x, z) {
  const X = x + offX, Z = z + offZ;
  let r = 0, s = 0, a = 1, f = 0.0075;
  for (let i = 0; i < 4; i++) { const n = noise(X * f, Z * f); r += a * (1 - Math.abs(n * 2 - 1)); s += a * n; a *= 0.5; f *= 2.1; }
  const peaks = (r * 0.45 + s * 0.55) * 48 - 14;
  const valley = 1.5 + noise(x * 0.03, z * 0.03) * 1.5;      // village : fond de vallée presque plat
  return valley + (peaks - valley) * smooth(35, 150, Math.hypot(x, z));
}
const newSeed = () => Math.floor(Math.random() * 1e6);

/* ---------- Scène ---------- */
const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const sky = new THREE.Color(0x9cc6ee);
scene.background = sky;
scene.fog = new THREE.Fog(sky, 180, 520);
const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 1200);
camera.position.set(90, 70, 130);

const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, maxPolarAngle: Math.PI * 0.48, minDistance: 15, maxDistance: 420, autoRotate: true, autoRotateSpeed: 0.5 });
controls.target.set(0, 12, 0);

scene.add(new THREE.HemisphereLight(0xdcecff, 0x6b7f99, 1.0));
const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
sun.position.set(-160, 220, 90);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 700 });
scene.add(sun);

/* ---------- Monde (régénérable) ---------- */
const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
const treeGeo = new THREE.ConeGeometry(2.2, 8, 7); treeGeo.translate(0, 4, 0);
const treeMat = new THREE.MeshStandardMaterial({ color: 0x1f4a47, roughness: 0.9 });
let terrain = null, trees = null, treePts = [], mapBase = null;

function buildWorld(seed) {
  offX = hash(seed, 1.7) * 4000; offZ = hash(seed, 9.3) * 4000;
  $("seed").textContent = "#" + seed;
  if (terrain) { scene.remove(terrain); terrain.geometry.dispose(); }
  if (trees) { scene.remove(trees); trees.dispose(); }

  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const col = new Float32Array(pos.count * 3), nrm = geo.attributes.normal;
  const snow = new THREE.Color(0xf6fbff), rock = new THREE.Color(0x6d7684), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const steep = 1 - nrm.getY(i) + (noise(pos.getX(i) * 0.2, pos.getZ(i) * 0.2) - 0.5) * 0.04;
    c.copy(snow).lerp(rock, smooth(0.06, 0.2, steep));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  terrain = new THREE.Mesh(geo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  trees = new THREE.InstancedMesh(treeGeo, treeMat, 1100);
  trees.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  treePts = [];
  for (let t = 0; t < 8000 && treePts.length < 1100; t++) {
    const x = (Math.random() - 0.5) * 520, z = (Math.random() - 0.5) * 520;
    if (Math.hypot(x, z) < 30) continue;
    const y = height(x, z), slope = Math.abs(height(x + 2, z) - y) + Math.abs(height(x, z + 2) - y);
    if (slope > 2 || y > 55 || y < -4) continue;
    const k = 0.7 + Math.random() * 0.9;
    m.compose(p.set(x, y, z), q, s.set(k, k, k));
    trees.setMatrixAt(treePts.length, m);
    treePts.push([x, z]);
  }
  trees.count = treePts.length;
  scene.add(trees);
  buildMap();
}

/* ---------- Carte (touche M) ---------- */
function buildMap() {
  const N = 280, hs = new Float32Array(N * N), cl = (v) => Math.min(N - 1, Math.max(0, v));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hs[j * N + i] = height((i / (N - 1) - 0.5) * SIZE, (j / (N - 1) - 0.5) * SIZE);
  const H = (i, j) => hs[cl(j) * N + cl(i)];
  const img = new ImageData(N, N), cell = SIZE / (N - 1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const h = H(i, j), dx = H(i + 1, j) - H(i - 1, j), dz = H(i, j + 1) - H(i, j - 1);
    const light = Math.min(1.1, Math.max(0.65, 0.86 - (dx + dz) * 0.04));
    const slope = Math.hypot(dx, dz) / (2 * cell), t = Math.min(1, Math.max(0, h / 45)), rk = smooth(0.12, 0.4, slope);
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
function drawMap() {
  const W = 560, P = (v) => (v / SIZE + 0.5) * W;
  mctx.imageSmoothingEnabled = true;
  mctx.drawImage(mapBase, 0, 0, W, W);
  mctx.fillStyle = "rgba(31,74,71,.7)";
  for (const [x, z] of treePts) mctx.fillRect(P(x) - 1, P(z) - 1, 2, 2);
  mctx.fillStyle = "#0f2a5c"; mctx.strokeStyle = "#fff"; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.arc(P(0), P(0), 8, 0, 7); mctx.stroke(); mctx.fill();
  camera.getWorldDirection(dirV);
  mctx.save(); mctx.translate(P(camera.position.x), P(camera.position.z)); mctx.rotate(Math.atan2(dirV.z, dirV.x));
  mctx.fillStyle = "#d8323b"; mctx.strokeStyle = "#000"; mctx.lineWidth = 2;
  mctx.beginPath(); mctx.moveTo(11, 0); mctx.lineTo(-7, -6); mctx.lineTo(-7, 6); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  mctx.fillStyle = "#000"; mctx.font = "700 22px sans-serif"; mctx.fillText("N ↑", 12, 28);
}

/* ---------- Vue à pied (touche C) ---------- */
const player = { x: 0, z: 40, yaw: 0, pitch: 0 };
const keys = new Set();
let mode = "orbit", playing = false;
const overlays = [$("tablet"), $("map")];
const overlayOpen = () => overlays.some((o) => !o.classList.contains("hidden"));
function closeAll() { overlays.forEach((o) => o.classList.add("hidden")); }
function toggle(el) {
  const was = !el.classList.contains("hidden");
  closeAll();
  if (!was) { el.classList.remove("hidden"); document.exitPointerLock?.(); keys.clear(); }
}
function enterFps() {
  mode = "fps";
  const t = controls.target;
  player.x = t.x; player.z = t.z;
  camera.getWorldDirection(dirV);
  player.yaw = Math.atan2(-dirV.x, -dirV.z); player.pitch = 0;
  camera.rotation.order = "YXZ";
  camera.position.set(player.x, height(player.x, player.z) + 1.7, player.z);
  controls.enabled = false;
  canvas.requestPointerLock?.();
}
function exitFps() {
  mode = "orbit";
  document.exitPointerLock?.();
  const g = height(player.x, player.z);
  controls.enabled = true;
  controls.target.set(player.x, g, player.z);
  camera.position.set(player.x + 35, g + 28, player.z + 35);
}
const toggleCam = () => { if (!playing) return; closeAll(); mode === "orbit" ? enterFps() : exitFps(); };
function walk(dt) {
  const sp = (keys.has("shift") ? 18 : 7) * dt;
  const f = (keys.has("z") || keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
  const r = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("q") || keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  player.x = Math.max(-270, Math.min(270, player.x + (-Math.sin(player.yaw) * f + Math.cos(player.yaw) * r) * sp));
  player.z = Math.max(-270, Math.min(270, player.z + (-Math.cos(player.yaw) * f - Math.sin(player.yaw) * r) * sp));
  const gy = height(player.x, player.z) + 1.7;
  camera.position.set(player.x, camera.position.y + (gy - camera.position.y) * Math.min(1, dt * 12), player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
}
addEventListener("mousemove", (e) => {
  if (mode !== "fps" || document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - e.movementY * 0.0022));
});
canvas.addEventListener("click", () => { if (mode === "fps" && !overlayOpen() && !document.pointerLockElement) canvas.requestPointerLock?.(); });

/* ---------- Interface ---------- */
const menu = $("menu"), hud = $("hud");
function startGame() {
  buildWorld(newSeed());
  menu.classList.add("hidden"); hud.classList.remove("hidden");
  playing = true; mode = "orbit"; controls.enabled = true; controls.autoRotate = false;
  controls.target.set(0, 10, 0); camera.position.set(80, 60, 110);
}
function backToMenu() {
  if (mode === "fps") exitFps();
  closeAll(); playing = false;
  hud.classList.add("hidden"); menu.classList.remove("hidden"); controls.autoRotate = true;
}
const toggleFullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
$("btn-new").onclick = startGame;
$("btn-menu").onclick = backToMenu;
$("btn-fs").onclick = $("btn-fs-menu").onclick = toggleFullscreen;
$("btn-cam").onclick = toggleCam;
$("btn-map").onclick = () => toggle($("map"));
$("btn-tab").onclick = () => toggle($("tablet"));
$("btn-regen").onclick = () => {
  buildWorld(newSeed()); closeAll();
  if (mode === "fps") { player.x = 0; player.z = 40; camera.position.y = height(0, 40) + 1.7; }
};
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = closeAll));

addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (!playing || e.repeat || e.ctrlKey || e.metaKey) return;
  if (k === "c") toggleCam();
  else if (k === "m") toggle($("map"));
  else if (k === ",") toggle($("tablet"));
  else if (k === "escape") closeAll();
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());
addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "f" && !playing && !e.ctrlKey && !e.metaKey) toggleFullscreen(); });

let gameMin = 8 * 60;
setInterval(() => {
  gameMin = (gameMin + 1) % 1440;
  $("clock").textContent = String(Math.floor(gameMin / 60)).padStart(2, "0") + ":" + String(gameMin % 60).padStart(2, "0");
}, 1000);

let lastHelp = "";
function help() {
  const t = mode === "fps"
    ? (document.pointerLockElement ? "ZQSD ou flèches : marcher · Maj : courir · Souris : regarder · C : vue aérienne · M : carte · , : tablette" : "Clique sur la scène pour reprendre le contrôle · C : vue aérienne")
    : "Clic gauche : tourner · Clic droit : déplacer · Molette : zoom · C : vue à pied · M : carte · , : tablette";
  if (t !== lastHelp) { $("help").textContent = t; lastHelp = t; }
}

/* ---------- Boucle ---------- */
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
buildWorld(newSeed());

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (mode === "fps") { if (!overlayOpen()) walk(dt); }
  else {
    controls.update();
    const g = height(camera.position.x, camera.position.z) + 6;
    if (camera.position.y < g) camera.position.y = g;
  }
  if (!$("map").classList.contains("hidden")) drawMap();
  help();
  renderer.render(scene, camera);
});
