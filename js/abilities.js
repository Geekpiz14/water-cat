'use strict';
// ================= ability data (built from the constants above + colliders + kitchen meshes) =================
const tunnels = [], mouths = [], legs = [], perches = [], climbSpots = [];
const tp = { x: 0, z: 0, nx: 0, nz: 1 };   // tunnel point scratch
function buildAbilityData(C) {
  for (let t = 0; t < TUNNEL_PTS.length; t++) {
    const P = TUNNEL_PTS[t], n = P.length / 2, px = new Float32Array(n), pz = new Float32Array(n), cum = new Float32Array(n);
    const snx = new Float32Array(n), snz = new Float32Array(n);
    for (let i = 0; i < n; i++) { px[i] = P[2 * i]; pz[i] = P[2 * i + 1]; if (i) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]); }
    for (let i = 0; i + 1 < n; i++) {   // segment normal that points into the room
      const dx = px[i + 1] - px[i], dz = pz[i + 1] - pz[i], L = Math.hypot(dx, dz) || 1;
      let nx = -dz / L, nz = dx / L;
      if (nx * (0 - (px[i] + px[i + 1]) / 2) + nz * (0 - (pz[i] + pz[i + 1]) / 2) < 0) { nx = -nx; nz = -nz; }
      snx[i] = nx; snz[i] = nz;
    }
    tunnels.push({ px, pz, cum, n, len: cum[n - 1], snx, snz });
    const N = TUNNEL_N[t];
    for (let e = 0; e < 2; e++) {
      const i = e ? n - 1 : 0, nx = N[2 * e], nz = N[2 * e + 1];
      const m = { x: px[i], z: pz[i], nx, nz, sx: px[i] + nx * GAP_STAND, sz: pz[i] + nz * GAP_STAND, ti: t, end: e };
      tmpV.set(m.sx, 0, m.sz); collide(tmpV, CAT_R); m.sx = tmpV.x; m.sz = tmpV.z;
      mouths.push(m);
    }
  }
  // stool legs (collider circles) and perch candidates on the rungs next to each leg
  for (const c of C.circles) if (/^stool\d+Leg\d+$/.test(c.name)) legs.push({ x: c.x, z: c.z });
  for (let r = 0; r < STOOL_RUNGS.length; r++) {
    const R = STOOL_RUNGS[r];
    for (let e = 0; e < 2; e++) {
      const jx = e ? R[2] : R[0], jz = e ? R[3] : R[1], ox = e ? R[0] : R[2], oz = e ? R[1] : R[3];
      let best = -1, bd = 1e9;
      for (let l = 0; l < legs.length; l++) { const d = Math.hypot(legs[l].x - jx, legs[l].z - jz); if (d < bd) { bd = d; best = l; } }
      if (best < 0 || bd > 0.06) continue;
      const ux = (ox - jx), uz = (oz - jz), L = Math.hypot(ux, uz);
      perches.push({ leg: best, x: jx + ux * 0.26, z: jz + uz * 0.26, ux: ux / L, uz: uz / L });
    }
  }
  // where the top of each ladder lands (table, chair, bench), for the climb missions
  climbSpots.length = 0;
  const cids = ['table', 'chair', 'bench'];
  for (let i = 0; i < LADDERS.length; i++) {
    const g = LADDERS[i], tx = g.x + g.dx * (g.L + 0.06), tz = g.z + g.dz * (g.L + 0.06);
    climbSpots.push({ id: cids[i] || 'bench', x: tx, z: tz, h: surfH(tx, tz, CLIMB_MAX) });
  }
}
function tunnelPoint(t, d) {
  const T_ = tunnels[t]; d = clamp(d, 0, T_.len);
  let i = 0;
  while (i < T_.n - 2 && T_.cum[i + 1] < d) i++;
  const L = T_.cum[i + 1] - T_.cum[i], u = L > 0 ? (d - T_.cum[i]) / L : 0;
  tp.x = T_.px[i] + (T_.px[i + 1] - T_.px[i]) * u; tp.z = T_.pz[i] + (T_.pz[i + 1] - T_.pz[i]) * u;
  tp.nx = T_.snx[i]; tp.nz = T_.snz[i];
  return tp;
}

// ================= ability meshes =================
let blob, peyes, peyeMat, ice, iceMat, blobs, blobEyes, blobShs, mkPts, slots, fxPts, uFxScale, uMkTime;
const uIceA = { value: 1 };
const bl = { on: false, x: 0, y: 0, z: 0, r: 0, h: PUD_H, sx: 1, sz: 1, rot: 0 };                           // liquid blob
const pe = { a: 0, x: 0, y: 0, z: 0, w: 0.026, h: 0.013, rot: 0, bill: true, self: true, tilt: -0.15 };   // small eyes (puddle / tunnel)
const ic = { on: false, s: 1, a: 1, rot: 0 };                                                              // ice cube
const BL_N = 4;   // split: blob 0 = the player, 1..3 decoys
const sb = [];
for (let i = 0; i < BL_N; i++) sb.push({ alive: false, x: 0, z: 0, y: 0, vy: 0, vx: 0, vz: 0, h: 0, sp: 0, life: 0, ph: Math.random() * 6, s: 1, mv: 0 });

function makeLiquidBlobGeo() {   // low wobbly dome, unit radius / height
  const SEG = 30, RING = 6, pos = [], idx = [];
  pos.push(0, 1, 0);
  for (let r = 1; r <= RING; r++) {
    const rho = r / RING, y = Math.pow(Math.max(0, 1 - rho * rho), 0.55);
    for (let s = 0; s < SEG; s++) {
      const a = s / SEG * Math.PI * 2, w = 1 + 0.08 * Math.sin(3 * a + 0.6) + 0.05 * Math.sin(5 * a + 2.1) + 0.03 * Math.sin(8 * a + 1.3);
      pos.push(Math.cos(a) * rho * w, y, Math.sin(a) * rho * w);
    }
  }
  for (let s = 0; s < SEG; s++) idx.push(0, 1 + (s + 1) % SEG, 1 + s);
  for (let r = 1; r < RING; r++) {
    const a0 = 1 + (r - 1) * SEG, a1 = 1 + r * SEG;
    for (let s = 0; s < SEG; s++) {
      const s1 = (s + 1) % SEG;
      idx.push(a0 + s, a0 + s1, a1 + s1, a0 + s, a1 + s1, a1 + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function makeMiniCatGeo() {   // split blob: a jelly drop with two ear nubs and a tail bead, unit radius
  const body = new THREE.SphereGeometry(1, 16, 12); body.scale(1, 0.86, 1.08); body.translate(0, 0.86, 0);
  const eL = new THREE.ConeGeometry(0.36, 0.66, 10); eL.rotateZ(0.42); eL.translate(-0.52, 1.6, 0.05);
  const eR = new THREE.ConeGeometry(0.36, 0.66, 10); eR.rotateZ(-0.42); eR.translate(0.52, 1.6, 0.05);
  const tl = new THREE.SphereGeometry(0.3, 10, 8); tl.translate(0, 1.15, -1.05);
  const g = mergeGeometries([body, eL, eR, tl]);
  [body, eL, eR, tl].forEach(x => x.dispose());
  return g;
}
const PT_VS = `
attribute float aSize; attribute float aAlpha; attribute float aKind; attribute vec3 aCol;
uniform float uScale; varying float vA; varying float vK; varying vec3 vC;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.002), 1.0, 160.0);
  vA = aAlpha; vK = aKind; vC = aCol;
}`;
const PT_FS = `
varying float vA; varying float vK; varying vec3 vC;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  if (vK < 0.5) { float a = (1.0 - r2); a *= a * vA; gl_FragColor = vec4(vC * a, a); }            // soft puff (premultiplied)
  else if (vK < 1.5) {                                                                              // droplet: dark core, rim, highlight
    float hl = 1.0 - smoothstep(0.0, 0.32, length(p - vec2(-0.32, -0.34)));
    float rim = smoothstep(0.45, 0.95, r2);
    vec3 c = vC + vec3(0.62, 0.36, 0.14) * rim * 0.6 + vec3(1.0) * hl * 0.85;
    float a = (1.0 - smoothstep(0.82, 1.0, r2)) * vA; gl_FragColor = vec4(c * a, a);
  } else {                                                                                          // sparkle (additive)
    float core = max(0.0, 1.0 - r2 * 2.2);
    float star = max(0.0, 1.0 - abs(p.x) * 7.0) * max(0.0, 1.0 - abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 7.0) * max(0.0, 1.0 - abs(p.x));
    float v = (core * core * 0.7 + star * 0.75) * vA; gl_FragColor = vec4(vC * v, 0.0);
  }
}`;
const MK_VS = `
attribute float aSize; attribute float aKind; attribute float aPhase;
uniform float uScale; uniform float uTime; varying float vA; varying float vK;
void main() {
  vec3 p = position; float a;
  if (aKind < 0.5) {   // glint: faint, flashing every few seconds
    float c = fract(uTime * 0.23 + aPhase);
    a = 0.22 + 0.78 * smoothstep(0.0, 0.05, c) * (1.0 - smoothstep(0.05, 0.22, c));
  } else {             // cold mist creeping out of the fridge grille along the floor
    float c = fract(uTime * 0.2 + aPhase);
    p += vec3(sin(aPhase * 37.0 + uTime * 0.6) * 0.012, c * 0.016, c * 0.09);
    a = smoothstep(0.0, 0.2, c) * (1.0 - smoothstep(0.5, 1.0, c)) * 0.5;
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float s = aKind < 0.5 ? aSize * (0.75 + 0.5 * a) : aSize * (0.6 + 1.1 * fract(uTime * 0.2 + aPhase));
  gl_PointSize = clamp(s * uScale / max(-mv.z, 0.002), 1.0, 120.0);
  vA = a; vK = aKind;
}`;
const MK_FS = `
varying float vA; varying float vK;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  if (vK < 0.5) {
    float core = max(0.0, 1.0 - r2 * 2.5);
    float star = max(0.0, 1.0 - abs(p.x) * 8.0) * max(0.0, 1.0 - abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 8.0) * max(0.0, 1.0 - abs(p.x));
    float v = (core * core * 0.8 + star * 0.7) * vA; gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * v, 0.0);
  } else { float a = (1.0 - r2); a *= a * vA; gl_FragColor = vec4(vec3(0.9, 0.96, 1.0) * a, a); }
}`;
function ptMaterial(vs, fs, uniforms) {
  return new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
}
// particle pool (mist, droplets, sparkles), CPU-updated, one draw call
const PN = 96;
const pP = new Float32Array(PN * 3), pC = new Float32Array(PN * 3), pAl = new Float32Array(PN), pSz = new Float32Array(PN), pK = new Float32Array(PN);
const pV = new Float32Array(PN * 3), pLife = new Float32Array(PN), pAge = new Float32Array(PN), pG = new Float32Array(PN), pA0 = new Float32Array(PN), pS0 = new Float32Array(PN), pS1 = new Float32Array(PN), pDr = new Float32Array(PN);
let pNext = 0, pLive = 0;
function emit(k, x, y, z, vx, vy, vz, s0, s1, life, r, g, b, a, grav, drag) {
  const i = pNext; pNext = (pNext + 1) % PN;
  pP[i * 3] = x; pP[i * 3 + 1] = y; pP[i * 3 + 2] = z; pV[i * 3] = vx; pV[i * 3 + 1] = vy; pV[i * 3 + 2] = vz;
  pC[i * 3] = r; pC[i * 3 + 1] = g; pC[i * 3 + 2] = b; pK[i] = k; pA0[i] = a; pAl[i] = a; pS0[i] = s0; pS1[i] = s1; pSz[i] = s0;
  pLife[i] = life; pAge[i] = 0; pG[i] = grav; pDr[i] = drag || 0;
}
function emitDrops(x, y, z, n, spd, up, r, g, b, size) {   // little jelly / water droplets flung out
  if (uWater.value > 0.5 && r < 0.2) { r = 0.35; g = 0.68; b = 0.98; }   // water skin: blue splashes instead of dark jelly drops
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = spd * (0.4 + Math.random() * 0.8);
    emit(1, x, y, z, Math.cos(a) * s, up * (0.5 + Math.random()), Math.sin(a) * s, size * (0.7 + Math.random() * 0.6), size * 0.6, 0.5 + Math.random() * 0.4, r, g, b, 1, 2.6, 0.5);
  }
}
function updateParticles(dt) {
  let live = 0;
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) continue;
    pAge[i] += dt;
    if (pAge[i] >= pLife[i]) { pLife[i] = 0; pAl[i] = 0; continue; }
    live++;
    const j = i * 3, dk = 1 - Math.min(1, pDr[i] * dt);
    pV[j + 1] -= pG[i] * dt; pV[j] *= dk; pV[j + 1] *= pK[i] === 0 ? dk : 1; pV[j + 2] *= dk;
    pP[j] += pV[j] * dt; pP[j + 1] += pV[j + 1] * dt; pP[j + 2] += pV[j + 2] * dt;
    if (pK[i] === 1 && pP[j + 1] < 0.0012) { pP[j + 1] = 0.0012; pV[j + 1] *= -0.25; pV[j] *= 0.5; pV[j + 2] *= 0.5; }
    const u = pAge[i] / pLife[i];
    pAl[i] = pA0[i] * (pK[i] === 0 ? Math.min(1, u * 6) * (1 - u) : 1 - u * u);
    pSz[i] = pS0[i] + (pS1[i] - pS0[i]) * u;
  }
  pLive = live;
  fxPts.visible = live > 0;
  if (live > 0) {
    const g = fxPts.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true; g.attributes.aSize.needsUpdate = true;
    g.attributes.aCol.needsUpdate = true; g.attributes.aKind.needsUpdate = true;
  }
}
function clearParticles() { for (let i = 0; i < PN; i++) { pLife[i] = 0; pAl[i] = 0; } if (fxPts) fxPts.visible = false; }

function pushQuad(P, U, I, cx, cz, nx, nz, hw, y0, y1, u0, u1) {   // vertical quad facing (nx, nz)
  const tx = nz, tz = -nx, b = P.length / 3;
  P.push(cx - tx * hw, y0, cz - tz * hw, cx + tx * hw, y0, cz + tz * hw, cx + tx * hw, y1, cz + tz * hw, cx - tx * hw, y1, cz - tz * hw);
  U.push(u0, 0, u1, 0, u1, 1, u0, 1);
  I.push(b, b + 1, b + 2, b, b + 2, b + 3);
}
function buildAbilityMeshes(liqMat) {
  // --- spot markers: dark gap at the foot of the plinths + arched mouths (one mesh)
  const P = [], U = [], I = [];
  for (const L of GAP_LINES) pushQuad(P, U, I, L[0], L[1], L[2], L[3], L[4], 0, 0.0075, 0.02, 0.48);
  for (const m of mouths) pushQuad(P, U, I, m.x + m.nx * 0.0006, m.z + m.nz * 0.0006, m.nx, m.nz, 0.038, 0, 0.02, 0.52, 0.98);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); sg.setIndex(I);
  slots = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: makeSlotTex(), transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  slots.renderOrder = 1; slots.matrixAutoUpdate = false; scene.add(slots);
  // --- glints (mouths, puddle, rungs) and cold mist at the fridge grille (one Points, animated in the shader)
  const mp = [], ms = [], mk = [], mph = [];
  const addM = (x, y, z, s, k) => { mp.push(x, y, z); ms.push(s); mk.push(k); mph.push(Math.random()); };
  for (const m of mouths) addM(m.x + m.nx * 0.006, 0.017, m.z + m.nz * 0.006, 0.006, 0);
  const pg = [[-1.27, -0.075], [-1.215, 0.0], [-1.295, 0.0], [-1.25, 0.045]];
  for (const q of pg) if (inPuddle(q[0], q[1], 0.01)) addM(q[0], 0.0035, q[1], 0.005, 0);
  addM(0.4672, 0.2345, -1.7184, 0.0065, 0); addM(1.2267, 0.2345, -1.8162, 0.0065, 0);   // rung tops facing the room
  for (let i = 0; i < 6; i++) addM(-1.605 + i * 0.022, 0.006, -2.058, 0.028, 1);
  addM(FRIDGE_X + 0.03, 0.013, -2.026, 0.005, 0);
  const mg = new THREE.BufferGeometry();
  mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); mg.setAttribute('aSize', new THREE.Float32BufferAttribute(ms, 1));
  mg.setAttribute('aKind', new THREE.Float32BufferAttribute(mk, 1)); mg.setAttribute('aPhase', new THREE.Float32BufferAttribute(mph, 1));
  uFxScale = { value: 600 }; uMkTime = { value: 0 };
  mkPts = new THREE.Points(mg, ptMaterial(MK_VS, MK_FS, { uScale: uFxScale, uTime: uMkTime }));
  mkPts.frustumCulled = false; mkPts.renderOrder = 4; scene.add(mkPts);
  // --- particle pool
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(pP, 3).setUsage(THREE.DynamicDrawUsage));
  fg.setAttribute('aCol', new THREE.BufferAttribute(pC, 3).setUsage(THREE.DynamicDrawUsage));
  fg.setAttribute('aAlpha', new THREE.BufferAttribute(pAl, 1).setUsage(THREE.DynamicDrawUsage));
  fg.setAttribute('aSize', new THREE.BufferAttribute(pSz, 1).setUsage(THREE.DynamicDrawUsage));
  fg.setAttribute('aKind', new THREE.BufferAttribute(pK, 1).setUsage(THREE.DynamicDrawUsage));
  fxPts = new THREE.Points(fg, ptMaterial(PT_VS, PT_FS, { uScale: uFxScale }));
  fxPts.frustumCulled = false; fxPts.renderOrder = 5; fxPts.visible = false; scene.add(fxPts);
  // --- liquid cat blob (puddle, gap, fridge) and its small eyes
  // flat and seen at grazing angles, so tame the fresnel reflection or it reads as a silver puddle, not a black cat
  const blobMat = liqMat.clone(); blobMat.onBeforeCompile = liqMat.onBeforeCompile;
  blobMat.clearcoat = 0.3; blobMat.specularIntensity = 0.45; blobMat.envMapIntensity = 0.09; blobMat.roughness = 0.16;
  skinMats.push({ m: blobMat, jc: 0x040203, wc: 0x2374b4, je: 0.09, we: 0.42 });   // puddle / tunnel blob follows the cat skin
  blob = new THREE.Mesh(makeLiquidBlobGeo(), blobMat); blob.visible = false; blob.frustumCulled = false; scene.add(blob);
  peyeMat = new THREE.MeshBasicMaterial({ map: eyeMat.map, transparent: true, alphaTest: 0.04, depthWrite: true, toneMapped: false, opacity: 0 });
  peyes = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), peyeMat); peyes.rotation.order = 'YXZ'; peyes.renderOrder = 2;
  peyes.visible = false; peyes.frustumCulled = false; scene.add(peyes);
  // --- ice cube (rounded, frosted, fresnel edges; the cat stays visible inside)
  iceMat = new THREE.MeshStandardMaterial({ color: 0xd8efff, roughness: 0.12, metalness: 0, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, envMapIntensity: 1.7, map: makeFrostTex() });
  iceMat.onBeforeCompile = sh => {
    sh.uniforms.uIceA = uIceA;
    sh.fragmentShader = 'uniform float uIceA;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
    {
      float nv = abs(dot(normal, normalize(vViewPosition)));
      float fr = pow(1.0 - nv, 2.2);
      float frost = texture2D(map, vMapUv).a;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.93, 0.98, 1.0), clamp(fr * 0.55 + frost * 0.35, 0.0, 1.0));
      gl_FragColor.a = clamp((0.16 + 0.62 * fr + frost * 0.3) * uIceA, 0.0, 0.94);
    }`);
  };
  iceMat.customProgramCacheKey = () => 'iceCube1';
  ice = new THREE.Mesh(new RoundedBoxGeometry(ICE_HALF * 2, ICE_HALF * 2, ICE_HALF * 2, 3, 0.011), iceMat);
  ice.renderOrder = 4; ice.visible = false; scene.add(ice);
  // --- split: four mini jelly cats (instanced), their eyes and soft shadows
  blobs = new THREE.InstancedMesh(makeMiniCatGeo(), jelly, BL_N); blobs.frustumCulled = false; blobs.visible = false;
  blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(blobs);
  const bem = new THREE.MeshBasicMaterial({ map: eyeMat.map, transparent: true, alphaTest: 0.3, depthWrite: true, toneMapped: false });
  blobEyes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.5), bem, BL_N); blobEyes.frustumCulled = false; blobEyes.visible = false;
  blobEyes.instanceMatrix.setUsage(THREE.DynamicDrawUsage); blobEyes.renderOrder = 2; scene.add(blobEyes);
  const shg = new THREE.PlaneGeometry(1, 1); shg.rotateX(-Math.PI / 2);
  blobShs = new THREE.InstancedMesh(shg, new THREE.MeshBasicMaterial({ map: shCat.material.map, color: 0x000000, transparent: true, opacity: 0.45,
    depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), BL_N);
  blobShs.frustumCulled = false; blobShs.visible = false; blobShs.renderOrder = 1; blobShs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(blobShs);
}
