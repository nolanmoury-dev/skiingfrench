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
const player = { x: 0, z: 40, yaw: 0, pitch: 0, skis: false };
const keys = new Set();
let mode = "orbit", playing = false;
let ride = null, pending = null, deskOpen = null;       // trajet en cours, embarquement en attente, pupitre ouvert
const _seat = new THREE.Vector3();

/* skis visibles au sol, devant le joueur */
const skis = new THREE.Group();
{
  const m = new THREE.MeshStandardMaterial({ color: 0x0f2a5c, roughness: 0.4 }), w = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  for (const sx of [-0.2, 0.2]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 1.7), m); s.position.set(sx, 0.03, -0.5);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.25), w); t.position.set(sx, 0.035, -1.25);
    skis.add(s, t);
  }
  skis.visible = false; scene.add(skis);
}
/* sol du joueur : le quai des gares ouvertes est surélevé */
function groundY(x, z) {
  for (const l of lifts) for (const st of l.stations) {
    if (st.platY == null) continue;
    const dx = x - st.p.x, dz = z - st.p.z, lx = dx * st.c - dz * st.s, lz = dx * st.s + dz * st.c;
    if (Math.abs(lx) < st.hw && Math.abs(lz) < st.hd) return st.platY;
  }
  return height(x, z);
}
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
  ride = null; pending = null;
  if (deskOpen) { deskOpen = null; select(null); }
  skis.visible = false;
  document.exitPointerLock?.();
  const g = height(player.x, player.z);
  controls.enabled = true;
  controls.target.set(player.x, g, player.z);
  camera.position.set(player.x + 35, g + 28, player.z + 35);
}
const toggleCam = () => { if (!playing) return; closeAll(); mode === "orbit" ? enterFps() : exitFps(); };
function walk(dt) {
  const sp = (player.skis ? (keys.has("shift") ? 10 : 4.5) : keys.has("shift") ? 18 : 7) * dt;
  const f = (keys.has("z") || keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
  const r = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("q") || keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  player.x = Math.max(-LIM, Math.min(LIM, player.x + (-Math.sin(player.yaw) * f + Math.cos(player.yaw) * r) * sp));
  player.z = Math.max(-LIM, Math.min(LIM, player.z + (-Math.cos(player.yaw) * f - Math.sin(player.yaw) * r) * sp));
  const gy = groundY(player.x, player.z) + 1.7;
  camera.position.set(player.x, camera.position.y + (gy - camera.position.y) * Math.min(1, dt * 12), player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
}

/* ---------- Pupitre, skis, embarquement (vue à pied) ---------- */
const NEEDS_SKIS = ["chair", "surface", "belt"];
function findNearby() {
  let best = null, bd = Infinity;
  for (const l of lifts) for (const st of l.stations) {
    for (const [type, v, r] of [["desk", st.desk, 2.5], ["load", st.load, 3.2]]) {
      const d = Math.hypot(player.x - v.x, player.z - v.z);
      if (d < r && d < bd) { bd = d; best = { type, l, st }; }
    }
  }
  return best;
}
function openDesk(l) { select(l); deskOpen = l; document.exitPointerLock?.(); keys.clear(); }
function closeDesk() { deskOpen = null; select(null); canvas.requestPointerLock?.(); }
function startRide(l, st, o) {
  ride = { l, o, from: st.end }; pending = null;
  player.yaw = l.headingOf(o) + Math.PI; player.pitch = 0;
  toast(`Tu es à bord : ${l.name}. Regarde autour de toi, tu descendras automatiquement.`);
}
function tryBoard(l, st) {
  const k = l.T.kind;
  if (NEEDS_SKIS.includes(k) && !player.skis) return toast("Chausse tes skis d'abord (touche K).");
  const r = l.boardCheck(st);
  if (r.err) return toast(r.err);
  if ((k === "tram" || k === "funi") && !l.running) return toast(`${l.name} est à l'arrêt : démarre-la depuis le pupitre.`);
  if (k === "tram" || k === "funi") return startRide(l, st, r.v);
  pending = { l, st, o: r.v, t: 0 };
  toast("Prépare-toi : le prochain véhicule arrive au point d'embarquement.");
}
function interact() {
  if (overlayOpen()) return;
  if (deskOpen) return closeDesk();
  if (ride) return toast("Tu ne peux pas descendre en cours de trajet.");
  if (pending) { pending = null; return toast("Embarquement annulé."); }
  const n = findNearby();
  if (!n) return toast("Approche-toi d'un pupitre ou du point bleu d'embarquement.");
  n.type === "desk" ? openDesk(n.l) : tryBoard(n.l, n.st);
}
function toggleSkis() {
  if (ride) return toast("Tu ne peux pas changer de skis en cours de trajet.");
  player.skis = !player.skis;
  toast(player.skis ? "Skis chaussés." : "Skis déchaussés.");
}
function updatePending(dt) {
  const p = pending, l = p.l; p.t += dt;
  if (!lifts.includes(l) || !l.running || l.emergency || p.t > 60 || Math.hypot(player.x - p.st.load.x, player.z - p.st.load.z) > 7) {
    pending = null; return toast("Embarquement annulé.");
  }
  if (l.distToLoad(p.o, p.st) < 1.5) startRide(l, p.st, p.o);
}
function updateRide() {
  const r = ride;
  if (!lifts.includes(r.l)) { ride = null; return; }
  r.l.seat(r.o, _seat);
  camera.position.copy(_seat); camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
  player.x = _seat.x; player.z = _seat.z;
  if (r.l.arrived(r.o, r.from)) {
    const d = r.l.stations[r.from ? 0 : 1];
    player.x = d.load.x; player.z = d.load.z;
    camera.position.set(player.x, groundY(player.x, player.z) + 1.7, player.z);
    ride = null; toast(`Arrivée à la gare du ${r.from ? "bas" : "haut"}.`);
  }
}
const promptEl = $("prompt");
let lastPrompt = null;
function updatePrompt() {
  let t = "";
  if (mode === "fps" && !overlayOpen() && !deskOpen) {
    if (ride) t = "Trajet en cours · souris : regarder";
    else if (pending) t = "Embarquement : attends le véhicule · E : annuler";
    else {
      const n = findNearby();
      if (n) t = n.type === "desk" ? `E : pupitre de ${n.l.name}` : `E : embarquer (${n.l.name})${NEEDS_SKIS.includes(n.l.T.kind) && !player.skis ? " · skis requis : K" : ""}`;
    }
  }
  if (t !== lastPrompt) { lastPrompt = t; promptEl.textContent = t; promptEl.classList.toggle("hidden", !t); }
}
addEventListener("mousemove", (e) => {
  if (mode !== "fps" || document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - e.movementY * 0.0022));
});
canvas.addEventListener("click", () => { if (mode === "fps" && !overlayOpen() && !deskOpen && !document.pointerLockElement) canvas.requestPointerLock?.(); });

/* ---------- Remontées : construction, sélection, contrôle, sauvegarde ---------- */
const KEY = "skiingfrench-save-v2";
let lifts = [], selected = null, build = null, nextId = 1, worldSeed = 0, lastSig = "";
const counters = {}, toastEl = $("toast");
let toastT = 0;
function toast(msg) {
  toastEl.textContent = msg; toastEl.classList.remove("hidden");
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.add("hidden"), 3500);
}
function addLift(key, a, b, run = false, sp = 100) {
  counters[key] = (counters[key] || 0) + 1;
  const l = new Lift(nextId++, key, a, b, height, counters[key]);
  l.running = run; l.speedPct = sp; scene.add(l.group); lifts.push(l);
  return l;
}
function removeLift(l) {
  if (ride?.l === l) { ride = null; if (mode === "fps") camera.position.y = groundY(player.x, player.z) + 1.7; }
  if (pending?.l === l) pending = null;
  if (deskOpen === l) { deskOpen = null; if (mode === "fps") canvas.requestPointerLock?.(); }
  scene.remove(l.group); l.dispose(); lifts = lifts.filter((x) => x !== l);
}
function clearLifts() { [...lifts].forEach(removeLift); ride = null; pending = null; deskOpen = null; selected = null; nextId = 1; for (const k in counters) delete counters[k]; $("liftpanel").classList.add("hidden"); }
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
}
setInterval(refreshUI, 250);

$("lp-start").onclick = () => { if (!selected) return; if (selected.emergency) return toast("Arrêt d'urgence actif : réarme d'abord la remontée."); selected.running = true; };
$("lp-stop").onclick = () => { if (selected) selected.running = false; };
$("lp-emerg").onclick = () => { if (selected) selected.emergency = true; };
$("lp-reset").onclick = () => { if (selected) { selected.emergency = false; selected.running = false; } };
$("lp-range").oninput = (e) => { if (selected) selected.speedPct = +e.target.value; };
$("lp-del").onclick = () => { const l = selected; if (l) { select(null); removeLift(l); refreshUI(); } };
$("lp-close").onclick = () => (deskOpen ? closeDesk() : select(null));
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

/* ---------- Interface ---------- */
const menu = $("menu"), hud = $("hud");
function startGame(data) {
  worldSeed = data?.seed ?? newSeed();
  buildWorld(worldSeed); clearLifts(); endBuild();
  gameMin = data?.min ?? 8 * 60;
  for (const j of data?.lifts || []) addLift(j.t, { x: j.a[0], z: j.a[1] }, { x: j.b[0], z: j.b[1] }, j.run, j.sp);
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
  else if (k === "e" && mode === "fps") interact();
  else if (k === "k" && mode === "fps" && !deskOpen) toggleSkis();
  else if (k === "escape") { if (build) endBuild(); else if (deskOpen) closeDesk(); else closeAll(); }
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
    ? (document.pointerLockElement || deskOpen ? `ZQSD : marcher · Maj : courir · E : interagir · K : skis (${player.skis ? "chaussés" : "déchaussés"}) · C : vue aérienne · M : carte · , : tablette` : "Clique sur la scène pour reprendre le contrôle · C : vue aérienne")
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
  if (mode === "fps") { if (!overlayOpen() && !deskOpen && !ride) walk(dt); }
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
  if (mode === "fps") { if (pending) updatePending(dt); if (ride) updateRide(); }
  skis.visible = mode === "fps" && player.skis && !ride;
  if (skis.visible) { skis.position.set(player.x, groundY(player.x, player.z), player.z); skis.rotation.y = player.yaw; }
  updatePrompt();
  if (!$("map").classList.contains("hidden")) drawMap();
  help();
  renderer.render(scene, camera);
});
