import * as THREE from "three";
import { propParts } from "./props.js";

/* Effets des équipements : lampadaires (halo + flaque de lumière + vraies lumières proches), canons à neige (jet de neige). */
function dotTexture(soft) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(soft ? 0.25 : 0.6, `rgba(255,255,255,${soft ? 0.5 : 0.9})`); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Effects {
  constructor(scene, h, maxLights = 3) {
    this.scene = scene; this.h = h; this.lamps = []; this.cannons = []; this.night = 0; this.summer = false; this.t = 0;
    this.glowTex = dotTexture(true); this.snowTex = dotTexture(false);
    this.glowMat = new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.poolMat = new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.poolGeo = new THREE.CircleGeometry(15, 24); this.poolGeo.rotateX(-Math.PI / 2);
    this.lights = []; for (let i = 0; i < maxLights; i++) { const l = new THREE.PointLight(0xffd9a0, 0, 55, 1.3); l.position.set(0, -100, 0); scene.add(l); this.lights.push(l); }
    this.emissive = propParts("lampadaire_piste_ski").filter((p) => p.name === "Mat_LightEmissive").map((p) => p.mat);
    this.snowMat = new THREE.PointsMaterial({ map: this.snowTex, color: 0xffffff, size: 1.1, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
  }
  addLamp(e) {                                         // e = { o (Group), x, z, yaw }
    const y = this.h(e.x, e.z), c = Math.cos(e.yaw), s = Math.sin(e.yaw), g = new THREE.Group();
    for (const k of [-0.7, 0.7]) { const sp = new THREE.Sprite(this.glowMat); sp.scale.setScalar(5); sp.position.set(e.x + k * c, y + 8.2, e.z - k * s); g.add(sp); }
    const pool = new THREE.Mesh(this.poolGeo, this.poolMat.clone()); pool.position.set(e.x, y + 0.35, e.z); pool.renderOrder = 3; g.add(pool);
    g.visible = false; this.scene.add(g); e.fx = { g, pool }; this.lamps.push(e);
  }
  addCannon(e) {
    const N = 110, pos = new Float32Array(N * 3).fill(-999), geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, this.snowMat); pts.frustumCulled = false; this.scene.add(pts);
    e.fx = { pts, geo, age: new Float32Array(N).fill(9), vel: new Float32Array(N * 3), emit: 0 }; this.cannons.push(e);
  }
  remove(e) {
    if (!e.fx) return;
    if (e.fx.g) { this.scene.remove(e.fx.g); e.fx.pool.material.dispose(); this.lamps = this.lamps.filter((x) => x !== e); }
    if (e.fx.pts) { this.scene.remove(e.fx.pts); e.fx.geo.dispose(); this.cannons = this.cannons.filter((x) => x !== e); }
    e.fx = null;
  }
  clear() { [...this.lamps, ...this.cannons].forEach((e) => this.remove(e)); }
  setNight(n) {
    this.night = n;
    for (const m of this.emissive) m.emissiveIntensity = 0.15 + 2.4 * n;
    this.glowMat.opacity = n;
    for (const e of this.lamps) { e.fx.g.visible = n > 0.03; e.fx.pool.material.opacity = 0.7 * n; }
  }
  update(dt, cam) {
    this.t += dt;
    if (this.night > 0.05 && this.lights.length) {                       // vraies lumières sur les lampadaires les plus proches
      const near = this.lamps.map((e) => [(e.x - cam.x) ** 2 + (e.z - cam.z) ** 2, e]).sort((a, b) => a[0] - b[0]).slice(0, this.lights.length);
      this.lights.forEach((l, i) => { const e = near[i]?.[1]; if (e) { l.position.set(e.x, this.h(e.x, e.z) + 7.5, e.z); l.intensity = 90 * this.night; } else l.intensity = 0; });
    } else this.lights.forEach((l) => (l.intensity = 0));
    for (const e of this.cannons) {                                      // jet de neige : seulement en hiver et si le canon est en marche
      const f = e.fx, arr = f.geo.attributes.position.array, run = e.on && !this.summer;
      const c = Math.cos(e.yaw), s = Math.sin(e.yaw), gy = this.h(e.x, e.z);
      f.emit += dt * 55 * (run ? 1 : 0);
      for (let i = 0; i < f.age.length; i++) {
        if (f.age[i] > 2.4) {
          if (f.emit >= 1) {                                              // nouvelle particule à la buse (devant, à ~2,1 m)
            f.emit--; f.age[i] = 0;
            const sp = 7 + Math.random() * 4, a = (Math.random() - 0.5) * 0.35;
            arr[i * 3] = e.x + s * 0.9; arr[i * 3 + 1] = gy + 2.1; arr[i * 3 + 2] = e.z + c * 0.9;
            f.vel[i * 3] = (s * Math.cos(a) + c * Math.sin(a)) * sp; f.vel[i * 3 + 1] = 3.5 + Math.random() * 3; f.vel[i * 3 + 2] = (c * Math.cos(a) - s * Math.sin(a)) * sp;
          } else { arr[i * 3 + 1] = -999; }
          continue;
        }
        f.age[i] += dt; f.vel[i * 3 + 1] -= 7 * dt; const k = Math.exp(-0.5 * dt);
        f.vel[i * 3] *= k; f.vel[i * 3 + 2] *= k;
        arr[i * 3] += f.vel[i * 3] * dt; arr[i * 3 + 1] += f.vel[i * 3 + 1] * dt; arr[i * 3 + 2] += f.vel[i * 3 + 2] * dt;
        if (arr[i * 3 + 1] < this.h(arr[i * 3], arr[i * 3 + 2]) + 0.1) { f.age[i] = 9; arr[i * 3 + 1] = -999; }
      }
      f.emit = Math.min(f.emit, 3); f.geo.attributes.position.needsUpdate = true;
    }
  }
}
