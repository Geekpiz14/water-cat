'use strict';
// ================= renderer =================
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !coarse, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.setClearColor(0x2a1a10, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CAM_FOV, innerWidth / innerHeight, TP_NEAR, 12);
const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), coarse ? 4 : 8);

{
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
}
scene.add(new THREE.HemisphereLight(0xffe4c8, 0x7a4a2c, 1.15));
const sun = new THREE.DirectionalLight(0xffc27e, 2.6);
sun.position.set(-0.35, 0.9, -2.2).normalize();
scene.add(sun);
const sunDir = sun.position.clone().normalize();

// ================= materials =================
const uSunView = { value: new THREE.Vector3(0, 0, 1) };
// cat skins: uWater = 0 is the black jelly cat, 1 is the clear water cat. Every material cloned from `jelly` shares these uniforms.
const uWater = { value: 0 }, uWaterT = { value: 0 };
const skinMats = [];   // { m, jc, wc, je, we }: material, jelly colour/env, water colour/env (colours are hex, env is envMapIntensity)
const jelly = new THREE.MeshPhysicalMaterial({
  color: 0x0b0809, roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.85,
});
jelly.onBeforeCompile = sh => {
  sh.uniforms.uSunView = uSunView; sh.uniforms.uWater = uWater; sh.uniforms.uWaterT = uWaterT;
  sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = 'uniform vec3 uSunView;\nuniform float uWater;\nuniform float uWaterT;\nvarying vec3 vWPos;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
  {
    vec3 vdir = normalize(vViewPosition);
    float nv = clamp(dot(normal, vdir), 0.0, 1.0);
    float rim = pow(1.0 - nv, 2.6);
    float thin = pow(1.0 - nv, 1.4);
    float back = pow(clamp(dot(-vdir, uSunView), 0.0, 1.0), 2.0);
    vec3 jl = vec3(0.62, 0.27, 0.07) * (rim * 0.32 + back * thin * 0.9) + vec3(0.10, 0.04, 0.012) * (0.25 + 0.75 * thin) * 0.25;
    // water skin: cool fresnel rims, bright edges and slow glints drifting over the body
    float fr = pow(1.0 - nv, 2.2);
    float ripple = sin(vWPos.y * 150.0 + uWaterT * 4.2 + vWPos.x * 55.0 + sin(vWPos.z * 80.0 + uWaterT * 2.2) * 1.3);
    float glint = pow(max(0.0, ripple), 9.0);
    vec3 wl = vec3(0.10, 0.42, 0.72) * (rim * 0.55 + back * thin * 0.45)
            + vec3(0.72, 0.90, 1.0) * (pow(fr, 2.0) * 0.6 + glint * (0.25 + 0.75 * rim) * 1.5);
    outgoingLight += mix(jl, wl, uWater);
    diffuseColor.a = mix(1.0, mix(0.58, 0.94, fr), uWater);
  }
  #include <opaque_fragment>`);
};
skinMats.push({ m: jelly, jc: 0x0b0809, wc: 0x2f8fd8, je: 0.85, we: 1.5 });

function glassMat(a0, a1, rim) {
  const m = new THREE.MeshStandardMaterial({
    color: 0x000000, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, envMapIntensity: 1.5,
  });
  const A0 = a0.toFixed(3), A1 = a1.toFixed(3), RM = rim.toFixed(3);
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
    {
      float nv = abs(dot(normal, normalize(vViewPosition)));
      float fr = pow(1.0 - nv, 3.0);
      float lum = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
      gl_FragColor.rgb += vec3(0.95, 0.97, 1.0) * fr * ${RM};
      gl_FragColor.a = clamp(${A0} + ${A1} * fr + lum * 0.9, 0.0, 0.92);
    }`);
  };
  m.customProgramCacheKey = () => 'glass' + A0 + A1 + RM;
  return m;
}

function makeBlobTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.65)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function makeEyeTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  for (const cx of [66, 190]) {
    g.save(); g.translate(cx, 64); g.scale(1, 1.1);
    const gr = g.createRadialGradient(-8, -10, 4, 0, 0, 52);
    gr.addColorStop(0, '#fff07a'); gr.addColorStop(0.5, '#ffcc33'); gr.addColorStop(0.85, '#f2b705'); gr.addColorStop(1, '#a86c00');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 52, 0, Math.PI * 2); g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(50,24,0,.85)'; g.stroke();
    // big round-ish pupil like the cat model's eyes (about 55% of the eye width)
    g.fillStyle = '#120803'; g.beginPath(); g.ellipse(0, 3, 28, 37, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(-13, -16, 11, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(12, 17, 5, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}
// dark plinth gap: left half a soft line (opaque at the floor), right half an arched mouth
function makeSlotTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 32;
  const g = c.getContext('2d');
  let gr = g.createLinearGradient(0, 32, 0, 0);
  gr.addColorStop(0, 'rgba(0,0,0,.95)'); gr.addColorStop(0.5, 'rgba(0,0,0,.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 32);
  g.save(); g.beginPath(); g.ellipse(96, 33, 30, 30, 0, Math.PI, 2 * Math.PI); g.closePath(); g.clip();
  gr = g.createRadialGradient(96, 34, 2, 96, 34, 31);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.7, 'rgba(0,0,0,.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(64, 0, 64, 32); g.restore();
  const t = new THREE.CanvasTexture(c); t.anisotropy = aniso;
  return t;
}
function makeFrostTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 64, y = rnd() * 64, r = 2 + rnd() * 9;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,' + (0.25 + rnd() * 0.5).toFixed(2) + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1;
  for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(rnd() * 64, rnd() * 64); g.lineTo(rnd() * 64, rnd() * 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ================= animation helper (manual crossfades, weights normalised) =================
class AnimSet {
  constructor(root, clips, once) {
    this.mixer = new THREE.AnimationMixer(root);
    this.acts = {}; this.list = [];
    for (const clip of clips) {
      // GLB samplers are mostly STEP, which reads as a flipbook; force linear keys (once per clip)
      if (!clip.__lin) { clip.__lin = true; for (const t of clip.tracks) t.setInterpolation(THREE.InterpolateLinear); }
      const a = this.mixer.clipAction(clip);
      const isOnce = once.indexOf(clip.name) >= 0;
      if (isOnce) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      a.weight = 0;
      const e = { name: clip.name, a, w: 0, once: isOnce, dur: clip.duration, on: false };
      this.acts[clip.name] = e; this.list.push(e);
    }
    this.cur = null; this.rate = 5;
  }
  play(name, fade = 0.2, restart = false, startAt = 0, ts = 1) {
    const e = this.acts[name];
    if (!e) return;
    this.rate = 1 / Math.max(fade, 0.001);
    if (this.cur === e && !restart) return;
    if (restart || e.once || e.w < 0.001 || !e.on) { e.a.reset(); e.a.time = startAt; }
    e.a.timeScale = ts; e.a.play(); e.on = true;
    this.cur = e;
  }
  snap(name) {
    for (let i = 0; i < this.list.length; i++) { const e = this.list[i]; e.w = 0; e.a.weight = 0; e.a.stop(); e.on = false; }
    const e = this.acts[name];
    e.w = 1; e.a.reset(); e.a.weight = 1; e.a.timeScale = 1; e.a.play(); e.on = true; this.cur = e;
  }
  get name() { return this.cur ? this.cur.name : ''; }
  finished() { return !!this.cur && this.cur.once && this.cur.a.time >= this.cur.dur - 1e-4; }
  update(dt) {
    const L = this.list, step = this.rate * dt;
    let sum = 0;
    for (let i = 0; i < L.length; i++) {
      const e = L[i], t = e === this.cur ? 1 : 0;
      if (e.w !== t) e.w = t > e.w ? Math.min(t, e.w + step) : Math.max(t, e.w - step);
      sum += e.w;
    }
    for (let i = 0; i < L.length; i++) {
      const e = L[i];
      e.a.weight = sum > 0 ? e.w / sum : 0;
      if (e.on && e.w <= 0 && e !== this.cur) { e.a.stop(); e.on = false; }
    }
    this.mixer.update(dt);
  }
}
