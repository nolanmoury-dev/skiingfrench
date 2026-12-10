import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Lift, TYPES } from "./lifts.js";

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
function height(x, z) {
  const X = x + offX, Z = z + offZ;
  let r = 0, s = 0, a = 1, f = 0.0055;
  for (let i = 0; i < 4; i++) { const n = noise(X * f, Z * f); r += a * (1 - Math.abs(n * 2 - 1)); s += a * n; a *= 0.5; f *= 2.1; }
  const peaks = (r * 0.45 + s * 0.55) * 60 - 18;
  const valley = 1.5 + noise(x * 0.03, z * 0.03) * 1.5;      // village : fond de vallée presque plat
  return valley + (peaks - valley) * smooth(45, 220, Math.hypot(x, z));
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
scene.fog = new THREE.Fog(sky, 350, 1100);
const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 2600);
camera.position.set(90, 70, 130);

const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, maxPolarAngle: Math.PI * 0.48, minDistance: 15, maxDistance: 900, autoRotate: true, autoRotateSpeed: 0.5 });
controls.target.set(0, 12, 0);

scene.add(new THREE.HemisphereLight(0xdcecff, 0x6b7f99, 1.0));
const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
sun.position.set(-160, 220, 90);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 10, far: 800 });
scene.add(sun, sun.target);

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

  trees = new THREE.InstancedMesh(treeGeo, treeMat, 2600);
  trees.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  treePts = [];
  let ra = seed >>> 0;
  const rnd = () => { ra = (ra + 0x6d2b79f5) >>> 0; let t = ra; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let t = 0; t < 24000 && treePts.length < 2600; t++) {
    const x = (rnd() - 0.5) * (SIZE - 40), z = (rnd() - 0.5) * (SIZE - 40);
    if (Math.hypot(x, z) < 30) continue;
    const y = height(x, z), slope = Math.abs(height(x + 2, z) - y) + Math.abs(height(x, z + 2) - y);
    if (slope > 2 || y > 70 || y < -4) continue;
    const k = 0.7 + rnd() * 0.9;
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
let skis = false, ride = null, consoleOpen = false;
const vel = { x: 0, z: 0 }, eye = new THREE.Vector3(), fwd = new THREE.Vector3();
const lock = () => { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
const overlays = [$("tablet"), $("map")];
const overlayOpen = () => consoleOpen || overlays.some((o) => !o.classList.contains("hidden"));
function closeAll() { overlays.forEach((o) => o.classList.add("hidden")); closeConsole(false); }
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
  mode = "orbit"; ride = null; closeConsole(false); vel.x = vel.z = 0; skiRig.visible = false;
  document.exitPointerLock?.();
  const g = height(player.x, player.z);
  controls.enabled = true;
  controls.target.set(player.x, g, player.z);
  camera.position.set(player.x + 35, g + 28, player.z + 35);
}
const toggleCam = () => { if (!playing) return; closeAll(); mode === "orbit" ? enterFps() : exitFps(); };
function walk(dt) {
  const run = keys.has("shift"), sp = skis ? (run ? 9 : 5) : run ? 18 : 7;
  const f = (keys.has("z") || keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
  const r = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("q") || keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  let dx = (-Math.sin(player.yaw) * f + Math.cos(player.yaw) * r) * sp, dz = (-Math.cos(player.yaw) * f - Math.sin(player.yaw) * r) * sp;
  if (skis) {                                      // skis aux pieds : la pente te fait glisser
    const e = 1.5, gx = (height(player.x + e, player.z) - height(player.x - e, player.z)) / (2 * e), gz = (height(player.x, player.z + e) - height(player.x, player.z - e)) / (2 * e);
    vel.x -= gx * 9 * dt; vel.z -= gz * 9 * dt;
    const damp = Math.exp(-0.35 * dt); vel.x *= damp; vel.z *= damp;
    const v = Math.hypot(vel.x, vel.z); if (v > 16) { vel.x *= 16 / v; vel.z *= 16 / v; }
    dx += vel.x; dz += vel.z;
  } else vel.x = vel.z = 0;
  player.x = Math.max(-LIM, Math.min(LIM, player.x + dx * dt));
  player.z = Math.max(-LIM, Math.min(LIM, player.z + dz * dt));
  const gy = height(player.x, player.z) + 1.7;
  camera.position.set(player.x, camera.position.y + (gy - camera.position.y) * Math.min(1, dt * 12), player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
}
addEventListener("mousemove", (e) => {
  if (mode !== "fps" || document.pointerLockElement !== canvas) return;
  if (ride) ride.yawOff = Math.max(-2.4, Math.min(2.4, ride.yawOff - e.movementX * 0.0022)); else player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - e.movementY * 0.0022));
});
canvas.addEventListener("click", () => { if (mode !== "fps") return; if (consoleOpen) closeConsole(); else if (!overlayOpen() && !document.pointerLockElement) lock(); });

/* ---------- Remontées : construction, sélection, contrôle, sauvegarde ---------- */
const KEY = "skiingfrench-save-v2";
let lifts = [], selected = null, build = null, nextId = 1, worldSeed = 0, lastSig = "";
const counters = {}, toastEl = $("toast");
let toastT = 0;
function toast(msg) {
  toastEl.textContent = msg; toastEl.classList.remove("hidden");
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.add("hidden"), 3500);
}
function addLift(key, a, b, run = false, sp = 100, sto = 0) {
  counters[key] = (counters[key] || 0) + 1;
  const l = new Lift(nextId++, key, a, b, height, counters[key]);
  l.running = run; l.speedPct = sp; if (sto) l.restoreStored(sto); scene.add(l.group); lifts.push(l);
  return l;
}
function removeLift(l) { scene.remove(l.group); l.dispose(); lifts = lifts.filter((x) => x !== l); }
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
  closeAll(); if (mode === "fps") exitFps(); endBuild(); select(null);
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
  if (build) {
    const h = pick(e, [terrain])[0]; if (!h) return;
    const p = { x: h.point.x, z: h.point.z };
    if (!build.a) { build.a = p; toast("Départ posé. Clique sur la station d'arrivée (en haut)."); return; }
    const T = TYPES[build.key], L = Math.hypot(p.x - build.a.x, p.z - build.a.z);
    if (L < T.min || L > T.max) { toast(`Longueur ${Math.round(L)} m : il faut entre ${T.min} et ${T.max} m pour ce type.`); return; }
    const [a, b] = height(build.a.x, build.a.z) <= height(p.x, p.z) ? [build.a, p] : [p, build.a];   // départ = point le plus bas
    const l = addLift(build.key, a, b);
    endBuild(); select(l); toast(`${l.name} construite. Démarre-la depuis le panneau.`);
    return;
  }
  const hit = pick(e, lifts.flatMap((l) => l.pick))[0];
  let o = hit?.object; while (o && !o.userData.lift) o = o.parent;
  select(o ? o.userData.lift : null);
});

function refreshUI() {
  $("st-lifts").textContent = `${lifts.filter((l) => l.running && !l.emergency).length} / ${lifts.length}`;
  const sig = lifts.map((l) => l.name + l.status).join("|");
  if (sig !== lastSig) {
    lastSig = sig;
    const box = $("lift-list"); box.replaceChildren();
    if (!lifts.length) box.innerHTML = '<p class="empty">Aucune remontée construite.</p>';
    for (const l of lifts) {
      const b = document.createElement("button"); b.className = "liftrow";
      b.innerHTML = `<span>${l.name} · ${l.T.label}</span><span>${l.status}</span>`;
      b.onclick = () => focusLift(l); box.append(b);
    }
  }
  const l = selected; if (!l) return;
  const T = l.T, fixedKind = T.kind === "tram" || T.kind === "funi" || T.kind === "belt";
  $("lp-name").textContent = l.name; $("lp-type").textContent = T.label; $("lp-status").textContent = l.status;
  $("lp-detach").textContent = fixedKind ? "Sans objet" : T.detach ? "Oui (débrayable)" : "Non (pinces fixes)";
  $("lp-len").textContent = Math.round(l.L) + " m";
  $("lp-speed").textContent = `${(T.speed * l.v).toFixed(1)} m/s (max ${T.speed})`;
  $("lp-reset").classList.toggle("hidden", !l.emergency);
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

$("lp-start").onclick = () => { if (!selected) return; if (selected.emergency) return toast("Arrêt d'urgence actif : réarme d'abord la remontée."); selected.running = true; };
$("lp-stop").onclick = () => { if (selected) selected.running = false; };
$("lp-emerg").onclick = () => { if (selected) selected.emergency = true; };
$("lp-reset").onclick = () => { if (selected) { selected.emergency = false; selected.running = false; } };
$("lp-range").oninput = (e) => { if (selected) selected.speedPct = +e.target.value; };
const hallMode = (m) => { const l = selected; if (!l?.hall) return; if (l.mode === "off" && !(l.running && !l.emergency)) toast("Démarre la remontée : le câble tourne et les véhicules rentrent (ou sortent) un par un."); l.setMode(m); refreshUI(); };
$("lp-store").onclick = () => hallMode("store");
$("lp-unstore").onclick = () => hallMode("unstore");
document.querySelectorAll("[data-pct]").forEach((b) => (b.onclick = () => { if (selected) { selected.speedPct = +b.dataset.pct; $("lp-range").value = selected.speedPct; refreshUI(); } }));
$("lp-start").addEventListener("click", refreshUI); $("lp-stop").addEventListener("click", refreshUI); $("lp-emerg").addEventListener("click", refreshUI); $("lp-reset").addEventListener("click", refreshUI);
$("lp-range").addEventListener("input", refreshUI);
$("lp-del").onclick = () => { const l = selected; if (l) { select(null); removeLift(l); refreshUI(); } };
$("lp-close").onclick = () => (consoleOpen ? closeConsole() : select(null));
for (const [key, T] of Object.entries(TYPES)) {
  const b = document.createElement("button"); b.className = "btn"; b.textContent = T.label; b.title = `${T.min} à ${T.max} m`;
  b.onclick = () => startBuild(key); $("build-types").append(b);
}

const loadSave = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
function saveGame() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ seed: worldSeed, min: gameMin, lifts: lifts.map((l) => l.toJSON()) }));
    $("savedAt").textContent = "Dernier enregistrement : " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    toast("Partie enregistrée.");
  } catch { toast("Enregistrement impossible sur ce navigateur."); }
}
$("btn-save").onclick = saveGame;
$("btn-cont").onclick = () => { const d = loadSave(); if (d) startGame(d); };
$("btn-cont").disabled = !loadSave();

/* ---------- Piéton : skis, pupitre de gare, embarquement ---------- */
const skiRig = new THREE.Group();
{
  const mk = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const navy = mk(0x0f2a5c, 0.4), white = mk(0xf4f7fb, 0.5), dark = mk(0x14181f, 0.7);
  for (const s of [-1, 1]) {
    const part = (g, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.x = rx; skiRig.add(o); };
    part(new THREE.BoxGeometry(0.1, 0.03, 1.7), navy, s * 0.14, 0.02, -0.9);
    part(new THREE.BoxGeometry(0.03, 0.032, 1.5), white, s * 0.14, 0.026, -0.9);
    part(new THREE.BoxGeometry(0.1, 0.03, 0.26), navy, s * 0.14, 0.075, -1.84, 0.5);
    part(new THREE.BoxGeometry(0.11, 0.22, 0.3), dark, s * 0.14, 0.14, -0.05);
  }
  skiRig.rotation.order = "YXZ"; skiRig.visible = false; scene.add(skiRig);
}
const SKI_KINDS = ["chair", "surface", "belt"];
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function toggleSkis() {
  if (mode !== "fps") return toast("Passe en vue à pied (C) pour enfiler tes skis.");
  if (ride) return toast("Impossible de changer de matériel à bord.");
  skis = !skis; vel.x = vel.z = 0;
  toast(skis ? "Skis chaussés : la pente te fait glisser." : "Skis retirés.");
}
function updateSkis() {
  const seated = ride && ride.l.T.kind === "chair";
  skiRig.visible = skis && (!ride || SKI_KINDS.includes(ride.l.T.kind));
  if (!skiRig.visible) return;
  const yaw = camera.rotation.y, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  skiRig.position.set(camera.position.x, camera.position.y - (seated ? 1.8 : 1.7), camera.position.z);
  const tilt = seated ? 0.25 : Math.atan2(height(camera.position.x + fx * 0.9, camera.position.z + fz * 0.9) - height(camera.position.x - fx * 0.9, camera.position.z - fz * 0.9), 1.8);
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
  const { st } = nearby();
  if (!st) return toast("Va dans la gare de départ d'une remontée pour embarquer.");
  if (SKI_KINDS.includes(st.T.kind) && !skis) return toast("Enfile d'abord tes skis (K).");
  const r = st.boardAt(player.x, player.z);
  if (!r.o) return toast(r.why);
  fwd.set(0, 0, 1).applyQuaternion(r.o.g.quaternion);
  ride = { l: st, o: r.o, t: 0, from: camera.position.clone(), yawOff: wrapAngle(player.yaw - Math.atan2(-fwd.x, -fwd.z)) };
  vel.x = vel.z = 0; toast(`Embarquement : ${st.name}`);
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
    st = ride ? `À bord · ${ride.l.name}` : skis ? "Skis aux pieds" : "À pied";
    if (!build && !ride && !consoleOpen && !overlayOpen()) {
      const { con, st: sta } = nearby(), parts = [];
      if (con) parts.push(`E : pupitre de commande ${con.name}`);
      if (sta) parts.push(SKI_KINDS.includes(sta.T.kind) && !skis ? "K : enfiler les skis" : `B : embarquer (${sta.name})`);
      t = parts.join("   ·   ");
    }
  }
  if (t !== lastPrompt) { lastPrompt = t; $("prompt").textContent = t; $("prompt").classList.toggle("hidden", !t); }
  if (st !== lastState) { lastState = st; $("state").textContent = st; }
}

/* ---------- Interface ---------- */
const menu = $("menu"), hud = $("hud");
function startGame(data) {
  worldSeed = data?.seed ?? newSeed();
  buildWorld(worldSeed); clearLifts(); endBuild(); skis = false; vel.x = vel.z = 0;
  gameMin = data?.min ?? 8 * 60;
  const OLD = { ts: "ts2", tsd: "tsd4" };          // anciennes sauvegardes
  for (const j of data?.lifts || []) { const key = OLD[j.t] || j.t; if (TYPES[key]) addLift(key, { x: j.a[0], z: j.a[1] }, { x: j.b[0], z: j.b[1] }, j.run, j.sp, j.sto || 0); }
  refreshUI();
  menu.classList.add("hidden"); hud.classList.remove("hidden");
  playing = true; mode = "orbit"; controls.enabled = true; controls.autoRotate = false;
  controls.target.set(0, 10, 0); camera.position.set(80, 60, 110);
}
function backToMenu() {
  if (mode === "fps") exitFps();
  closeAll(); endBuild(); select(null); playing = false; $("btn-cont").disabled = !loadSave();
  hud.classList.add("hidden"); menu.classList.remove("hidden"); controls.autoRotate = true;
}
const toggleFullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
$("btn-new").onclick = () => startGame();
$("btn-menu").onclick = backToMenu;
$("btn-fs").onclick = $("btn-fs-menu").onclick = toggleFullscreen;
$("btn-cam").onclick = toggleCam;
$("btn-map").onclick = () => toggle($("map"));
$("btn-tab").onclick = () => toggle($("tablet"));
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = closeAll));

addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (!playing || e.repeat || e.ctrlKey || e.metaKey) return;
  if (k === "c") toggleCam();
  else if (k === "m") toggle($("map"));
  else if (k === ",") toggle($("tablet"));
  else if (k === "k") toggleSkis();
  else if (k === "e") onE();
  else if (k === "b") tryBoard();
  else if (k === "escape") { if (build) endBuild(); else closeAll(); }
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());
document.addEventListener("click", (e) => e.target.closest?.("button")?.blur());
addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "f" && !playing && !e.ctrlKey && !e.metaKey) toggleFullscreen(); });

let gameMin = 8 * 60;
setInterval(() => {
  gameMin = (gameMin + 1) % 1440;
  $("clock").textContent = String(Math.floor(gameMin / 60)).padStart(2, "0") + ":" + String(gameMin % 60).padStart(2, "0");
}, 1000);

let lastHelp = "";
function help() {
  const t = build ? `Construction : clic pour poser la station · Échap pour annuler${build.len ? " · " + build.len + " m" : ""}` : mode === "fps"
    ? (ride ? "À bord : souris pour regarder · C : vue aérienne" : consoleOpen ? "Pupitre ouvert : clique sur les boutons · E ou clic sur la scène : fermer" : document.pointerLockElement ? "ZQSD : marcher · Maj : courir · K : skis · E : pupitre · B : embarquer · C : vue aérienne · M : carte · , : tablette" : "Clique sur la scène pour reprendre le contrôle · C : vue aérienne")
    : "ZQSD : déplacer la caméra · Espace / X : monter / descendre · Maj : accélérer · Clic gauche : tourner · Molette : zoom · C : vue à pied · M : carte · , : tablette";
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
  if (mode === "fps") { if (ride) rideStep(dt); else if (!overlayOpen()) walk(dt); updateSkis(); }
  else {
    if (playing && !overlayOpen()) {
      const f = (keys.has("z") || keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
      const r = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("q") || keys.has("a") || keys.has("arrowleft") ? 1 : 0);
      const u = (keys.has(" ") ? 1 : 0) - (keys.has("x") ? 1 : 0);
      if (f || r || u) {
        camera.getWorldDirection(dirV); dirV.y = 0; dirV.normalize();
        const sp = Math.max(30, camera.position.distanceTo(controls.target) * 0.7) * (keys.has("shift") ? 3 : 1) * dt;
        const mx = (dirV.x * f - dirV.z * r) * sp, my = u * sp, mz = (dirV.z * f + dirV.x * r) * sp;
        const t = controls.target;
        const cx = Math.max(-LIM, Math.min(LIM, t.x + mx)) - t.x, cz = Math.max(-LIM, Math.min(LIM, t.z + mz)) - t.z;
        camera.position.add({ x: cx, y: my, z: cz }); t.add({ x: cx, y: my, z: cz });
      }
    }
    controls.update();
    const g = height(camera.position.x, camera.position.z) + 6;
    if (camera.position.y < g) camera.position.y = g;
  }
  const c0 = mode === "fps" ? camera.position : controls.target;
  sun.target.position.set(c0.x, 0, c0.z); sun.position.set(c0.x - 160, 220, c0.z + 90);
  lifts.forEach((l) => l.update(dt, clock.elapsedTime));
  if (!$("map").classList.contains("hidden")) drawMap();
  help(); updatePrompt();
  renderer.render(scene, camera);
});
