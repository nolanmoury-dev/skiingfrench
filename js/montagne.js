
/* App « Montagne » (dernier niveau / bac à sable) : modeler le relief au doigt. */
const CELL = 5, TOOLS = [["up", "⬆️ Lever"], ["down", "⬇️ Creuser"], ["smooth", "〰️ Lisser"], ["flat", "➖ Aplanir"], ["plant", "🌲 Planter"], ["cut", "🪓 Raser"], ["cam", "✋ Caméra"]];
const SIZES = [["Petit", 25], ["Moyen", 50], ["Grand", 90]];
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Montagne {
  /* api : SIZE, canvas, blocked(x, z) → 0..1 (part modifiable), pick(ev) → {x,z}, height, refresh(box), done(), start(), toast */
  constructor(api) {
    this.api = api; this.N = Math.round(api.SIZE / CELL) + 1; this.d = new Float32Array(this.N * this.N);
    this.active = false; this.off = false; this.tool = "up"; this.r = 50; this.undo = []; this.touch = null; this.t = 0; this.box = null;
    const c = api.canvas, grab = (e) => this.active && this.tool !== "cam";
    c.addEventListener("pointerdown", (e) => {
      if (!grab()) return; e.stopImmediatePropagation(); e.preventDefault();
      if (this.touch) return; const p = api.pick(e); if (!p) return;
      try { c.setPointerCapture(e.pointerId); } catch {}
      this.touch = { id: e.pointerId, ev: { clientX: e.clientX, clientY: e.clientY }, target: api.height(p.x, p.z), old: new Map(), mask: new Map() };
    }, { capture: true });
    c.addEventListener("pointermove", (e) => { if (!grab()) return; e.stopImmediatePropagation(); if (this.touch?.id === e.pointerId) this.touch.ev = { clientX: e.clientX, clientY: e.clientY }; }, { capture: true });
    for (const n of ["pointerup", "pointercancel"]) c.addEventListener(n, (e) => { if (this.touch?.id === e.pointerId) this.end(); if (grab()) e.stopImmediatePropagation(); }, { capture: true });
    this.ui();
  }
  /* décalage de hauteur en (x, z) */
  at(x, z) {
    if (this.off) return 0;
    const N = this.N, h = this.api.SIZE / 2, u = Math.min(N - 1.001, Math.max(0, (x + h) / CELL)), v = Math.min(N - 1.001, Math.max(0, (z + h) / CELL));
    const i = u | 0, j = v | 0, a = u - i, b = v - j, d = this.d, k = j * N + i;
    return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + N] * (1 - a) + d[k + N + 1] * a) * b;
  }
  toJSON() { const out = []; this.d.forEach((v, i) => { if (Math.abs(v) > 0.05) out.push(i, Math.round(v * 10) / 10); }); return out; }
  load(a) { this.d.fill(0); this.undo = []; for (let i = 0; a && i < a.length; i += 2) this.d[a[i]] = a[i + 1]; }
  start() { this.api.start(); this.active = true; this.tool = "up"; this.bar.classList.remove("hidden"); this.mark(); this.api.toast("⛰️ Glisse le doigt sur la neige. Impossible de modeler sous les constructions."); }
  stop() { if (!this.active) return; this.end(); this.active = false; this.bar.classList.add("hidden"); this.api.done(); }
  end() {
    const t = this.touch; if (!t) return; this.touch = null;
    if (t.snap) { this.undo.push({ trees: t.snap }); if (this.undo.length > 15) this.undo.shift(); }
    else if (t.old.size) { this.undo.push(t.old); if (this.undo.length > 15) this.undo.shift(); this.flush(); this.api.refresh(null); }
    else if (t.tried && this.tool !== "plant" && this.tool !== "cut") this.api.toast("Zone protégée : enlève la piste, la remontée ou le bâtiment pour modeler ici.");
  }
  flush() { if (this.box) { this.api.refresh(this.box); this.box = null; } }
  grow(x0, z0, x1, z1) { const b = this.box; this.box = b ? { x0: Math.min(b.x0, x0), z0: Math.min(b.z0, z0), x1: Math.max(b.x1, x1), z1: Math.max(b.z1, z1) } : { x0, z0, x1, z1 }; }
  tick(dt) {
    const t = this.touch; if (!this.active || !t) return;
    const wood = this.tool === "plant" || this.tool === "cut";
    if ((this.t += dt) < (wood ? 0.25 : 0.09)) return; const step = Math.min(this.t, 0.15); this.t = 0;
    const p = this.api.pick(t.ev); if (!p) return; t.tried = true;
    if (wood) { const before = t.snap || this.api.treeState(); if (this.api.trees(this.tool, p.x, p.z, this.r)) t.snap = before; return; }
    const N = this.N, h = this.api.SIZE / 2, R = this.r, d = this.d;
    const i0 = Math.max(1, Math.floor((p.x - R + h) / CELL)), i1 = Math.min(N - 2, Math.ceil((p.x + R + h) / CELL));
    const j0 = Math.max(1, Math.floor((p.z - R + h) / CELL)), j1 = Math.min(N - 2, Math.ceil((p.z + R + h) / CELL));
    const changes = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * CELL - h, z = j * CELL - h, q = Math.hypot(x - p.x, z - p.z) / R; if (q >= 1) continue;
      const k = j * N + i; let m = t.mask.get(k); if (m === undefined) t.mask.set(k, (m = this.api.blocked(x, z)));
      const w = m * (1 - q * q) ** 2; if (w < 0.01) continue;
      let v = d[k];
      if (this.tool === "up") v += 24 * step * w;
      else if (this.tool === "down") v -= 24 * step * w;
      else if (this.tool === "flat") v += (t.target - this.api.height(x, z)) * Math.min(1, 4 * step * w);
      else { const around = (this.api.height(x - 8, z) + this.api.height(x + 8, z) + this.api.height(x, z - 8) + this.api.height(x, z + 8)) / 4; v += (around - this.api.height(x, z)) * Math.min(1, 7 * step * w); }
      changes.push(k, Math.max(-60, Math.min(110, v)));
    }
    if (!changes.length) return;
    for (let n = 0; n < changes.length; n += 2) { const k = changes[n]; if (!t.old.has(k)) t.old.set(k, d[k]); d[k] = changes[n + 1]; }
    this.grow(p.x - R - CELL, p.z - R - CELL, p.x + R + CELL, p.z + R + CELL); this.flush();
  }
  restore(map) {
    if (map.trees) return this.api.setTreeState(map.trees);
    for (const [k, v] of map) { this.d[k] = v; const x = (k % this.N) * CELL - this.api.SIZE / 2, z = Math.floor(k / this.N) * CELL - this.api.SIZE / 2; this.grow(x - CELL, z - CELL, x + CELL, z + CELL); }
    this.flush(); this.api.refresh(null);
  }
  reset() {                                     // ne touche pas au terrain sous les constructions
    const map = new Map(), h = this.api.SIZE / 2;
    this.d.forEach((v, k) => { if (v && this.api.blocked((k % this.N) * CELL - h, Math.floor(k / this.N) * CELL - h) > 0.99) map.set(k, 0); });
    const tr = this.api.treeState(), woods = tr.p.length || tr.c.length;
    if (!map.size && !woods) return this.api.toast("Rien à remettre à zéro.");
    if (woods) { this.api.setTreeState(null); this.undo.push({ trees: tr }); }
    if (!map.size) return;
    this.undo.push(new Map([...map.keys()].map((k) => [k, this.d[k]]))); this.restore(map);
  }
  ui() {
    const bar = (this.bar = document.createElement("div")); bar.className = "pbar hidden"; bar.style.cssText = "flex-wrap:wrap;justify-content:center;width:max-content;max-width:94vw;gap:6px";
    const add = (label, fn) => { const b = document.createElement("button"); b.className = "btn"; b.textContent = label; b.onclick = fn; bar.append(b); return b; };
    this.toolBtns = TOOLS.map(([id, label]) => add(label, () => { this.tool = id; this.mark(); }));
    this.sizeBtn = add("", () => { const i = SIZES.findIndex((s) => s[1] === this.r); this.r = SIZES[(i + 1) % SIZES.length][1]; this.mark(); });
    add("↩️ Annuler", () => { const m = this.undo.pop(); if (m) this.restore(m); else this.api.toast("Rien à annuler."); });
    let sure = 0; const rz = add("🗑 Zéro", () => { if (Date.now() - sure < 3000) { sure = 0; rz.textContent = "🗑 Zéro"; this.reset(); } else { sure = Date.now(); rz.textContent = "Sûr ?"; setTimeout(() => (rz.textContent = "🗑 Zéro"), 3000); } });
    add("✅ Terminer", () => this.stop());
    document.getElementById("hud").append(bar);
  }
  mark() {
    this.toolBtns.forEach((b, i) => { const on = TOOLS[i][0] === this.tool; b.style.outline = on ? "3px solid #fff" : ""; b.style.opacity = on ? "1" : ".6"; });
    this.sizeBtn.textContent = "⭕ " + SIZES.find((s) => s[1] === this.r)[0];
  }
}
