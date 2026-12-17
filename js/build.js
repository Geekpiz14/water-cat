'use strict';
// ================= build scene from loaded assets =================
let kitchenRoot = null, cupObj = null;
// the bowl model has a flat disc closing its mouth: remove it so the cat can walk in and be seen inside
function openBowlMouth(kitchen) {
  const o = kitchen.getObjectByName('Props');
  if (!o || !o.isMesh || !o.geometry.index) return;
  const g = o.geometry, pos = g.attributes.position, idx = g.index, mw = o.matrixWorld;
  const v = new THREE.Vector3(), cap = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mw);
    const dx = v.x - BOWL_X, dz = v.z - BOWL_Z, p = dx * BOWL_UX + dz * BOWL_UZ, lat = dx * BOWL_VX + dz * BOWL_VZ;
    cap[i] = Math.hypot(lat, v.y - BOWL_AXIS_Y) < 0.080 && ((p > 0.050 && p < 0.062) || (p > 0.070 && p < 0.080)) ? 1 : 0;   // on the two cap discs closing the bowl's mouth
  }
  const keep = [];
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    if (cap[a] && cap[b] && cap[c]) continue;
    keep.push(a, b, c);
  }
  g.setIndex(keep);
  g.computeBoundingSphere();
  // the model is an open tube at the back too: close it with a disc in the inner surface's colour
  const N = 24, R = 0.078, pr = -0.0715, pts = [], uvs = [], bi = [];
  const put = (lat, y) => { pts.push(BOWL_X + BOWL_UX * pr + BOWL_VX * lat, y, BOWL_Z + BOWL_UZ * pr + BOWL_VZ * lat); uvs.push(0.41, 0.69); };
  put(0, BOWL_AXIS_Y);
  for (let i = 0; i <= N; i++) { const a = Math.PI * 2 * i / N; put(Math.cos(a) * R, BOWL_AXIS_Y + Math.sin(a) * R); }
  for (let i = 1; i <= N; i++) bi.push(0, i, i + 1);
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  bg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  bg.setIndex(bi);
  kitchen.add(new THREE.Mesh(bg, o.material));
}
function build(C, kg, cg, mg) {
  B = C.bounds;
  for (const b of C.boxes) {
    const r = b.rotY || 0;   // radians, same sense as three.js rotation.y (checked against work/kitchen/colliders_top.png)
    boxes.push({ x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2, c: Math.cos(r), s: Math.sin(r), br: Math.hypot(b.w, b.d) / 2 });
  }
  for (const c of C.circles) circles.push({ x: c.x, z: c.z, r: c.r, glass: false, leg: /Leg\d+$/.test(c.name || ''), trash: c.name === 'trashCan', bowl: c.name === 'catBowl' });
  const P = C.points;
  glassX = P.glass[0]; glassZ = P.glass[1];
  circles.push({ x: glassX, z: glassZ, r: GLASS_R, glass: true, trash: false, bowl: false });
  catSpawnX = P.catSpawn[0]; catSpawnZ = P.catSpawn[1];
  mouseSpawnX = P.mouseSpawn[0]; mouseSpawnZ = P.mouseSpawn[1];
  phi0 = Math.atan2(P.camRefTarget[2] - P.camRefPos[2], P.camRefTarget[0] - P.camRefPos[0]);

  // kitchen: baked light -> unlit
  const kitchen = kitchenRoot = kg.scene;
  const cupMat = glassMat(0.05, 0.6, 0.8), winMat = glassMat(0.015, 0.2, 0.35), puddleMat = glassMat(0.06, 0.3, 0.45);
  kitchen.traverse(o => {
    if (!o.isMesh) return;
    const n = o.name;
    if (n.startsWith('Glass')) {
      o.material = (n === 'GlassCup' || n === 'GlassVase') ? cupMat : n === 'GlassPuddle' ? puddleMat : winMat;
      o.renderOrder = 3;
    } else {
      const old = o.material, map = old.map;
      if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = aniso; }
      o.material = new THREE.MeshBasicMaterial({ map, side: old.side, toneMapped: false });
      if (!map) o.material.color.copy(old.color);
      old.dispose();
    }
  });
  kitchen.updateMatrixWorld(true);
  openBowlMouth(kitchen);
  kitchen.traverse(o => { o.matrixAutoUpdate = false; });
  cupObj = kitchen.getObjectByName('GlassCup');
  scene.add(kitchen);
  buildFloorHeight(kitchen);
  buildPuddleMask(kitchen.getObjectByName('GlassPuddle'), kitchen.getObjectByName('Rugs'));
  buildGrid();

  // cat
  catRoot = new THREE.Group(); catRoot.rotation.order = 'YXZ';
  catModel = cg.scene; catModel.scale.setScalar(CAT_SCALE);
  catRoot.add(catModel); scene.add(catRoot);
  catModel.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    if (o.material.name === 'CatJelly' || o.name === 'CatBody') o.material = jelly;
    else {
      const m = o.material;
      if (m.emissive) { m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.75; }
      m.envMapIntensity = 0.8;
    }
  });
  catAnim = new AnimSet(catModel, cg.animations, ['Jump', 'Dive', 'Sit', 'LieDown', 'LookUp', 'Stretch', 'CurledUp', 'Shrink']);
  const head = catModel.getObjectByName('head');
  eyeAnchor = new THREE.Object3D(); eyeAnchor.position.set(0, 0.03, 0.14);   // head-local (authored units): just in front of the eyes
  (head || catModel).add(eyeAnchor);
  chestBone = catModel.getObjectByName('chest');
  if (chestBone) chestRestY = chestBone.position.y;

  // ladders: two rails and rungs from the floor to each surface, on the same ladPos() line the cat hops along
  const ladMat = new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.75 });
  const bar = (p, q, r) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), 8), ladMat);
    m.position.set((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(q.x - p.x, q.y - p.y, q.z - p.z).normalize());
    m.castShadow = true; scene.add(m);
  };
  for (const g of LADDERS) {
    const perpX = -g.dz * 0.045, perpZ = g.dx * 0.045;   // half-width of the ladder
    const L0 = ladPos(0, g), L1 = ladPos(g.N + 1, g);
    for (const sg of [-1, 1]) bar({ x: L0.x + sg * perpX, y: L0.y, z: L0.z + sg * perpZ }, { x: L1.x + sg * perpX, y: L1.y, z: L1.z + sg * perpZ }, 0.01);
    for (let k = 1; k <= g.N; k++) { const r = ladPos(k, g); bar({ x: r.x - perpX, y: r.y + 0.008, z: r.z - perpZ }, { x: r.x + perpX, y: r.y + 0.008, z: r.z + perpZ }, 0.008); }
  }

  // mice: one rig + mixer per mouse (mice[0] keeps the old mouseRoot / mouseAnim names for the story)
  for (let i = 0; i < MAX_MICE; i++) {
    const m = mice[i];
    const root = new THREE.Group();
    const mm = i === 0 ? mg.scene : SkeletonUtils.clone(mg.scene);
    mm.scale.setScalar(MOUSE_SCALE);
    root.add(mm); scene.add(root);
    mm.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    m.root = root; m.anim = new AnimSet(mm, mg.animations, ['Lunge']);
    if (i === 0) { mouseRoot = root; mouseAnim = m.anim; }
  }

  // jelly liquid + eyes inside the glass
  const lg = new THREE.CylinderGeometry(0.0287, 0.0268, 1, 28, 1); lg.translate(0, 0.5, 0);
  const liqMat = jelly.clone(); liqMat.onBeforeCompile = jelly.onBeforeCompile; liqMat.envMapIntensity = 0.18; liqMat.color.setHex(0x040203);   // same program, darker: reads black, not grey-brown
  skinMats.push({ m: liqMat, jc: 0x040203, wc: 0x1c70b8, je: 0.18, we: 0.55 });   // liquid in the glass follows the cat skin
  liquid = new THREE.Mesh(lg, liqMat); liquid.position.set(glassX, LIQ_BASE, glassZ); liquid.scale.y = 0.001;
  liquid.visible = false; scene.add(liquid);
  const eg = new THREE.CylinderGeometry(EYE_R, EYE_R, EYE_H, 12, 1, true, -EYE_W / EYE_R / 2, EYE_W / EYE_R);
  eyeMat = new THREE.MeshBasicMaterial({ map: makeEyeTex(), transparent: true, alphaTest: 0.04, depthWrite: true, toneMapped: false, opacity: 0 });
  eyes = new THREE.Mesh(eg, eyeMat); eyes.position.set(glassX, EYE_Y, glassZ); eyes.renderOrder = 2;
  eyes.visible = false; scene.add(eyes);

  // soft blob shadows
  const blobTex = makeBlobTex();
  const blobSh = (w, l, op) => {
    const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, opacity: op, depthWrite: false,
      toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const s = new THREE.Mesh(g, m); s.renderOrder = 1; scene.add(s); return s;
  };
  shCat = blobSh(0.05, 0.075, 0.55);
  shMouse = blobSh(0.085, 0.15, 0.5);
  mice[0].sh = shMouse;
  for (let i = 1; i < MAX_MICE; i++) mice[i].sh = blobSh(0.085, 0.15, 0.5);
  const shG = blobSh(0.105, 0.105, 0.42); shG.position.set(glassX, floorH(glassX, glassZ) + 0.0012, glassZ);

  buildAbilityData(C);
  buildAbilityMeshes(liqMat);
}

// ================= reset / respawn =================
function resetAbilities() {
  bl.on = false; pe.a = 0; ic.on = false;
  for (let i = 0; i < BL_N; i++) sb[i].alive = false;
  loopOff('slither', 0.1); loopOff('ice', 0.1);
  clearParticles();
  cat.sy = cat.sxz = cat.sz = cat.chest = 1; cat.pitch = cat.roll = cat.pz = 0; cat.jA = 0; cat.hid = false; cat.bowl = false; cat.ab = -1;
  cat.vx = cat.vz = 0; cat.back = false;
  for (const m of mice) m.decoy = -1;
  S.splitCd = 0; S.boost = 0; spot.kind = 0; spot.i = -1;
  if (catModel) catModel.position.set(0, 0, 0);
  if (chestBone) chestBone.position.y = chestRestY;
  fx.dim = fx.eg = fx.ei = 0;
}
function resetWorld(keepMice) {
  resetAbilities();
  cat.p.set(catSpawnX, 0, catSpawnZ);
  cat.yaw = cat.tYaw = Math.atan2(Math.cos(phi0), Math.sin(phi0));   // facing away from the back-view camera
  cat.dx = Math.sin(cat.yaw); cat.dz = Math.cos(cat.yaw);
  cat.speed = 0; cat.s = 'free'; cat.vis = true; cat.k = 1; cat.t = 0; cat.ev = 0;
  cat.y = floorH(cat.p.x, cat.p.z); cat.life = 0; cat.lifeStage = 0;
  catRoot.rotation.set(0, cat.yaw, 0);
  catAnim.snap('Idle');
  fx.liq = 0; fx.eyes = 0;
  // the stage's pack of mice comes out of the hole together; on respawn (keepMice) they stay where they are
  if (!keepMice) {
    const n = clamp(S.mouseCount || 1, 1, MAX_MICE);
    for (let i = 0; i < MAX_MICE; i++) {
      const m = mice[i];
      m.active = i < n;
      if (m.root) m.root.visible = m.active;
      if (m.sh) m.sh.visible = m.active;
      if (!m.active) continue;
      const sp = mouseSpawns.length ? mouseSpawns[i % mouseSpawns.length] : { x: mouseSpawnX, z: mouseSpawnZ };
      m.p.set(sp.x, 0, sp.z); m.y = floorH(m.p.x, m.p.z);
      m.yaw = Math.atan2(cat.p.x - m.p.x, cat.p.z - m.p.z) + Math.PI;
      m.speed = 0; m.s = 'pause'; m.t = 0; m.wait = 1.0 + i * 0.35 + Math.random() * 0.6; m.wn = m.wi = 0;
      m.lost = 0; m.hunt = false; m.unreach = 0; m.ignore = 0; m.decoy = -1; m.replan = 0; m.sq = 3 + Math.random() * 5; m.sn = 0.4; m.dist = 9;
      if (m.anim) m.anim.snap('Sniff');
    }
  }
  S.grace = GRACE;
  applyTransforms();
  updateCamera(0, true);
}

// ================= caught: melt into black jelly, the drops gather at the spawn point, rise again =================
const DEATH = { melt: 0.36, travel: 0.95, gather: 0.22, total: 1.95 };
const dB = [];
for (let i = 0; i < BL_N; i++) dB.push({ x0: 0, y0: 0, z0: 0, mx: 0, my: 0, mz: 0, tx: 0, tz: 0, dl: 0, tr: 1, h: 0 });

function triggerCaught(m) {
  if (S.state !== 'play') return;
  S.state = 'caught'; S.ct = 0; S.respawned = false; S.ev = 0; cam.shake = 0.4; cat.speed = 0;
  const d0 = S.d0, dx = cat.p.x, dy = Math.max(cat.y, 0.004), dz = cat.p.z;
  d0.x = dx; d0.y = dy; d0.z = dz;
  for (let i = 0; i < BL_N; i++) sb[i].alive = false;
  bl.on = false; pe.a = 0; ic.on = false; loopOff('slither', 0.1); loopOff('ice', 0.1);
  cat.vis = true; cat.sy = 1; cat.sxz = 1; cat.sz = 1; cat.pitch = 0; cat.roll = 0; cat.pz = 0; cat.hid = false; cat.jA = 0; cat.k = 1;
  if (catModel) catModel.position.set(0, 0, 0);
  const sx = catSpawnX, sz = catSpawnZ, fy = floorH(sx, sz);
  for (let i = 0; i < BL_N; i++) {
    const d = dB[i], b = sb[i], a = (i / BL_N) * 6.2832 + Math.random() * 0.5;
    d.x0 = dx + Math.sin(a) * 0.018; d.z0 = dz + Math.cos(a) * 0.018; d.y0 = dy;
    d.tx = sx + Math.sin(a + 1.3) * 0.036; d.tz = sz + Math.cos(a + 1.3) * 0.036;
    d.mx = (d.x0 + d.tx) / 2 + Math.sin(a) * 0.10; d.mz = (d.z0 + d.tz) / 2 + Math.cos(a) * 0.10;
    d.my = Math.max(dy, fy) + 0.09 + 0.04 * (i & 1);
    d.dl = i * 0.05; d.tr = 0.80 + (i & 1) * 0.08; d.h = a;
    b.alive = false; b.s = 0.5; b.mv = 0; b.ph = Math.random() * 6; b.h = a;
  }
  snd('caught', 0.9);
  if (m) sndMouseAt(m, 'chomp', 1); else sndMouse('chomp', 1);
  snd('pop', 0.45, dx, dy + 0.01, dz, 0.8);
}
function updateCaught(dt) {
  S.ct += dt;
  const t = S.ct, M = DEATH.melt, TR = DEATH.travel;
  const d0 = S.d0, sx = catSpawnX, sz = catSpawnZ, fy = floorH(sx, sz);
  cat.p.x = sx; cat.p.z = sz; cat.y = fy;   // overwritten below while the drops travel
  if (t < M) {
    // melt into a black puddle
    const u = clamp(t / M, 0, 1), grow = smooth(0, 0.85, u);
    cat.sy = lerp(1, 0.16, smooth(0.1, 0.75, u)); cat.sxz = lerp(1, 1.75, smooth(0.2, 1, u));
    cat.vis = u < 0.66; cat.k = 1; cat.pitch = 0; cat.roll = 0; cat.pz = 0;
    cat.p.x = d0.x; cat.p.z = d0.z; cat.y = d0.y;
    bl.on = true; bl.x = d0.x; bl.z = d0.z; bl.y = d0.y + 0.0006; bl.rot = cat.yaw;
    bl.r = PUD_R * 2.15 * grow * (1 + Math.sin(t * 30) * 0.05); bl.h = PUD_H * (1.5 - 0.5 * u); bl.sx = 1; bl.sz = 1;
    if (!(S.ev & 1) && t > 0.08) { S.ev |= 1; emitDrops(d0.x, d0.y + 0.012, d0.z, 8, 0.14, 0.22, 0.03, 0.015, 0.01, 0.0042); }
    return;
  }
  if (t < M + TR) {
    // the black drops scatter out of the puddle, hop down and stream to the spawn point
    const tt = t - M;
    bl.on = true; bl.x = d0.x; bl.z = d0.z; bl.y = d0.y + 0.0006; bl.rot = 0;
    bl.r = PUD_R * 2.15 * (1 - smooth(0, 0.18, tt)); bl.h = PUD_H; bl.sx = 1; bl.sz = 1;
    if (bl.r < 0.0015) bl.on = false;
    let cx = 0, cz = 0, cy = 0, n = 0, maxU = 0;
    for (let i = 0; i < BL_N; i++) {
      const d = dB[i], b = sb[i];
      const u = clamp((tt - d.dl) / d.tr, 0, 1), e = u * u * (3 - 2 * u);
      const a0 = (1 - e) * (1 - e), a1 = 2 * e * (1 - e), a2 = e * e;
      const burst = 1 - smooth(0, 0.22, u);
      b.x = a0 * d.x0 + a1 * d.mx + a2 * d.tx + Math.sin(d.h + i * 1.7) * 0.055 * burst;
      b.z = a0 * d.z0 + a1 * d.mz + a2 * d.tz + Math.cos(d.h + i * 1.7) * 0.055 * burst;
      let y = a0 * d.y0 + a1 * d.my + a2 * fy;
      b.ph += dt * (13 + 7 * (1 - e));
      b.y = u >= 1 ? fy + Math.abs(Math.sin(b.ph)) * 0.006 : Math.max(0.004, y);
      b.s = lerp(0.55, 1.0, smooth(0, 0.14, u)); b.mv = u < 1 ? 1 : 0; b.alive = true;
      if (u > maxU) maxU = u;
      cx += b.x; cz += b.z; cy += b.y; n++;
    }
    cat.p.x = cx / n; cat.p.z = cz / n; cat.y = cy / n; cat.vis = false; cat.k = 1;
    const pr = smooth(0.3, 1, maxU);
    bl.x = sx; bl.z = sz; bl.y = fy + 0.0005;
    bl.r = PUD_R * 2.3 * pr * (1 + Math.sin(t * 22) * 0.03); bl.h = PUD_H * (1.2 - 0.3 * pr); bl.on = pr > 0.01;
    return;
  }
  // gather at the spawn point and rise back out of the black jelly
  const g = t - M - TR;
  bl.x = sx; bl.z = sz; bl.y = fy + 0.0005; bl.rot = 0; bl.sx = 1; bl.sz = 1;
  if (g < DEATH.gather) {
    const u = g / DEATH.gather, e = smooth(0, 1, u);
    cat.vis = false;
    for (let i = 0; i < BL_N; i++) {
      const d = dB[i], b = sb[i];
      b.x = lerp(d.tx, sx, e); b.z = lerp(d.tz, sz, e); b.y = fy + Math.abs(Math.sin(b.ph + g * 14)) * 0.004 * (1 - e);
      b.s = 0.95 * (1 - e * 0.85); b.mv = 0; b.alive = u < 0.96; b.ph += dt * 14;
    }
    bl.on = true; bl.r = PUD_R * lerp(2.3, 1.05, e) * (1 + Math.sin(t * 20) * 0.03); bl.h = PUD_H * lerp(0.9, 1.0, e);
    return;
  }
  if (!S.respawned) {
    S.respawned = true;
    resetWorld(true);   // cat and camera are back at the start; the mice keep their positions; the cold jelly keeps the reform smooth
    for (let i = 0; i < BL_N; i++) sb[i].alive = false;
    bl.on = true; bl.r = PUD_R; bl.h = PUD_H; bl.x = cat.p.x; bl.z = cat.p.z; bl.y = cat.y + 0.0004; bl.rot = 0; bl.sx = 1; bl.sz = 1;
    cat.vis = true; cat.sy = 0.14; cat.sxz = 1.6; cat.jA = 0;
    snd('respawn', 0.8);
  }
  const r = g - DEATH.gather, R_END = KR_T[KR_T.length - 1];
  reformPose(r);
  if (r >= R_END) {
    cat.sy = cat.sxz = 1; cat.vis = true; bl.on = false; cat.s = 'free'; cat.t = 0; cat.ev = 0; cat.k = 1; cat.hid = false;
    jiggle(0.16);
    S.state = 'play'; S.ct = 0; S.grace = GRACE; S.fade = 0;
  }
}
function resetKey() {
  if (S.state !== 'play') return;
  cam.yoT = cam.poT = cam.fpPT = cam.fpYoT = 0;
  resetWorld(); S.state = 'play'; S.fade = 0;
  snd('respawn', 0.6);
}
