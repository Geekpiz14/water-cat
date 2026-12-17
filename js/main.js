'use strict';
// ================= per-frame =================
const vigEl = $('vig'), fadeEl = $('fade'), dimEl = $('dim'), egEl = $('eg'), eiEl = $('ei');
function applyTransforms() {
  catRoot.position.set(cat.p.x, cat.y, cat.p.z); catRoot.rotation.set(cat.pitch, cat.yaw, cat.roll);
  let jy = 1, jx = 1;
  if (cat.jA > 0) { const j = cat.jA * Math.exp(-cat.jT * 6.5) * Math.sin(cat.jT * 30); jy = 1 + j; jx = 1 - j * 0.5; }
  const s = CAT_SCALE * Math.max(cat.k, 1e-4);
  catModel.scale.set(s * cat.sxz * jx, s * cat.sy * jy, s * cat.sxz * jx * cat.sz);
  catModel.position.set(0, 0, cat.pz);
  catModel.visible = cam.fpw < 0.55;
  catRoot.visible = cat.vis && cat.k > 0.01;
  if (chestBone) chestBone.position.y = chestRestY * cat.chest;
  for (let i = 0; i < MAX_MICE; i++) {
    const m = mice[i];
    if (!m.root) continue;
    m.root.visible = m.active;
    if (m.sh) m.sh.visible = m.active;
    if (!m.active) continue;
    m.root.position.set(m.p.x, m.y, m.p.z); m.root.rotation.y = m.yaw;
    if (m.sh) { m.sh.position.set(m.p.x, m.y + 0.0012, m.p.z); m.sh.rotation.y = m.yaw; }
  }
  // blob shadows
  shCat.visible = catRoot.visible;
  if (shCat.visible) {
    const fl = surfH(cat.p.x, cat.p.z, cat.y), up = Math.max(0, cat.y - fl), iceS = ic.on ? 1.5 * ic.s : 1;
    const sc = (1 - Math.min(up / 0.15, 0.6)) * (ic.on ? 1 : cat.k) * iceS * (cat.s === 'stretchUp' ? 1 + 0.6 * smooth(0.2, 0.6, cat.t) : 1);
    shCat.position.set(cat.p.x, fl + 0.0012, cat.p.z); shCat.rotation.y = cat.yaw; shCat.scale.set(sc * cat.sxz, 1, sc * cat.sxz);
    shCat.material.opacity = 0.55 * Math.min(1, sc);
  }
}
function applyAbilityMeshes() {
  const fpHide = cam.fpw > 0.55;
  blob.visible = bl.on && bl.r > 0.0008;
  if (blob.visible) { blob.position.set(bl.x, bl.y, bl.z); blob.rotation.y = bl.rot; blob.scale.set(bl.r * bl.sx, bl.h, bl.r * bl.sz); }
  peyes.visible = pe.a > 0.01 && !(fpHide && pe.self);
  if (peyes.visible) {
    peyes.position.set(pe.x, pe.y, pe.z);
    peyes.rotation.set(pe.tilt, pe.bill ? Math.atan2(camera.position.x - pe.x, camera.position.z - pe.z) : pe.rot, 0);
    peyes.scale.set(pe.w, pe.h * fx.blinkS, 1); peyeMat.opacity = pe.a;
  }
  ice.visible = ic.on && ic.s > 0.01 && !fpHide;   // in first person the frost overlay stands in for the cube walls
  if (ice.visible) { ice.position.set(cat.p.x, floorH(cat.p.x, cat.p.z) + ICE_HALF * ic.s + 0.0004, cat.p.z); ice.rotation.y = ic.rot; ice.scale.setScalar(ic.s); uIceA.value = ic.a; }
  // split / death blobs: bodies, billboard eyes, shadows
  let n = 0;
  for (let i = 0; i < BL_N; i++) {
    const b = sb[i];
    if (!b.alive || (i === 0 && fpHide && cat.s === 'split')) continue;
    const hop = Math.abs(Math.sin(b.ph)) * 0.0045 * b.mv, sq = 1 - 0.16 * b.mv * (1 - Math.abs(Math.sin(b.ph))) , r = BLOB_R * b.s;
    const g = surfH(b.x, b.z, b.y), y = b.y + hop;
    tmpQ.setFromAxisAngle(YAX, b.h); tmpV.set(b.x, y, b.z); tmpS.set(r / Math.sqrt(sq), r * sq, r / Math.sqrt(sq));
    tmpM.compose(tmpV, tmpQ, tmpS); blobs.setMatrixAt(n, tmpM);
    const cy = Math.atan2(camera.position.x - b.x, camera.position.z - b.z);
    tmpQ.setFromAxisAngle(YAX, cy);
    tmpV.set(b.x + Math.sin(cy) * r * 1.02, y + r * 1.0 * sq, b.z + Math.cos(cy) * r * 1.02);
    tmpS.set(r * 1.5, r * 1.5 * fx.blinkS, 1);
    tmpM.compose(tmpV, tmpQ, tmpS); blobEyes.setMatrixAt(n, tmpM);
    tmpQ.identity(); tmpV.set(b.x, g + 0.0013, b.z); const ss = r * 2.6 * (1 - Math.min(0.5, (b.y - g + hop) / 0.03));
    tmpS.set(ss, 1, ss); tmpM.compose(tmpV, tmpQ, tmpS); blobShs.setMatrixAt(n, tmpM);
    n++;
  }
  blobs.count = blobEyes.count = blobShs.count = n;
  blobs.visible = blobEyes.visible = blobShs.visible = n > 0;
  if (n) { blobs.instanceMatrix.needsUpdate = true; blobEyes.instanceMatrix.needsUpdate = true; blobShs.instanceMatrix.needsUpdate = true; }
}
function setOp(el, v, key) { if (Math.abs(v - fx[key]) > 0.006 || (v === 0 && fx[key] !== 0)) { el.style.opacity = v; fx[key] = v; } }
function updateFx(dt) {
  let near = 0;
  if (S.state === 'play' && !cat.hid) {
    for (let i = 0; i < MAX_MICE; i++) {
      const m = mice[i];
      if (!m.active || m.decoy >= 0) continue;
      if (m.s === 'chase' || m.s === 'lunge' || m.s === 'alert') near = Math.max(near, clamp(1 - (m.dist - 0.1) / 0.55, 0, 1));
    }
  }
  fx.vig += (near - fx.vig) * damp(3, dt);
  const hb0 = fx.hb;
  fx.hb = (fx.hb + dt * (1.1 + 1.3 * fx.vig)) % 1;
  // one lub-dub per vignette beat, just ahead of the visual peak at 0.06
  if (fx.vig > 0.06 && crossedPhase(hb0, fx.hb, 0.035, true)) snd('heartbeat', 0.2 + 0.8 * fx.vig, undefined, 0, 0, 0.95 + 0.12 * fx.vig);
  const p = fx.hb, b1 = (p - 0.06) / 0.05, b2 = (p - 0.26) / 0.06;
  const beat = Math.exp(-b1 * b1) + 0.6 * Math.exp(-b2 * b2);
  const op = fx.vig < 0.005 ? 0 : fx.vig * (0.4 + 0.6 * beat);
  if (Math.abs(op - fx.vigShown) > 0.008 || (op === 0 && fx.vigShown !== 0)) { vigEl.style.opacity = op; fx.vigShown = op; }
  const fd = S.fade;
  if (Math.abs(fd - fx.fadeShown) > 0.004 || (fd === 0 && fx.fadeShown !== 0)) { fadeEl.style.opacity = fd; fx.fadeShown = fd; }
  // first-person overlays: dark under the plinths, jelly tint in the glass, frost in the ice
  const w = cam.fpw, s = cat.s;
  const dimT = w * (s === 'gap' ? 0.93 : (s === 'gapIn' && cat.t > 0.7) ? 0.93 * smooth(0.7, 0.95, cat.t) : (s === 'gapOut' && cat.t < 0.3) ? 0.93 * (1 - smooth(0, 0.3, cat.t)) :
    (s === 'iceIn' && cat.t > 0.6 && cat.t < 1.1) ? 0.8 * smooth(0.6, 0.78, cat.t) * (1 - smooth(1.0, 1.1, cat.t)) : 0);
  fx.dim += (dimT - fx.dim) * damp(dimT > fx.dim ? 9 : 5, dt);
  const egT = w * ((s === 'hidden' || (s === 'dive' && fx.liq > 0.5)) ? 1 : (s === 'puddle' || s === 'puddleIn' && cat.t > 0.4) ? 0.55 : 0);
  fx.eg += (egT - fx.eg) * damp(6, dt);
  const eiT = w * ((s === 'ice' || (s === 'iceIn' && cat.t > 1.02)) ? 1 : 0);
  fx.ei += (eiT - fx.ei) * damp(5, dt);
  setOp(dimEl, fx.dim < 0.004 ? 0 : fx.dim, 'dimShown'); setOp(egEl, fx.eg < 0.004 ? 0 : fx.eg, 'egShown'); setOp(eiEl, fx.ei < 0.004 ? 0 : fx.ei, 'eiShown');
}
function update(dt) {
  T += dt;
  uWaterT.value = T;   // water-skin glints flow with game time
  if (S.state === 'home') return;   // stage menu is up: the world stays frozen behind it
  if (S.state === 'play' || S.state === 'caught') tickStage(dt);
  if (S.state === 'home') return;
  const dead = S.state === 'caught';
  if (dead) { updateCaught(dt); if (S.state === 'home') return; }
  if (S.splitCd > 0) S.splitCd -= dt;
  readInput();
  if (!dead) {
    updateCat(dt);
    updateBlobs(dt);
    checkClimb();
    refreshMissions();
  }
  updateMouse(dt);
  catAnim.update(dt);
  for (let i = 0; i < MAX_MICE; i++) { const m = mice[i]; if (m.anim && m.active) m.anim.update(dt); }
  // footfalls from the clips' phase
  if (cat.vis && (cat.s === 'free')) {
    footsteps(catAnim, 'catW', catAnim.acts.Walk, FOOT.catWalk, catStep, 0.32);
    footsteps(catAnim, 'catR', catAnim.acts.Run, FOOT.catRun, catStep, 0.45);
  } else { stepSt.catW = stepSt.catR = -1; }
  for (let i = 0; i < MAX_MICE; i++) {
    const m = mice[i], kW = 'm' + i + 'W', kR = 'm' + i + 'R';
    if (!m.anim || !m.active) { stepSt[kW] = stepSt[kR] = -1; continue; }
    footsteps(m.anim, kW, m.anim.acts.Walk, FOOT.mouseWalk, v => mouseStepAt(m, v), 0.32);
    footsteps(m.anim, kR, m.anim.acts.Run, FOOT.mouseRun, v => mouseStepAt(m, v), 0.46);
  }
  updateBlink(dt);
  updateGlassFx(dt);
  applyTransforms();
  updateCamera(dt, false);
  applyAbilityMeshes();
  updateParticles(dt);
  uMkTime.value = T;
  updatePrompts();
  updateFx(dt);
}
let raf = 0, lastT = 0, frames = 0, paused = false;
function frame(now) {
  if (paused) { raf = 0; return; }
  raf = requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000; lastT = now;
  if (!(dt > 0)) dt = 0.001; else if (dt > 0.05) dt = 0.05;
  update(dt);
  renderer.render(scene, camera);
  frames++;
}
function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const wv = cam.fpw * cam.fpw * (3 - 2 * cam.fpw);
  camera.fov = lerp(fovFor(false), fovFor(true), wv);
  camera.near = lerp(TP_NEAR, FP_NEAR, wv);
  camera.updateProjectionMatrix();
  if (uFxScale) uFxScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * D2R / 2));
}
addEventListener('resize', onResize);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; clearInput(); }
  else if (S.state !== 'load' && !raf && !paused) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
});

async function warmup() {
  onResize();
  resetWorld();
  // compile every program up front (liquid, eyes, ability meshes, instanced jelly, points) while the story covers the canvas
  liquid.visible = eyes.visible = true; eyeMat.opacity = 1; liquid.scale.y = LIQ_H;
  const extra = [blob, peyes, ice, blobs, blobEyes, blobShs, fxPts];
  for (const o of extra) o.visible = true;
  blobs.count = blobEyes.count = blobShs.count = 1;
  emit(2, catSpawnX, 0.02, catSpawnZ, 0, 0, 0, 0.004, 0.004, 0.05, 1, 1, 1, 0.01, 0, 0);
  try { await renderer.compileAsync(scene, camera); } catch (_) {}
  renderer.render(scene, camera);   // uploads textures while the story still covers the canvas
  liquid.visible = eyes.visible = false; eyeMat.opacity = 0;
  for (const o of extra) o.visible = false;
  clearParticles();
  for (const m of mice) { if (m.root) m.root.visible = false; if (m.sh) m.sh.visible = false; }
  blobs.count = blobEyes.count = blobShs.count = 0; blobs.visible = blobEyes.visible = blobShs.visible = false;
}
// pause menu (Esc or the menu button): the frame freezes, the cursor is free; resume takes the mouse back
function setPaused(on) {
  on = !!on;
  if (on === paused) return;
  paused = on;
  document.body.classList.toggle('paused', on);
  $('menu').hidden = !on;
  if (on) {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; clearInput(); waitBind = null; renderBinds();
    if (document.pointerLockElement) document.exitPointerLock();
    $('mResume').focus({ preventScroll: true });
  } else if (!raf && !document.hidden) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
}
function captureMouse() {
  if (coarse || S.state !== 'play' || paused) return;
  const root = document.documentElement;
  if (!document.fullscreenElement && root.requestFullscreen) root.requestFullscreen().catch(() => {});
  if (!document.pointerLockElement) { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); }
}
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && S.state === 'play' && !paused) setPaused(true);   // Esc or leaving fullscreen frees the mouse: show the menu
});

// ================= stages, missions & home =================
const homeEl = $('home'), stagesEl = $('stages'), hudSt = $('hudSt'), hudT = $('hudT'), hudB = $('hudB'), hudMis = $('mis');
let cleared = loadCleared(), storyCtx = null, audioOn = false;   // cleared = how many stages are beaten (stage i opens when i <= cleared)
const ABIL_IDS = ['glass', 'gap', 'puddle', 'ice', 'stool', 'split', 'bowl', 'sniff', 'trash', 'sideboard'];
function loadCleared() { try { const n = parseInt(localStorage.getItem('jc-clear'), 10); return n > 0 ? Math.min(n, STAGES.length) : 0; } catch (_) { return 0; } }
function saveCleared(n) { try { localStorage.setItem('jc-clear', String(n)); } catch (_) { /* private mode: progress lasts this session only */ } }
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function initMissions() {
  const st = STAGES[S.stage];
  S.used = {}; S.climbed = {}; S.decoyed = false; S.winT = 0;
  S.mis = st.missions.map(id => ({ id, name: MISSIONS[id].name, cur: 0, need: MISSIONS[id].need, done: false }));
  if (hudMis) {
    hudMis.textContent = '';
    S.mis.forEach(m => {
      const li = document.createElement('li');
      const i = document.createElement('i'), sp = document.createElement('span'), b = document.createElement('b');
      sp.textContent = m.name; li.append(i, sp, b); hudMis.appendChild(li);
    });
  }
  refreshMissions(true);
  hudT.textContent = fmtTime(S.left);
}
function missionCur(m) {
  if (m.id.startsWith('interact')) { let n = 0; for (let i = 0; i < ABIL_IDS.length; i++) if (S.used[ABIL_IDS[i]]) n++; return Math.min(m.need, n); }
  if (m.id === 'allClimb') { let n = 0; for (const k of ['table', 'chair', 'bench']) if (S.climbed[k]) n++; return n; }
  if (m.id === 'decoy') return S.decoyed ? 1 : 0;
  return (S.used[m.id] || S.climbed[m.id]) ? 1 : 0;
}
function refreshMissions(rebuild) {
  if (!S.mis || !S.mis.length) return;
  let all = true, changed = false;
  for (let i = 0; i < S.mis.length; i++) {
    const m = S.mis[i], cur = missionCur(m), done = cur >= m.need;
    if (cur !== m.cur || done !== m.done) changed = true;
    m.cur = cur; m.done = done;
    if (!done) all = false;
    const li = hudMis && hudMis.children[i];
    if (li) {
      li.classList.toggle('done', done);
      li.firstChild.textContent = done ? '✓' : '';
      li.lastChild.textContent = m.need > 1 ? cur + '/' + m.need : (done ? '완료' : '');
    }
  }
  if (changed && !rebuild && S.state === 'play') {
    if (all) {
      if (S.winT <= 0) { S.winT = 0.9; snd('shimmer', 0.7); snd('promptShow', 0.6); }
    } else snd('promptShow', 0.55);
  }
}
function abilityUsed(id) { if (S.state !== 'play') return; S.used[id] = 1; }
function climbReached(id) { if (S.state !== 'play' || S.climbed[id]) return; S.climbed[id] = 1; }
function decoyBitten() { if (S.state !== 'play' || S.decoyed) return; S.decoyed = true; }
function checkClimb() {
  if (cat.s !== 'free' || cat.hid) return;
  for (let i = 0; i < climbSpots.length; i++) {
    const c = climbSpots[i];
    if (Math.hypot(cat.p.x - c.x, cat.p.z - c.z) < 0.30 && Math.abs(cat.y - c.h) < 0.09) { climbReached(c.id); break; }
  }
}
function tickStage(dt) {
  if (S.state === 'play' && S.boost > 0) S.boost = Math.max(0, S.boost - dt);   // sniff speed boost runs out
  if (hudB) {   // speed badge: yellow while the sniff boost runs, dimmed when there is no boost
    const on = S.boost > 0, txt = on ? '빠름 ' + Math.ceil(S.boost) + '초' : '빠름 없음';
    if (hudB.textContent !== txt) hudB.textContent = txt;
    hudB.classList.toggle('off', !on);
  }
  if (S.winT > 0) {   // every mission done: a short beat, then the clear screen
    S.winT -= dt;
    if (S.winT <= 0) { S.winT = 0; stageClear(); }
    return;
  }
  S.left -= dt;
  const sec = Math.max(0, Math.ceil(S.left));
  if (sec !== S.shown) { S.shown = sec; hudT.textContent = fmtTime(sec); hudT.classList.toggle('low', sec <= 10); }
  if (S.left <= 0) { S.left = 0; stageFail(); }
}
function stageClear() {
  const n = S.stage + 1;
  if (n > cleared) { cleared = n; saveCleared(n); }
  showHome(n < STAGES.length ? `스테이지 ${n} 클리어! 스테이지 ${n + 1}이(가) 열렸어요.` : '모든 스테이지를 클리어했어요! 최고예요!');
}
function stageFail() {
  const st = S.stage + 1;
  showHome(`시간 초과! 스테이지 ${st}의 미션을 다 하지 못했어요. 다시 도전해요.`);
  try { snd('caught', 0.55); } catch (_) {}
}
// home screen: panorama background (cover, panning across its width) + jelly UI art (number bubbles, arrows, START)
const bgPan = $('bgPan'), bgImg = $('bgImg');
let homeSel = 0;
function fitHomeBg() {
  if (!bgPan || !bgImg) return;
  // the panorama is long (2172x724): keep its own ratio and pan across the whole strip, never squash it to the screen
  const nw = bgImg.naturalWidth, nh = bgImg.naturalHeight, ar = nw > 0 && nh > 0 ? nw / nh : 2172 / 724;
  const vw = innerWidth, vh = innerHeight;
  let w, h;
  if (vw / vh > ar) { w = vw; h = vw / ar; } else { h = vh; w = vh * ar; }
  bgImg.style.width = w + 'px'; bgImg.style.height = h + 'px';
  bgImg.style.left = ((vw - w) / 2) + 'px'; bgImg.style.top = ((vh - h) / 2) + 'px';
  const px = Math.max(0, (w - vw) / 2);
  bgPan.style.setProperty('--px', px.toFixed(1) + 'px');   // the image is centred: pan from +half to -half so it never leaves the screen
  bgPan.style.setProperty('--pd', Math.max(18, Math.min(90, px / 32)).toFixed(1) + 's');   // calm pan speed however long the strip is
}
if (bgImg && !bgImg.complete) bgImg.addEventListener('load', () => { if (!homeEl.hidden) fitHomeBg(); });
addEventListener('resize', () => { if (!homeEl.hidden) fitHomeBg(); });
function renderHome() {
  stagesEl.textContent = '';
  STAGES.forEach((st, i) => {
    const done = i < cleared, open = i <= cleared;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sNo' + (done ? ' done' : '') + (open ? '' : ' locked') + (i === homeSel ? ' on' : '');
    b.disabled = !open;
    b.setAttribute('aria-label', `스테이지 ${i + 1}${done ? ' 클리어' : open ? '' : ' 잠김'}`);
    b.setAttribute('aria-pressed', i === homeSel ? 'true' : 'false');
    if (i < 5) { const im = document.createElement('img'); im.src = `assets/${i + 1}.png`; im.alt = ''; b.appendChild(im); }
    else b.textContent = String(i + 1);
    b.addEventListener('click', () => { if (homeSel !== i) { homeSel = i; renderHome(); } });
    stagesEl.appendChild(b);
  });
  const st = STAGES[homeSel], open = homeSel <= cleared, done = homeSel < cleared;
  $('hStName').textContent = `스테이지 ${homeSel + 1}`;
  const badge = $('hBadge');
  badge.textContent = done ? '클리어' : open ? '도전' : '잠김';
  badge.className = 'hBadge' + (done ? ' done' : open ? '' : ' locked');
  $('hMeta').textContent = `${st.time}초 · 쥐 ${st.mice}마리 · 속도 ×${st.spd.toFixed(1)}`;
  $('hMisList').innerHTML = st.missions.map(id => `<span class="sMis">${MISSIONS[id].name}</span>`).join('');
  $('hStart').disabled = !open;
  $('hPrev').disabled = homeSel <= 0;
  $('hNext').disabled = homeSel >= STAGES.length - 1;
}
// cat skin: jelly (default black) or water; every jelly-based material shares the same skin switch
let waterSkin = false;
try { waterSkin = localStorage.getItem('jc-skin') === 'water'; } catch (_) {}
function renderSkinButtons() {
  for (const b of document.querySelectorAll('.skBtn')) b.setAttribute('aria-pressed', (b.dataset.skin === 'water') === waterSkin ? 'true' : 'false');
}
function applySkin() {
  for (const s of skinMats) {
    const m = s.m;
    m.color.setHex(waterSkin ? s.wc : s.jc);
    m.envMapIntensity = waterSkin ? s.we : s.je;
    if (m.transparent !== waterSkin) { m.transparent = waterSkin; m.needsUpdate = true; }
  }
  uWater.value = waterSkin ? 1 : 0;
  renderSkinButtons();
}
function setSkin(on) {
  on = !!on;
  if (on === waterSkin) return;
  waterSkin = on;
  try { localStorage.setItem('jc-skin', waterSkin ? 'water' : 'jelly'); } catch (_) {}
  applySkin();
}
for (const b of document.querySelectorAll('.skBtn')) b.addEventListener('click', () => setSkin(b.dataset.skin === 'water'));
function showHome(msg) {
  S.state = 'home';
  if (document.pointerLockElement) document.exitPointerLock();   // home: the mouse is free
  clearInput();
  document.body.classList.remove('play');
  JC.hideLoad();
  applySkin();
  $('hMsg').textContent = msg || '';
  homeSel = Math.min(cleared, STAGES.length - 1);
  renderHome();
  fitHomeBg();
  homeEl.hidden = false;
  if (!raf && !document.hidden) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  const sb = $('hStart');
  if (!sb.disabled) sb.focus({ preventScroll: true });
}
$('hPrev').addEventListener('click', () => { if (homeSel > 0) { homeSel--; renderHome(); } });
$('hNext').addEventListener('click', () => { if (homeSel < STAGES.length - 1) { homeSel++; renderHome(); } });
$('hStart').addEventListener('click', () => { if (homeSel <= cleared) startGame(homeSel); });
addEventListener('keydown', e => {
  if (homeEl.hidden) return;
  if (e.key === 'ArrowLeft') { if (homeSel > 0) { homeSel--; renderHome(); } }
  else if (e.key === 'ArrowRight') { if (homeSel < STAGES.length - 1) { homeSel++; renderHome(); } }
});
function startGame(i = 0) {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  i = clamp(i, 0, STAGES.length - 1);
  const st = STAGES[i];
  S.stage = i; S.left = st.time; S.spd = st.spd; S.mouseCount = st.mice; S.shown = -1;
  hudSt.textContent = `스테이지 ${i + 1}`;
  hudT.classList.remove('low');
  homeEl.hidden = true;
  applySkin();
  document.body.classList.add('play');
  onResize();
  resetWorld();
  initMissions();
  S.state = 'play';
  lastT = performance.now();
  if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
  JC.reveal();
  if (!audioOn) { audioOn = true; sfx.onUnlock(startRoomAudio); }   // ambience + the fridge's hum start as soon as audio is allowed
}
$('mHome').addEventListener('click', () => { setPaused(false); showHome(''); });

// small handle for testing in the console (hidden pane: drive frames with step())
window.__jc = { S, cat, mouse, mice, get mouseSpawns() { return mouseSpawns; }, cam, fx, renderer, camera, scene, K, inp, mouths, perches, legs, tunnels, sb, spot, sfx, inPuddle, setSkin, get waterSkin() { return waterSkin; }, colliders: { boxes, circles },
  topH, floorH, surfH, climbSpots, startGame, triggerCaught, refreshMissions, stageFail, abilityUsed, climbReached, decoyBitten, bl,
  get view() { return viewI; }, set view(v) { viewI = ((v % VIEWS.length) + VIEWS.length) % VIEWS.length; },
  get frames() { return frames; },
  get catAnim() { return catAnim && catAnim.name; }, get mouseAnim() { return mouseAnim && mouseAnim.name; },
  get pills() { return pills.map(p => p.cur); },
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) update(dt); renderer.render(scene, camera); return renderer.info.render.calls; },
  bench(n = 120) {
    const gl = renderer.getContext(), t0 = performance.now();
    for (let i = 0; i < n; i++) { update(1 / 60); renderer.render(scene, camera); }
    gl.finish(); return (performance.now() - t0) / n;
  },
  info() { const r = renderer.info.render; return { calls: r.calls, tris: r.triangles, state: cat.s, mouse: mouse.s, view: viewI, mice: mice.filter(m => m.active).length }; },
  tp(x, z, yaw) { cat.p.set(x, 0, z); cat.y = floorH(x, z); if (yaw !== undefined) cat.yaw = cat.tYaw = yaw; cat.speed = 0; updateCamera(0, true); },
  mouseTo(x, z, s, i = 0) {
    const m = mice[i]; m.p.set(x, 0, z); m.y = floorH(x, z);
    if (s === 'chase') { m.s = 'chase'; m.t = 0; m.hunt = true; m.lx = cat.p.x; m.lz = cat.p.z; m.replan = 0; }
    else if (s) { m.s = s; m.t = 0; }
  },
  grace(v) { S.grace = v; },
  ability: id => doAbility(id),
  drag: (dx, dy) => applyDrag(dx, dy),
  joy(x, y) { if (x === null) { jid = null; joyX = joyY = joyMag = 0; return; } jid = 'sim'; joyX = x; joyY = y; joyMag = Math.min(1, Math.hypot(x, y)); },
  snap() { updateCamera(0, true); },
  pause(on) { setPaused(on); },
};

// Embedded GLB images: decode straight from the bytes (no blob: URL fetch, which a strict CSP may refuse).
class DirectImageTextures {
  constructor(parser) { this.parser = parser; this.name = 'directImageTextures'; }
  loadTexture(index) {
    const parser = this.parser, json = parser.json, def = json.textures[index];
    const src = def && def.source !== undefined ? json.images[def.source] : null;
    if (!src || src.bufferView === undefined || typeof createImageBitmap !== 'function') return null;
    return parser.getDependency('bufferView', src.bufferView)
      .then(buf => createImageBitmap(new Blob([buf], { type: src.mimeType || 'image/jpeg' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
      .then(bmp => {
        const tex = new THREE.Texture(bmp), sm = (json.samplers || [])[def.sampler] || {};
        const wrap = w => (w === 33071 ? THREE.ClampToEdgeWrapping : w === 33648 ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping);
        tex.flipY = false; tex.name = def.name || src.name || '';
        tex.magFilter = sm.magFilter === 9728 ? THREE.NearestFilter : THREE.LinearFilter;
        tex.minFilter = sm.minFilter === 9729 ? THREE.LinearFilter : sm.minFilter === 9728 ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
        tex.wrapS = wrap(sm.wrapS); tex.wrapT = wrap(sm.wrapT);
        tex.needsUpdate = true;
        parser.associations.set(tex, { textures: index });
        return tex;
      })
      .catch(() => parser.loadTexture(index));
  }
}

(async () => {
  const A = await JC.assets;
  const C = JSON.parse(new TextDecoder().decode(A['colliders.json']));
  const loader = new GLTFLoader();
  loader.register(parser => new DirectImageTextures(parser));
  const [kg, cg, mg, rg] = await Promise.all([loader.parseAsync(A['kitchen-glb.json'], ''), loader.parseAsync(A['cat-glb.json'], ''),
    loader.parseAsync(A['mouse-glb.json'], ''), A['realcat-glb.json'] ? loader.parseAsync(A['realcat-glb.json'], '') : null]);
  build(C, kg, cg, mg);
  await warmup();
  JC.ready = true;
  // story.js runs on the same renderer and scene; it plays first, then the home screen opens
  storyCtx = {
    THREE, renderer, scene, camera, canvas, coarse, C, sfx, AnimSet, floorH, surfH, topH, onResize,
    kitchen: kg.scene, gltf: { cat: cg, mouse: mg, realcat: rg },
    game: { catRoot, catModel, catAnim, mouseRoot, mouseAnim, liquid, eyes, eyeMat, shCat, shMouse, glassX, glassZ, CAT_SCALE, MOUSE_SCALE },
    mats: { jelly, glassMat, makeEyeTex, makeBlobTex, uSunView, sunDir },
    fadeEl: $('fade'), hideLoad: JC.hideLoad,
  };
  if (location.hash === '#play') { startGame(0); return; }
  S.state = 'load';
  try { const story = await import('../story.js?v=3'); await story.playStory(storyCtx); }
  catch (e) { console.error('story', e); JC.hideLoad(); }
  for (const m of mice) { if (m.root) m.root.visible = false; if (m.sh) m.sh.visible = false; }
  S.state = 'home';
  showHome('');
})().catch(e => console.error(e));
