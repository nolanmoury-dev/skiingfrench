/* Tutoriel guidé : tout est assombri sauf la zone à cliquer (cadre jaune + flèche), le reste de l'écran est bloqué.
   Chaque étape : get() → { el | rect, text } (où cliquer), ok() → étape réussie, requires() → l'étape est encore possible (sinon on revient en arrière).
   Une étape « info » (info: "Libellé du bouton") attend un clic sur son bouton au lieu d'une action. */
export class Tuto {
  constructor(steps, onEnd) { this.steps = steps; this.onEnd = onEnd; this.i = 0; this.active = false; this.infoDone = new Set(); this.build(); }
  build() {
    const r = (this.root = document.createElement("div")); r.id = "tuto"; r.className = "tuto hidden";
    r.innerHTML = '<div class="tu-d" data-s="t"></div><div class="tu-d" data-s="b"></div><div class="tu-d" data-s="l"></div><div class="tu-d" data-s="r"></div><div class="tu-ring"></div><div class="tu-arrow">▼</div>' +
      '<div class="tu-bub"><b class="tu-n"></b><p class="tu-p"></p><div class="tu-btns"><button class="btn go tu-ok hidden"></button><button class="btn ghost tu-skip">Passer le tutoriel</button></div></div>';
    document.body.append(r);
    const q = (s) => r.querySelector(s);
    this.d = Object.fromEntries([...r.querySelectorAll(".tu-d")].map((e) => [e.dataset.s, e]));
    this.ring = q(".tu-ring"); this.arrow = q(".tu-arrow"); this.bub = q(".tu-bub"); this.n = q(".tu-n"); this.p = q(".tu-p"); this.okb = q(".tu-ok");
    q(".tu-skip").onclick = () => this.stop(true);
    this.okb.onclick = () => { this.infoDone.add(this.i); };
  }
  start() { this.i = 0; this.infoDone.clear(); this.active = true; this.root.classList.remove("hidden"); this.steps[0].enter?.(); this.loop(); }
  stop(skipped) { if (!this.active) return; this.active = false; this.root.classList.add("hidden"); cancelAnimationFrame(this.raf); this.onEnd?.(!!skipped); }
  loop = () => {
    if (!this.active) return;
    const S = this.steps;
    for (let g = 0; g < 4 && this.i > 0 && S[this.i].requires && !S[this.i].requires(); g++) { this.i--; this.infoDone.delete(this.i); S[this.i].enter?.(); }      // l'action a été annulée : on revient à l'étape d'avant
    while (this.i < S.length && (S[this.i].info ? this.infoDone.has(this.i) : S[this.i].ok())) { this.i++; if (this.i < S.length) S[this.i].enter?.(); }
    if (this.i >= S.length) { this.stop(false); return; }
    this.draw(S[this.i]); this.raf = requestAnimationFrame(this.loop);
  };
  draw(st) {
    const W = innerWidth, H = innerHeight, g = st.get?.() || {};
    let rc = g.rect || null;
    if (g.el) { const b = g.el.getBoundingClientRect(); if (b.width > 0 && b.height > 0) rc = { x: b.left, y: b.top, w: b.width, h: b.height }; }
    this.n.textContent = `Étape ${this.i + 1} / ${this.steps.length}`; this.p.textContent = g.text || st.text || "";
    this.okb.classList.toggle("hidden", !st.info); if (st.info) this.okb.textContent = st.info;
    const set = (k, x, y, w, h) => { const s = this.d[k].style; s.left = x + "px"; s.top = y + "px"; s.width = Math.max(0, w) + "px"; s.height = Math.max(0, h) + "px"; };
    const bw = Math.min(340, W - 16);
    this.bub.style.width = bw + "px";
    if (!rc) {                                                                      // pas de zone : tout est sombre, bulle au centre
      set("t", 0, 0, W, H); set("b", 0, 0, 0, 0); set("l", 0, 0, 0, 0); set("r", 0, 0, 0, 0);
      this.ring.style.display = this.arrow.style.display = "none";
      this.bub.style.left = (W - bw) / 2 + "px"; this.bub.style.top = Math.max(20, H / 2 - 110) + "px"; return;
    }
    const P = 8, x = Math.max(0, rc.x - P), y = Math.max(0, rc.y - P), w = Math.min(W, rc.x + rc.w + P) - x, h = Math.min(H, rc.y + rc.h + P) - y;
    set("t", 0, 0, W, y); set("b", 0, y + h, W, H - y - h); set("l", 0, y, x, h); set("r", x + w, y, W - x - w, h);
    Object.assign(this.ring.style, { display: "block", left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
    const cx = x + w / 2, below = y + h / 2 < H * 0.55, bh = this.bub.offsetHeight || 130;
    this.arrow.style.display = "block"; this.arrow.textContent = below ? "▲" : "▼";
    this.arrow.style.left = cx - 18 + "px"; this.arrow.style.top = below ? y + h + 4 + "px" : y - 44 + "px";
    this.bub.style.left = Math.max(8, Math.min(W - bw - 8, cx - bw / 2)) + "px";
    this.bub.style.top = Math.max(8, Math.min(H - bh - 8, below ? y + h + 48 : y - 48 - bh)) + "px";
  }
}
