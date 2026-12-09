import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

/* ---------- Bruit et relief ---------- */
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function height(x, z) {
  let v = 0, amp = 1, f = 0.011;
  for (let i = 0; i < 5; i++) { v += amp * (1 - Math.abs(noise(x * f, z * f) * 2 - 1)); amp *= 0.5; f *= 2; }
  const peaks = v * 62 - 14;
  const d = Math.hypot(x, z);
  const valley = 1.5 + noise(x * 0.03, z * 0.03) * 2;          // fond de vallée presque plat
  return valley + (peaks - valley) * smooth(28, 120, d);
}

/* ---------- Scène ---------- */
const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
const sky = new THREE.Color(0x9cc6ee);
scene.background = sky;
scene.fog = new THREE.Fog(sky, 180, 520);

const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 1200);
camera.position.set(90, 55, 130);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;   // reste au-dessus du sol
controls.minDistance = 15;
controls.maxDistance = 420;
controls.target.set(0, 12, 0);
controls.autoRotate = true;                // lent défilement dans le menu
controls.autoRotateSpeed = 0.5;

scene.add(new THREE.HemisphereLight(0xdcecff, 0x6b7f99, 1.0));
const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
sun.position.set(-160, 220, 90);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 700 });
scene.add(sun);

/* ---------- Terrain ---------- */
const SIZE = 560, SEG = 220;
const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
geo.rotateX(-Math.PI / 2);
const pos = geo.attributes.position;
for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
geo.computeVertexNormals();

const colors = new Float32Array(pos.count * 3), nrm = geo.attributes.normal;
const snow = new THREE.Color(0xf6fbff), rock = new THREE.Color(0x6d7684), c = new THREE.Color();
for (let i = 0; i < pos.count; i++) {
  const steep = 1 - nrm.getY(i);
  c.copy(snow).lerp(rock, smooth(0.22, 0.5, steep + (noise(pos.getX(i) * 0.2, pos.getZ(i) * 0.2) - 0.5) * 0.08));
  colors.set([c.r, c.g, c.b], i * 3);
}
geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
terrain.receiveShadow = true;
scene.add(terrain);

/* ---------- Sapins ---------- */
const treeGeo = new THREE.ConeGeometry(2.2, 8, 7); treeGeo.translate(0, 4, 0);
const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ color: 0x1f4a47, roughness: 0.9 }), 900);
trees.castShadow = true;
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
let n = 0;
for (let tries = 0; tries < 6000 && n < 900; tries++) {
  const x = (Math.random() - 0.5) * 420, z = (Math.random() - 0.5) * 420;
  if (Math.hypot(x, z) < 30) continue;                       // zone du village dégagée
  const y = height(x, z), slope = Math.abs(height(x + 2, z) - y) + Math.abs(height(x, z + 2) - y);
  if (slope > 2.4 || y > 38 || y < -4) continue;
  const k = 0.7 + Math.random() * 0.9;
  m.compose(p.set(x, y, z), q, s.set(k, k, k));
  trees.setMatrixAt(n++, m);
}
trees.count = n;
scene.add(trees);

/* ---------- Interface ---------- */
const $ = (id) => document.getElementById(id);
const menu = $("menu"), hud = $("hud");

function startGame() {
  menu.classList.add("hidden");
  hud.classList.remove("hidden");
  controls.autoRotate = false;
  controls.target.set(0, 10, 0);
  camera.position.set(70, 45, 100);
}
function backToMenu() {
  hud.classList.add("hidden");
  menu.classList.remove("hidden");
  controls.autoRotate = true;
}
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}
$("btn-new").onclick = startGame;
$("btn-menu").onclick = backToMenu;
$("btn-fs").onclick = $("btn-fs-menu").onclick = toggleFullscreen;
addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "f" && !e.ctrlKey && !e.metaKey) toggleFullscreen(); });

/* Horloge du jeu (1 s réelle = 1 min de jeu) */
let gameMin = 8 * 60;
setInterval(() => {
  gameMin = (gameMin + 1) % 1440;
  $("clock").textContent = String(Math.floor(gameMin / 60)).padStart(2, "0") + ":" + String(gameMin % 60).padStart(2, "0");
}, 1000);

/* ---------- Boucle ---------- */
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

renderer.setAnimationLoop(() => {
  controls.update();
  const g = height(camera.position.x, camera.position.z) + 6;
  if (camera.position.y < g) camera.position.y = g;          // la caméra ne traverse pas la montagne
  renderer.render(scene, camera);
});
