import { Flocons } from "./flocons.js";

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
    this.flocons = new Flocons(scene, null);           // moteur de neige maison
    this.t = 0; this.rain = false;
  }
  setGround(h) { this.flocons.h = h; this.flocons.gk.fill(NaN); }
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
    const rain = this.kind === "pluie" || this.kind === "orage", f = this.scene.fog.color;
    this.flocons.update(dt, cam, c.fall, c.wind, rain, Math.min(1, Math.max(0.4, (f.r + f.g + f.b) * 0.65)), this.scene.fog);
  }
}
