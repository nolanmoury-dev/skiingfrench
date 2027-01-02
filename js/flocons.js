/* Moteur de neige « flocon par flocon » (maison).
   Chaque flocon a sa position, sa vitesse, sa taille, sa vitesse limite de chute et son battement. Il subit la gravité,
   la traînée de l'air et un champ de rafales, se pose sur le relief, y reste, peut être soulevé par le vent fort, puis fond.
   Optimisations : tableaux typés (aucun objet créé par image), champ de vent précalculé sur une petite grille, hauteurs du sol
   mises en cache par case de 4 m, flocons lointains calculés une image sur trois, nombre ajusté au temps de calcul réel. */
import * as THREE from "three";

const CELL = 4, G = 128, W = 16;                     // cache du sol : 128×128 cases ; champ de vent : 16×16 tuiles
const wrap = (v, m) => v - Math.floor(v / m) * m;

class Couche {
  constructor(N, B, H, size, every) {
    Object.assign(this, { N, B, H, every });
    const f = () => new Float32Array(N);
    this.pos = new Float32Array(N * 3); this.data = new Float32Array(N * 3);          // data : taille, graine, opacité
    this.vx = f(); this.vy = f(); this.vz = f(); this.vt = f(); this.tau = f(); this.ph = f(); this.fq = f(); this.rest = f();   // rest > 0 : posé
    for (let i = 0; i < N; i++) {
      const s = Math.pow(Math.random(), 2.2);                                          // beaucoup de petits, quelques gros agrégats
      this.data[i * 3] = size * (0.55 + 1.5 * s); this.data[i * 3 + 1] = Math.random(); this.data[i * 3 + 2] = 0.95;
      this.vt[i] = 0.7 + 0.9 * s + Math.random() * 0.35;                               // vitesse limite (m/s)
      this.tau[i] = 0.18 + 0.25 * s;                                                   // inertie : les petits suivent mieux le vent
      this.ph[i] = Math.random() * 6.283; this.fq[i] = 1.2 + Math.random() * 2.4;
    }
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aData = new THREE.BufferAttribute(this.data, 3);
    g.setAttribute("position", this.aPos); g.setAttribute("aData", this.aData); this.geo = g; this.seeded = false;
  }
}

export class Flocons {
  constructor(scene, h) {
    this.h = h || (() => 0); this.t = 0; this.frame = 0; this.calc = 200; this.last = 0; this.q = 1; this.cost = 0;
    const phone = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    this.gy = new Float32Array(G * G); this.gk = new Float64Array(G * G).fill(NaN);
    this.wu = new Float32Array(W * W); this.wv = new Float32Array(W * W); this.ww = new Float32Array(W * W); this.wt = 1;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uPx: { value: 600 }, uT: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) }, uRain: { value: 0 }, uFog: { value: new THREE.Color() }, uFar: { value: 900 } },
      vertexShader: `attribute vec3 aData; uniform float uPx, uT, uFar; varying float vA, vRot, vPx, vFog;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = max(0.1, -mv.z);
          float px = aData.x * uPx / d; vPx = clamp(px, 1.6, 42.0); gl_PointSize = vPx;
          vA = aData.z * min(1.0, px / 1.6 + 0.25) * smoothstep(0.4, 2.5, d);
          vRot = aData.y * 6.283 + uT * (aData.y - 0.5) * 2.5; vFog = smoothstep(uFar * 0.3, uFar, d);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uCol, uFog; uniform float uRain; varying float vA, vRot, vPx, vFog;
        void main(){
          vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p), a;
          if (uRain > 0.5) a = smoothstep(0.16, 0.02, abs(p.x)) * smoothstep(1.0, 0.5, abs(p.y)) * 0.75;
          else if (vPx < 9.0) a = smoothstep(1.0, 0.25, r);
          else {                                                   // de près : cristal à six branches
            float an = atan(p.y, p.x) + vRot; an = abs(mod(an, 1.0472) - 0.5236);
            vec2 q = vec2(cos(an), sin(an)) * r;
            float arm = smoothstep(0.11, 0.03, q.y) * smoothstep(0.98, 0.8, r);
            float brin = smoothstep(0.08, 0.02, abs(q.y - (q.x - 0.42) * 0.8)) * step(0.42, q.x) * step(q.x, 0.74);
            a = max(max(arm, brin), smoothstep(0.34, 0.1, r)) + smoothstep(1.0, 0.0, r) * 0.22;
          }
          a *= vA; if (a < 0.03) discard;
          gl_FragColor = vec4(mix(uCol, uFog, vFog), min(a, 1.0) * (1.0 - 0.5 * vFog));
        }`,
    });
    this.layers = phone
      ? [new Couche(2200, 40, 24, 0.09, 1), new Couche(2600, 400, 160, 0.55, 4)]
      : [new Couche(9000, 60, 32, 0.085, 1), new Couche(15000, 500, 200, 0.42, 3)];
    for (const L of this.layers) { L.pts = new THREE.Points(L.geo, this.mat); L.pts.frustumCulled = false; L.pts.visible = false; L.pts.renderOrder = 5; scene.add(L.pts); }
    this.mat.uniforms.uPx.value = (typeof innerHeight === "number" ? innerHeight * Math.min(2, devicePixelRatio || 1) : 900) * 0.85;
  }
  hide() { for (const L of this.layers) L.pts.visible = false; }

  ground(x, z) {                                       // hauteur du sol, calculée une seule fois par case
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL), i = (ix & (G - 1)) + (iz & (G - 1)) * G, k = ix * 100003 + iz;
    if (this.gk[i] !== k) {
      if (this.calc <= 0) return this.last; this.calc--;                    
      this.gk[i] = k; this.gy[i] = this.h((ix + 0.5) * CELL, (iz + 0.5) * CELL) + 0.5; }
    return (this.last = this.gy[i]);
  }
  windField(wind, rain) {                              // rafales : quelques ondes qui traversent la grille
    const t = this.t, base = (rain ? 2 : 0.5) + 13 * wind, dir = 0.35 + Math.sin(t * 0.05) * 0.5, cx = Math.cos(dir), cz = Math.sin(dir);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const a = i * 0.785, b = j * 0.785, gust = 1 + 0.55 * Math.sin(a + t * 0.9) * Math.sin(b - t * 0.63), k = j * W + i;
      const swirl = (0.35 + 2.6 * wind) * Math.sin(a * 2 - t * 1.4 + b), lift = (0.15 + 1.5 * wind) * Math.sin(b * 2 + t * 1.1 - a);
      this.wu[k] = cx * base * gust - cz * swirl; this.wv[k] = cz * base * gust + cx * swirl; this.ww[k] = lift;
    }
  }
  spawn(L, i, cam, top) {
    const j = i * 3;
    L.pos[j] = cam.x + (Math.random() - 0.5) * L.B; L.pos[j + 2] = cam.z + (Math.random() - 0.5) * L.B;
    const g = L.every > 1 ? cam.y - L.H * 0.5 : this.ground(L.pos[j], L.pos[j + 2]), hi = Math.max(cam.y + L.H * 0.5, g + L.H * 0.5);
    L.pos[j + 1] = top ? hi - Math.random() * L.H * 0.12 : g + Math.random() * (hi - g);
    L.vx[i] = L.vz[i] = 0; L.vy[i] = -L.vt[i]; L.rest[i] = 0;
  }

  /* fall : intensité 0..1 ; wind : 0..1 */
  update(dt, cam, fall, wind, rain, light, fog) {
    const on = fall > 0.03; for (const L of this.layers) L.pts.visible = on;
    if (!on) return;
    const t0 = performance.now(); this.calc = 30; dt = Math.min(dt, 0.06); this.t += dt; this.frame++;
    const U = this.mat.uniforms; U.uT.value = this.t; U.uRain.value = rain ? 1 : 0; U.uCol.value.setRGB((rain ? 0.66 : 1) * light, (rain ? 0.74 : 1) * light, (rain ? 0.85 : 1) * light);
    if (fog) { U.uFog.value.copy(fog.color); U.uFar.value = fog.far; }
    if ((this.wt += dt) > 0.1) { this.wt = 0; this.windField(wind, rain); }
    for (const L of this.layers) {
      const { pos, vx, vy, vz, vt, tau, ph, fq, rest, B, H } = L, n = Math.floor(L.N * Math.min(1, fall) * this.q), ev = L.every, step = dt * ev, half = B / 2, tile = B / W;
      if (!L.seeded) { L.seeded = true; for (let i = 0; i < L.N; i++) this.spawn(L, i, cam, false); }
      for (let i = this.frame % ev; i < n; i += ev) {
        const j = i * 3;
        let x = pos[j], y = pos[j + 1], z = pos[j + 2];
        let moved = false;                                                    // la boîte de calcul suit la caméra, les flocons restent dans le monde
        if (x - cam.x > half || cam.x - x > half) { x = cam.x - half + wrap(x - cam.x + half, B); moved = true; }
        if (z - cam.z > half || cam.z - z > half) { z = cam.z - half + wrap(z - cam.z + half, B); moved = true; }
        const c = (Math.floor(x / tile) & (W - 1)) + (Math.floor(z / tile) & (W - 1)) * W;
        if (rest[i] > 0) {                                                    // posé au sol
          rest[i] -= step;
          if (moved || rest[i] <= 0) { this.spawn(L, i, cam, true); continue; }
          if (wind > 0.5 && this.wu[c] * this.wu[c] + this.wv[c] * this.wv[c] > 100 && Math.random() < 0.6 * step) {   // poudrerie : le vent le reprend
            rest[i] = 0; vx[i] = this.wu[c] * 0.5; vz[i] = this.wv[c] * 0.5; vy[i] = 0.8 + Math.random() * 1.6; pos[j + 1] = y + 0.1;
          }
          pos[j] = x; pos[j + 2] = z; continue;
        }
        if (moved) { const g = ev > 1 ? cam.y - H * 0.5 : this.ground(x, z); if (y < g + 0.5) y = g + Math.random() * H * 0.5; }
        const k = rain ? 1 : Math.min(1, step / tau[i]), flut = rain ? 0 : Math.sin(this.t * fq[i] + ph[i]);
        const tx = this.wu[c] + flut * 0.55, tz = this.wv[c] + (rain ? 0 : Math.cos(this.t * fq[i] * 0.8 + ph[i]) * 0.55);
        const ty = rain ? -17 - vt[i] * 3 : -vt[i] + this.ww[c] - Math.abs(flut) * 0.12;
        vx[i] += (tx - vx[i]) * k; vy[i] += (ty - vy[i]) * k; vz[i] += (tz - vz[i]) * k;
        x += vx[i] * step; y += vy[i] * step; z += vz[i] * step;
        const g = ev > 1 ? -1e9 : this.ground(x, z);                          // au loin, inutile de chercher le sol
        if (y <= g) {
          if (rain) { this.spawn(L, i, cam, true); continue; }
          y = g + 0.03 + Math.random() * 0.05; rest[i] = 5 + Math.random() * 25;
        } else if (y < cam.y - H) { this.spawn(L, i, cam, true); continue; }
        pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
      }
      L.geo.setDrawRange(0, n); L.aPos.needsUpdate = true;
    }
    this.cost += (performance.now() - t0 - this.cost) * 0.05;                     // le téléphone rame ? moins de flocons
    if (this.cost > 5) this.q = Math.max(0.35, this.q - dt * 0.15); else if (this.cost < 2.5) this.q = Math.min(1, this.q + dt * 0.08);
  }
}

