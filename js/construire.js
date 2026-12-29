import * as THREE from "three";
import { makeModel, MODEL_SIZE } from "./modeles_construction.js";

/* App « Construire » de la tablette : catalogue par catégories, aperçu 3D de chaque construction, déblocages.
   Étapes 1-2 : aperçus, progression, parkings par paliers (2 pleins d'un niveau = 1 du niveau au-dessus). Les bâtiments déjà dans le jeu se posent d'ici ;
   les nouveautés (restos/hôtels : étape 3, snowpark : étape 5, luge : étape 6) s'affichent avec leur aperçu et leur déblocage. */

/* ---- Réglages de déblocage (à ajuster ici) ---- */
export const UNLOCK = {
  resto_moyen: { peak: 150 }, resto_grand: { peak: 350 },                        // skieurs en même temps, record atteint
  hotel_petit: { peak: 200 }, hotel_moyen: { peak: 450 }, hotel_grand: { peak: 800 },
};
export const PARK_PER_TIER = 2;                                                   // 2 parkings pleins d'un niveau = 1 parking du niveau au-dessus

/* ---- Catalogue ----
   type  : clé du jeu (EQ) si le bâtiment existe déjà  ·  model : modèle OBJ  ·  step : étape où il devient constructible  */
export const CATALOG = [
  { cat: "Parkings", icon: "🅿️", items: [
    { id: "parking", label: "Parking de base", sub: "60 places", type: "parking" },
    { id: "parking2", label: "Parking double", sub: "2 niveaux · 120 places", type: "parking2", tier: 2, from: 1 },
    { id: "parking3", label: "Parking 3 étages", sub: "180 places", type: "parking3", tier: 3, from: 2 },
    { id: "parking4", label: "Parking 4 étages", sub: "240 places", type: "parking4", tier: 4, from: 3 },
    { id: "parking5", label: "Parking 5 étages", sub: "300 places", type: "parking5", tier: 5, from: 4 },
  ] },
  { cat: "Restos", icon: "🍽️", items: [
    { id: "restaurant", label: "Resto d'altitude", sub: "80 couverts", type: "restaurant" },
    { id: "resto_moyen", label: "Chalet-restaurant", sub: "2 étages, terrasse · 140 couverts", model: "resto_moyen", type: "resto_moyen" },
    { id: "resto_grand", label: "Resto panoramique", sub: "façade vitrée · 260 couverts", model: "resto_grand", type: "resto_grand" },
  ] },
  { cat: "Hôtels", icon: "🏨", items: [
    { id: "hotel_petit", label: "Petit hôtel chalet", sub: "3 étages · 30 lits", model: "hotel_petit", type: "hotel_petit" },
    { id: "hotel_moyen", label: "Hôtel de ski", sub: "5 étages · 80 lits", model: "hotel_moyen", type: "hotel_moyen" },
    { id: "hotel_grand", label: "Grand hôtel de luxe", sub: "7 étages, spa · 180 lits", model: "hotel_grand", type: "hotel_grand" },
  ] },
  { cat: "Transport", icon: "🚌", items: [
    { id: "arret_bus", label: "Arrêt de bus", sub: "25 skieurs par bus", type: "arret_bus" },
    { id: "gare_routiere", label: "Gare routière", sub: "80 skieurs par bus", type: "gare_routiere" },
    { id: "passage_pieton", label: "Passage piéton", sub: "à poser sur la route", type: "passage_pieton" },
    { id: "route_acces", label: "Route d'accès", sub: "18 € le mètre, tu traces le chemin", type: "route_acces" },
  ] },
  { cat: "Services", icon: "🚚", items: [
    { id: "entrepot", label: "Entrepôt à camions", sub: "chantiers de la station", type: "entrepot" },
    { id: "garage", label: "Garage de dameuses", sub: "damage des pistes", type: "garage" },
    { id: "poste", label: "Poste de secours", sub: "motoneige et hélicoptère", type: "poste" },
    { id: "plan_pistes", label: "Plan des pistes", sub: "panneau", type: "plan_pistes" },
  ] },
  { cat: "Neige & sécurité", icon: "❄️", items: [
    { id: "canon_a_neige", label: "Canon à neige", sub: "pistes basses ; glacier en été (plus cher)", type: "canon_a_neige" },
    { id: "lampadaire_piste_ski", label: "Lampadaire de piste", sub: "ski de nuit", type: "lampadaire_piste_ski" },
    { id: "paravalanche", label: "Paravalanche", sub: "filets pare-neige", type: "paravalanche" },
    { id: "gazex", label: "Déclencheur Gazex", sub: "purge la neige instable", type: "gazex" },
  ] },
  { cat: "Snowpark", icon: "🛹", items: [
    { id: "portique_snowpark", label: "Portique d'entrée", model: "portique_snowpark", step: 5 },
    { id: "saut_petit", label: "Petit saut", sub: "4 m", model: "saut_petit", step: 5 },
    { id: "saut_moyen", label: "Saut moyen", sub: "8 m", model: "saut_moyen", step: 5 },
    { id: "saut_grand", label: "Grand saut", sub: "16 m, table", model: "saut_grand", step: 5 },
    { id: "rail_droit", label: "Rail droit", sub: "4 m", model: "rail_droit", step: 5 },
    { id: "rail_courbe", label: "Rail courbe", sub: "5 m, en S", model: "rail_courbe", step: 5 },
    { id: "box_large", label: "Box large", sub: "3 m", model: "box_large", step: 5 },
    { id: "halfpipe", label: "Half-pipe", sub: "segment de 6 m", model: "halfpipe", step: 5 },
  ] },
  { cat: "Luge d'été", icon: "🛷", items: [
    { id: "luge_gare", label: "Gare de luge", sub: "départ et arrivée", model: "luge_gare", step: 6 },
    { id: "luge_rail_droit", label: "Rail droit", sub: "4 m", model: "luge_rail_droit", step: 6 },
    { id: "luge_rail_courbe", label: "Rail courbe", sub: "4 m", model: "luge_rail_courbe", step: 6 },
    { id: "luge_chariot", label: "Chariot", sub: "monoplace, frein", model: "luge_chariot", step: 6 },
  ] },
];
const ALL = CATALOG.flatMap((c) => c.items.map((it) => ({ ...it, cat: c.cat })));
const levelOf = (type) => (type === "parking" ? 1 : +type.replace("parking", ""));          // nombre d'étages d'un parking
const keyOf = (e) => `${Math.round(e.x * 10) / 10}|${Math.round(e.z * 10) / 10}`;           // même arrondi que la sauvegarde

const CSS = `
.cn-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.cn-tabs button{padding:6px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.06);color:inherit;font:inherit;font-size:13px;cursor:pointer}
.cn-tabs button.on{background:rgba(255,255,255,.22);font-weight:700}
.cn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.cn-card{display:flex;flex-direction:column;text-align:left;padding:0;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07);color:inherit;font:inherit;cursor:pointer;overflow:hidden}
.cn-card:hover{background:rgba(255,255,255,.14)}
.cn-card.sel{outline:2px solid #1f6bd1}
.cn-card img,.cn-card .cn-ph{width:100%;aspect-ratio:4/3;display:block;background:rgba(120,160,210,.18);object-fit:cover}
.cn-card .cn-t{padding:6px 8px;font-size:13px;line-height:1.25}
.cn-card .cn-t small{display:block;opacity:.75;font-size:11.5px}
.cn-badge{display:inline-block;margin-top:3px;padding:1px 7px;border-radius:999px;font-size:11px;background:rgba(255,255,255,.15)}
.cn-badge.ok{background:#1f8a4c}.cn-badge.lock{background:#8a5a1f}.cn-badge.soon{background:#47506a}
.cn-detail{margin-top:12px;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07)}
.cn-detail canvas{width:100%;height:230px;display:block;border-radius:8px;background:rgba(120,160,210,.18)}
.cn-detail h3{margin:8px 0 2px}.cn-detail p{margin:4px 0;font-size:13px;opacity:.9}
.cn-detail .cn-go{margin-top:8px}
.cn-pane{margin-top:6px}
.cn-card .cn-ph{display:grid;place-items:center}
.cn-ph::after{content:"";width:26px;height:26px;border-radius:50%;border:3px solid rgba(31,107,209,.25);border-top-color:#1f6bd1;animation:cn-spin .8s linear infinite}
.cn-ph.cn-none::after{content:"🏗️";border:0;width:auto;height:auto;animation:none;font-size:28px}
@keyframes cn-spin{to{transform:rotate(360deg)}}
.cn-err{margin:8px 0;padding:10px;border-radius:8px;background:#fdecec;color:#a11;font-size:13px}
.cn-bar{height:7px;border-radius:4px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:4px}.cn-bar i{display:block;height:100%;background:#1f6bd1}
`;

export class Construire {
  /* api : { EQ, mk(type) → Object3D, start(type), ctx() → { season, stops, peak, eqs, money }, toast(msg) } */
  constructor(api) {
    this.api = api; this.state = { peak: 0, full: [], seen: {} }; this.cat = CATALOG[0].cat; this.sel = null; this.thumbs = {};
    const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
    const home = document.querySelector('.t-view[data-view="home"]'), b = home?.querySelector('button.app[data-app="eq"]');
    if (b) b.innerHTML = "<i>🏗️</i><span>Construire</span>";                        // remplace l'ancienne app Équipements
    let v = document.querySelector('.t-view[data-view="eq"]'); const eqList = document.getElementById("eq-list"), eqBuild = document.getElementById("eq-build");
    if (!v) { v = document.createElement("div"); v.className = "t-view hidden"; v.dataset.view = "eq"; home.after(v); }
    v.innerHTML = '<header class="t-apphead"><button class="t-back">‹ Accueil</button><h2>Construire</h2></header><section class="block"><div class="cn-tabs"></div><div class="cn-grid"></div><div class="cn-detail hidden"></div><div class="cn-pane cn-mine hidden"><p class="empty">Clique sur la montagne pour poser (un clic = une pose ; Maj + clic pour en poser plusieurs). Cliquer sur un équipement posé en ouvre la fiche.</p></div><div class="cn-pane cn-courses hidden"></div></section>';
    this.view = v; this.title = v.querySelector("h2"); this.tabs = v.querySelector(".cn-tabs"); this.grid = v.querySelector(".cn-grid"); this.detail = v.querySelector(".cn-detail");
    this.mine = v.querySelector(".cn-mine"); this.courses = v.querySelector(".cn-courses");
    if (eqList) this.mine.prepend(eqList);                                           // liste des équipements posés
    if (eqBuild) { eqBuild.replaceChildren(); this.courses.append(eqBuild); }        // le bloc « Courses » (biathlon) s'accroche ici
    // l'app se dessine toute seule dès qu'elle devient visible, quelle que soit la façon de l'ouvrir
    let was = false;
    const watch = new MutationObserver(() => { const now = this.isOpen(); if (now && !was) this.render(); was = now; });
    for (const el of [v, document.getElementById("tablet")]) if (el) watch.observe(el, { attributes: true, attributeFilter: ["class"] });
  }
  /* guide du tutoriel : renvoie l'élément à montrer pour poser `type` (onglet → carte → bouton Construire) */
  cardFor(type) {
    const it = ALL.find((x) => x.type === type); if (!it) return null;
    if (this.cat !== it.cat) return [...this.tabs.children].find((t) => t.dataset.cat === it.cat) || null;
    if (this.sel?.id !== it.id) return [...this.grid.children].find((c) => c.dataset.id === it.id) || null;
    return this.detail.querySelector(".cn-go");
  }

  /* ---------- Progression ---------- */
  reset() { this.state = { peak: 0, full: [], seen: {} }; this.sel = null; this.stopLive(); }
  load(d) { this.reset(); if (d) this.state = { peak: d.peak || 0, full: Array.isArray(d.full) ? d.full.filter((f) => Array.isArray(f)) : [], seen: d.seen || {} }; }
  toJSON() { return this.state; }
  fullCount(level) { return this.state.full.filter(([l]) => l === level).length; }
  /* appelé chaque minute de jeu */
  tick(ctx) {
    const s = this.state; let changed = false;
    if (ctx.peak > s.peak) { s.peak = ctx.peak; changed = true; }
    for (const st of ctx.stops || []) {
      if (st.S.kind !== "car" || st.e.closed || !st.cars.every(Boolean)) continue;          // parking plein = toutes les places occupées
      const k = keyOf(st.e), lv = st.S.floors || 1;
      if (!s.full.some(([, kk]) => kk === k)) { s.full.push([lv, k]); changed = true; const n = this.fullCount(lv), nx = ALL.find((x) => x.tier === lv + 1);
        if (nx && n % PARK_PER_TIER === 0) this.api.toast(`🅿️ Mise à jour des parkings : ${nx.label} débloqué ! (Construire → Parkings)`);
        else if (nx) this.api.toast(`🅿️ Un parking est plein (${n % PARK_PER_TIER} / ${PARK_PER_TIER}) : encore ${PARK_PER_TIER - (n % PARK_PER_TIER)} pour débloquer ${nx.label}.`); }
    }
    for (const it of ALL) {
      if (s.seen[it.id]) continue;
      const u = this.status(it, ctx); if (u.state !== "ok" && u.state !== "soonok") continue;
      if (!UNLOCK[it.id] && (it.type || it.tier)) { s.seen[it.id] = 1; continue; }              // déjà dans le jeu : pas de message
      s.seen[it.id] = 1; changed = true; this.api.toast(`🔓 Nouveau à construire : ${it.label}${it.step ? ` (pose à l'étape ${it.step})` : " (Construire → " + it.cat + ")"}`);
    }
    if (changed && this.isOpen()) this.render();
  }
  tierInfo(it, ctx) { const built = (ctx.eqs || []).filter((e) => e.type.startsWith("parking") && levelOf(e.type) === it.tier).length, total = Math.floor(this.fullCount(it.from) / PARK_PER_TIER); return { built, total, avail: total - built }; }
  /* peut-on poser ce type maintenant ? (garde-fou appelé par le jeu) */
  canBuild(type) {
    const it = ALL.find((x) => x.type === type), ctx = this.api.ctx(); if (!it || ctx.free) return { ok: true };
    if (UNLOCK[it.id]) { const pk = Math.max(this.state.peak, ctx.peak || 0); return pk >= UNLOCK[it.id].peak ? { ok: true } : { ok: false, msg: `🔒 ${it.label} : atteins ${UNLOCK[it.id].peak} skieurs en même temps pour le débloquer (record : ${pk}).` }; }
    if (!it.tier) return { ok: true };
    const a = this.tierInfo(it, ctx); if (a.avail > 0) return { ok: true };
    const n = this.fullCount(it.from) % PARK_PER_TIER, prev = it.from === 1 ? "de base" : `${it.from} niveaux`;
    return { ok: false, msg: `🔒 ${it.label} : remplis ${PARK_PER_TIER - n} parking${PARK_PER_TIER - n > 1 ? "s" : ""} ${prev} de plus (${n} / ${PARK_PER_TIER}) pour débloquer la mise à jour.` };
  }
  /* état d'un élément : ok (constructible) · soonok (débloqué, pas encore constructible) · lock (verrouillé) · soon (à venir) */
  status(it, ctx = this.api.ctx()) {
    const s = this.state, pk = Math.max(s.peak, ctx.peak || 0);
    if (it.tier) {                                                                   // parkings par paliers : 2 pleins du niveau d'avant → 1 au-dessus
      const a = this.tierInfo(it, ctx), n = this.fullCount(it.from), name = it.from === 1 ? "de base" : `${it.from} niveaux`;
      if (ctx.free) return { state: "ok", text: "Bac à sable : tout est débloqué", frac: 1 };
      if (a.avail > 0) return { state: "ok", text: `${a.avail} disponible${a.avail > 1 ? "s" : ""} (${a.built} déjà posé${a.built > 1 ? "s" : ""})`, frac: 1 };
      return { state: "lock", text: `Parkings ${name} pleins : ${n % PARK_PER_TIER} / ${PARK_PER_TIER} pour le prochain · ${a.built} déjà posé${a.built > 1 ? "s" : ""}`, frac: (n % PARK_PER_TIER) / PARK_PER_TIER };
    }
    const u = UNLOCK[it.id];
    if (u?.peak) { const ok = ctx.free || pk >= u.peak, txt = `Affluence : record ${pk} / ${u.peak} skieurs en même temps`; return { state: ok ? (it.step ? "soonok" : "ok") : "lock", text: ok ? (it.step ? `Débloqué · constructible à l'étape ${it.step}` : "Disponible") : txt, frac: ctx.free ? 1 : Math.min(1, pk / u.peak) }; }
    if (it.step) return { state: "soon", text: `Arrive à l'étape ${it.step}`, frac: 0 };
    return { state: "ok", text: "Disponible", frac: 1 };
  }

  /* ---------- Aperçus 3D ---------- */
  object(it) {
    if (it.model) return makeModel(it.model);
    try { const o = this.api.mk(it.type); if (o && (o.children.length || o.isMesh)) return o; } catch {}
    const g = new THREE.Group(), road = new THREE.Mesh(new THREE.BoxGeometry(9, 0.2, 24), new THREE.MeshStandardMaterial({ color: 0x3b4049 })); road.position.y = 0.1; g.add(road);     // aperçu de secours (ex. route d'accès)
    for (let z = -10; z < 10; z += 5) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 2), new THREE.MeshBasicMaterial({ color: 0xf3f1e2 })); l.position.set(0, 0.23, z); g.add(l); }
    return g;
  }
  static frame(o, cam) {
    const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), r = box.getBoundingSphere(new THREE.Sphere()).radius || 5;
    const d = (r / Math.sin((cam.fov * Math.PI) / 360)) * 1.02;
    return { c, r, d };
  }
  scene(it) {
    const sc = new THREE.Scene(), o = this.object(it); o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    const { c, r, d } = Construire.frame(o, { fov: 35 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.1, 0.3, 40), new THREE.MeshStandardMaterial({ color: 0xeaf1f8, roughness: 0.95 })); base.position.set(c.x, -0.2, c.z); sc.add(base);
    sc.add(o, new THREE.HemisphereLight(0xdfeeff, 0x6b7280, 1.15)); const sun = new THREE.DirectionalLight(0xffffff, 2.1); sun.position.set(c.x + r, r * 2, c.z + r); sc.add(sun);
    return { sc, c, r, d, o };
  }
  renderer(w, h) { const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(w, h, false); r.outputColorSpace = THREE.SRGBColorSpace; return r; }
  thumb(it) {                                                                       // image fixe (vue 3/4) en cache
    if (this.thumbs[it.id]) return this.thumbs[it.id];
    try {
      this.tr ||= this.renderer(320, 240);
      const { sc, c, d } = this.scene(it), cam = new THREE.PerspectiveCamera(35, 320 / 240, 0.1, 2000);
      cam.position.set(c.x + d * 0.62, c.y + d * 0.45, c.z + d * 0.62); cam.lookAt(c.x, c.y, c.z);
      this.tr.render(sc, cam); const url = this.tr.domElement.toDataURL("image/png"); this.disposeScene(sc); return (this.thumbs[it.id] = url);
    } catch { return (this.thumbs[it.id] = ""); }
  }
  disposeScene(sc) { sc.traverse((m) => { if (m.isMesh && m.geometry?.type === "CylinderGeometry") { m.geometry.dispose(); m.material.dispose(); } }); }
  live(it) {                                                                        // aperçu tournant dans le panneau de détail
    this.stopLive();
    const cv = document.createElement("canvas"); this.detail.prepend(cv);
    const w = Math.max(240, this.detail.clientWidth - 20), h = 230; cv.width = w * Math.min(2, window.devicePixelRatio || 1); cv.height = h * Math.min(2, window.devicePixelRatio || 1);
    const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); r.setSize(w, h, false); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace;
    const { sc, c, d, o } = this.scene(it), cam = new THREE.PerspectiveCamera(35, w / h, 0.1, 2000);
    const pivot = new THREE.Group(); pivot.position.set(c.x, 0, c.z); sc.add(pivot);                  // on tourne autour du centre du modèle
    sc.children.filter((x) => x !== pivot && (x === o || x.geometry?.type === "CylinderGeometry")).forEach((x) => { x.position.x -= c.x; x.position.z -= c.z; pivot.add(x); });
    cam.position.set(c.x, c.y + d * 0.45, c.z + d * 0.85); cam.lookAt(c.x, c.y, c.z);
    let on = true, last = performance.now(), drag = null;
    cv.onpointerdown = (e) => { drag = e.clientX; cv.setPointerCapture(e.pointerId); }; cv.onpointermove = (e) => { if (drag !== null) { pivot.rotation.y += (e.clientX - drag) * 0.01; drag = e.clientX; } }; cv.onpointerup = () => (drag = null);
    const loop = (t) => { if (!on) return; if (!this.isOpen()) { requestAnimationFrame(loop); return; } const dt = Math.min(0.05, (t - last) / 1000); last = t; if (drag === null) pivot.rotation.y += dt * 0.6; r.render(sc, cam); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    this.liveStop = () => { on = false; r.dispose(); r.forceContextLoss?.(); cv.remove(); };
  }
  stopLive() { this.liveStop?.(); this.liveStop = null; }
  isOpen() { return !this.view.classList.contains("hidden") && !document.getElementById("tablet").classList.contains("hidden"); }

  /* ---------- Interface ---------- */
  open() { this.render(); }
  render() {
    this.view.querySelector(".cn-err")?.remove();
    try { this.draw(); } catch (err) {                                              // l'erreur s'affiche au lieu d'un écran blanc
      console.error(err);
      const p = document.createElement("p"); p.className = "cn-err"; p.textContent = "Erreur Construire : " + (err?.message || err); this.tabs.after(p);
    }
  }
  draw() {
    this.tabs.replaceChildren(); const ctx = this.api.ctx(), special = this.cat === "__mine" || this.cat === "__courses";
    const tab = (cat, txt) => { const b = document.createElement("button"); b.textContent = txt; b.dataset.cat = cat; b.className = cat === this.cat ? "on" : ""; b.onclick = () => { this.cat = cat; this.sel = null; this.render(); }; this.tabs.append(b); };
    for (const c of CATALOG) tab(c.cat, `${c.icon} ${c.cat}`);
    tab("__courses", "🏁 Courses"); tab("__mine", "📋 Posés");
    const cur = CATALOG.find((c) => c.cat === this.cat);
    this.title.textContent = "Construire › " + (this.cat === "__mine" ? "Posés" : this.cat === "__courses" ? "Courses" : this.cat) + (this.sel ? " › " + this.sel.label : "");
    this.grid.classList.toggle("hidden", special); this.mine.classList.toggle("hidden", this.cat !== "__mine"); this.courses.classList.toggle("hidden", this.cat !== "__courses");
    this.grid.replaceChildren();
    if (special) { this.stopLive(); this.detail.classList.add("hidden"); return; }
    for (const it of ALL.filter((x) => x.cat === this.cat)) {
      const u = this.status(it, ctx), b = document.createElement("button"); b.className = "cn-card" + (this.sel?.id === it.id ? " sel" : ""); b.dataset.id = it.id; if (it.type) b.dataset.type = it.type;
      const badge = { ok: ["ok", "Disponible"], soonok: ["ok", "Débloqué"], lock: ["lock", "🔒 Verrouillé"], soon: ["soon", it.step ? "Bientôt" : "—"] }[u.state];
      b.innerHTML = `<div class="cn-ph"></div><div class="cn-t"><b>${it.label}</b>${it.sub ? `<small>${it.sub}</small>` : ""}<span class="cn-badge ${badge[0]}">${badge[1]}</span></div>`;
      b.onclick = () => { this.sel = it; this.render(); }; this.grid.append(b);
      if (this.thumbs[it.id] !== undefined) this.setThumb(b, it);
    }
    this.loadThumbs();
    this.renderDetail(ctx);
  }
  setThumb(card, it) {
    const ph = card.querySelector(".cn-ph"), url = this.thumbs[it.id]; if (!ph) return;
    if (!url) { ph.classList.add("cn-none"); return; }
    const im = new Image(); im.src = url; im.alt = it.label; ph.replaceWith(im);
  }
  loadThumbs() {                                                                    // une image à la fois : la tablette reste fluide
    clearTimeout(this.thumbTimer);
    const next = () => {
      const card = [...this.grid.children].find((c) => c.querySelector(".cn-ph:not(.cn-none)")); if (!card) return;
      const it = ALL.find((x) => x.id === card.dataset.id); this.thumb(it); this.setThumb(card, it);
      this.thumbTimer = setTimeout(next, 30);
    };
    this.thumbTimer = setTimeout(next, 60);
  }
  renderDetail(ctx) {
    const it = this.sel; this.stopLive(); this.detail.classList.toggle("hidden", !it); if (!it) { this.detail.replaceChildren(); return; }
    const u = this.status(it, ctx), sz = it.model ? MODEL_SIZE[it.model] : null, cost = it.type ? this.api.EQ[it.type]?.cost : null;
    this.detail.innerHTML = `<h3>${it.label}</h3><p>${it.sub || ""}${sz ? ` · ${sz.w} × ${sz.d} m, ${sz.h} m de haut` : ""}${cost ? ` · ${cost.toLocaleString("fr-FR")} €` : ""}</p><p>${u.text}</p>${u.frac > 0 && u.frac < 1 ? `<div class="cn-bar"><i style="width:${Math.round(u.frac * 100)}%"></i></div>` : ""}`;
    if (it.type && u.state === "ok") { const g = document.createElement("button"); g.className = "btn cn-go"; g.textContent = "🏗️ Construire"; g.onclick = () => this.api.start(it.type); this.detail.append(g); }
    else if (u.state === "lock") { const p = document.createElement("p"); p.textContent = "Continue à accueillir des skieurs pour le débloquer."; this.detail.append(p); }
    this.live(it); this.detail.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }
}
