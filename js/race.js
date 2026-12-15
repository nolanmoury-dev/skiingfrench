import * as THREE from "three";

/* Courses : un biathlon par jour à l'heure réglée dans Gestion. Les concurrents partent à intervalles, skient la piste choisie,
   s'arrêtent à deux pas de tir (chaque cible ratée = temps perdu), puis passent la ligne. Des spectateurs se placent le long de la piste. */
const NAMES = ["Léa", "Hugo", "Emma", "Lucas", "Chloé", "Louis", "Jade", "Nathan", "Manon", "Enzo", "Camille", "Tom", "Inès", "Raphaël", "Zoé", "Arthur", "Lina", "Jules", "Sarah", "Théo", "Alice", "Noah", "Eva", "Maël", "Lola", "Paul", "Clara", "Axel", "Anna", "Nino", "Mila", "Adam"];
const SIZES = { petite: 8, moyenne: 16, grande: 30 };
const PW = 14, MAXR = 40, MAXS = 400, RANGES = [0.4, 0.75];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a, b) => a + Math.random() * (b - a);
export const defCfg = () => ({ on: true, time: 840, size: "moyenne", crowd: 120, course: 0 });
export const BIATHLON_COST = 6000, GRADIN_COST = 3500, MAX_GRADINS = 8;

export class Race {
  constructor(scene, height) {
    this.scene = scene; this.h = height; this.cfg = defCfg(); this.st = "idle"; this.t = 0; this.racers = []; this.res = []; this.piste = null; this.hudT = 0;
    this.onSpend = null; this.onEarn = null; this.onToast = null; this.onSfx = null; this.getCourses = () => []; this.course = null;
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    this.deco = new THREE.Group(); this.root.add(this.deco);
    const bg = new THREE.CylinderGeometry(0.28, 0.34, 1.1, 8); bg.translate(0, 0.55, 0); const hg = new THREE.SphereGeometry(0.22, 8, 6); hg.translate(0, 1.3, 0);
    const bm = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), hm = () => new THREE.MeshStandardMaterial({ color: 0xf0c8a0, roughness: 0.9 });
    const mk = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); this.root.add(o); return o; };
    this.rb = mk(bg, bm(), MAXR); this.rh = mk(hg, hm(), MAXR); this.sb = mk(bg, bm(), MAXS); this.sh = mk(hg, hm(), MAXS);
    this.d = new THREE.Object3D(); this.col = new THREE.Color();
    this.hud = document.createElement("div");
    this.hud.style.cssText = "position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:25;padding:6px 14px;border-radius:10px;background:rgba(10,14,22,.82);color:#fff;font:600 14px system-ui,sans-serif;pointer-events:none;display:none;white-space:nowrap;max-width:94vw;overflow:hidden;text-overflow:ellipsis";
    document.body.append(this.hud);
    this.hold = false; this.player = null; this.onJoin = null; this.quiet = false; this.speedK = 1;
    this.joinBtn = document.createElement("button"); this.joinBtn.textContent = "🎿 Participer à la course !";
    this.joinBtn.style.cssText = "position:fixed;top:106px;left:50%;transform:translateX(-50%);z-index:26;padding:10px 18px;border-radius:10px;border:0;background:#d8323b;color:#fff;font:700 15px system-ui,sans-serif;display:none;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.35)";
    this.joinBtn.onclick = () => { if (this.canJoin()) this.onJoin?.(); }; document.body.append(this.joinBtn);
  }
  canJoin() { return !this.quiet && this.st === "run" && !this.player && this.t < 40; }
  /* le joueur a fini les mini-jeux : il devient un concurrent (dossard jaune) dont le temps vient de son niveau et de ses tirs */
  addPlayer(res) {
    if (this.player || this.st !== "run" || !res) return;
    const pi = this.piste; let sf = 0; for (const s of pi.slope) sf += 0.8 + 2.5 * clamp(s, -0.1, 0.3); sf /= pi.slope.length || 1;
    const miss = res.miss.reduce((a, b) => a + b, 0), shoot = res.miss.reduce((a, m) => a + 4 + 3.5 * m, 0), tp = pi.len / ((8 + 3.5 * res.skill) * sf) + shoot, n = this.racers.length;
    const r = { bib: n + 1, name: "Toi", s: 0, startAt: 45 + Math.floor(n / 2) * 6 + 3, base: 0, acc: 0, next: 2, shoot: 0, miss, fin: false, time: 0, lane: 0, hue: 0.14, scripted: true, tp, player: true };
    this.racers.push(r); this.player = r; this.rb.count = this.rh.count = n + 1;
    this.col.setHSL(0.14, 1, 0.5); this.rb.setColorAt(n, this.col); this.col.set(0xf0c8a0); this.rh.setColorAt(n, this.col); this.rb.instanceColor.needsUpdate = this.rh.instanceColor.needsUpdate = true;
    this.say(`🎿 Tu es inscrit : dossard n°${r.bib} (jaune), ${miss} cible(s) ratée(s). Bonne course !`);
  }
  say(m) { if (!this.quiet) this.onToast?.(m); }
  sfx(n, g) { if (!this.quiet) this.onSfx?.(n, g); }
  get running() { return this.st !== "idle"; }
  reset() { this.finishUp(true); this.res = []; this.renderResults?.(); }

  /* ---- Horloge du jeu : annonce 30 min avant, lance à l'heure ---- */
  minuteTick(min, ctx) {
    const c = this.cfg; if (!c.on || this.st !== "idle") return;
    if (min === c.time - 30 && ctx.open && this.getCourses().length) this.say(`🏁 Biathlon dans 30 minutes (${hhmm(c.time)}).`);
    if (min !== c.time) return;
    if (!ctx.open) return this.say("🏁 Course annulée : le domaine est fermé à cette heure.");
    if (ctx.storm) return this.say("🏁 Course reportée à demain : tempête.");
    const e = this.begin(); if (e) this.say("🏁 Course annulée : " + e);
  }

  /* ---- Début ---- */
  begin(opts = {}) {
    if (this.st !== "idle") return "une course est déjà en cours."; const demo = !!opts.demo;
    const cs = this.getCourses(); const c = cs[this.cfg.course - 1] || cs[0];
    if (!c) return "construis d'abord un biathlon (Équipements → Courses → Biathlon).";
    const p = c.piste, n = demo ? 12 : SIZES[this.cfg.size] || 16, crowd = demo ? Math.min(c.seats.length, 150) : Math.min(this.cfg.crowd, MAXS, c.seats.length + 40), cost = 2000 + 60 * n + 5 * crowd;
    this.quiet = demo; this.speedK = demo ? 2.6 : 1;
    if (!demo && this.onSpend && !this.onSpend("Courses", cost, "Organisation de la course")) return "pas assez d'argent (" + cost + " €).";
    this.course = c; this.piste = p; this.wasClosed = !!p.closed; p.closed = true; this.t = 0; this.res = []; this.st = "run"; this.n = n; this.crowdN = crowd;
    this.buildRacers(n); if (demo) this.racers.forEach((q, k) => (q.startAt = 1 + k * 1.4)); this.buildCrowd(); this.root.visible = true;
    this.say(`🏁 Biathlon sur ${p.name} : ${n} concurrents, ${crowd} spectateurs. La piste est fermée au public.`); this.sfx("toast"); this.renderResults?.();
    return null;
  }
  yawOf(tx, tz) { return Math.atan2(-tz, tx); }
  buildRacers(n) {
    const names = [...NAMES].sort(() => Math.random() - 0.5), order = [...Array(n).keys()].sort(() => Math.random() - 0.5);
    this.racers = order.map((b, k) => ({ bib: b + 1, name: names[k % names.length], s: 0, startAt: 45 + k * 6, base: rnd(8, 11.5), acc: rnd(0.55, 0.92), next: 0, shoot: 0, miss: 0, fin: false, time: 0, lane: rnd(-4, 4), hue: (b / n) }));
    this.rb.count = this.rh.count = n;
    this.racers.forEach((r) => { this.col.setHSL(r.hue, 0.85, 0.5); this.rb.setColorAt(r.bib - 1, this.col); this.col.set(0xf0c8a0); this.rh.setColorAt(r.bib - 1, this.col); });
    this.rb.instanceColor.needsUpdate = this.rh.instanceColor.needsUpdate = true;
  }
  buildCrowd() {
    const n = this.crowdN, P = this.piste.path, N = P.length - 1, pi = this.piste, seats = [...this.course.seats].sort(() => Math.random() - 0.5); this.crowd = [];
    for (let k = 0; k < n; k++) {
      if (k < seats.length) { const s = seats[k]; this.crowd.push({ x: s.x, z: s.z, y: s.y, ph: rnd(0, 6.28), yaw: s.yaw, seated: true }); }
      else {
        const rr = Math.random(), f = rr < 0.6 ? rnd(0.93, 1) : rr < 0.8 ? RANGES[Math.random() < 0.5 ? 0 : 1] + rnd(-0.04, 0.04) : rnd(0.03, 0.95);
        const i = clamp(Math.round(f * N), 0, N), side = Math.random() < 0.5 ? -1 : 1, off = side * (PW / 2 + 1.5 + Math.random() * 5);
        let x = P[i].x + pi.nx[i] * off, z = P[i].z + pi.nz[i] * off;
        if (side > 0 && RANGES.some((q) => Math.abs(i - q * N) < 4)) { x = P[i].x - pi.nx[i] * Math.abs(off); z = P[i].z - pi.nz[i] * Math.abs(off); }
        this.crowd.push({ x, z, y: this.h(x, z), ph: rnd(0, 6.28), yaw: Math.atan2(P[i].x - x, P[i].z - z) });
      }
      this.col.setHSL(Math.random(), 0.7, 0.5); this.sb.setColorAt(k, this.col); this.col.set(0xf0c8a0); this.sh.setColorAt(k, this.col);
    }
    this.sb.count = this.sh.count = n; this.sb.instanceColor.needsUpdate = this.sh.instanceColor.needsUpdate = true;
  }

  /* ---- Mise à jour à chaque image (temps du jeu) ---- */
  update(dt) {
    if (this.st === "idle" || this.hold) return; this.t += dt;
    const pi = this.piste, P = pi.path, N = P.length - 1, L = pi.len, d = this.d; let lead = null, fin = 0;
    if (this.st === "run") for (const r of this.racers) {
      if (r.fin) continue;
      if (r.scripted) { if (this.t >= r.startAt) { const el = this.t - r.startAt; r.s = Math.min(L, (L * el) / r.tp); if (el >= r.tp) { r.s = L; r.fin = true; r.time = r.tp; this.res.push(r); this.sfx("cheer", 0.7); } } }
      else if (this.t >= r.startAt) {
        if (r.shoot > 0) { r.shoot -= dt; if (r.shoot <= 0) this.sfx("shot", 0.5); }
        else {
          const i = clamp(Math.floor(r.s / pi.ds), 0, N - 1), v = r.base * this.speedK * (0.8 + 2.5 * clamp(pi.slope[i], -0.1, 0.3));
          r.s += v * dt;
          if (r.next < RANGES.length && r.s >= RANGES[r.next] * L) { r.next++; let m = 0; for (let k = 0; k < 5; k++) if (Math.random() > r.acc) m++; r.miss += m; r.shoot = (4 + m * 3.5) / this.speedK; this.sfx("shot", 0.6); }
          if (r.s >= L) { r.s = L; r.fin = true; r.time = this.t - r.startAt; this.res.push(r); this.sfx("cheer", 0.7); }
        }
      }
    }
    for (const r of this.racers) {
      const f = clamp(r.s / pi.ds, 0, N), i = Math.floor(f), j = Math.min(N, i + 1), u = f - i;
      const x = P[i].x + (P[j].x - P[i].x) * u + (pi.nx[i] * r.lane) * 0.6, z = P[i].z + (P[j].z - P[i].z) * u + (pi.nz[i] * r.lane) * 0.6;
      const yw = Math.atan2(P[j].x - P[i].x || 0.001, P[j].z - P[i].z || 0.001), lean = r.shoot > 0 ? 0.25 : 0;
      d.position.set(x, this.h(x, z) + 0.5, z); d.rotation.set(lean, yw, 0); d.scale.setScalar(1); d.updateMatrix();
      this.rb.setMatrixAt(r.bib - 1, d.matrix); this.rh.setMatrixAt(r.bib - 1, d.matrix);
      if (r.fin) fin++; else if (this.t >= r.startAt && (!lead || r.s > lead.s)) lead = r;
    }
    this.rb.instanceMatrix.needsUpdate = this.rh.instanceMatrix.needsUpdate = true;
    const excite = this.st === "run" && this.racers.some((r) => this.t >= r.startAt && !r.fin) ? 1 : 0.25;
    this.crowd.forEach((c, k) => { d.position.set(c.x, c.y + Math.abs(Math.sin(this.t * 4 + c.ph)) * (c.seated ? 0.12 : 0.35) * excite, c.z); d.rotation.set(0, c.yaw, 0); d.updateMatrix(); this.sb.setMatrixAt(k, d.matrix); this.sh.setMatrixAt(k, d.matrix); });
    this.sb.instanceMatrix.needsUpdate = this.sh.instanceMatrix.needsUpdate = true;
    if (this.st === "run" && fin === this.racers.length) this.finishRace();
    else if (this.st === "done" && this.t - this.doneAt > 90) this.finishUp(false);
    this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.25; this.drawHud(lead, fin); }
  }
  drawHud(lead, fin) {
    if (this.st === "idle" || this.quiet) { this.hud.style.display = "none"; this.joinBtn.style.display = "none"; return; }
    this.hud.style.display = "block"; this.joinBtn.style.display = this.canJoin() ? "block" : "none";
    if (this.st === "done") { const w = this.res.slice(0, 3).map((r, i) => `${["🥇", "🥈", "🥉"][i]} ${r.name}`).join("  "); this.hud.textContent = "🏁 Arrivée · " + w; return; }
    const first = Math.min(...this.racers.map((r) => r.startAt)), wait = first - this.t;
    this.hud.textContent = wait > 0 ? `🏁 Biathlon · ${this.piste.name} · départ dans ${Math.ceil(wait)} s` : `🏁 Biathlon · ${this.piste.name} · en tête : ${lead ? lead.name + " (n°" + lead.bib + ")" : "—"} · ${fin}/${this.racers.length} arrivés`;
  }
  finishRace() {
    if (this.quiet) { this.st = "done"; this.doneAt = this.t; return; }
    this.st = "done"; this.doneAt = this.t; this.res.sort((a, b) => a.time - b.time);
    const w = this.res[0], gain = 500 * this.racers.length + 14 * this.crowd.length + 800;
    this.onEarn?.("Courses", gain); this.sfx("cheer", 1);
    let mine = ""; if (this.player) { const rk = this.res.indexOf(this.player) + 1, prize = [3000, 1500, 800][rk - 1] || 0; if (prize) this.onEarn?.("Courses", prize); mine = ` Toi : ${rk}${rk === 1 ? "er" : "e"} sur ${this.res.length} en ${fmtT(this.player.time)}${prize ? `, prime +${prize.toLocaleString("fr-FR")} €` : ""}.`; }
    this.say(`🏆 ${w.name} (n°${w.bib}) gagne le biathlon en ${fmtT(w.time)} !${mine} Billetterie et sponsors : +${gain.toLocaleString("fr-FR")} €.`); this.renderResults?.();
  }
  finishUp(silent) {
    this.player = null; this.hold = false; this.joinBtn.style.display = "none"; this.quiet = false; this.speedK = 1;
    if (this.st === "idle") return; this.st = "idle"; this.root.visible = false; this.course = null; this.racers = []; this.crowd = []; this.rb.count = this.rh.count = this.sb.count = this.sh.count = 0;
    if (this.piste && !this.wasClosed) this.piste.closed = false; this.hud.style.display = "none"; if (!silent) this.say("La piste rouvre au public."); this.piste = null;
  }

  /* ---- Interface dans l'app Gestion ---- */
  buildUI(host, jump) {
    const box = document.createElement("div"); box.style.cssText = "margin-top:14px;padding-top:10px;border-top:1px solid rgba(255,255,255,.15)"; this.jump = jump;
    const row = (label, el, val) => { const r = document.createElement("div"); r.className = "prow"; r.style.cssText = "display:flex;gap:8px;align-items:center;margin:6px 0;flex-wrap:wrap"; const l = document.createElement("span"); l.textContent = label; l.style.minWidth = "120px"; r.append(l, el); if (val) r.append(val); box.append(r); return r; };
    const h = document.createElement("h3"); h.textContent = "🏁 Courses (biathlon)"; box.append(h);
    const on = document.createElement("input"); on.type = "checkbox"; on.onchange = () => (this.cfg.on = on.checked); row("Course chaque jour", on);
    const tm = document.createElement("input"); tm.type = "range"; tm.min = 600; tm.max = 1200; tm.step = 15; const tv = document.createElement("b"); tm.oninput = () => { this.cfg.time = +tm.value; tv.textContent = hhmm(this.cfg.time); }; row("Heure", tm, tv);
    const sz = document.createElement("select"); [["petite", "Petite (8 concurrents)"], ["moyenne", "Moyenne (16)"], ["grande", "Grande (30)"]].forEach(([v, t]) => sz.append(new Option(t, v))); sz.onchange = () => (this.cfg.size = sz.value); row("Taille", sz);
    const cr = document.createElement("input"); cr.type = "range"; cr.min = 0; cr.max = MAXS; cr.step = 10; const cv = document.createElement("b"); cr.oninput = () => { this.cfg.crowd = +cr.value; cv.textContent = cr.value; }; row("Spectateurs", cr, cv); const cap = document.createElement("span"); cap.style.cssText = "opacity:.7;font-size:12px"; box.lastChild.append(cap);
    const ps = document.createElement("select"); ps.onchange = () => { this.cfg.course = +ps.value; this.refreshUI(); }; row("Biathlon", ps);
    const go = document.createElement("button"); go.className = "btn"; go.textContent = "▶ Lancer la course maintenant"; go.onclick = () => { const e = this.begin(); if (e) this.say("🏁 " + e); this.refreshUI(); };
    const see = document.createElement("button"); see.className = "btn"; see.textContent = "🎥 Voir la piste"; see.onclick = () => { const cs = this.getCourses(), p = this.piste || (cs[this.cfg.course - 1] || cs[0])?.piste; if (p) this.jump?.(p); else this.say("Aucun biathlon construit."); };
    const bt = document.createElement("div"); bt.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"; bt.append(go, see); box.append(bt);
    const info = document.createElement("p"); info.style.cssText = "opacity:.7;font-size:12px;margin:4px 0"; info.textContent = "Construis le biathlon dans Équipements → Courses. La piste est fermée au public pendant l'épreuve. Coût : 2 000 € + 60 €/concurrent + 5 €/spectateur. Recettes : billetterie et sponsors."; box.append(info);
    const res = document.createElement("div"); res.style.cssText = "font-size:13px"; box.append(res); host.append(box);
    this.renderResults = () => { res.replaceChildren(); if (!this.res.length) return; const t = document.createElement("div"); t.innerHTML = "<b>Dernier classement</b>" + this.res.slice(0, 10).map((r, i) => `<div>${i + 1}. n°${r.bib} ${r.name} · ${fmtT(r.time)} · ${r.miss} raté${r.miss > 1 ? "s" : ""}</div>`).join(""); res.append(t); };
    this.refreshUI = () => {
      on.checked = this.cfg.on; tm.value = this.cfg.time; tv.textContent = hhmm(this.cfg.time); sz.value = this.cfg.size; cr.value = this.cfg.crowd; cv.textContent = this.cfg.crowd;
      const ls = this.getCourses(); ps.replaceChildren(new Option(ls.length ? "Automatique (le premier)" : "Aucun biathlon construit", 0)); ls.forEach((c, k) => ps.append(new Option(`Biathlon · ${c.piste.name} · ${c.gradins} gradin(s)`, k + 1))); ps.value = this.cfg.course; if (ps.value !== String(this.cfg.course)) { this.cfg.course = 0; ps.value = 0; }
      const cc = ls[this.cfg.course - 1] || ls[0], mx = cc ? Math.min(MAXS, cc.seats.length + 40) : 40; cr.max = mx; if (this.cfg.crowd > mx) this.cfg.crowd = mx; cr.value = this.cfg.crowd; cv.textContent = this.cfg.crowd; cap.textContent = cc ? `max ${mx} (gradins)` : "";
      go.disabled = this.st !== "idle" || !ls.length; this.renderResults();
    };
    this.refreshUI();
  }
}
const hhmm = (v) => String(Math.floor(v / 60)).padStart(2, "0") + ":" + String(v % 60).padStart(2, "0");
const fmtT = (s) => Math.floor(s / 60) + " min " + String(Math.round(s % 60)).padStart(2, "0") + " s";

/* Parcours de biathlon construit : arches de départ (verte) et d'arrivée (rouge), 2 stands de tir, gradins (39 places chacun) près de l'arrivée */
export function buildCourseVisuals(piste, h, gradins) {
  const g = new THREE.Group(), seats = [], P = piste.path, N = P.length - 1, yawOf = (tx, tz) => Math.atan2(-tz, tx);
  const arch = (i, col) => {
    const q = P[i], nx = piste.nx[i], nz = piste.nz[i], a = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: col });
    for (const s of [-1, 1]) { const x = q.x + nx * s * (PW / 2 + 0.5), z = q.z + nz * s * (PW / 2 + 0.5), post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 5, 6), m); post.position.set(x, h(x, z) + 2.5, z); a.add(post); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(PW + 1.6, 0.8, 0.3), m); beam.position.set(q.x, h(q.x, q.z) + 5, q.z); beam.rotation.y = Math.atan2(-nz, nx); a.add(beam); return a;
  };
  if (piste.ribbon) {                                   // piste de biathlon dédiée : ruban de neige damée + bords bleus
    const strip = (off, w, col, dy) => {
      const pos = [], idx = []; P.forEach((q, i) => { const cx = q.x + piste.nx[i] * off, cz = q.z + piste.nz[i] * off, lx = cx - piste.nx[i] * w / 2, lz = cz - piste.nz[i] * w / 2, rx = cx + piste.nx[i] * w / 2, rz = cz + piste.nz[i] * w / 2; pos.push(lx, h(lx, lz) + dy, lz, rx, h(rx, rz) + dy, rz); if (i) { const k = (i - 1) * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } });
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); o.receiveShadow = true; return o;
    };
    g.add(strip(0, 10, 0xeef4fb, 0.12), strip(-5, 0.6, 0x2f6fd0, 0.16), strip(5, 0.6, 0x2f6fd0, 0.16));
  }
  g.add(arch(0, piste.loop ? 0xd8323b : 0x2a8d3f)); if (!piste.loop) g.add(arch(N, 0xd8323b));
  for (const f of RANGES) {
    const i = Math.round(f * N), q = P[i], nx = piste.nx[i], nz = piste.nz[i], tx = nz, tz = -nx, s = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 0.4), new THREE.MeshStandardMaterial({ color: 0x20252e })); wall.position.y = 0.6; s.add(wall);
    for (let k = 0; k < 5; k++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 14), new THREE.MeshBasicMaterial({ color: k % 2 ? 0xffffff : 0xd8323b })); t.rotation.x = Math.PI / 2; t.position.set(-3.2 + k * 1.6, 1.5, -0.3); s.add(t); }
    const off = PW / 2 + 4, x = q.x + nx * off, z = q.z + nz * off; s.position.set(x, h(x, z), z); s.rotation.y = yawOf(tx, tz); g.add(s);
  }
  const stone = new THREE.MeshStandardMaterial({ color: 0x8a94a3, roughness: 0.9 });
  for (let k = 0; k < gradins; k++) {
    const f = Math.max(0.5, 1 - 0.035 - 0.05 * Math.floor(k / 2)), i = Math.round(f * N), q = P[i], nx = piste.nx[i], nz = piste.nz[i], tx = nz, tz = -nx, side = k % 2 ? 1 : -1;
    const o = PW / 2 + 2.5, x = q.x + nx * side * o, z = q.z + nz * side * o, gr = new THREE.Group();
    for (let rw = 0; rw < 3; rw++) { const hh = 0.6 * (rw + 1), b = new THREE.Mesh(new THREE.BoxGeometry(10, hh, 1.2), stone); b.position.set(0, hh / 2, 0.6 + rw * 1.2); gr.add(b); }
    gr.position.set(x, h(x, z), z); gr.rotation.y = yawOf(tx, tz) + (side < 0 ? Math.PI : 0); g.add(gr); gr.updateMatrixWorld(true);
    for (let rw = 0; rw < 3; rw++) for (let sI = 0; sI < 13; sI++) { const v = gr.localToWorld(new THREE.Vector3(-4.5 + sI * 0.75, 0.6 * (rw + 1), 0.6 + rw * 1.2)); seats.push({ x: v.x, y: v.y, z: v.z, yaw: Math.atan2(q.x - v.x, q.z - v.z) }); }
  }
  return { group: g, seats };
}
