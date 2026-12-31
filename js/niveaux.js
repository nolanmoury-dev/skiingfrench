
/* Système de niveaux : l'XP vient des skieurs accueillis, des constructions et des objectifs.
   Tout se règle ici. En bac à sable, tout est débloqué. */
export const LEVEL_XP = [0, 100, 250, 500, 900, 1500, 2300, 3300, 4600, 6500];   // XP nécessaire pour les niveaux 1 à 10
export const BUILD_LEVEL = {                                                     // bâtiments : niveau requis (et nom affiché)
  restaurant: [2, "Resto d'altitude"], hotel_petit: [3, "Petit hôtel"], resto_moyen: [4, "Chalet-restaurant"],
  hotel_moyen: [5, "Hôtel de ski"], resto_grand: [7, "Resto panoramique"], hotel_grand: [8, "Grand hôtel de luxe"],
};
export const PISTE_LEVEL = [1, 1, 5, 6];                                         // verte, bleue, rouge, noire
export const BIATHLON_LEVEL = 8;
/* les télésièges à pinces fixes restent au niveau 1 : le tutoriel en a besoin */
export const liftLevel = (T) => (T.s3 || T.kind === "tram" ? 9 : T.kind === "funi" ? 7 : T.kind === "cabin" || T.mix ? 5 : T.kind === "chair" && T.detach ? 3 : 1);
const NEWS = { 3: "télésièges débrayables", 5: "télécabines, télémix, pistes rouges", 6: "pistes noires", 7: "funiculaire", 8: "biathlon", 9: "téléphérique, télécabine 3S" };

export class Niveaux {
  /* api : { bank() → objet sauvegardé (xp, lv), free() → bac à sable, up(niveau, message) } */
  constructor(api) { this.api = api; }
  get level() { return this.api.free() ? LEVEL_XP.length : this.api.bank().lv || 1; }
  can(need) { return this.level >= need; }
  add(v) {
    if (this.api.free()) return;
    const b = this.api.bank(); b.xp = Math.max(0, (b.xp || 0) + v); b.lv ||= 1;
    while (b.lv < LEVEL_XP.length && b.xp >= LEVEL_XP[b.lv]) { b.lv++; this.api.up(b.lv, this.news(b.lv)); }   // un niveau acquis ne se perd jamais
  }
  /* ancienne sauvegarde : on ne reverrouille pas ce qui est déjà construit */
  atLeast(lv) { const b = this.api.bank(); b.lv = Math.max(b.lv || 1, lv); b.xp = Math.max(b.xp || 0, LEVEL_XP[b.lv - 1]); }
  news(lv) { return [...Object.values(BUILD_LEVEL).filter(([n]) => n === lv).map(([, t]) => t), NEWS[lv]].filter(Boolean).join(", "); }
  progress() {
    const lv = this.level, xp = Math.floor(this.api.bank().xp || 0);
    if (lv >= LEVEL_XP.length) return { lv, frac: 1, text: this.api.free() ? "Tout est débloqué" : "Niveau maximum" };
    const a = LEVEL_XP[lv - 1], z = LEVEL_XP[lv];
    return { lv, frac: Math.max(0, Math.min(1, (xp - a) / (z - a))), text: `${xp} / ${z} XP` };
  }
}
