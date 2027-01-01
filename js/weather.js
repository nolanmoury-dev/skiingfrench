import * as THREE from "three";

/* Météo : chaque type change la visibilité (brouillard), la luminosité, les précipitations, le vent (les remontées s'arrêtent) et la fréquentation. */
export const KINDS = {
  clair:     { label: "Ensoleillé",  t: [-2, 25], fog: [350, 1100], dark: 0,    fall: 0,    crowd: 1.1,  wind: 0 },
  nuageux:   { label: "Nuageux",     t: [-4, 20], fog: [300, 1000], dark: 0.25, fall: 0,    crowd: 0.95, wind: 0.1 },
  neige:     { label: "Chute de neige", t: [-6, 0], fog: [160, 650], dark: 0.4, fall: 0.55, crowd: 1,    wind: 0.2 },
  brouillard:{ label: "Brouillard",  t: [-3, 14], fog: [30, 250],   dark: 0.45, fall: 0,    crowd: 0.6,  wind: 0 },
  vent:      { label: "Vent fort",   t: [-5, 18], fog: [250, 900], dark: 0.2,  fall: 0,    crowd: 0.6,  wind: 0.65 },
  tempete:   { label: "Tempête de neige", t: [-12, 8], fog: [45, 300], dark: 0.65, fall: 1, crowd: 0.15, wind: 1, storm: true },
  pluie:     { label: "Pluie",       t: [0, 16],  fog: [150, 600],  dark: 0.45, fall: 0.6,  crowd: 0.55, wind: 0.2 },
  orage:     { label: "Orage",       t: [3, 17],  fog: [80, 400],   dark: 0.7,  fall: 1,    crowd: 0.15, wind: 1, storm: true },
};
const WINTER = [["clair", 40], ["nuageux", 22], ["neige", 24], ["brouillard", 8], ["vent", 2], ["tempete", 2]];
const SUMMER = [["clair", 50], ["nuageux", 22], ["pluie", 16], ["brouillard", 5], ["vent", 2], ["orage", 2]];
const lerp = (a, b, t) => a + (b - a) * t;

export class Weather {
  constructor(scene) {
    this.scene = scene; this.kind = "clair"; this.until = 0; this.manual = false;
    this.cur = { near: 350, far: 1100, dark: 0, fall: 0, wind: 0 };
    const dc = document.createElement("canvas"); dc.width = dc.height = 32; const dg = dc.getContext("2d"); dg.fillStyle = "#fff"; dg.beginPath(); dg.arc(16, 16, 14, 0, 6.3); dg.fill();
    const dot = new THREE.CanvasTexture(dc);                                      // flocons ronds, pas carrés
    /* deux couches de flocons : une serrée autour de la caméra, une très large qui couvre tout le paysage visible */
    this.layers = [{ N: 2200, B: 120, H: 70, size: 0.45 }, { N: 7000, B: 1000, H: 260, size: 1.5 }].map((L) => {
      L.pos = new Float32Array(L.N * 3); L.ph = new Float32Array(L.N);
      for (let i = 0; i < L.N; i++) { L.pos[i * 3] = Math.random() * L.B; L.pos[i * 3 + 1] = Math.random() * L.H; L.pos[i * 3 + 2] = Math.random() * L.B; L.ph[i] = Math.random() * 6.28; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(L.N * 3), 3));
      L.mat = new THREE.PointsMaterial({ map: dot, alphaTest: 0.3, color: 0xffffff, size: L.size, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true });
      L.pts = new THREE.Points(g, L.mat); L.pts.frustumCulled = false; L.pts.visible = false; scene.add(L.pts);
      return L;
    });
    this.t = 0; this.rain = false;
  }
  get def() { return KINDS[this.kind]; }
  get crowd() { return this.def.crowd; }
  get storm() { return !!this.def.storm; }
  get windK() { return this.cur.wind; }
  get windLevel() { const w = this.cur.wind; return w >= 0.9 ? 3 : w >= 0.5 ? 2 : w >= 0.15 ? 1 : 0; }      // 1 jaune · 2 orange · 3 rouge
  get dark() { return this.cur.dark; }
  label(summer) { return this.def.label + " · " + Math.round(this.def.t[summer ? 1 : 0]) + " °C"; }
  set(kind, until) { this.kind = kind; this.until = until; this.changed = true; }
  pick(summer, now) {
    const tab = summer ? SUMMER : WINTER; let r = Math.random() * 100, k = tab[0][0];
    for (const [n, w] of tab) { r -= w; if (r <= 0) { k = n; break; } }
    this.set(k, now + 150 + Math.random() * 300); this.manual = false;
  }
  update(dt, cam, now, summer) {
    if (!this.free && this.kind in KINDS && ((summer && (this.kind === "neige" || this.kind === "tempete")) || (!summer && (this.kind === "pluie" || this.kind === "orage")))) this.pick(summer, now);
    if (now >= this.until) this.pick(summer, now);
    const d = this.def, c = this.cur, k = Math.min(1, dt * 0.35);
    c.near = lerp(c.near, d.fog[0], k); c.far = lerp(c.far, d.fog[1], k); c.dark = lerp(c.dark, d.dark, k); c.fall = lerp(c.fall, d.fall, k); c.wind = lerp(c.wind, d.wind, k);
    this.scene.fog.near = c.near; this.scene.fog.far = c.far;
    const rain = this.kind === "pluie" || this.kind === "orage", on = c.fall > 0.03;
    for (const L of this.layers) L.pts.visible = on;
    if (!on) return;
    if (rain !== this.rain) { this.rain = rain; for (const L of this.layers) { L.mat.color.set(rain ? 0xa9bcd8 : 0xffffff); L.mat.size = L.size * (rain ? 0.62 : 1); L.mat.opacity = rain ? 0.7 : 0.9; } }
    const fall = rain ? 22 : 3.2 + 4 * c.wind, drift = (rain ? 3 : 2) + 16 * c.wind;
    this.t += dt;
    const wrap = (v, m) => ((v % m) + m) % m;
    for (const L of this.layers) {
      const n = Math.floor(L.N * Math.min(1, c.fall)), a = L.pts.geometry.attributes.position.array, P = L.pos, { B, H } = L;
      for (let i = 0; i < n; i++) {
        const j = i * 3;                                   // positions dans le monde, repliées autour de la caméra : la neige ne « suit » pas l'écran
        P[j + 1] = wrap(P[j + 1] - fall * dt * (0.8 + (0.4 * ((i * 7) % 5)) / 5), H);
        P[j] = wrap(P[j] + (drift + (rain ? 0 : Math.sin(this.t * 1.3 + L.ph[i]) * 1.2)) * dt, B);
        P[j + 2] = wrap(P[j + 2] + (rain ? 0 : Math.cos(this.t + L.ph[i]) * 0.8) * dt, B);
        a[j] = cam.x + wrap(P[j] - cam.x, B) - B / 2;
        a[j + 1] = cam.y - H * 0.4 + wrap(P[j + 1] - cam.y, H); a[j + 2] = cam.z + wrap(P[j + 2] - cam.z, B) - B / 2;
      }
      if (B > 500) for (let i = 0; i < n; i++) { const j = i * 3, dx = a[j] - cam.x, dy = a[j + 1] - cam.y, dz = a[j + 2] - cam.z; if (dx * dx + dy * dy + dz * dz < 3600) a[j + 1] = -999; }   // pas de gros flocons sous le nez
      L.pts.geometry.setDrawRange(0, n); L.pts.geometry.attributes.position.needsUpdate = true;
    }
  }
}
