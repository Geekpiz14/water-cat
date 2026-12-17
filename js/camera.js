'use strict';
// ================= camera =================
function camClip(px, pz, dx, dz, maxD) {
  let t = maxD;
  const m = 0.03;
  if (dx > 1e-6) t = Math.min(t, (B.maxX - m - px) / dx); else if (dx < -1e-6) t = Math.min(t, (B.minX + m - px) / dx);
  if (dz > 1e-6) t = Math.min(t, (B.maxZ - m - pz) / dz); else if (dz < -1e-6) t = Math.min(t, (B.minZ + m - pz) / dz);
  for (let i = 0; i < boxes.length; i++) { const tb = rayBox(boxes[i], px, pz, dx, dz, CAM_PAD); if (tb > 0 && tb < t) t = tb; }
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    if (c.r < 0.05 || (c.trash && (cat.s === 'trash' || cat.s === 'trashIn' || cat.s === 'trashOut')) || (c.bowl && cat.s === 'free' && bowlIn(cat.p.x, cat.p.z))) continue;   // hiding in the can or the bowl: orbit outside it
    const tc = rayCircle(c, px, pz, dx, dz, CAM_PAD);
    if (tc > 0 && tc < t) t = tc;
  }
  return t;
}
function camPushOut(p) {   // keep the lens out of thin legs instead of zooming for them
  const r = 0.012;
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    if (c.r >= 0.05) continue;
    const dx = p.x - c.x, dz = p.z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-10) { const d = Math.sqrt(d2); p.x = c.x + dx * rr / d; p.z = c.z + dz * rr / d; }
  }
}
function fovFor(fp) {
  const base = fp ? FP_FOV : CAM_FOV, hmin = fp ? FP_MIN_HFOV : CAM_MIN_HFOV;
  const need = 2 * Math.atan(Math.tan(hmin * D2R / 2) / camera.aspect) / D2R;
  return clamp(Math.max(base, need), base, fp ? 88 : 85);
}
function setLens() {
  const w = cam.fpw * cam.fpw * (3 - 2 * cam.fpw);
  const fov = lerp(fovFor(false), fovFor(true), w), near = lerp(TP_NEAR, FP_NEAR, w);
  if (Math.abs(fov - camera.fov) > 0.01 || Math.abs(near - camera.near) > 1e-5) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); }
  uFxScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * D2R / 2));
}
function gapCamPoint() {   // during the tunnel the camera follows a point in front of the plinth
  return cat.s === 'gap' || (cat.s === 'gapIn' && cat.t > 0.45) || (cat.s === 'gapOut' && cat.t < 0.36);
}
const CAM_FOLLOW_STATES = new Set(['free', 'jump', 'fall', 'splat', 'ladder', 'splitIn', 'split', 'splitOut']);   // split: the blob sits on the table top, so the camera must rise with it
function catLift() {   // camera rises with the cat onto a stool rung
  if (cat.s === 'perch') return cat.y;
  if (cat.s === 'stretchUp') return Math.max(cat.y, PERCH_Y * 0.55 * smooth(0.1, 0.5, cat.t));   // frame the middle of the stretch early
  if (cat.s === 'drop') return Math.max(0, cat.y);
  if (cat.s === 'trashIn' || cat.s === 'trashOut') return Math.max(0, cat.y) * 0.8;   // follow the hop in and out of the can
  if (CAM_FOLLOW_STATES.has(cat.s)) return Math.max(0, cat.y);   // any hop or table top: keep the cat in frame vertically
  return 0;
}
let eyeInGlass = false, eyeInTrash = false;
function eyePoint(out) {   // first person: where the cat's eyes are right now
  const s = cat.s;
  eyeInGlass = s === 'hidden' || (s === 'dive' && fx.liq > 0.5) || (s === 'exit' && cat.t < 0.12);
  if (eyeInGlass) return out.set(glassX, 0.03, glassZ);
  eyeInTrash = s === 'trash' || (s === 'trashIn' && cat.t > 0.35) || (s === 'trashOut' && cat.t < 0.2);
  if (eyeInTrash) return out.set(TRASH_X, TRASH_H - 0.005, TRASH_Z);   // peeking over the rim
  if (s === 'puddle' || (s === 'puddleIn' && cat.t > 0.35) || (s === 'puddleOut' && cat.t < 0.15) ||
      (s === 'gapIn' && cat.t > 0.35) || (s === 'gapOut' && cat.t < 0.4) || (s === 'iceIn' && cat.t > 0.35 && cat.t < 1.02)) {
    const fy = surfH(cat.p.x, cat.p.z, cat.y);
    return out.set(cat.p.x + Math.sin(cat.yaw) * 0.006, fy + 0.0085, cat.p.z + Math.cos(cat.yaw) * 0.006);
  }
  if (s === 'gap') return out.set(cat.p.x + tp.nx * 0.03, 0.007, cat.p.z + tp.nz * 0.03);
  if (s === 'split' || (s === 'splitOut' && cat.t < 0.12)) return out.set(cat.p.x + Math.sin(cat.yaw) * 0.008, sb[0].y + 0.016, cat.p.z + Math.cos(cat.yaw) * 0.008);
  catRoot.updateMatrixWorld(true);
  eyeAnchor.getWorldPosition(out);
  return out;
}
function updateCamera(dt, snap) {
  const V = VIEWS[viewI];
  if (!V.fp) cam.tpO = V.o;
  // drag offsets (quick smoothing) and the third / first person blend
  const kd = snap ? 1 : damp(16, dt);
  cam.yo += (cam.yoT - cam.yo) * kd; cam.po += (cam.poT - cam.po) * kd; cam.fpP += (cam.fpPT - cam.fpP) * kd;
  if (canTurn() && Math.abs(cam.fpYoT) > 1e-4) cam.fpYoT *= 1 - damp(2.5, dt);   // a look-around offset eases back once the cat can turn again
  cam.fpYo += wrapA(cam.fpYoT - cam.fpYo) * kd;
  cam.fpw = snap ? (V.fp ? 1 : 0) : clamp(cam.fpw + ((V.fp ? 1 : 0) - cam.fpw) * damp(4.5, dt), 0, 1);
  if (Math.abs(cam.fpw - (V.fp ? 1 : 0)) < 0.002) cam.fpw = V.fp ? 1 : 0;
  // follow point
  let fxp = cat.p.x, fzp = cat.p.z;
  const tun = gapCamPoint();
  const trashCam = cat.s === 'trash' || (cat.s === 'trashIn' && cat.t > 0.35) || (cat.s === 'trashOut' && cat.t < 0.3);
  const bowlCam = cat.s === 'free' && bowlIn(cat.p.x, cat.p.z);
  if (tun) { const q = cat.s === 'gap' ? tp : null; const nx = q ? q.nx : mouths[cat.ab].nx, nz = q ? q.nz : mouths[cat.ab].nz; fxp += nx * 0.11; fzp += nz * 0.11; }
  // tunnel assist: look at the plinth face while the cat travels underneath; trash assist: frame the can from the open room side
  cam.as += (((tun || trashCam || bowlCam) && !V.fp ? 1 : 0) - cam.as) * (snap ? 1 : damp(2.2, dt));
  if (tun) { const q = cat.s === 'gap' ? tp : mouths[cat.ab]; cam.asPhi = Math.atan2(-q.nz, -q.nx); }
  else if (trashCam) cam.asPhi = -0.72;   // front-left of the can: clear of the pedal and the cabinets
  else if (bowlCam) cam.asPhi = Math.atan2(-BOWL_UZ, -BOWL_UX);   // in the bowl: look in through its mouth
  // third person: orbit around the follow point
  const baseEl = Math.atan2(V.h - V.l, V.d), baseR = Math.hypot(V.d, V.h - V.l);
  const tPhi = phi0 + cam.tpO + wrapA(cam.asPhi - (phi0 + cam.tpO)) * cam.as;
  const tl = V.l + (cat.s === 'hidden' ? 0.012 : 0) + ((cat.s === 'dive' || cat.s === 'exit') ? Math.max(0, cat.y - surfH(cat.p.x, cat.p.z, cat.y)) * cat.k * 0.6 : 0) + (bowlCam ? 0.05 : 0);
  // stretching up a stool leg (or dropping down it): step back so the whole long taffy cat is in frame
  cam.sf += (((cat.s === 'stretchUp' || cat.s === 'drop') ? 1 : 0) - cam.sf) * (snap ? 1 : damp(8, dt));
  cam.tsf += ((trashCam ? 1 : 0) - cam.tsf) * (snap ? 1 : damp(8, dt));   // hiding in the can: step back and up so the whole can is in frame
  cam.bsf += ((bowlCam ? 1 : 0) - cam.bsf) * (snap ? 1 : damp(8, dt));   // in the bowl: step back and up so the bowl is in frame
  const tR = lerp(baseR, 0.3, cam.as) + 0.13 * cam.sf + 0.17 * cam.tsf + 0.12 * cam.bsf, tEl = lerp(baseEl, 0.2, cam.as) + 0.12 * cam.sf + 0.16 * cam.tsf + 0.10 * cam.bsf;
  cam.lift += (catLift() - cam.lift) * (snap ? 1 : damp(6 + 4 * cam.sf, dt));   // follow hops and drops closely, so the cat does not snap up and down on screen
  if (snap) { cam.bphi = tPhi; cam.bel = tEl; cam.R = tR; cam.l = tl; cam.px = fxp; cam.pz = fzp; }
  else {
    const k = damp(CAM_DAMP, dt);
    cam.bphi = wrapA(cam.bphi + wrapA(tPhi - cam.bphi) * k);
    cam.bel += (tEl - cam.bel) * k; cam.R += (tR - cam.R) * k; cam.l += (tl - cam.l) * damp(8, dt);
    const kp = damp(CAM_FOLLOW, dt);
    cam.px += (fxp - cam.px) * kp; cam.pz += (fzp - cam.pz) * kp;
  }
  cam.phi = wrapA(cam.bphi + cam.yo);
  const elMin = Math.asin(clamp((0.014 - cam.l) / cam.R, -1, 1));
  const el = clamp(cam.bel + cam.po, elMin, EL_MAX);
  cam.d = cam.R * Math.cos(el); cam.h = cam.l + cam.R * Math.sin(el);
  const fx_ = Math.cos(cam.phi), fz_ = Math.sin(cam.phi);
  const t = camClip(cam.px, cam.pz, -fx_, -fz_, cam.d);
  const want = Math.max(0.035, Math.min(cam.d, t - CAM_PAD));
  if (snap || want < cam.dEff) cam.dEff = want; else cam.dEff += (want - cam.dEff) * damp(3 + 5 * cam.sf, dt);
  tmpV.set(cam.px - fx_ * cam.dEff, 0, cam.pz - fz_ * cam.dEff);
  camPushOut(tmpV);
  // pressed against furniture or a wall: rise and look down over the cat instead of staring at the back of its head
  const pull = clamp(1 - cam.dEff / Math.max(cam.d, 1e-3), 0, 1), rise = cam.h < 0.2 ? pull * pull * 0.15 : 0;
  tpPos.set(clamp(tmpV.x, B.minX + 0.02, B.maxX - 0.02), cam.h + rise + cam.lift, clamp(tmpV.z, B.minZ + 0.02, B.maxZ - 0.02));
  const topness = clamp((cam.h - 0.06) / 0.4, 0, 1), ah = CAM_AHEAD * (1 - topness) * (1 - pull) * (1 - cam.as);
  tpLook.set(cam.px + fx_ * ah, cam.l + cam.lift, cam.pz + fz_ * ah);
  // first person: the cat's eyes, gentle smoothing and a very small bob on the footfalls
  eyePoint(tmpV3);
  if (!eyeInGlass && !eyeInTrash && !(cat.s === 'free' && bowlIn(cat.p.x, cat.p.z))) { tmpV2.copy(tmpV3); collide(tmpV2, 0.006); tmpV3.x = tmpV2.x; tmpV3.z = tmpV2.z; }   // never inside a wall (the glass, the can and the bowl are the places it may be)
  // from inside the glass its own walls would only show as blown-out reflections a few cm away: the tint overlay stands in for them
  if (cupObj) cupObj.visible = !(eyeInGlass && cam.fpw > 0.5);
  if (snap || cam.fpw === 0) { cam.ex = tmpV3.x; cam.ey = tmpV3.y; cam.ez = tmpV3.z; }
  else {
    const kh = damp(22, dt), kv = damp(cat.s === 'free' && cat.speed > CAT_WALK * 1.4 ? 6 : 12, dt);   // a running head bobs hard: follow it more softly
    cam.ex += (tmpV3.x - cam.ex) * kh; cam.ez += (tmpV3.z - cam.ez) * kh; cam.ey += (tmpV3.y - cam.ey) * kv;
  }
  const wk = catAnim.acts.Walk, rn = catAnim.acts.Run;
  const bobW = cat.s === 'free' ? Math.min(1, wk.a.weight + rn.a.weight) * Math.min(1, cat.speed / CAT_WALK) : 0;
  const ph = rn.a.weight > wk.a.weight ? rn.a.time / rn.dur : wk.a.time / wk.dur;
  cam.bob = bobW * 0.00055 * (1 - Math.abs(Math.cos(ph * Math.PI * 2)));
  const yaw = cat.yaw + cam.fpYo, cp = Math.cos(cam.fpP);
  fpPos.set(cam.ex, cam.ey - cam.bob, cam.ez);
  fpLook.set(cam.ex + Math.sin(yaw) * cp * 0.1, cam.ey - cam.bob + Math.sin(cam.fpP) * 0.1, cam.ez + Math.cos(yaw) * cp * 0.1);
  // blend
  const w = cam.fpw * cam.fpw * (3 - 2 * cam.fpw);
  if (w <= 0) { camera.position.copy(tpPos); look.copy(tpLook); }
  else if (w >= 1) { camera.position.copy(fpPos); look.copy(fpLook); }
  else { camera.position.lerpVectors(tpPos, fpPos, w); look.lerpVectors(tpLook, fpLook, w); }
  camera.lookAt(look);
  if (cam.shake > 0) {
    cam.shake -= dt;
    const a = 0.007 * Math.max(0, cam.shake) / 0.4 * (1 - 0.6 * w);
    camera.position.x += (Math.random() - 0.5) * a; camera.position.y += (Math.random() - 0.5) * a; camera.position.z += (Math.random() - 0.5) * a;
  }
  setLens();
  camera.updateMatrixWorld();
  uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
  // the listener rides on the camera
  const e = camera.matrixWorld.elements;
  lisPos.x = camera.position.x; lisPos.y = camera.position.y; lisPos.z = camera.position.z;
  let lfx = -e[8], lfz = -e[10];
  const ll = Math.hypot(lfx, lfz);
  if (ll > 1e-5) { lfx /= ll; lfz /= ll; lisFwd.x = lfx; lisFwd.z = lfz; }
  try { sfx.listener(lisPos, lisFwd); } catch (_) {}
}
