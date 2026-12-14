/* Mini-jeux du biathlon : slalom (3 tronçons), tir (2 stands, 5 cibles), sprint final. Résultat : un niveau de 0 à 1 + les cibles ratées. */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), VMAX = 520, VMIN = 150;
const STAGES = [
  { k: "ski", n: 8, t: "Ski · tronçon 1/3" }, { k: "shoot", t: "Tir · stand 1/2" },
  { k: "ski", n: 7, t: "Ski · tronçon 2/3" }, { k: "shoot", t: "Tir · stand 2/2" },
  { k: "ski", n: 5, t: "Ski · dernier tronçon" }, { k: "sprint", t: "Sprint final" },
];
export class MiniGame {
  play() {
    return new Promise((resolve) => {
      const cv = document.createElement("canvas"); cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:80;touch-action:none;cursor:crosshair";
      const ctx = cv.getContext("2d"); document.body.append(cv);
      const quit = document.createElement("button"); quit.textContent = "✕ Abandonner"; quit.style.cssText = "position:fixed;top:12px;right:12px;z-index:81;padding:8px 12px;border-radius:8px;border:0;background:#d8323b;color:#fff;font:600 14px system-ui";
      document.body.append(quit);
      let W = 0, H = 0, done = false, raf = 0, last = performance.now(), t = 0, si = -1, S = { k: "intro" }, trans = 0;
      const res = { gates: 0, total: 0, vs: [], miss: [], taps: 0 }, keys = new Set(), ptr = { x: 0, y: 0, down: false };
      const resize = () => { const d = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
      resize(); ptr.x = W / 2; ptr.y = H * 0.45; addEventListener("resize", resize);
      const trackW = () => Math.min(W * 0.92, 620), tsp = () => Math.min(W / 5.5, 120), tr = () => clamp(W / 22, 18, 30);
      const sway = () => ({ x: Math.sin(t * 1.9) * 24, y: Math.cos(t * 2.6) * 20 });

      const init = (i) => {
        const st = STAGES[i]; S = { k: st.k, title: st.t, t: 0 };
        if (st.k === "ski") { const w = trackW(), lim = w / 2 - 75 - 20; S.v = 240; S.dist = 0; S.px = 0; S.flash = 0; S.vsum = 0; S.gates = Array.from({ length: st.n }, (_, k) => ({ y: 300 + k * 260, cx: (Math.random() * 2 - 1) * lim * 0.9, gap: 150, done: false, ok: false })); S.end = 300 + st.n * 260 + 120; }
        if (st.k === "shoot") { S.hits = [false, false, false, false, false]; S.shots = 0; S.time = 18; S.endAt = 0; S.marks = []; }
        if (st.k === "sprint") { S.time = 6; S.taps = 0; }
      };
      const next = () => { si++; if (si >= STAGES.length) return finish(); S = { k: "trans", title: STAGES[si].t }; trans = 1.1; };
      const finish = () => {
        const pass = res.total ? res.gates / res.total : 0, sp = res.vs.length ? res.vs.reduce((a, b) => a + b, 0) / res.vs.length : 0, spr = clamp(res.taps / 36, 0, 1);
        const skill = clamp(0.1 + 0.55 * pass + 0.25 * clamp(sp / 0.8, 0, 1) + 0.1 * spr, 0, 1);
        S = { k: "end", skill, miss: [...res.miss] }; setTimeout(() => close({ skill, miss: [...res.miss], gates: res.gates, total: res.total, taps: res.taps }), 1700);
      };
      const act = () => {
        if (S.k === "intro") { next(); return; }
        if (S.k === "shoot" && S.shots < 5 && !S.endAt) {
          S.shots++; const c = { x: ptr.x + sway().x, y: ptr.y + sway().y }; let hit = -1;
          S.hits.forEach((h, i) => { if (!h && Math.hypot(c.x - (W / 2 + (i - 2) * tsp()), c.y - H * 0.42) < tr()) hit = i; });
          if (hit >= 0) S.hits[hit] = true; S.marks.push({ x: c.x, y: c.y, hit: hit >= 0 }); if (S.shots >= 5) S.endAt = S.t + 0.9;
        }
        if (S.k === "sprint") S.taps++;
      };
      const step = (dt) => {
        if (S.k === "trans") { trans -= dt; if (trans <= 0) init(si); return; }
        if (S.k === "ski") {
          S.t += dt; const w = trackW(), ax = (keys.has("arrowright") || keys.has("d") ? 1 : 0) - (keys.has("arrowleft") || keys.has("q") || keys.has("a") ? 1 : 0);
          S.px += ax * w * 0.9 * dt; if (ptr.down) S.px += (ptr.x - W / 2 - S.px) * Math.min(1, dt * 9); S.px = clamp(S.px, -w / 2 + 20, w / 2 - 20);
          S.dist += S.v * dt; S.vsum += S.v * dt;
          for (const g of S.gates) if (!g.done && S.dist >= g.y) { g.done = true; g.ok = Math.abs(S.px - g.cx) < g.gap / 2 - 10; res.total++; if (g.ok) { res.gates++; S.v = Math.min(VMAX, S.v * 1.07); } else { S.v = Math.max(VMIN, S.v * 0.72); S.flash = 0.4; } }
          S.flash = Math.max(0, S.flash - dt);
          if (S.dist >= S.end) { res.vs.push(S.vsum / S.dist / VMAX); next(); }
        } else if (S.k === "shoot") { S.t += dt; if (S.t >= S.time || (S.endAt && S.t >= S.endAt)) { res.miss.push(5 - S.hits.filter(Boolean).length); next(); } }
        else if (S.k === "sprint") { S.t += dt; if (S.t >= S.time) { res.taps = S.taps; next(); } }
      };
      const text = (s, x, y, size = 20, col = "#10202e", al = "center") => { ctx.font = `700 ${size}px system-ui,sans-serif`; ctx.fillStyle = col; ctx.textAlign = al; ctx.fillText(s, x, y); };
      const draw = () => {
        const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#cfe3f6"); g.addColorStop(1, "#f4f9ff"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        if (S.k === "intro") { text("🎿 Biathlon : à toi de jouer !", W / 2, H * 0.3, 28); ["Ski : passe entre les piquets (← → ou glisse le doigt)", "Tir : vise les 5 cibles, clique ou Espace pour tirer (le viseur bouge)", "Sprint : tape le plus vite possible à l'arrivée", "Plus tu es bon, meilleur sera ton temps."].forEach((l, i) => text(l, W / 2, H * 0.4 + i * 30, 16, "#25405a")); text("Clique ou appuie sur Espace pour partir", W / 2, H * 0.72, 20, "#d8323b"); return; }
        if (S.k === "trans") { text(S.title, W / 2, H * 0.45, 32); text("Prépare-toi…", W / 2, H * 0.52, 18, "#25405a"); return; }
        if (S.k === "end") { text("🏁 Départ de la course !", W / 2, H * 0.42, 30); text(`Niveau ${Math.round(S.skill * 100)} % · ${S.miss.reduce((a, b) => a + b, 0)} cible(s) ratée(s)`, W / 2, H * 0.5, 18, "#25405a"); return; }
        text(S.title, W / 2, 34, 20);
        if (S.k === "ski") {
          const w = trackW(), py = H * 0.75; ctx.fillStyle = "#ffffff"; ctx.fillRect(W / 2 - w / 2, 0, w, H); ctx.fillStyle = "#b9cfe4"; ctx.fillRect(W / 2 - w / 2 - 4, 0, 4, H); ctx.fillRect(W / 2 + w / 2, 0, 4, H);
          for (let k = -1; k < H / 60 + 1; k++) { const y = ((k * 60 + S.dist) % (H + 60)); ctx.fillStyle = "#e3eef9"; ctx.fillRect(W / 2 - w / 2 + 30, H - y, 6, 14); ctx.fillRect(W / 2 + w / 2 - 36, H - y, 6, 14); }
          for (const gt of S.gates) { const y = py - (gt.y - S.dist); if (y < -20 || y > H + 20) continue; const cx = W / 2 + gt.cx; ctx.fillStyle = gt.done ? (gt.ok ? "#2a8d3f" : "#d8323b") : "#1f6fe0"; ctx.fillRect(cx - gt.gap / 2 - 5, y - 12, 10, 24); ctx.fillStyle = gt.done ? (gt.ok ? "#2a8d3f" : "#d8323b") : "#d8323b"; ctx.fillRect(cx + gt.gap / 2 - 5, y - 12, 10, 24); }
          const x = W / 2 + S.px; ctx.fillStyle = S.flash ? "#d8323b" : "#1b2a3a"; ctx.beginPath(); ctx.moveTo(x, py - 22); ctx.lineTo(x - 13, py + 16); ctx.lineTo(x + 13, py + 16); ctx.closePath(); ctx.fill(); ctx.fillStyle = "#f0c8a0"; ctx.beginPath(); ctx.arc(x, py - 24, 7, 0, 7); ctx.fill();
          text(`${Math.round(S.v * 0.1)} km/h`, 16, 34, 18, "#10202e", "left"); text(`Piquets : ${res.gates}/${res.total}`, 16, 58, 14, "#25405a", "left");
        } else if (S.k === "shoot") {
          for (let i = 0; i < 5; i++) { const x = W / 2 + (i - 2) * tsp(), y = H * 0.42; ctx.fillStyle = S.hits[i] ? "#10202e" : "#fff"; ctx.beginPath(); ctx.arc(x, y, tr(), 0, 7); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = "#d8323b"; ctx.stroke(); }
          for (const m of S.marks) { ctx.fillStyle = m.hit ? "#2a8d3f" : "#d8323b"; ctx.beginPath(); ctx.arc(m.x, m.y, 4, 0, 7); ctx.fill(); }
          const c = { x: ptr.x + sway().x, y: ptr.y + sway().y }; ctx.strokeStyle = "#10202e"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x, c.y, 14, 0, 7); ctx.moveTo(c.x - 22, c.y); ctx.lineTo(c.x + 22, c.y); ctx.moveTo(c.x, c.y - 22); ctx.lineTo(c.x, c.y + 22); ctx.stroke();
          text(`Balles : ${5 - S.shots} · Touchées : ${S.hits.filter(Boolean).length}/5 · ${Math.max(0, Math.ceil(S.time - S.t))} s`, W / 2, H * 0.7, 18, "#25405a");
        } else if (S.k === "sprint") {
          text("TAPE ! (clic, doigt ou Espace)", W / 2, H * 0.38, 26, "#d8323b"); text(String(S.taps), W / 2, H * 0.5, 64); ctx.fillStyle = "#b9cfe4"; ctx.fillRect(W / 2 - 150, H * 0.58, 300, 16); ctx.fillStyle = "#d8323b"; ctx.fillRect(W / 2 - 150, H * 0.58, 300 * clamp(S.t / S.time, 0, 1), 16);
        }
      };
      const frame = (now) => { if (done) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; step(dt); draw(); raf = requestAnimationFrame(frame); };
      const HANDLED = ["arrowleft", "arrowright", "q", "a", "d", " ", "enter", "escape"];
      const kd = (e) => { const k = e.key.toLowerCase(); if (!HANDLED.includes(k)) return; e.preventDefault(); e.stopPropagation(); if (k === "escape") return close(null); if (!keys.has(k) && (k === " " || k === "enter")) act(); keys.add(k); };
      const ku = (e) => { keys.delete(e.key.toLowerCase()); };
      const pd = (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.down = true; act(); }, pm = (e) => { ptr.x = e.clientX; ptr.y = e.clientY; }, pu = () => { ptr.down = false; };
      const close = (r) => { if (done) return; done = true; cancelAnimationFrame(raf); removeEventListener("keydown", kd, true); removeEventListener("keyup", ku, true); removeEventListener("resize", resize); cv.remove(); quit.remove(); resolve(r); };
      addEventListener("keydown", kd, true); addEventListener("keyup", ku, true);
      cv.addEventListener("pointerdown", pd); cv.addEventListener("pointermove", pm); cv.addEventListener("pointerup", pu); quit.onclick = () => close(null);
      raf = requestAnimationFrame(frame);
    });
  }
}
