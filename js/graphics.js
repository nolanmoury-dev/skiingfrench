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

const NOISE = `
float gH(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float gN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(gH(i),gH(i+vec3(1,0,0)),f.x), mix(gH(i+vec3(0,1,0)),gH(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(gH(i+vec3(0,0,1)),gH(i+vec3(1,0,1)),f.x), mix(gH(i+vec3(0,1,1)),gH(i+vec3(1,1,1)),f.x),f.y), f.z); }`;

/* ---------- Grain des matières : métal galvanisé, peinture, béton… (fini l'aplat « carton ») ---------- */
function grain(m) {
  if (m.userData.gfx || Object.prototype.hasOwnProperty.call(m, "onBeforeCompile")) return;
  m.userData.gfx = true;
  if (m.transparent) {                                   // vitres : reflets du ciel
    if (m.opacity < 0.7) { m.roughness = 0.04; m.metalness = 0.55; m.envMapIntensity = 1.8; }
    m.needsUpdate = true; return;
  }
  const metal = m.metalness > 0.3;
  if (metal) { m.metalness = Math.min(0.92, m.metalness + 0.2); m.roughness = Math.min(m.roughness, 0.42); m.envMapIntensity = 1.25; }
  else if (m.roughness < 0.65) { m.roughness = 0.34; m.metalness = 0.12; }     // peinture brillante (cabines, gares)
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying vec3 vGfx;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      mat4 gM = modelMatrix;
      #ifdef USE_INSTANCING
        gM = modelMatrix * instanceMatrix;
      #endif
      vGfx = position * vec3(length(gM[0].xyz), length(gM[1].xyz), length(gM[2].xyz));`);
    sh.fragmentShader = "varying vec3 vGfx;\n" + NOISE + "\n" + sh.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        float gFine = gN(vGfx*22.0), gMid = gN(vGfx*3.1), gBig = gN(vGfx*vec3(1.4,0.35,1.4));
        diffuseColor.rgb *= ${metal ? "0.80 + 0.22*gMid + 0.12*gFine + 0.08*gBig" : "0.90 + 0.10*gMid + 0.05*gFine + 0.05*gBig"};`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (gMid - 0.5)*${metal ? "0.42" : "0.18"} + (gBig - 0.5)*0.14, 0.05, 1.0);`);
  };
  m.customProgramCacheKey = () => (metal ? "gfxM" : "gfxP");
  m.needsUpdate = true;
}

/* ---------- Neige (et herbe / roche) : rides de vent, grain, paillettes ---------- */
export function snowMaterial(m) {
  m.userData.gfx = true; m.roughness = 0.78; m.envMapIntensity = 0.55;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying vec3 vGfx;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vGfx = (modelMatrix * vec4(transformed,1.0)).xyz;");
    sh.fragmentShader = "varying vec3 vGfx;\n" + NOISE + `
      float gSnowH(vec3 p){ return gN(p*vec3(0.11,0.11,0.34))*0.9 + gN(p*0.55)*0.28 + gN(p*2.3)*0.05; }\n` + sh.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        float gSnow = smoothstep(0.55, 0.85, min(diffuseColor.r, diffuseColor.g));
        float gA = gN(vGfx*0.045), gB = gN(vGfx*0.4), gC = gN(vGfx*3.0);
        vec3 gSn = diffuseColor.rgb * mix(vec3(0.84,0.89,0.97), vec3(1.0), smoothstep(0.2,0.8,gA)) * (0.95 + 0.05*gB + 0.03*gC);
        vec3 gGr = diffuseColor.rgb * (0.62 + 0.34*gA + 0.3*gB + 0.2*gC);
        diffuseColor.rgb = mix(gGr, gSn, gSnow);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          float e = 0.35, h0 = gSnowH(vGfx);
          float near = 1.0 - smoothstep(90.0, 420.0, length(vViewPosition));
          vec3 gW = vec3(gSnowH(vGfx+vec3(e,0,0)) - h0, 0.0, gSnowH(vGfx+vec3(0,0,e)) - h0) / e;
          float amp = mix(1.5, 0.75, gSnow) * (0.35 + 0.65*near);
          normal = normalize(normal - (viewMatrix * vec4(gW*amp, 0.0)).xyz);
        }`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        {
          vec3 cell = floor(vGfx*9.0), vd = normalize(vViewPosition);
          float sp = step(0.992, gH(cell)) * step(0.72, gH(cell + floor(vd*14.0)));
          totalEmissiveRadiance += vec3(sp * gSnow * (1.0 - smoothstep(20.0, 110.0, length(vViewPosition))) * 0.55);
        }`);
  };
  m.customProgramCacheKey = () => "gfxSnow";
  m.needsUpdate = true;
}

/* ---------- Sapins : étages de branches irrégulières, tronc, neige posée dessus ---------- */
export function treeGeometry() {
  const P = [], C = [], S = [];
  const tri = (a, b, c, col, sa, sb, sc) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(...col); S.push(sa, sb, sc); };
  const N = 11, rnd = (i) => { const v = Math.sin(i * 91.7) * 43758.5453; return v - Math.floor(v); };
  for (let t = 0; t < 6; t++) {
    const y = 1.1 + t * 1.08, R = 2.45 * (1 - t / 7.2), h = 2.2 - t * 0.12, top = [0, y + h, 0], ring = [];
    for (let i = 0; i < N * 2; i++) { const a = (i / (N * 2)) * Math.PI * 2 + t * 0.7, r = R * (i % 2 ? 0.58 : 0.92 + 0.22 * rnd(i + t * 31)); ring.push([Math.cos(a) * r, y + (i % 2 ? 0.34 : -0.12 * rnd(i + t * 7)), Math.sin(a) * r]); }
    const k = 0.85 + t * 0.07, col = [k, k, k];
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; tri(top, b, a, col, 0.95, i % 2 ? 0.25 : 0.6, i % 2 ? 0.6 : 0.25); tri([0, y + 0.45, 0], a, b, [0.4, 0.4, 0.4], 0, 0, 0); }
  }
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, b = ((i + 1) / 7) * Math.PI * 2, p = (q, y) => [Math.cos(q) * 0.34, y, Math.sin(q) * 0.34]; tri(p(a, 0), p(a, 1.8), p(b, 0), [1.7, 0.75, 0.45], 0, 0, 0); tri(p(b, 0), p(a, 1.8), p(b, 1.8), [1.7, 0.75, 0.45], 0, 0, 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setAttribute("aSnow", new THREE.Float32BufferAttribute(S, 1));
  g.computeVertexNormals(); return g;
}
export const treeSnow = { value: 1 };                    // 1 = hiver, 0 = été
export function treeMaterial(m) {
  m.userData.gfx = true; m.vertexColors = true; m.side = THREE.DoubleSide; m.roughness = 0.92; m.envMapIntensity = 0.45;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = treeSnow;
    sh.vertexShader = "attribute float aSnow; varying float vSnow; varying vec3 vGfx;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vSnow = aSnow; vec4 gp = vec4(transformed,1.0);
      #ifdef USE_INSTANCING
        gp = instanceMatrix * gp;
      #endif
      vGfx = (modelMatrix * gp).xyz;`);
    sh.fragmentShader = "uniform float uSnow; varying float vSnow; varying vec3 vGfx;\n" + NOISE + "\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      float tA = gN(vGfx*2.4), tB = gN(vGfx*9.0);
      diffuseColor.rgb *= 0.6 + 0.5*tA + 0.3*tB;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82,0.86,0.92), uSnow * smoothstep(0.45, 0.8, vSnow*0.75 + tA*0.5 - 0.08));`);
  };
  m.customProgramCacheKey = () => "gfxTree";
}

/* ---------- Ciel : dégradé, disque solaire, nuages qui dérivent, étoiles ---------- */
function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3(0, 1, 0) }, uTime: { value: 0 }, uCover: { value: 0.4 }, uNight: { value: 0 }, uStorm: { value: 0 } },
    vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `
      uniform vec3 uZen, uHor, uSun, uDir; uniform float uTime, uCover, uNight, uStorm; varying vec3 vD;
      ${NOISE}
      float fbm(vec3 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*gN(p); p = p*2.13 + 3.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD); float up = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHor, uZen, pow(up, 0.55));
        float sd = max(dot(d, uDir), 0.0), clear = (1.0 - uStorm) * (1.0 - uNight*0.75);
        col += uSun * (pow(sd, 6.0)*0.16 + pow(sd, 90.0)*0.35) * clear;
        col += uSun * smoothstep(0.99935, 0.9997, sd) * 6.0 * clear;
        col += vec3(step(0.9975, gH(floor(d*230.0))) * uNight * (1.0-uStorm) * smoothstep(0.05,0.3,up) * 0.7);
        vec2 q = d.xz / (d.y + 0.16);
        vec3 p = vec3(q*1.25 + vec2(uTime*0.006, uTime*0.0025), uTime*0.004);
        float n = fbm(p + fbm(p*1.7)*0.7), lo = 1.0 - uCover*0.95;
        float c = smoothstep(lo - 0.02, lo + 0.34, n) * smoothstep(-0.01, 0.12, d.y);
        float lit = clamp((n - fbm(p + vec3(uDir.xz*0.16, 0.0) + fbm(p*1.7)*0.7))*3.2 + 0.55, 0.0, 1.0);
        vec3 cl = mix(uZen*0.45 + vec3(0.34), vec3(1.0) + uSun*0.18, lit);
        cl = mix(cl, uHor*0.85, uStorm*0.75); cl = mix(cl, uHor*1.7, uNight);
        col = mix(col, cl, c*0.93);
        col = mix(col, uHor, 1.0 - smoothstep(-0.02, 0.14, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export class Graphics {
  constructor(renderer, scene, camera, sun) {
    Object.assign(this, { renderer, scene, camera, sun, t: 0, scan: 0, envKey: "", env: null, envT: 0, shadowHalf: 0 });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.28;
    this.mat = skyMaterial();
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 20), this.mat);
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
      for (const m of ms) if (m && m.isMeshStandardMaterial) { grain(m); if (!m.transparent) o.receiveShadow = true; }
    });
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
      const old = this.env; this.env = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 300); this.scene.environment = this.env.texture; old?.dispose();
    }
    /* ombres : resserrées autour de ce qu'on regarde, donc plus nettes de près */
    const half = Math.round(Math.min(260, Math.max(55, dist * 0.95)) / 15) * 15;
    if (half !== this.shadowHalf) { this.shadowHalf = half; const c = this.sun.shadow.camera; c.left = c.bottom = -half; c.right = c.top = half; c.updateProjectionMatrix(); }
    if ((this.scan -= dt) <= 0) { this.scan = 1; this.enhance(); }
  }
}
const _zen = new THREE.Color(), _grey = new THREE.Color(0.75, 0.78, 0.82);
