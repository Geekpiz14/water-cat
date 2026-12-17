'use strict';
// ================= mice (3 or more: every mouse runs its own chase brain) =================
function turnTo(m, want, rate, dt) {
  const d = wrapA(want - m.yaw);
  m.yaw = wrapA(m.yaw + clamp(d, -rate * dt, rate * dt));
  return d;
}
function followPath(m, dt, speed, turn) {
  while (m.wi < m.wn) {
    const last = m.wi === m.wn - 1;
    const dx = m.wpX[m.wi] - m.p.x, dz = m.wpZ[m.wi] - m.p.z, d = Math.hypot(dx, dz);
    if (d < (last ? 0.03 : 0.05)) { m.wi++; continue; }
    const diff = turnTo(m, Math.atan2(dx, dz), turn, dt);
    const tgt = speed * clamp(Math.cos(diff), 0.15, 1) * (last ? clamp(d / 0.08, 0.35, 1) : 1);
    m.speed += clamp(tgt - m.speed, -1.2 * dt, 0.9 * dt);
    m.p.x += Math.sin(m.yaw) * m.speed * dt; m.p.z += Math.cos(m.yaw) * m.speed * dt;
    collide(m.p, MOUSE_R);
    return false;
  }
  m.speed = Math.max(0, m.speed - 1.2 * dt);
  return true;
}
function mouseLoco(m, name, nominal, baseTs) {
  if (m.speed < 0.008) { m.anim.play('Idle', 0.25); return; }
  m.anim.play(name, 0.2);
  m.anim.acts[name].a.timeScale = baseTs * clamp(m.speed / nominal, 0.5, 1.8);
}
function startWander(m) {
  if (m.hunt) { m.hunt = false; sndMouseAt(m, 'mouseLost', 0.55); }   // it gives up the hunt
  m.s = 'wander'; m.t = 0;
  for (let tries = 0; tries < 24; tries++) {
    const c = freeCells[(Math.random() * freeN) | 0], x = cellCX(c), z = cellCZ(c);
    const d = Math.hypot(x - m.p.x, z - m.p.z);
    if (d < 0.4 || d > 2.0) continue;
    if (planPath(m, x, z)) return;
  }
  m.s = 'pause'; m.t = 0; m.wait = 0.8;
}
function toAlert(m, tx, tz) {
  m.s = 'alert'; m.t = 0; m.lx = tx; m.lz = tz;
  m.anim.play('Idle', 0.12);
  sndMouseAt(m, 'squeakAlert', 0.75);
}
function toChase(m) { m.s = 'chase'; m.t = 0; m.replan = 0; m.lost = 0; m.hunt = true; }
function startSearch(m) {
  m.s = 'search'; m.t = 0;
  if (!planPath(m, m.lx, m.lz)) { m.s = 'look'; m.wait = 3.5; m.anim.play('Sniff', 0.3); }
}
function updateMouseOne(m, dt) {
  // target: the cat, or the decoy blob it is chasing after a split
  let tx = cat.p.x, tz = cat.p.z, ty = cat.y, dec = false;
  if (m.decoy >= 0) {
    const b = sb[m.decoy];
    if (b.alive) { tx = b.x; tz = b.z; ty = b.y; dec = true; } else m.decoy = -1;
  }
  const dx = tx - m.p.x, dz = tz - m.p.z, dist = Math.hypot(dx, dz);
  m.dist = dec ? Math.hypot(cat.p.x - m.p.x, cat.p.z - m.p.z) : dist;
  if (S.state === 'caught') { m.speed = 0; return; }
  // height matters: a mouse on the floor cannot see or bite a cat up on a chair, table or rung
  const reachable = ty - m.y <= CATCH_DY;
  let sees = false;
  if (reachable && !dec && cat.hid) sees = false;
  else if (reachable && (dec || S.grace <= 0) && dist < SIGHT) {
    const facing = (dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)) / (dist || 1);
    if (dec || m.s === 'chase' || m.s === 'lunge' || m.s === 'alert' || dist < HEAR || facing > SIGHT_COS)
      sees = !segBlocked(m.p.x, m.p.z, tx, tz);
  }
  if (m.ignore > 0) { m.ignore -= dt; sees = false; }   // gave up on an unreachable cat: wander off for a while
  m.t += dt;
  switch (m.s) {
    case 'wander':
      if (sees) { toAlert(m, tx, tz); break; }
      if (followPath(m, dt, MOUSE_WALK * S.spd, 5)) {
        m.s = 'pause'; m.t = 0; m.wait = 1.5 + Math.random() * 2.5;
        m.anim.play(Math.random() < 0.5 ? 'Sniff' : 'LookAround', 0.3);
      } else mouseLoco(m, 'Walk', MOUSE_WALK * S.spd, MOUSE_WALK_TS * S.spd);
      break;
    case 'pause':
      m.speed = 0;
      if (sees) { toAlert(m, tx, tz); break; }
      if (m.t > m.wait) startWander(m);
      break;
    case 'alert':
      m.speed = 0; turnTo(m, Math.atan2(dx, dz), 10, dt);
      if (sees) { m.lx = tx; m.lz = tz; }
      if (m.t > ALERT_TIME) toChase(m);
      break;
    case 'chase':
      if (sees) { m.lx = tx; m.lz = tz; m.lost = 0; } else m.lost += dt;
      if ((!dec && cat.hid) || m.lost > LOST_TIME) { startSearch(m); break; }
      m.replan -= dt;
      if (m.replan <= 0) { m.replan = REPLAN; planPath(m, m.lx, m.lz); }
      if (sees && dist < LUNGE_DIST && (dec ? reachable : (cat.s === 'free' && reachable))) {
        m.s = 'lunge'; m.t = 0; m.speed = 0; m.anim.play('Lunge', 0.08, true); sndMouseAt(m, 'mouseLunge', 0.85); break;
      }
      if (followPath(m, dt, MOUSE_RUN * S.spd, 9)) {   // reached the spot: lost it, or the cat is out of reach up on furniture
        if (!sees) { startSearch(m); break; }
        m.speed = 0; m.unreach = (m.unreach || 0) + dt; m.anim.play('Sniff', 0.2);
        if (m.unreach > 1.5) { m.unreach = 0; m.ignore = 4; startWander(m); }
        break;
      }
      m.unreach = 0;
      mouseLoco(m, 'Run', MOUSE_RUN * S.spd, MOUSE_RUN_TS * S.spd);
      break;
    case 'lunge':
      if (m.t < 0.15) turnTo(m, Math.atan2(dx, dz), 14, dt);
      else if (m.t < 0.33) {
        m.p.x += Math.sin(m.yaw) * LUNGE_SPEED * dt; m.p.z += Math.cos(m.yaw) * LUNGE_SPEED * dt;
        collide(m.p, MOUSE_R);
        const nx = m.p.x + Math.sin(m.yaw) * 0.055, nz = m.p.z + Math.cos(m.yaw) * 0.055;
        if (dec) { if (Math.abs(ty - m.y) < CATCH_DY && Math.hypot(tx - nx, tz - nz) < CATCH_DIST + 0.01) { sndMouseAt(m, 'chomp', 0.8); popBlob(m.decoy, true); } }
        else if (cat.s === 'free' && S.grace <= 0 && Math.abs(cat.y - m.y) < CATCH_DY && Math.hypot(cat.p.x - nx, cat.p.z - nz) < CATCH_DIST) triggerCaught(m);
      } else if (m.t > 0.55) { if (m.s === 'lunge') toChase(m); }
      break;
    case 'search':
      if (sees) { toChase(m); break; }
      if (followPath(m, dt, MOUSE_TROT * S.spd, 6)) { m.s = 'look'; m.t = 0; m.wait = 3 + Math.random() * 1.5; m.anim.play('Sniff', 0.3); }
      else mouseLoco(m, 'Walk', MOUSE_WALK * S.spd, MOUSE_WALK_TS * S.spd);
      break;
    case 'look':
      m.speed = 0;
      if (sees) { toAlert(m, tx, tz); break; }
      if (m.t > 1.5 && m.anim.name === 'Sniff') m.anim.play('LookAround', 0.3);
      if (m.t > m.wait) startWander(m);
      break;
  }
  // the ice cube is a sliding obstacle: the mouse bumps off it and gives up
  if (ic.on && (cat.s === 'ice' || cat.s === 'iceIn')) {
    const ddx = m.p.x - cat.p.x, ddz = m.p.z - cat.p.z, d = Math.hypot(ddx, ddz), rr = ICE_R + MOUSE_R * 0.8;
    if (d < rr && d > 1e-6) {
      const nx = ddx / d, nz = ddz / d;
      m.p.x = cat.p.x + nx * rr; m.p.z = cat.p.z + nz * rr; collide(m.p, MOUSE_R);
      if (T - m.bumpT > 0.6) {
        m.bumpT = T; snd('iceBump', 0.8, cat.p.x, 0.02, cat.p.z); cat.vx -= nx * 0.14; cat.vz -= nz * 0.14; cat.spin += (Math.random() - 0.5) * 3;
        m.speed = 0; m.yaw = Math.atan2(nx, nz);
        if (m.s !== 'wander' && m.s !== 'pause') { m.s = 'look'; m.t = 0; m.wait = 2.2; m.anim.play('Sniff', 0.2); sndMouseAt(m, 'squeak', 0.55, 1.25); }
      }
    }
  }
  m.y += (floorH(m.p.x, m.p.z) - m.y) * damp(20, dt);
  // voice: squeaks while it roams, sniffs while it sniffs
  if (m.s === 'wander' || m.s === 'pause' || m.s === 'look' || m.s === 'search') {
    m.sq -= dt;
    if (m.sq <= 0) { m.sq = 5 + Math.random() * 7; sndMouseAt(m, 'squeak', 0.38 + Math.random() * 0.18, 0.9 + Math.random() * 0.3); }
  }
  if (m.anim.name === 'Sniff') {
    m.sn -= dt;
    if (m.sn <= 0) { m.sn = Math.random() < 0.3 ? 0.9 + Math.random() * 0.8 : 0.28 + Math.random() * 0.3; sndMouseAt(m, 'sniff', 0.45, 0.9 + Math.random() * 0.2); }
  } else m.sn = 0.2;
}
function updateMouse(dt) {
  if (S.state !== 'caught' && S.grace > 0) S.grace -= dt;   // grace ticks once, not once per mouse
  for (let i = 0; i < MAX_MICE; i++) { const m = mice[i]; if (m.active) updateMouseOne(m, dt); }
}

// ================= glass fx + blink =================
function updateBlink(dt) {
  fx.blinkT -= dt;
  if (fx.blinkT <= 0) { fx.blink = 0.16; fx.blinkT = 2.2 + Math.random() * 3.5; }
  let sy = 1;
  if (fx.blink > 0) { fx.blink -= dt; sy = 1 - 0.9 * clamp(1 - Math.abs(fx.blink - 0.08) / 0.08, 0, 1); }
  fx.blinkS = Math.max(0.08, sy);
}
function updateGlassFx(dt) {
  const want = (cat.s === 'hidden' || (cat.s === 'dive' && fx.liq > 0.6)) ? 1 : 0;
  fx.eyes = want > fx.eyes ? Math.min(1, fx.eyes + dt / 0.4) : Math.max(0, fx.eyes - dt / 0.15);
  const l = fx.liq;
  liquid.visible = l > 0.003;
  if (liquid.visible) liquid.scale.y = LIQ_H * Math.max(0.01, l * l * (3 - 2 * l));
  eyes.visible = fx.eyes > 0.01 && cam.fpw < 0.5;
  if (eyes.visible) {
    eyeMat.opacity = fx.eyes;
    eyes.rotation.y = Math.atan2(camera.position.x - glassX, camera.position.z - glassZ);   // stay on the camera side
    eyes.scale.y = fx.blinkS;
    eyes.position.y = EYE_Y + Math.sin(T * 2.1) * 0.0012;
  }
}
