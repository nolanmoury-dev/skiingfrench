/* Station « Les 2 Alpes » : version réduite et schématique du domaine (noms réels, positions approchées).
   Coordonnées : [x, d] avec x = ouest(-) / est(+), d = distance à la route en montant vers le glacier. */
export const SEED_2A = 38860;

const PROF = [[-400, 34], [-200, 12], [-110, -2], [-35, 1.5], [0, 2], [90, 2.5], [200, 22], [310, 46], [430, 73], [530, 102], [650, 134], [800, 150]];
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function height2A(x, d, noise) {
  let i = 1; while (i < PROF.length - 1 && d > PROF[i][0]) i++;
  const [d0, y0] = PROF[i - 1], [d1, y1] = PROF[i];
  let y = y0 + (y1 - y0) * Math.min(1, Math.max(0, (d - d0) / (d1 - d0)));
  const k = sm(100, 220, d);                                   // village plat, relief au-dessus
  y += k * ((noise(x * 0.012, d * 0.012) - 0.5) * 15 + (noise(x * 0.045 + 7, d * 0.045) - 0.5) * 3);
  y += sm(390, 620, Math.abs(x)) * (25 + noise(x * 0.02, d * 0.02) * 45);   // crêtes qui ferment la station
  return y;
}

/* [type, nom, départ, arrivée] */
export const LIFTS_2A = [
  ["s3", "3S Jandri 1", [0, 62], [16, 468]],
  ["s3", "3S Jandri 2", [34, 482], [12, 650]],
  ["tsd6", "Diable", [-125, 72], [-300, 340]],
  ["tsd6", "Belle Étoile", [-62, 88], [-152, 318]],
  ["ts4", "Village", [-205, 74], [-218, 262]],
  ["tsd6", "Vallée Blanche", [112, 76], [262, 310]],
  ["tc", "Super Venosc", [172, -130], [98, 58]],
  ["tc", "Pierre Grosse", [158, 92], [134, 430]],
  ["tsd6", "Les Crêtes", [-168, 250], [-98, 455]],
  ["tsd4", "Super Diable", [-342, 300], [-262, 480]],
  ["tsd4", "La Fée", [178, 305], [112, 480]],
  ["tsd4", "Thuit", [82, 362], [232, 520]],
  ["funi", "Dôme Express", [-30, 520], [-8, 658]],
  ["tk", "Puy Salié", [62, 540], [62, 658]],
  ["tk", "La Lauze", [-82, 558], [-82, 668]],
];

/* [niveau 0 vert · 1 bleu · 2 rouge · 3 noir, nom, tracé du haut vers le bas] */
export const PISTES_2A = [
  [0, "Les Crêtes", [[-150, 322], [-108, 272], [-130, 190], [-90, 112]]],
  [1, "Les Demoiselles", [[-100, 455], [-55, 380], [-105, 290], [-68, 190], [-38, 92]]],
  [1, "Belle Étoile", [[-160, 318], [-186, 220], [-150, 132], [-82, 86]]],
  [3, "Le Diable", [[-305, 338], [-268, 250], [-232, 172], [-145, 82]]],
  [3, "Super Diable", [[-264, 478], [-318, 430], [-362, 360], [-340, 305]]],
  [2, "Vallons du Diable", [[-100, 450], [-205, 402], [-292, 345]]],
  [1, "Jandri 3", [[14, 648], [46, 590], [38, 525], [30, 486]]],
  [1, "Jandri 2", [[16, 462], [46, 390], [16, 305]]],
  [1, "Jandri 1", [[16, 305], [46, 232], [14, 152], [20, 82]]],
  [2, "Bellecombes", [[30, 462], [80, 388], [68, 280], [92, 180], [90, 92]]],
  [1, "Vallée Blanche", [[262, 306], [232, 228], [182, 142], [126, 86]]],
  [3, "Pierres Grosses", [[140, 428], [188, 362], [198, 250], [170, 104]]],
  [2, "La Fée", [[112, 478], [96, 420], [142, 360], [172, 308]]],
  [2, "Thuit", [[232, 518], [170, 488], [118, 418], [88, 366]]],
  [1, "Puy Salié", [[62, 660], [96, 604], [64, 544]]],
  [1, "La Lauze", [[-82, 670], [-118, 614], [-84, 562]]],
  [1, "Glacier", [[-8, 660], [-50, 592], [-32, 524]]],
];

export const STOPS_2A = [["gare_routiere", -90, 14], ["parking5", 30, 14], ["arret_bus", -180, 14], ["arret_bus", 130, 14], ["parking5", -30, -14]];
/* [type, x, d] */
export const EQ_2A = [
  ["garage", 55, 46], ["entrepot", -260, 48], ["poste", -34, 48],
  ["hotel_grand", -95, -50], ["hotel_moyen", 45, -48], ["hotel_petit", -165, -46],
  ["restaurant", -126, 340], ["resto_grand", 66, 474], ["resto_moyen", 285, 318],
];
