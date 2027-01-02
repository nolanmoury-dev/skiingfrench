/* Rendu réaliste : ciel + soleil + nuages, reflets sur le métal, brouillard, grain des matières, neige, sapins. */
import * as THREE from "three";

/* Brouillard atmosphérique : courbe douce (garde les réglages near/far de la météo) */
THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogD = max( 0.0, vFogDepth - fogNear * 0.25 ) / max( 1.0, fogFar - fogNear * 0.25 );
    float fogFactor = 1.0 - exp( - 2.6 * pow( fogD, 1.35 ) );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

/* Bruit calculé UNE fois dans une texture : bien plus léger que de le recalculer à chaque pixel.
   r = gros bruit, g = bruit fin, b/a = pentes du gros bruit (reliefs de la neige) */
function noiseTexture() {
  const N = 256, hash = (x, y, k) => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const value = (x, y, per, k) => {
    const fx = (x / N) * per, fy = (y / N) * per, ix = Math.floor(fx), iy = Math.floor(fy), sm = (t) => t * t * (3 - 2 * t), a = sm(fx - ix), b = sm(fy - iy), h = (i, j) => hash(i % per, j % per, k);
    return (h(ix, iy) * (1 - a) + h(ix + 1, iy) * a) * (1 - b) + (h(ix, iy + 1) * (1 - a) + h(ix + 1, iy + 1) * a) * b;
  };
  const R = new Float32Array(N * N), D = new Uint8Array(N * N * 4), cl = (v) => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = value(x, y, 4, 1) * 0.5 + value(x, y, 8, 2) * 0.26 + value(x, y, 16, 3) * 0.14 + value(x, y, 32, 4) * 0.07 + value(x, y, 64, 5) * 0.03;
    R[y * N + x] = (v - 0.5) * 1.6 + 0.5;
    D[(y * N + x) * 4 + 1] = cl(value(x, y, 32, 8) * 0.5 + value(x, y, 64, 9) * 0.3 + value(x, y, 128, 10) * 0.2);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, at = (a, b) => R[((b + N) % N) * N + ((a + N) % N)];
    D[i] = cl(at(x, y)); D[i + 2] = cl((at(x + 1, y) - at(x - 1, y)) * 6 + 0.5); D[i + 3] = cl((at(x, y + 1) - at(x, y - 1)) * 6 + 0.5);
  }
  const t = new THREE.DataTexture(D, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const uNoise = { value: noiseTexture() };

/* ---------- Grain des matières : métal galvanisé, peinture, béton… (fini l'aplat « carton ») ---------- */
function grain(m, shiny) {
  if (m.userData.gfx || Object.prototype.hasOwnProperty.call(m, "onBeforeCompile")) return;
  m.userData.gfx = true;
  if (m.transparent) {                                   // vitres : reflets du ciel
    if (m.opacity < 0.7) { m.roughness = 0.04; m.metalness = 0.55; m.envMapIntensity = 1.8; shiny.add(m); }
    m.needsUpdate = true; return;
  }
  const metal = m.metalness > 0.3;
  if (metal || m.roughness < 0.65) shiny.add(m);
  if (metal) { m.metalness = Math.min(0.92, m.metalness + 0.2); m.roughness = Math.min(m.roughness, 0.42); m.envMapIntensity = 1.25; }
  else if (m.roughness < 0.65) { m.roughness = 0.34; m.metalness = 0.12; }     // peinture brillante (cabines, gares)
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying vec3 vGfx;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      mat4 gM = modelMatrix;
      #ifdef USE_INSTANCING
        gM = modelMatrix * instanceMatrix;
      #endif
      vGfx = position * vec3(length(gM[0].xyz), length(gM[1].xyz), length(gM[2].xyz));`);
    sh.uniforms.uNoise = uNoise;
    sh.fragmentShader = "uniform sampler2D uNoise; varying vec3 vGfx;\n" + sh.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec4 gT = texture2D(uNoise, (vGfx.xy + vGfx.z*vec2(0.71,0.53))*0.11);
        float gMid = gT.r, gFine = gT.g, gBig = texture2D(uNoise, (vGfx.xz*vec2(0.09,0.09) + vGfx.y*vec2(0.01,0.02))).r;
        diffuseColor.rgb *= ${metal ? "0.80 + 0.22*gMid + 0.12*gFine + 0.08*gBig" : "0.90 + 0.10*gMid + 0.05*gFine + 0.05*gBig"};`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (gMid - 0.5)*${metal ? "0.42" : "0.18"} + (gBig - 0.5)*0.14, 0.05, 1.0);`);
  };
  m.customProgramCacheKey = () => (metal ? "gfxM" : "gfxP");
  m.needsUpdate = true;
}

/* ---------- Neige (et herbe / roche) : rides de vent, grain, paillettes ---------- */
export function snowMaterial(m) {
  m.userData.gfx = true; m.roughness = 0.82; m.envMapIntensity = 0.55;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = uNoise;
    sh.vertexShader = "varying vec3 vGfx;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vGfx = (modelMatrix * vec4(transformed,1.0)).xyz;");
    sh.fragmentShader = "uniform sampler2D uNoise; varying vec3 vGfx;\n" + sh.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        float gSnow = smoothstep(0.55, 0.85, min(diffuseColor.r, diffuseColor.g));
        vec4 gRip = texture2D(uNoise, vGfx.xz*vec2(0.014,0.045)), gDet = texture2D(uNoise, vGfx.xz*0.11);
        vec3 gSn = diffuseColor.rgb * mix(vec3(0.84,0.89,0.97), vec3(1.0), smoothstep(0.25,0.75,gRip.r)) * (0.93 + 0.06*gDet.r + 0.04*gDet.g);
        vec3 gGr = diffuseColor.rgb * (0.62 + 0.34*gRip.r + 0.3*gDet.r + 0.2*gDet.g);
        diffuseColor.rgb = mix(gGr, gSn, gSnow);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          vec2 gS = (gRip.ba - 0.5)*vec2(0.55,1.3) + (gDet.ba - 0.5)*0.75;
          normal = normalize(normal - (viewMatrix * vec4(gS.x, 0.0, gS.y, 0.0)).xyz * mix(1.0, 0.42, gSnow));
        }`);
  };
  m.customProgramCacheKey = () => "gfxSnow";
  m.needsUpdate = true;
}

/* ---------- Sapins : étages de branches irrégulières, tronc, neige posée dessus ---------- */
export function treeGeometry(low) {
  const P = [], C = [], S = [];
  const tri = (a, b, c, col, sa, sb, sc) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(...col); S.push(sa, sb, sc); };
  const N = low ? 5 : 11, TIERS = low ? 3 : 6, rnd = (i) => { const v = Math.sin(i * 91.7) * 43758.5453; return v - Math.floor(v); };
  for (let t = 0; t < TIERS; t++) {
    const y = 1.1 + t * (low ? 2.1 : 1.08), R = 2.45 * (1 - t / (low ? 3.8 : 7.2)), h = low ? 3.3 - t * 0.3 : 2.2 - t * 0.12, top = [0, y + h, 0], ring = [];
    for (let i = 0; i < N * 2; i++) { const a = (i / (N * 2)) * Math.PI * 2 + t * 0.7, r = R * (i % 2 ? 0.58 : 0.92 + 0.22 * rnd(i + t * 31)); ring.push([Math.cos(a) * r, y + (i % 2 ? 0.34 : -0.12 * rnd(i + t * 7)), Math.sin(a) * r]); }
    const k = 0.85 + t * 0.07, col = [k, k, k];
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; tri(top, b, a, col, 0.95, low ? 0.42 : i % 2 ? 0.25 : 0.6, low ? 0.42 : i % 2 ? 0.6 : 0.25); if (!low) tri([0, y + 0.45, 0], a, b, [0.4, 0.4, 0.4], 0, 0, 0); }
  }
  for (let i = 0, M = low ? 3 : 7; i < M; i++) { const a = (i / M) * Math.PI * 2, b = ((i + 1) / M) * Math.PI * 2, p = (q, y) => [Math.cos(q) * 0.34, y, Math.sin(q) * 0.34]; tri(p(a, 0), p(a, 1.8), p(b, 0), [1.7, 0.75, 0.45], 0, 0, 0); tri(p(b, 0), p(a, 1.8), p(b, 1.8), [1.7, 0.75, 0.45], 0, 0, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setAttribute("aSnow", new THREE.Float32BufferAttribute(S, 1));
  g.computeVertexNormals(); return g;
}
export const treeSnow = { value: 1 };                    // 1 = hiver, 0 = été
export function treeMaterial(m) {
  m.userData.gfx = true; m.vertexColors = true; m.side = THREE.DoubleSide; m.roughness = 0.92; m.envMapIntensity = 0.45;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = treeSnow; sh.uniforms.uNoise = uNoise;
    sh.vertexShader = "attribute float aSnow; varying float vSnow; varying vec3 vGfx;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vSnow = aSnow; vec4 gp = vec4(transformed,1.0);
      #ifdef USE_INSTANCING
        gp = instanceMatrix * gp;
      #endif
      vGfx = (modelMatrix * gp).xyz;`);
    sh.fragmentShader = "uniform sampler2D uNoise; uniform float uSnow; varying float vSnow; varying vec3 vGfx;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      vec4 tT = texture2D(uNoise, (vGfx.xz + vGfx.y*vec2(0.6,0.8))*0.13);
      float tA = tT.r, tB = tT.g;
      diffuseColor.rgb *= 0.6 + 0.5*tA + 0.3*tB;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82,0.86,0.92), uSnow * smoothstep(0.45, 0.8, vSnow*0.75 + tA*0.5 - 0.08));`);
  };
  m.customProgramCacheKey = () => "gfxTree";
}

/* ---------- Ciel : dégradé, disque solaire, nuages qui dérivent, étoiles ---------- */
function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uNoise, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3(0, 1, 0) }, uTime: { value: 0 }, uCover: { value: 0.4 }, uNight: { value: 0 }, uStorm: { value: 0 } },
    vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `
      uniform vec3 uZen, uHor, uSun, uDir; uniform float uTime, uCover, uNight, uStorm; uniform sampler2D uNoise; varying vec3 vD;
      float cloud(vec2 q){ return texture2D(uNoise, q*0.16).r*0.72 + texture2D(uNoise, q*0.53 + 0.37).r*0.28; }
      void main(){
        vec3 d = normalize(vD); float up = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHor, uZen, pow(up, 0.55));
        float sd = max(dot(d, uDir), 0.0), clear = (1.0 - uStorm) * (1.0 - uNight*0.75);
        float s2 = sd*sd, s6 = s2*s2*s2;
        col += uSun * (s6*0.16 + pow(sd, 90.0)*0.35) * clear;
        col += uSun * smoothstep(0.99935, 0.9997, sd) * 6.0 * clear;
        if (uNight > 0.01) col += vec3(step(0.9975, fract(sin(dot(floor(d*230.0), vec3(12.9898,78.233,37.719)))*43758.5453)) * uNight * (1.0-uStorm) * smoothstep(0.05,0.3,up) * 0.7);
        if (d.y > 0.0) {
          vec2 q = d.xz / (d.y + 0.16) + vec2(uTime*0.006, uTime*0.0025);
          float n = cloud(q), lo = 0.93 - uCover*0.75;
          float c = smoothstep(lo - 0.04, lo + 0.26, n) * smoothstep(0.0, 0.12, d.y);
          float lit = clamp((n - cloud(q + uDir.xz*0.14))*3.5 + 0.55, 0.0, 1.0);
          vec3 cl = mix(uZen*0.45 + vec3(0.34), vec3(1.0) + uSun*0.18, lit);
          cl = mix(cl, uHor*0.85, uStorm*0.75); cl = mix(cl, uHor*1.7, uNight);
          col = mix(col, cl, c*0.93);
        }
        col = mix(col, uHor, 1.0 - smoothstep(-0.02, 0.14, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export class Graphics {
  constructor(renderer, scene, camera, sun) {
    const low = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1;
    let weak = false; try { weak = localStorage.getItem("sf_gfx_low") === "1"; } catch {}          // la carte graphique a déjà lâché une fois
    const maxPR = Math.min(devicePixelRatio, weak ? 1.2 : low ? 1.6 : 1.75), minPR = Math.min(devicePixelRatio, weak ? 1 : low ? 1.25 : 1);   // sur téléphone, moins de pixels = bien moins de mémoire
    if (weak) renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(maxPR);
    Object.assign(this, { low, maxPR, minPR, pr: maxPR, frames: 0, time: 0, frame: 0, shiny: new Set(), renderer, scene, camera, sun, t: 0, scan: 0, envKey: "", env: null, envT: 0, shadowHalf: 0 });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.type = low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    if (low) { sun.shadow.mapSize.set(1024, 1024); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.28;
    this.mat = skyMaterial();
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 24, 12), this.mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), this.mat));
    const ground = new THREE.Mesh(new THREE.SphereGeometry(95, 32, 8, 0, Math.PI * 2, Math.PI * 0.53, Math.PI * 0.47), new THREE.MeshBasicMaterial({ color: 0xdfe7f2, side: THREE.BackSide }));
    this.envScene.add(ground); this.ground = ground.material;
  }
  /* position du soleil selon l'heure : ombres longues le matin et le soir */
  sunOffset(min, summer, out) {
    const k = Math.min(1, Math.max(0, (min - 360) / (summer ? 900 : 780))), a = Math.PI * (0.08 + 0.84 * k);
    return out.set(Math.cos(a) * 230, 55 + Math.sin(a) * 175, 130);
  }
  /* enhance : applique le grain à tout ce qui est apparu dans la scène (bâtiments, véhicules, remontées…) */
  enhance() {
    this.scene.traverse((o) => {
      if (o.isSprite) { if (o.material.toneMapped) { o.material.toneMapped = false; o.material.needsUpdate = true; } return; }
      if (!o.isMesh || o === this.dome) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) if (m && m.isMeshStandardMaterial) { grain(m, this.shiny); if (this.low && this.env && this.shiny.has(m) && m.envMap !== this.env.texture) { m.envMap = this.env.texture; m.needsUpdate = true; } if (!m.transparent) o.receiveShadow = true; }
    });
  }
  /* si ça rame, on baisse la netteté ; si c'est fluide, on la remonte */
  adapt(dt) {
    this.frames++; this.time += dt; if (this.time < 1.5) return;
    const fps = this.frames / this.time; this.frames = 0; this.time = 0;
    let pr = this.pr;
    if (fps < 30) pr = Math.max(this.minPR, pr - 0.15); else if (fps > 55) pr = Math.min(this.maxPR, pr + 0.05);
    if (pr !== this.pr) { this.pr = pr; this.renderer.setPixelRatio(pr); }
  }
  update(dt, { skyColor, sunColor, night, storm, summer, focus, dist }) {
    this.t += dt;
    const u = this.mat.uniforms, dir = u.uDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();
    u.uTime.value = this.t; u.uNight.value = night; u.uStorm.value = Math.min(1, storm);
    u.uCover.value = Math.min(1, 0.42 + storm * 0.6);
    u.uHor.value.copy(skyColor); u.uSun.value.copy(sunColor);
    u.uZen.value.copy(skyColor).multiply(_zen.setRGB(0.36, 0.55, 0.92).lerp(_grey, Math.min(1, storm)));
    u.uDir.value.copy(dir);
    this.dome.position.copy(this.camera.position);
    treeSnow.value = summer ? 0 : 1;
    this.ground.color.setRGB(summer ? 0.18 : 0.75, summer ? 0.26 : 0.79, summer ? 0.12 : 0.86).multiplyScalar(1 - 0.92 * night);
    /* reflets : recalculés seulement quand l'ambiance change */
    const key = `${Math.round(night * 8)}|${Math.round(storm * 5)}|${summer ? 1 : 0}`;
    this.envT -= dt;
    if (key !== this.envKey && this.envT <= 0) {
      this.envKey = key; this.envT = 1;
      const old = this.env; this.env = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 300); /* mobile : reflets sur le métal, la peinture et les vitres seulement (la neige n'en a pas besoin) */
      if (this.low) for (const m of this.shiny) { m.envMap = this.env.texture; m.needsUpdate = true; } else this.scene.environment = this.env.texture;
      old?.dispose();
    }
    /* ombres : resserrées autour de ce qu'on regarde, donc plus nettes de près */
    const half = Math.round(Math.min(260, Math.max(55, dist * 0.95)) / 15) * 15;
    if (half !== this.shadowHalf) { this.shadowHalf = half; const c = this.sun.shadow.camera; c.left = c.bottom = -half; c.right = c.top = half; c.updateProjectionMatrix(); }
    if ((this.scan -= dt) <= 0) { this.scan = this.low ? 2.5 : 1; this.enhance(); }
    if (this.low && ++this.frame % 4 === 0) this.renderer.shadowMap.needsUpdate = true;   // ombres recalculées 1 image sur 4
    this.adapt(dt);
  }
}
const _zen = new THREE.Color(), _grey = new THREE.Color(0.75, 0.78, 0.82);
