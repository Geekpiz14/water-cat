'use strict';
// ================= cat =================
function setState(s) { cat.s = s; cat.t = 0; cat.ev = 0; }
function once(t, bit) { if ((cat.ev & bit) || cat.t < t) return false; cat.ev |= bit; return true; }
function jiggle(a) { cat.jA = a; cat.jT = 0; }
function turnCat(dt, rate) { cat.yaw = wrapA(cat.yaw + wrapA(cat.tYaw - cat.yaw) * damp(rate, dt)); }
function startDive() {
  setState('dive'); cat.x0 = cat.p.x; cat.z0 = cat.p.z; cat.y0 = cat.y;
  const dx = glassX - cat.p.x, dz = glassZ - cat.p.z, D = Math.max(0.03, Math.hypot(dx, dz));
  cat.tYaw = Math.atan2(dx, dz);
  const ur = clamp(1 - (GLASS_R + 0.004) / D, 0.25, 0.9);   // arc parameter where the cat crosses the rim
  cat.arcH = Math.max(0.07, (RIM_CLEAR - (cat.y0 * (1 - ur) + DIVE_END_Y * ur)) / (4 * ur * (1 - ur)));
  cat.speed = 0; cat.life = 0; cat.lifeStage = 0; cat.joyArmed = false;
  catAnim.play('Dive', 0.12, true);
  sndCat('dive', 0.9, 1, 0.12);
}
function startExit(dx, dz) {
  const base = Math.atan2(dx, dz);
  let lx = glassX, lz = glassZ;
  for (let i = 0; i < 12; i++) {
    const a = base + (i === 0 ? 0 : ((i + 1) >> 1) * ((i & 1) ? 1 : -1) * 0.5236);
    lx = glassX + Math.sin(a) * EXIT_DIST; lz = glassZ + Math.cos(a) * EXIT_DIST;
    tmpV.set(lx, 0, lz); collide(tmpV, CAT_R);
    if (Math.hypot(tmpV.x - lx, tmpV.z - lz) < 0.002) break;
  }
  cat.lx = lx; cat.lz = lz; setState('exit'); cat.vis = true; cat.k = 0.25;
  cat.p.x = glassX; cat.p.z = glassZ; cat.y = EXIT_Y0;
  cat.yaw = cat.tYaw = Math.atan2(lx - glassX, lz - glassZ);
  cat.dx = Math.sin(cat.yaw); cat.dz = Math.cos(cat.yaw); cat.speed = 0;
  catAnim.play('Jump', 0.06, true, 0.15, 0.85);
  snd('slurp', 0.85, glassX, 0.06, glassZ);
}
function playHold(name, fade) {
  // between two hold poses blend the held end frames; from Idle play the clip's own ease-in
  const cur = catAnim.name;
  const fromHold = cur === 'Sit' || cur === 'LieDown' || cur === 'LookUp' || cur === 'CurledUp' || cur === 'Stretch';
  if (fromHold) catAnim.play(name, fade || 0.8, true, catAnim.acts[name].dur);
  else catAnim.play(name, fade || 0.35, true);
}
function updateLife(dt) {
  cat.life += dt;
  if (cat.lifeStage === 0) {
    if (cat.life < IDLE_LIFE) return;
    const r = Math.random();
    if (r < 0.55) { playHold('Sit'); cat.lifeStage = 1; cat.lifeWait = 5 + Math.random() * 2; }
    else { playHold(r < 0.78 ? 'Stretch' : 'LookUp'); cat.lifeStage = 2; cat.lifeWait = 3.5; }
    cat.lifeT = 0;
    return;
  }
  cat.lifeT += dt;
  if (cat.lifeT < cat.lifeWait) return;
  cat.lifeT = 0;
  switch (cat.lifeStage) {
    case 2: catAnim.play('Idle', 0.5); cat.lifeStage = 0; cat.life = IDLE_LIFE - 3.5; break;   // back to standing
    case 1:
      if (Math.random() < 0.35) { playHold('LookUp', 0.7); cat.lifeStage = 3; cat.lifeWait = 3; }
      else { playHold(Math.random() < 0.5 ? 'LieDown' : 'CurledUp', 0.9); cat.lifeStage = 4; cat.lifeWait = 12; }
      break;
    case 3: playHold('Sit', 0.7); cat.lifeStage = 1; cat.lifeWait = 4 + Math.random() * 2; break;
    case 4: if (catAnim.name === 'LieDown') playHold('CurledUp', 1.0); cat.lifeStage = 5; cat.lifeWait = 1e9; break;
  }
}
function updateFree(dt) {
  let target = 0;
  const fp = VIEWS[viewI].fp, bm = S.boost > 0 ? SNIFF_SPEED : 1;   // bowl sniff: temporary speed boost
  if (fp) {
    fpTurn(dt);
    if (inp.on) {
      cat.dx = inp.x; cat.dz = inp.z; cat.back = inp.back; cat.runI = inp.run && !inp.back;
      target = (inp.back ? FP_BACK : inp.run ? CAT_RUN : CAT_WALK) * Math.min(1, Math.abs(inp.fwd) * (inp.joy ? 1.25 : 1)) * bm;
    }
  } else {
    cat.back = false;
    if (inp.on) {
      cat.dx = inp.x; cat.dz = inp.z; cat.runI = inp.run;
      target = (inp.run ? CAT_RUN : CAT_WALK) * bm; cat.tYaw = Math.atan2(inp.x, inp.z);
    }
    const dyaw = wrapA(cat.tYaw - cat.yaw);
    cat.yaw = wrapA(cat.yaw + dyaw * damp(CAT_TURN, dt));
    if (target > 0) { const al = Math.cos(dyaw); target *= al > 0 ? 0.35 + 0.65 * al : 0.3; }
  }
  if (target > 0 || cat.speed <= 0) cat.dec = Math.max(CAT_DECEL_WALK, cat.speed / CAT_STOP_TIME);   // natural stop over ~0.25 s
  cat.speed += clamp(target - cat.speed, -cat.dec * dt, CAT_ACCEL * dt);
  if (cat.speed > 0) {
    cat.p.x += cat.dx * cat.speed * dt; cat.p.z += cat.dz * cat.speed * dt; collide(cat.p, CAT_R, cat.y > LEG_SKIP_Y, true); bowlClamp(cat.p);
    if (!(bowlSurfH(cat.p.x, cat.p.z) > 0.0005) && surfH(cat.p.x, cat.p.z, cat.y) < cat.y - STEP_UP) { startFall(); return; }   // walked off a table or chair (the bowl's inner floor is walkable)
  }
  if (cat.speed < 0.004 && !inp.on) cat.back = false;
  const an = catAnim.name, turning = fp && inp.turn !== 0;
  if (inp.on || turning) {
    cat.life = 0; cat.lifeStage = 0;
    catAnim.play(cat.runI && inp.on ? 'Run' : 'Walk', an === 'Idle' ? 0.18 : 0.22);
  } else {
    if (an === 'Walk' || an === 'Run') catAnim.play('Idle', 0.3);
    else if (an === 'Jump' && catAnim.finished()) catAnim.play('Idle', 0.25);
    else if (an === 'Dive') catAnim.play('Idle', 0.2);
    if (cat.speed < 0.002 && S.state === 'play') updateLife(dt);
  }
  // walk-in bowl: through the mouth and onto the inner floor; inside = hidden from mice and the bowl mission is done
  const bs = bowlSurfH(cat.p.x, cat.p.z);
  cat.y += ((bs > 0.0005 ? Math.max(bs, floorH(cat.p.x, cat.p.z)) : surfH(cat.p.x, cat.p.z, cat.y)) - cat.y) * damp(bs > 0.0005 ? 22 : 20, dt);
  const bp = bowlProj(cat.p.x, cat.p.z), bl = bowlLat(cat.p.x, cat.p.z);
  cat.bowl = bp < BOWL_MOUTH - 0.012 && bp > -BOWL_CAV && Math.abs(bl) < 0.05 && cat.y < 0.06;
  if (cat.bowl) { cat.hid = true; abilityUsed('bowl'); }
}
function startJump() {   // Space: hop from the floor, keeping the current walking speed and heading
  if (S.state !== 'play') return;
  if (cat.s === 'ladder') { ladHop(1); return; }
  if (cat.s !== 'free') return;
  if (ladderEntry() >= 0) { startLadder(); return; }
  setState('jump'); cat.jy0 = cat.y; cat.back = false; cat.vy = 0; cat.launched = false; cat.landed = false; cat.landT = 0;
  if (inp.on) { cat.dx = inp.x; cat.dz = inp.z; if (cat.speed < CAT_WALK) cat.speed = CAT_WALK; }
  catAnim.play('Jump', 0.08, true, 0, catAnim.acts.Jump.dur / JUMP_END);   // the clip runs at its own speed and matches the arc: crouch, flight, landing
}
function updateJump(dt) {
  cat.t += dt;
  const t = cat.t;
  if (inp.on) { cat.dx = inp.x; cat.dz = inp.z; }   // steer in the air
  if (VIEWS[viewI].fp) fpTurn(dt);
  else { if (inp.on) cat.tYaw = Math.atan2(cat.dx, cat.dz); turnCat(dt, CAT_TURN); }
  if (cat.speed > 0) { cat.p.x += cat.dx * cat.speed * dt; cat.p.z += cat.dz * cat.speed * dt; collide(cat.p, CAT_R, Math.max(cat.jy0, cat.y) > LEG_SKIP_Y, true); bowlClamp(cat.p); }
  const fl = Math.max(surfH(cat.p.x, cat.p.z, cat.jy0), bowlSurfH(cat.p.x, cat.p.z));
  if (t < JUMP_TA) {
    // anticipation crouch on the floor, no lift yet (the Jump clip dips here in step with it)
    const c = Math.sin(Math.PI * 0.5 * t / JUMP_TA);
    cat.sy = 1 - 0.14 * c; cat.sxz = 1 + 0.07 * c; cat.y = cat.jy0;
    return;
  }
  if (!cat.launched) { cat.launched = true; cat.vy = JUMP_V0; cat.landed = false; cat.landT = 0; sndCat('jump', 0.6); }
  if (!cat.landed) {
    // pure gravity: quick take-off, visibly slows down to a short hang at the top, then speeds up on the way down
    cat.vy -= JUMP_G * dt; cat.y += cat.vy * dt;
    const vn = clamp(cat.vy / JUMP_V0, -1, 1);
    cat.sy = 1 + 0.16 * vn; cat.sxz = 1 - 0.07 * vn;   // long going up, short coming down
    if (cat.y <= fl && cat.vy < 0) {
      const hit = -cat.vy;
      cat.y = fl; cat.vy = 0;
      sndCat('land', 0.55); jiggle(0.08);
      if (hit > SPLAT_V && cat.jy0 - fl > 0.2) { startSplat(); return; }   // hopped off a high top: same slime splash as a hard fall
      cat.landed = true; cat.landT = 0; cat.sy = 0.86; cat.sxz = 1.07;
      for (let i = 0; i < 3; i++) emit(0, cat.p.x + (Math.random() - 0.5) * 0.02, fl + 0.005, cat.p.z + (Math.random() - 0.5) * 0.02,
        (Math.random() - 0.5) * 0.03, 0.008, (Math.random() - 0.5) * 0.03, 0.012, 0.032, 0.32, 0.74, 0.58, 0.42, 0.26, 0, 2.2);
    }
    return;
  }
  cat.landT += dt; cat.y = fl;
  const r = smooth(0.04, JUMP_REC, cat.landT);         // absorb the landing squash, then settle back while the clip finishes
  cat.sy = 0.86 + 0.14 * r; cat.sxz = 1.07 - 0.07 * r;
  if (cat.landT >= JUMP_REC) { setState('free'); cat.sy = cat.sxz = 1; cat.y = fl; cat.life = 0; cat.lifeStage = 0; cat.launched = false; cat.landed = false; }
}
// ---- no super jump: ladders are the only way up onto the table, chair or bench; walking off a top falls down ----
function startFall() {
  setState('fall'); cat.vy = 0; cat.landed = false;
  catAnim.play('Idle', 0.15);
}
function updateFall(dt) {
  cat.t += dt;
  if (!cat.landed) {
    // gravity from rest: the first moments hang, then the drop speeds up every frame
    cat.vy -= FALL_G * dt; cat.y += cat.vy * dt;
    if (cat.speed > 0) { cat.p.x += cat.dx * cat.speed * dt; cat.p.z += cat.dz * cat.speed * dt; collide(cat.p, CAT_R, cat.y > LEG_SKIP_Y, true); bowlClamp(cat.p); }
    cat.speed = Math.max(0, cat.speed - 0.9 * dt);
    const k = clamp(-cat.vy / 2.6, 0, 1);                  // jelly stretches a little as the drop gets faster
    cat.sy = 1 + 0.24 * k; cat.sxz = 1 - 0.08 * k;
    const g = Math.max(surfH(cat.p.x, cat.p.z, cat.y), bowlSurfH(cat.p.x, cat.p.z));
    if (cat.y <= g) {
      cat.y = g; sndCat('land', 0.7); jiggle(0.2);
      if (-cat.vy > SPLAT_V) { startSplat(); return; }   // a hard fall bursts into a slime puddle
      cat.landed = true; cat.t = 0;
    }
    return;
  }
  const r = smooth(0, 0.3, cat.t);                       // squash on landing, then back to normal
  cat.sy = 0.8 + 0.2 * r; cat.sxz = 1.12 - 0.12 * r;
  if (cat.t >= 0.3) { setState('free'); cat.sy = cat.sxz = 1; cat.landed = false; cat.life = 0; cat.lifeStage = 0; }
}
// ---- slime splat: a hard landing flattens the cat into a spreading puddle, then it gathers back up ----
const SPLAT_SPREAD = 0.14, SPLAT_HOLD = 0.5;   // spread time, puddle wobble before the reform (SPLAT_V impact speed is in config.js)
function startSplat() {
  setState('splat'); cat.speed = 0; cat.landed = false;
  catAnim.play('Idle', 0.05);
}
function updateSplat(dt) {
  cat.t += dt;
  const t = cat.t;
  if (t < SPLAT_HOLD) {
    const u = smooth(0, SPLAT_SPREAD, t);
    cat.sy = lerp(0.8, 0.18, u); cat.sxz = lerp(1.1, 1.95, u);
    cat.vis = t < 0.12;
    bl.on = true; bl.x = cat.p.x; bl.z = cat.p.z; bl.y = cat.y + 0.0004; bl.rot = cat.yaw;
    bl.r = PUD_R * 2.1 * u * (1 + Math.sin(t * 14) * 0.03 * u);
    bl.h = PUD_H * (1.6 - 0.6 * u); bl.sx = 1; bl.sz = 1;
    if (once(0, 1)) emitDrops(cat.p.x, cat.y + 0.01, cat.p.z, 8, 0.2, 0.3, 0.03, 0.015, 0.01, 0.004);
    if (once(SPLAT_SPREAD, 2)) { snd('pop', 0.6, cat.p.x, cat.y + 0.01, cat.p.z, 0.8); jiggle(0.18); }
    return;
  }
  const u = t - SPLAT_HOLD;   // the same gather as a melt reform, starting from the full puddle
  reformPose(u);
  bl.r *= 2.1; bl.y = cat.y + 0.0004;
  if (u >= KR_T[KR_T.length - 1]) { setState('free'); cat.sy = cat.sxz = 1; cat.vis = true; bl.on = false; cat.life = 0; cat.lifeStage = 0; }
}
// ---- ladder: leans from the floor onto the table edge; a jump hops one rung up, a back press hops one rung down ----
const LAD_TOP_IN = 0.06;       // the cat's top spot is pushed onto the surface, past the edge where the top would read as floor
const lad = { i: 0, s: 0, from: 0, to: 0, hop: false, lock: false };   // i: index into LADDERS; s: current step (0 = floor, N+1 = top)
function ladPos(k, g = LADDERS[lad.i]) {   // point of step k on the rails: horizontal offset and height grow together
  const f = k / (g.N + 1);
  return { x: g.x + g.dx * g.L * f, z: g.z + g.dz * g.L * f, y: g.H * f };
}
function ladCat(k, g = LADDERS[lad.i]) {   // where the cat stands on step k (the top step is set in from the edge)
  const p = ladPos(k, g);
  if (k === g.N + 1) { p.x += g.dx * LAD_TOP_IN; p.z += g.dz * LAD_TOP_IN; }
  return p;
}
function ladderEntry() {   // index of the ladder whose foot the cat is at, facing up it; -1 if none
  for (let i = 0; i < LADDERS.length; i++) {
    const g = LADDERS[i], dx = cat.p.x - g.x, dz = cat.p.z - g.z;
    if (Math.hypot(dx, dz) < LAD_R && g.dx * Math.sin(cat.yaw) + g.dz * Math.cos(cat.yaw) > 0.3) return i;
  }
  return -1;
}
function startLadder(i = ladderEntry()) {
  const g = LADDERS[i];
  lad.i = i; setState('ladder'); cat.speed = 0; cat.back = false;
  cat.yaw = cat.tYaw = Math.atan2(g.dx, g.dz);
  lad.s = 0; lad.hop = false; lad.lock = true;   // the entry jump itself is the first hop: ignore a held back key until released
  ladHop(1);
}
function ladHop(dir) {
  const to = lad.s + dir;
  if (lad.hop || to < 0 || to > LADDERS[lad.i].N + 1) return;
  lad.from = lad.s; lad.to = to; lad.hop = true; cat.t = 0;
  catAnim.play('Jump', 0.08, true, 0, catAnim.acts.Jump.dur / LAD_HOP);
  sndCat('jump', 0.5);
}
function updateLadder(dt) {
  if (lad.hop) {
    cat.t += dt;
    const u = clamp(cat.t / LAD_HOP, 0, 1), a = ladCat(lad.from), b = ladCat(lad.to);
    cat.p.x = lerp(a.x, b.x, u); cat.p.z = lerp(a.z, b.z, u);
    cat.y = lerp(a.y, b.y, u) + 4 * LAD_ARC * u * (1 - u);
    const vn = clamp(4 * LAD_ARC * (1 - 2 * u) / LAD_HOP / JUMP_VMAX, -1, 1);
    cat.sy = 1 + 0.08 * vn; cat.sxz = 1 - 0.04 * vn;
    if (u < 1) return;
    lad.hop = false; lad.s = lad.to; cat.sy = cat.sxz = 1; sndCat('land', 0.5); jiggle(0.08);
    if (lad.s === 0 || lad.s === LADDERS[lad.i].N + 1) {   // back on the floor, or up on the table: free to move again
      const p = ladCat(lad.s);
      cat.p.x = p.x; cat.p.z = p.z; setState('free'); cat.y = surfH(cat.p.x, cat.p.z, CLIMB_MAX); cat.life = 0; cat.lifeStage = 0;   // the real surface here (a tablecloth can sit above the rung height)
      return;
    }
    catAnim.play('Idle', 0.2);
    return;
  }
  const p = ladPos(lad.s);
  cat.p.x = p.x; cat.p.z = p.z; cat.y = p.y;
  if (catAnim.name !== 'Idle') catAnim.play('Idle', 0.2);
  // back = down the ladder: one rung per press, the key has to be released before the next
  const g = LADDERS[lad.i], il = Math.hypot(inp.x, inp.z) || 1, down = inp.on ? (g.dx * inp.x + g.dz * inp.z) / il : 0;
  if (!inp.on || down > -0.2) lad.lock = false;
  if (inp.on && down < -0.5 && !lad.lock) { lad.lock = true; ladHop(-1); }
}
function updateCat(dt) {
  cat.hid = false; cat.bowl = false;
  if (cat.jA > 0) { cat.jT += dt; if (cat.jT > 1.2) cat.jA = 0; }
  switch (cat.s) {
    case 'free': updateFree(dt); break;
    case 'jump': updateJump(dt); break;
    case 'fall': updateFall(dt); break;
    case 'splat': updateSplat(dt); break;
    case 'ladder': updateLadder(dt); break;
    case 'dive': {
      cat.t += dt;
      turnCat(dt, 18);
      const u = clamp((cat.t - DIVE_T0) / DIVE_DUR, 0, 1);
      cat.p.x = cat.x0 + (glassX - cat.x0) * u; cat.p.z = cat.z0 + (glassZ - cat.z0) * u;
      cat.y = cat.y0 * (1 - u) + DIVE_END_Y * u + 4 * cat.arcH * u * (1 - u);
      cat.k = 1 - smooth(0.7, 1.0, u);
      if (u > 0.8) { fx.liq = Math.min(1, fx.liq + dt / LIQ_RISE); if (!(cat.ev & 1)) { cat.ev |= 1; snd('splash', 0.6, glassX, 0.05, glassZ); } }
      if (u >= 1) { cat.vis = false; if (fx.liq >= 1) { setState('hidden'); fx.dripT = 3 + Math.random() * 3; abilityUsed('glass'); } }
      break;
    }
    case 'hidden':
      cat.hid = true;
      cat.p.x = glassX; cat.p.z = glassZ; cat.vis = false; cat.speed = 0;
      fpTurn(dt);
      if (!inp.joy) cat.joyArmed = true;                 // the stick must be let go once after diving in
      else if (cat.joyArmed && inp.on) startExit(inp.x, inp.z);    // touch: push the stick to hop out that way
      fx.dripT -= dt;
      if (fx.dripT <= 0) { fx.dripT = 4 + Math.random() * 5; snd('drip', 0.25, glassX, 0.04, glassZ, 0.9 + Math.random() * 0.3); }
      break;
    case 'exit': {
      cat.t += dt;
      fx.liq = Math.max(0, fx.liq - dt / LIQ_DRAIN);
      const u = clamp((cat.t - EXIT_T0) / EXIT_DUR, 0, 1), fl = floorH(cat.lx, cat.lz);
      cat.p.x = glassX + (cat.lx - glassX) * u; cat.p.z = glassZ + (cat.lz - glassZ) * u;
      cat.y = EXIT_Y0 * (1 - u) + fl * u + 4 * EXIT_H * u * (1 - u);
      cat.k = 0.25 + 0.75 * smooth(0, 0.45, cat.t / (EXIT_T0 + EXIT_DUR));
      if (once(0.16, 1)) snd('glassClink', 0.4, glassX, 0.09, glassZ);
      if (u >= 1) {
        setState('free'); cat.k = 1; cat.y = fl; cat.life = 0; cat.lifeStage = 0;
        sndCat('land', 0.7); sndCat('drip', 0.35, 1, 0.25); sndCat('drip', 0.25, 1.15, 0.7); jiggle(0.1);
        emitDrops(cat.p.x, cat.y + 0.01, cat.p.z, 4, 0.12, 0.25, 0.02, 0.012, 0.01, 0.0035);
      }
      break;
    }
    case 'puddleIn': case 'puddle': case 'puddleOut': updatePuddle(dt); break;
    case 'gapIn': case 'gap': case 'gapOut': updateGap(dt); break;
    case 'iceIn': case 'ice': case 'iceOut': updateIce(dt); break;
    case 'splitIn': case 'split': case 'splitOut': updateSplitCat(dt); break;
    case 'stretchUp': case 'perch': case 'drop': updateStretch(dt); break;
    case 'sniff': updateSniff(dt); break;
    case 'trashIn': case 'trash': case 'trashOut': updateTrash(dt); break;
    case 'underIn': case 'under': case 'underOut': updateUnder(dt); break;
  }
  const wk = catAnim.acts.Walk, rn = catAnim.acts.Run;
  wk.a.timeScale = (cat.back ? -1 : 1) * CAT_WALK_TS * clamp(cat.speed / CAT_WALK, cat.back ? 0.45 : 0.75, 1.6);
  rn.a.timeScale = CAT_RUN_TS * clamp(cat.speed / CAT_RUN, 0.75, 1.2);
}

// ---------- shared liquid helpers ----------
function meltPose(t) {   // anticipation squash, flatten into a blob (t from the start of the melt)
  cat.sy = kf(t, KM_T, KM_SY); cat.sxz = kf(t, KM_T, KM_SX);
  cat.vis = t < 0.48;
  bl.on = t > 0.28; bl.r = PUD_R * smooth(0.28, 0.5, t); bl.h = PUD_H; bl.x = cat.p.x; bl.z = cat.p.z; bl.y = floorH(cat.p.x, cat.p.z) + 0.0004;
  bl.rot = cat.yaw; bl.sx = 1; bl.sz = 1;
}
function reformPose(t) { // blob gathers, the cat rises out of it with overshoot (t from the start of the reform)
  cat.sy = kf(t, KR_T, KR_SY); cat.sxz = kf(t, KR_T, KR_SX);
  cat.vis = true;
  bl.r = PUD_R * (1 - smooth(0.0, 0.26, t)); bl.on = bl.r > 0.001; bl.x = cat.p.x; bl.z = cat.p.z; bl.y = floorH(cat.p.x, cat.p.z) + 0.0004;
}
function puddleEyes(x, z, a, yaw) {   // eyes peeking out of a flat liquid blob, turned to the camera
  pe.a = a; pe.x = x; pe.z = z; pe.y = floorH(x, z) + 0.0068; pe.w = 0.024; pe.h = 0.012; pe.bill = true; pe.self = true; pe.tilt = -0.25;
  // nudge toward the camera so they sit on the near rim of the blob
  const dx = camera.position.x - x, dz = camera.position.z - z, d = Math.hypot(dx, dz) || 1;
  pe.x += dx / d * 0.008; pe.z += dz / d * 0.008;
}

// ---------- Q: puddle ----------
function startPuddleIn() {
  setState('puddleIn'); cat.speed = 0; cat.life = 0; cat.lifeStage = 0; cat.x0 = cat.p.x; cat.z0 = cat.p.z; cat.push = 0;
  catAnim.play('Idle', 0.15);
}
function startPuddleOut(dx, dz) {
  setState('puddleOut'); cat.fx = dx; cat.fz = dz; cat.speed = 0;
  if (dx || dz) cat.yaw = cat.tYaw = Math.atan2(dx, dz);
  catAnim.play('Idle', 0.1); loopOff('slither', 0.15);
}
function updatePuddle(dt) {
  cat.t += dt;
  const t = cat.t;
  if (cat.s === 'puddleIn') {
    meltPose(t);
    if (once(0.16, 1)) { sndCat('melt', 0.85); emitDrops(cat.p.x, cat.y + 0.01, cat.p.z, 5, 0.08, 0.2, 0.02, 0.012, 0.01, 0.003); }
    puddleEyes(cat.p.x, cat.p.z, smooth(0.42, 0.62, t), cat.yaw);
    cat.hid = t > 0.3;
    if (t >= 0.62) { setState('puddle'); cat.speed = 0; abilityUsed('puddle'); }
    return;
  }
  if (cat.s === 'puddle') {
    cat.hid = true;
    fpTurn(dt);
    let want = 0;
    if (inp.on) { want = PUD_SPEED * (inp.run ? 1.4 : 1); if (!VIEWS[viewI].fp) cat.tYaw = Math.atan2(inp.x, inp.z); cat.dx = inp.x; cat.dz = inp.z; }
    if (!VIEWS[viewI].fp) turnCat(dt, 6);
    cat.speed += clamp(want - cat.speed, -0.25 * dt, 0.3 * dt);
    if (cat.speed > 1e-4) {
      const nx = cat.p.x + cat.dx * cat.speed * dt, nz = cat.p.z + cat.dz * cat.speed * dt;
      if (inPuddle(nx, nz, 0.014)) { cat.p.x = nx; cat.p.z = nz; collide(cat.p, 0.016); cat.push = 0; }
      else if (inp.on) { cat.speed *= 0.5; cat.push += dt; if (cat.push > 0.12) { startPuddleOut(cat.dx, cat.dz); return; } }
      else cat.speed = 0;
    }
    const v = cat.speed / PUD_SPEED;
    bl.on = true; bl.x = cat.p.x; bl.z = cat.p.z; bl.y = floorH(cat.p.x, cat.p.z) + 0.0004; bl.rot = cat.yaw;
    bl.r = PUD_R * (1 + Math.sin(T * 2.3) * 0.025); bl.sx = 1 - 0.12 * v + Math.sin(T * 9) * 0.03 * v; bl.sz = 1 + 0.25 * v; bl.h = PUD_H * (1 + Math.sin(T * 1.9 + 1) * 0.06);
    puddleEyes(cat.p.x, cat.p.z, 1, cat.yaw);
    if (v > 0.15) { loopOn('slither', 'slither', 0.5); loopSet('slither', cat.p.x, 0.01, cat.p.z, 0.25 + 0.45 * Math.min(1, v), 0.85 + 0.3 * v); }
    else loopOff('slither', 0.3);
    if (Math.random() < dt * 0.25) emit(2, cat.p.x + (Math.random() - 0.5) * 0.04, 0.007, cat.p.z + (Math.random() - 0.5) * 0.04, 0, 0.002, 0, 0.004, 0.004, 0.5, 1, 0.92, 0.75, 0.9, 0, 0);
    return;
  }
  // puddleOut
  if (cat.fx || cat.fz) {   // ooze out over the edge while reforming
    const u = 0.06 * dt / 0.45; cat.p.x += cat.fx * u; cat.p.z += cat.fz * u; collide(cat.p, CAT_R);
  }
  reformPose(t);
  puddleEyes(cat.p.x, cat.p.z, 1 - smooth(0, 0.12, t), cat.yaw);
  if (once(0.06, 1)) sndCat('reform', 0.85);
  cat.hid = t < 0.18;
  cat.y += (floorH(cat.p.x, cat.p.z) - cat.y) * damp(20, dt);
  if (t >= 0.42) { setState('free'); bl.on = false; pe.a = 0; jiggle(0.14); cat.sy = cat.sxz = 1; }
}

// ---------- E: gap tunnel under the plinths ----------
function startGapIn(mi) {
  const m = mouths[mi];
  setState('gapIn'); cat.ab = mi; cat.speed = 0; cat.life = 0; cat.lifeStage = 0; cat.x0 = cat.p.x; cat.z0 = cat.p.z;
  cat.tYaw = Math.atan2(-m.nx, -m.nz);
  catAnim.play('Idle', 0.15);
}
function startGapOut() {
  const m = mouths[cat.ab];
  setState('gapOut');
  cat.yaw = cat.tYaw = Math.atan2(m.nx, m.nz);
}
function updateGap(dt) {
  cat.t += dt;
  const t = cat.t;
  if (cat.s === 'gapIn') {
    const m = mouths[cat.ab];
    const u0 = smooth(0, 0.2, t);
    turnCat(dt, 14);
    if (t < 0.45) { cat.p.x = lerp(cat.x0, m.sx, u0); cat.p.z = lerp(cat.z0, m.sz, u0); }
    meltPose(t);
    if (once(0.16, 1)) sndCat('melt', 0.85);
    if (t > 0.45) {   // slide flat under the doors and through the dark gap at the foot of the plinth
      const u = smooth(0.45, 0.95, t);
      bl.x = lerp(m.sx, m.x - m.nx * 0.03, u); bl.z = lerp(m.sz, m.z - m.nz * 0.03, u);
      bl.rot = Math.atan2(-m.nx, -m.nz); bl.sx = 0.75 - 0.2 * u; bl.sz = 1.35 + 0.4 * Math.sin(u * Math.PI); bl.h = PUD_H * (1 - 0.35 * u);
      cat.p.x = bl.x; cat.p.z = bl.z;
      loopOn('slither', 'slither', 0.6); loopSet('slither', bl.x, 0.01, bl.z, 0.6, 1.05);
    }
    cat.hid = t > 0.3;
    if (t >= 0.95) {
      const T_ = tunnels[m.ti];
      setState('gap'); cat.gdir = m.end ? -1 : 1; cat.gd = m.end ? T_.len : 0; bl.on = false;
    }
    return;
  }
  if (cat.s === 'gap') {
    cat.hid = true;
    const m0 = mouths[cat.ab], T_ = tunnels[m0.ti];
    cat.gd += cat.gdir * GAP_SPEED * dt;
    const done = cat.gdir > 0 ? cat.gd >= T_.len : cat.gd <= 0;
    const q = tunnelPoint(m0.ti, cat.gd);
    cat.p.x = q.x; cat.p.z = q.z; cat.y = 0;
    // two yellow eyes glide along the dark gap at the foot of the plinth
    pe.a = Math.min(1, pe.a + dt * 5); pe.x = q.x + q.nx * 0.0024; pe.z = q.z + q.nz * 0.0024; pe.y = 0.0040;
    pe.w = 0.0155; pe.h = 0.0076; pe.bill = false; pe.rot = Math.atan2(q.nx, q.nz); pe.self = true; pe.tilt = 0;
    loopOn('slither', 'slither', 0.6); loopSet('slither', q.x, 0.01, q.z, 0.55, 1.1);
    if (done) {
      const mi = m0.end ? cat.ab - 1 : cat.ab + 1;   // the paired mouth (mouths are pushed in start/end pairs)
      cat.ab = mi; startGapOut(); abilityUsed('gap');
    }
    return;
  }
  // gapOut: ooze out of the gap mouth and pop back into a cat
  const m = mouths[cat.ab];
  pe.a = Math.max(0, pe.a - dt * 8);
  if (t < 0.36) {
    const u = smooth(0, 0.36, t);
    bl.on = true; bl.x = lerp(m.x - m.nx * 0.03, m.sx, u); bl.z = lerp(m.z - m.nz * 0.03, m.sz, u); bl.y = 0.0004;
    bl.rot = Math.atan2(m.nx, m.nz); bl.r = PUD_R; bl.sx = 0.6 + 0.4 * u; bl.sz = 1.6 - 0.6 * u; bl.h = PUD_H * (0.65 + 0.35 * u);
    cat.p.x = bl.x; cat.p.z = bl.z; cat.vis = false;
    loopSet('slither', bl.x, 0.01, bl.z, 0.6, 1.0);
  } else {
    cat.p.x = m.sx; cat.p.z = m.sz;
    bl.sx = 1; bl.sz = 1;
    reformPose(t - 0.36);
    if (once(0.36, 1)) { sndCat('reform', 0.85); loopOff('slither', 0.2); emitDrops(m.sx, 0.01, m.sz, 4, 0.08, 0.2, 0.02, 0.012, 0.01, 0.003); }
  }
  cat.y = floorH(cat.p.x, cat.p.z);
  cat.hid = t < 0.42;
  if (t >= 0.8) { setState('free'); bl.on = false; pe.a = 0; cat.sy = cat.sxz = 1; jiggle(0.14); }
}

// ---------- X: ice cube from under the fridge ----------
function startIceIn() {
  setState('iceIn'); cat.speed = 0; cat.life = 0; cat.lifeStage = 0; cat.x0 = cat.p.x; cat.z0 = cat.p.z;
  cat.tYaw = Math.PI;   // face the fridge (-z)
  catAnim.play('Idle', 0.15);
}
function updateIce(dt) {
  cat.t += dt;
  const t = cat.t;
  if (cat.s === 'iceIn') {
    if (t < 0.78) {
      turnCat(dt, 14);
      if (t < 0.45) { const u = smooth(0, 0.2, t); cat.p.x = lerp(cat.x0, FRIDGE_X, u); cat.p.z = lerp(cat.z0, FRIDGE_Z, u); }
      meltPose(t);
      if (once(0.16, 1)) sndCat('melt', 0.8);
      if (t > 0.45) {   // slip flat under the fridge door into the cold grille
        const u = smooth(0.45, 0.78, t);
        bl.z = lerp(FRIDGE_Z, FRIDGE_UNDER, u); bl.x = FRIDGE_X; bl.sx = 0.8; bl.sz = 1.4; bl.h = PUD_H * (1 - 0.3 * u);
        cat.p.z = bl.z;
      }
    } else if (t < 1.02) {
      bl.on = false; cat.vis = false;
      if (once(0.78, 2)) {   // a puff of cold mist rolls out
        for (let i = 0; i < 14; i++) emit(0, FRIDGE_X + (Math.random() - 0.5) * 0.09, 0.006 + Math.random() * 0.01, -2.045,
          (Math.random() - 0.5) * 0.05, 0.004 + Math.random() * 0.01, 0.05 + Math.random() * 0.07, 0.018, 0.07, 1.0 + Math.random() * 0.6, 0.92, 0.97, 1, 0.42, 0, 1.4);
        snd('freeze', 0.9, FRIDGE_X, 0.03, -2.06);
      }
    } else {   // the ice cube with the cat inside slides out from under the door
      const u = smooth(1.02, 1.32, t);
      ic.on = true; ic.s = 0.94 + 0.06 * u; ic.a = Math.min(1, (t - 1.02) * 8);
      cat.p.x = FRIDGE_X; cat.p.z = lerp(ICE_Z0, ICE_Z1, u);
      cat.vis = true; cat.k = ICE_K; cat.sy = cat.sxz = 1;
      if (once(1.02, 4)) {
        cat.iceYaw = cat.yaw = cat.tYaw = Math.PI * 0.05; catAnim.play('Sit', 0.01, true, catAnim.acts.Sit.dur);
        snd('iceBump', 0.5, cat.p.x, 0.02, cat.p.z);
        for (let i = 0; i < 6; i++) emit(2, cat.p.x + (Math.random() - 0.5) * 0.06, 0.01 + Math.random() * 0.05, cat.p.z + 0.02, 0, 0.01, 0.02, 0.006, 0.003, 0.5, 0.9, 0.97, 1, 1, 0, 0);
      }
      ic.rot = cat.iceYaw;
    }
    cat.y = floorH(cat.p.x, cat.p.z) + (ic.on ? 0.0035 : 0);
    cat.hid = t > 0.3;
    if (t >= 1.32) { setState('ice'); cat.vx = 0; cat.vz = 0.24; cat.spin = 0.6; cat.dripT = 0; cat.dripS = 0.3; abilityUsed('ice'); }
    return;
  }
  if (cat.s === 'ice') {
    cat.hid = true;
    const fp = VIEWS[viewI].fp;
    if (fp) { fpTurn(dt); cat.iceYaw = cat.yaw; }
    if (inp.on) { const a = ICE_ACC * (inp.run ? 1.4 : 1); cat.vx += inp.x * a * dt; cat.vz += inp.z * a * dt; }
    const fr = Math.exp(-ICE_FRIC * dt); cat.vx *= fr; cat.vz *= fr;
    let sp = Math.hypot(cat.vx, cat.vz);
    if (sp > ICE_MAX) { cat.vx *= ICE_MAX / sp; cat.vz *= ICE_MAX / sp; sp = ICE_MAX; }
    const ox = cat.p.x + cat.vx * dt, oz = cat.p.z + cat.vz * dt;
    cat.p.x = ox; cat.p.z = oz; collide(cat.p, ICE_R);
    const cx = cat.p.x - ox, cz = cat.p.z - oz, cl = Math.hypot(cx, cz);
    if (cl > 1e-7) {   // bounce off walls and furniture
      const nx = cx / cl, nz = cz / cl, vn = cat.vx * nx + cat.vz * nz;
      if (vn < 0) {
        cat.vx -= 1.45 * vn * nx; cat.vz -= 1.45 * vn * nz;
        if (-vn > 0.04) { snd('iceBump', clamp(-vn * 2.2, 0.2, 1), cat.p.x, 0.02, cat.p.z); cat.spin += (Math.random() - 0.5) * 8 * -vn; jiggle(0.05); }
      }
    }
    if (!fp) { cat.spin *= Math.exp(-1.2 * dt); cat.iceYaw = wrapA(cat.iceYaw + cat.spin * dt); cat.yaw = cat.tYaw = cat.iceYaw; }
    ic.on = true; ic.rot = cat.iceYaw; ic.a = 1;
    const melt = smooth(ICE_T - 1.8, ICE_T, t);
    ic.s = 1 - 0.08 * melt;
    cat.y = floorH(cat.p.x, cat.p.z) + 0.0035;
    loopOn('ice', 'iceSlide', 0.6); loopSet('ice', cat.p.x, 0.02, cat.p.z, clamp(sp / 0.3, 0, 1) * 0.8, 0.75 + sp * 1.2);
    if (melt > 0) {   // melting: drips from the edges
      cat.dripT -= dt;
      if (cat.dripT <= 0) {
        cat.dripT = 0.1;
        const a = Math.random() * Math.PI * 2, r = ICE_HALF * 1.1;
        emit(1, cat.p.x + Math.cos(a) * r, 0.004 + Math.random() * 0.01, cat.p.z + Math.sin(a) * r, Math.cos(a) * 0.02, -0.01, Math.sin(a) * 0.02, 0.0035, 0.0025, 0.6, 0.55, 0.7, 0.8, 0.8, 1.5, 0.5);
      }
      cat.dripS -= dt;
      if (cat.dripS <= 0) { cat.dripS = 0.42 + Math.random() * 0.3; sndCat('drip', 0.35, 0.9 + Math.random() * 0.3); }
    }
    if (t >= ICE_T) { setState('iceOut'); loopOff('ice', 0.2); sndCat('iceMelt', 0.9); catAnim.play('Idle', 0.3);
      emitDrops(cat.p.x, 0.02, cat.p.z, 10, 0.18, 0.3, 0.45, 0.6, 0.72, 0.004); }
    return;
  }
  // iceOut: the cube melts away, the cat wobbles back to size
  const fr = Math.exp(-5 * dt); cat.vx *= fr; cat.vz *= fr;
  cat.p.x += cat.vx * dt; cat.p.z += cat.vz * dt; collide(cat.p, CAT_R);
  ic.s = 0.92 * (1 - smooth(0, 0.32, t)); ic.a = 1 - smooth(0.1, 0.32, t); ic.on = ic.s > 0.02;
  cat.k = lerp(ICE_K, 1, smooth(0.05, 0.3, t));
  cat.y += (floorH(cat.p.x, cat.p.z) - cat.y) * damp(20, dt);
  cat.hid = t < 0.15;
  if (once(0.3, 1)) jiggle(0.16);
  if (t >= 0.45) { setState('free'); ic.on = false; cat.k = 1; }
}

// ---------- F: split into four, three decoys ----------
function startSplit() {
  setState('splitIn'); cat.speed = 0; cat.life = 0; cat.lifeStage = 0; S.splitCd = SPLIT_CD; abilityUsed('split');
}
function splitBurst() {
  // every chasing mouse turns to the player's direction, so the decoys pop away from the pack
  let ax = 0, az = 0, any = false;
  for (let mi = 0; mi < MAX_MICE; mi++) { const m = mice[mi]; if (m.active && (m.s === 'chase' || m.s === 'lunge' || m.s === 'alert')) { ax += m.p.x; az += m.p.z; any = true; } }
  if (!any) { ax = mouse.p.x; az = mouse.p.z; }
  const away = Math.atan2(cat.p.x - ax, cat.p.z - az);
  let ph = inp.on ? Math.atan2(inp.x, inp.z) : away + (Math.random() < 0.5 ? 1 : -1) * 1.2;
  for (let i = 0; i < BL_N; i++) {   // the blobs pop out above the cat and drop onto the surface below (floor, table, chair)
    const b = sb[i], h = i === 0 ? ph : away + (i - 2) * 1.05 + (Math.random() - 0.5) * 0.4;
    b.alive = true; b.x = cat.p.x; b.z = cat.p.z; b.y = cat.y + 0.2 + i * 0.03; b.vy = 0; b.h = h;
    b.vx = Math.sin(h) * 0.12; b.vz = Math.cos(h) * 0.12; b.sp = i === 0 ? 0 : DECOY_SPEED * (0.9 + Math.random() * 0.25);
    b.life = i === 0 ? 99 : DECOY_T - 0.4 + i * 0.3 + Math.random() * 0.3; b.s = 0.3; b.mv = 1;
  }
  cat.vis = false; cat.sy = cat.sxz = 1;
  sndCat('split', 0.95);
  emitDrops(cat.p.x, cat.y + 0.2, cat.p.z, 9, 0.22, 0.2, 0.03, 0.015, 0.01, 0.0042);
  // every chasing mouse goes after the decoy closest to its heading
  for (let mi = 0; mi < MAX_MICE; mi++) {
    const m = mice[mi];
    if (!m.active || !(m.s === 'chase' || m.s === 'lunge' || m.s === 'alert')) continue;
    let best = 1, bd = 1e9;
    const ma = Math.atan2(cat.p.x - m.p.x, cat.p.z - m.p.z);
    for (let i = 1; i < BL_N; i++) { const d = Math.cos(sb[i].h - ma); if (-d < bd) { bd = -d; best = i; } }
    m.decoy = best; m.lx = cat.p.x; m.lz = cat.p.z;
    if (m.s === 'lunge') { m.s = 'chase'; m.t = 0; }
  }
}
function popBlob(i, chomped) {
  const b = sb[i];
  if (!b.alive) return;
  b.alive = false;
  snd('pop', chomped ? 0.8 : 0.65, b.x, 0.01, b.z, 0.9 + Math.random() * 0.25);
  emitDrops(b.x, b.y + 0.01, b.z, 6, 0.12, 0.25, 0.03, 0.015, 0.01, 0.0035);
  emit(2, b.x, b.y + 0.012, b.z, 0, 0.01, 0, 0.012, 0.004, 0.35, 1, 0.85, 0.55, 1, 0, 0);
  if (chomped) decoyBitten();
  for (let mi = 0; mi < MAX_MICE; mi++) {   // the mouse that bit the decoy is left sniffing the empty floor
    const m = mice[mi];
    if (m.decoy !== i) continue;
    m.decoy = -1; m.s = 'look'; m.t = 0; m.wait = 2.2 + Math.random(); m.speed = 0;
    m.anim.play('Sniff', 0.2);
  }
}
function fallBlob(b, dt) {   // b.y is absolute height; gravity onto whatever surface is under the blob (floor, table, chair)
  const g = surfH(b.x, b.z, b.y);
  if (b.y <= g) { b.y = g; b.vy = 0; return; }
  b.vy -= 5.5 * dt; b.y += b.vy * dt;
  if (b.y <= g) {
    const impact = -b.vy;
    b.y = g; b.vy = 0;
    if (impact > 0.6) {
      emitDrops(b.x, g + 0.01, b.z, 5, 0.12, 0.2, 0.03, 0.015, 0.01, 0.0035);
      snd('pop', 0.35, b.x, g + 0.01, b.z, 0.7 + Math.random() * 0.2);
    }
  }
}
function updateBlobs(dt) {   // decoys wander, flee the nearest mouse, then dissolve; on a table or chair they stay on top
  for (let i = 1; i < BL_N; i++) {
    const b = sb[i];
    if (!b.alive) continue;
    b.life -= dt;
    if (b.life <= 0) { popBlob(i, false); continue; }
    b.s = Math.min(1, b.s + dt * 4);
    fallBlob(b, dt);
    const raised = b.y > 0.05;
    let mx = 0, mz = 0, md = 1e9;
    for (let mi = 0; mi < MAX_MICE; mi++) {
      const m = mice[mi]; if (!m.active) continue;
      const ddx = b.x - m.p.x, ddz = b.z - m.p.z, d = Math.hypot(ddx, ddz);
      if (d < md) { md = d; mx = ddx; mz = ddz; }
    }
    let want = b.h + (Math.random() - 0.5) * dt * 7;
    if (md < 0.45) want = b.h + wrapA(Math.atan2(mx, mz) - b.h) * 0.6;
    b.h = wrapA(lerp(b.h, want, Math.min(1, dt * 6)));
    const tvx = Math.sin(b.h) * b.sp, tvz = Math.cos(b.h) * b.sp, k = damp(3, dt);
    b.vx += (tvx - b.vx) * k; b.vz += (tvz - b.vz) * k;
    const ox = b.x + b.vx * dt, oz = b.z + b.vz * dt;
    tmpV.set(ox, 0, oz); collide(tmpV, BLOB_R);
    if (Math.abs(tmpV.x - ox) + Math.abs(tmpV.z - oz) > 1e-6) b.h = wrapA(b.h + (Math.random() < 0.5 ? 1.6 : -1.6));
    if (raised && Math.abs(surfH(tmpV.x, tmpV.z, b.y) - b.y) > 0.04) {   // edge of the top: turn back instead of walking off
      b.h = wrapA(b.h + (Math.random() < 0.5 ? 2.0 : -2.0)); b.vx = -b.vx * 0.6; b.vz = -b.vz * 0.6;
    } else { b.x = tmpV.x; b.z = tmpV.z; }
    b.ph += dt * 17; b.mv = 1;
  }
}
function updateSplitCat(dt) {
  cat.t += dt;
  const t = cat.t;
  if (cat.s === 'splitIn') {
    cat.sy = kf(t, KM_T, KM_SY) > 0.76 ? lerp(1, 0.66, smooth(0, 0.14, t)) : 0.66; cat.sxz = lerp(1, 1.28, smooth(0, 0.14, t));
    if (t >= 0.14) { splitBurst(); setState('split'); }
    return;
  }
  const b = sb[0];
  if (cat.s === 'split') {
    cat.hid = true;
    fpTurn(dt);
    b.s = Math.min(1, b.s + dt * 4);
    fallBlob(b, dt);
    const raised = b.y > 0.05;
    const want = inp.on ? BLOB_SPEED * (inp.run ? 1.3 : 1) : 0, k = damp(inp.on ? 6 : 4, dt);
    b.vx += ((inp.on ? inp.x : 0) * want - b.vx) * k; b.vz += ((inp.on ? inp.z : 0) * want - b.vz) * k;
    tmpV.set(cat.p.x + b.vx * dt, 0, cat.p.z + b.vz * dt); collide(tmpV, BLOB_R);
    if (raised && Math.abs(surfH(tmpV.x, tmpV.z, b.y) - b.y) > 0.04) {
      // stay on the table / chair / bench: slide along the edge, otherwise stop at it
      tmpV.set(cat.p.x + b.vx * dt, 0, cat.p.z); collide(tmpV, BLOB_R);
      if (Math.abs(surfH(tmpV.x, tmpV.z, b.y) - b.y) <= 0.04) b.vz *= 0.25;
      else {
        tmpV.set(cat.p.x, 0, cat.p.z + b.vz * dt); collide(tmpV, BLOB_R);
        if (Math.abs(surfH(tmpV.x, tmpV.z, b.y) - b.y) <= 0.04) b.vx *= 0.25;
        else { tmpV.set(cat.p.x, 0, cat.p.z); b.vx *= 0.15; b.vz *= 0.15; }
      }
    }
    cat.p.x = tmpV.x; cat.p.z = tmpV.z;
    fallBlob(b, dt);
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 0.02 && !VIEWS[viewI].fp) { cat.tYaw = Math.atan2(b.vx, b.vz); turnCat(dt, 10); }
    b.h = cat.yaw; b.x = cat.p.x; b.z = cat.p.z; b.mv = Math.min(1, sp / 0.1); b.ph += dt * 17 * b.mv;
    cat.speed = sp; cat.y = surfH(cat.p.x, cat.p.z, b.y);
    if (t >= SPLIT_T) { setState('splitOut'); sndCat('merge', 0.85); catAnim.play('Idle', 0.1); }
    return;
  }
  // splitOut: the player's blob swells back into the cat
  b.x = cat.p.x; b.z = cat.p.z; b.y = cat.y; b.s = 1 + 0.9 * smooth(0, 0.14, t); b.mv = 0;
  if (t > 0.14) b.alive = false;
  cat.vis = t > 0.1; cat.k = lerp(0.42, 1, smooth(0.1, 0.32, t)); cat.sy = cat.sxz = 1;
  cat.y = surfH(cat.p.x, cat.p.z, cat.y);
  cat.hid = t < 0.12;
  if (once(0.32, 1)) jiggle(0.18);
  if (t >= 0.42) { setState('free'); cat.k = 1; b.alive = false; }
}

// ---------- bowl sniff (temporary speed boost), hide in the trash can, hide under the sideboard ----------
function startSniffBowl() {
  setState('sniff'); cat.speed = 0; cat.life = 0; cat.lifeStage = 0;
  cat.tYaw = Math.atan2(BOWL_X - cat.p.x, BOWL_Z - cat.p.z);
  catAnim.play('Sit', 0.2, true, catAnim.acts.Sit.dur);
  snd('sniff', 0.75, BOWL_X, 0.03, BOWL_Z);
}
function updateSniff(dt) {
  cat.t += dt;
  turnCat(dt, 12);
  if (cat.t > 0.3 && Math.random() < dt * 7) {
    const a = Math.random() * Math.PI * 2, r = BOWL_R * (0.35 + Math.random() * 0.4);
    emit(2, BOWL_X + Math.cos(a) * r, 0.04 + Math.random() * 0.02, BOWL_Z + Math.sin(a) * r, 0, 0.012, 0, 0.006, 0.003, 0.5, 1, 0.86, 0.6, 0.9, 0, 0);
  }
  if (once(0.7, 1)) snd('sniff', 0.6, BOWL_X, 0.03, BOWL_Z, 1.08);
  if (cat.t >= 1.5) {
    setState('free'); cat.life = 0; cat.lifeStage = 0; abilityUsed('sniff');
    S.boost = SNIFF_BOOST;   // the smell of food: faster for a while
    snd('shimmer', 0.4, cat.p.x, cat.y + 0.03, cat.p.z, 1.5);
    catAnim.play('Idle', 0.25);
  }
}
function startTrashIn() {
  setState('trashIn'); cat.speed = 0; cat.life = 0; cat.lifeStage = 0;
  cat.x0 = cat.p.x; cat.z0 = cat.p.z; cat.y0 = cat.y;
  cat.tYaw = Math.atan2(TRASH_X - cat.p.x, TRASH_Z - cat.p.z);
  catAnim.play('Jump', 0.08, true, 0, catAnim.acts.Jump.dur / 0.55);
  sndCat('jump', 0.55);
}
function startTrashOut() {
  let dx, dz;
  if (VIEWS[viewI].fp) { dx = Math.sin(cat.yaw); dz = Math.cos(cat.yaw); }
  else { dx = -Math.cos(cam.phi); dz = -Math.sin(cam.phi); }
  const base = Math.atan2(dx, dz);
  let lx = TRASH_X, lz = TRASH_Z;
  for (let i = 0; i < 12; i++) {
    const a = base + (i === 0 ? 0 : ((i + 1) >> 1) * ((i & 1) ? 1 : -1) * 0.5236);
    lx = TRASH_X + Math.sin(a) * (TRASH_R + 0.055); lz = TRASH_Z + Math.cos(a) * (TRASH_R + 0.055);
    tmpV.set(lx, 0, lz); collide(tmpV, CAT_R);
    if (Math.hypot(tmpV.x - lx, tmpV.z - lz) < 0.002) break;
  }
  cat.lx = lx; cat.lz = lz; setState('trashOut'); cat.vis = true; cat.k = 0.28;
  cat.p.x = TRASH_X; cat.p.z = TRASH_Z; cat.y = 0.30;
  cat.yaw = cat.tYaw = Math.atan2(lx - TRASH_X, lz - TRASH_Z);
  cat.dx = Math.sin(cat.yaw); cat.dz = Math.cos(cat.yaw); cat.speed = 0;
  catAnim.play('Jump', 0.06, true, 0.15, 0.85);
  snd('whoosh', 0.4, TRASH_X, 0.25, TRASH_Z, 1.5);
}
function updateTrash(dt) {
  cat.t += dt;
  const t = cat.t;
  if (cat.s === 'trashIn') {
    const u = clamp(t / 0.55, 0, 1), e = smooth(0, 1, u);
    cat.p.x = lerp(cat.x0, TRASH_X, e); cat.p.z = lerp(cat.z0, TRASH_Z, e);
    cat.y = lerp(cat.y0, 0.30, e) + 4 * 0.15 * u * (1 - u);
    cat.k = 1 - 0.72 * smooth(0.5, 0.95, u); cat.vis = u < 0.85; cat.hid = u > 0.35;
    if (u >= 1) {
      setState('trash'); cat.vis = false; cat.k = 1; cat.p.x = TRASH_X; cat.p.z = TRASH_Z; cat.y = 0; cat.hid = true;
      abilityUsed('trash'); snd('pop', 0.5, TRASH_X, 0.2, TRASH_Z);
    }
    return;
  }
  if (cat.s === 'trash') {
    cat.hid = true; cat.vis = false; cat.p.x = TRASH_X; cat.p.z = TRASH_Z; cat.y = 0; cat.speed = 0;
    fpTurn(dt);
    if (!inp.joy) cat.joyArmed = true;
    else if (cat.joyArmed && inp.on) startTrashOut();
    return;
  }
  // trashOut: hop out of the can and land beside it
  const u = clamp(t / 0.55, 0, 1), e = smooth(0, 1, u), fl = floorH(cat.lx, cat.lz);
  cat.vis = true; cat.k = 0.28 + 0.72 * smooth(0, 0.55, u);
  cat.p.x = lerp(TRASH_X, cat.lx, e); cat.p.z = lerp(TRASH_Z, cat.lz, e);
  cat.y = lerp(0.30, fl, e) + 4 * 0.14 * u * (1 - u);
  cat.hid = u < 0.5;
  if (u >= 1) {
    setState('free'); cat.k = 1; cat.y = fl; cat.life = 0; cat.lifeStage = 0;
    sndCat('land', 0.65); jiggle(0.1);
    emitDrops(cat.p.x, cat.y + 0.01, cat.p.z, 3, 0.1, 0.2, 0.02, 0.012, 0.01, 0.0035);
  }
}
function startUnderIn() {
  setState('underIn'); cat.speed = 0; cat.life = 0; cat.lifeStage = 0;
  cat.x0 = cat.p.x; cat.z0 = cat.p.z; cat.hz = clamp(cat.z0, UNDER_Z0 + 0.06, UNDER_Z1 - 0.06);
  cat.tYaw = Math.PI / 2;   // face into the sideboard (+x)
  catAnim.play('Idle', 0.15);
  snd('whoosh', 0.3, cat.p.x, 0.02, cat.p.z, 1.7);
}
function startUnderOut() {
  tmpV.set(UNDER_X0 - 0.10, 0, clamp(cat.hz, UNDER_Z0, UNDER_Z1)); collide(tmpV, CAT_R);
  cat.lx = tmpV.x; cat.lz = tmpV.z;
  setState('underOut'); cat.vis = true;
  cat.yaw = cat.tYaw = -Math.PI / 2;   // face out of the sideboard (-x)
  catAnim.play('Idle', 0.15);
}
function updateUnder(dt) {
  cat.t += dt;
  const t = cat.t, hz = cat.hz;
  if (cat.s === 'underIn') {
    const u = clamp(t / 0.45, 0, 1), e = smooth(0, 1, u);
    cat.p.x = lerp(cat.x0, UNDER_X1, e); cat.p.z = lerp(cat.z0, hz, e); cat.y = 0;
    cat.sy = lerp(1, 0.52, smooth(0, 0.8, u)); cat.sxz = lerp(1, 1.28, smooth(0, 0.8, u));
    cat.hid = u > 0.3;
    if (u >= 1) { setState('under'); cat.sy = 0.52; cat.sxz = 1.28; cat.hid = true; abilityUsed('sideboard'); }
    return;
  }
  if (cat.s === 'under') {
    cat.hid = true; cat.sy = 0.52; cat.sxz = 1.28; cat.p.x = UNDER_X1; cat.p.z = hz; cat.y = 0; cat.speed = 0;
    fpTurn(dt);
    if (!inp.joy) cat.joyArmed = true;
    else if (cat.joyArmed && inp.on) startUnderOut();
    return;
  }
  // underOut: slide back out from under the sideboard and stand up
  const u = clamp(t / 0.4, 0, 1), e = smooth(0, 1, u);
  cat.p.x = lerp(UNDER_X1, cat.lx, e); cat.p.z = lerp(hz, cat.lz, e); cat.y = 0;
  cat.sy = lerp(0.52, 1, smooth(0.15, 1, u)); cat.sxz = lerp(1.28, 1, smooth(0.15, 1, u));
  cat.hid = u < 0.6;
  if (u >= 1) { setState('free'); cat.sy = cat.sxz = 1; cat.life = 0; cat.lifeStage = 0; jiggle(0.1); }
}

// ---------- C: stretch up a stool leg onto the rung ----------
function startStretch(li) {
  // the perch on a rung next to this leg that is closest to the cat
  let best = -1, bd = 1e9;
  for (let i = 0; i < perches.length; i++) {
    if (perches[i].leg !== li) continue;
    const d = Math.hypot(perches[i].x - cat.p.x, perches[i].z - cat.p.z);
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0) return;
  const pr = perches[best];
  setState('stretchUp'); cat.ab = best; cat.speed = 0; cat.life = 0; cat.lifeStage = 0;
  cat.x0 = cat.p.x; cat.z0 = cat.p.z;
  const dx = pr.x - cat.p.x, dz = pr.z - cat.p.z;
  cat.climbD = Math.hypot(dx, dz);
  cat.climbYaw = cat.tYaw = cat.climbD > 0.01 ? Math.atan2(dx, dz) : Math.atan2(-pr.uz, pr.ux);
  cat.perchYaw = Math.atan2(pr.ux, pr.uz);
  // first person faces out of the stool, across the rung, instead of straight at the next leg
  const g = (li >> 2) << 2; let sx = 0, sz = 0;
  for (let i = g; i < g + 4 && i < legs.length; i++) { sx += legs[i].x / 4; sz += legs[i].z / 4; }
  let ox = -pr.uz, oz = pr.ux;
  if (ox * (pr.x - sx) + oz * (pr.z - sz) < 0) { ox = -ox; oz = -oz; }
  cat.perchOut = Math.atan2(ox, oz);
  catAnim.play('Idle', 0.15);
}
const STR_PIV = 0.0105, STR_LEN = 0.034;   // rump pivot behind the cat centre; pivot-to-head length at rest
function updateStretch(dt) {
  cat.t += dt;
  const t = cat.t;
  if (cat.s === 'stretchUp') {
    const pr = perches[cat.ab];
    // 0-0.2 crouch and aim, 0.2-0.62 taffy stretch up the leg, 0.62-0.84 the rear snaps up onto the rung, then settle
    if (t < 0.62) {
      turnCat(dt, 16);
      const fx_ = Math.sin(cat.yaw), fz_ = Math.cos(cat.yaw);
      const e = smooth(0.2, 0.62, t);
      const reach = Math.hypot(PERCH_Y, cat.climbD + STR_PIV);
      const ang = Math.atan2(PERCH_Y, cat.climbD + STR_PIV);
      cat.sy = lerp(lerp(1, 0.78, smooth(0, 0.18, t)), 1, smooth(0.2, 0.3, t));
      cat.sxz = lerp(lerp(1, 1.1, smooth(0, 0.18, t)), 0.62, e);
      cat.sz = 1 + (reach / STR_LEN - 1) * e;
      cat.pitch = -ang * smooth(0.18, 0.5, t);
      cat.pz = STR_PIV / CAT_SCALE * 0 + STR_PIV * cat.sz;    // keep the rump on the pivot as the body lengthens
      cat.p.x = cat.x0 - fx_ * STR_PIV * smooth(0.15, 0.3, t); cat.p.z = cat.z0 - fz_ * STR_PIV * smooth(0.15, 0.3, t);
      cat.y = floorH(cat.x0, cat.z0);
      if (once(0.18, 1)) sndCat('stretch', 0.9);
      if (t > 0.2 && t < 0.6 && Math.random() < dt * 30) emit(1, cat.p.x + fx_ * reach * e * 0.5 * Math.cos(ang), cat.y + PERCH_Y * e * 0.5, cat.p.z + fz_ * reach * e * 0.5 * Math.cos(ang), 0, -0.05, 0, 0.003, 0.002, 0.4, 0.03, 0.015, 0.01, 1, 3, 0);
      cat.px = cat.p.x; cat.pz2 = cat.p.z; cat.py = cat.y;
    } else if (t < 0.84) {
      const e = smooth(0.62, 0.84, t);
      if (once(0.62, 2)) { sndCat('snap', 0.9); playHold('Sit', 0.2); }
      // the head stays on the rung while the rear is reeled up after it (rump, head and body stay on one line)
      const fx_ = Math.sin(cat.yaw), fz_ = Math.cos(cat.yaw);
      const hx = pr.x + fx_ * (STR_LEN - STR_PIV) * e, hz = pr.z + fz_ * (STR_LEN - STR_PIV) * e;
      const rx = lerp(cat.px, pr.x - fx_ * STR_PIV, e), rz = lerp(cat.pz2, pr.z - fz_ * STR_PIV, e), ry = lerp(cat.py, PERCH_Y, e);
      const hd = Math.hypot(hx - rx, hz - rz), vd = PERCH_Y - ry;
      cat.p.x = rx; cat.p.z = rz; cat.y = ry;
      cat.sz = Math.max(0.8, Math.hypot(hd, vd) / STR_LEN - 0.2 * Math.sin(e * Math.PI));
      cat.sxz = lerp(0.62, 1.12, e); cat.sy = lerp(1, 0.86, e);
      cat.pitch = -Math.atan2(vd, hd);
      cat.pz = STR_PIV * cat.sz;
    } else {
      if (once(0.84, 4)) { jiggle(0.22); cat.sz = 1; cat.pz = 0; cat.pitch = 0; }
      cat.sxz = lerp(1.12, 1, smooth(0.84, 0.95, t)); cat.sy = lerp(0.86, 1, smooth(0.84, 0.95, t));
      cat.tYaw = VIEWS[viewI].fp ? cat.perchOut : cat.perchYaw; turnCat(dt, 8);
      cat.p.x = pr.x; cat.p.z = pr.z; cat.y = PERCH_Y;
    }
    cat.hid = t > 0.45;
    if (t >= 1.1) { setState('perch'); cat.sy = cat.sxz = cat.sz = 1; cat.push = 0; abilityUsed('stool'); }
    return;
  }
  if (cat.s === 'perch') {
    const pr = perches[cat.ab];
    cat.hid = true;
    fpTurn(dt);
    if (!VIEWS[viewI].fp) { cat.tYaw = cat.perchYaw; turnCat(dt, 4); }
    cat.p.x = pr.x; cat.p.z = pr.z; cat.y = PERCH_Y;
    cat.roll = Math.sin(T * 1.7) * 0.035 + Math.sin(T * 0.63) * 0.02;   // balancing on the dowel
    if (inp.on) { cat.push += dt; if (cat.push > 0.4) startDrop(); } else cat.push = 0;
    return;
  }
  // drop: hop off the rung, stretch on the way down, squash on landing
  if (cat.s === 'drop') {
    if (t < 0.14) { cat.sy = lerp(1, 0.8, smooth(0, 0.14, t)); cat.sxz = lerp(1, 1.1, smooth(0, 0.14, t)); }
    else if (t < 0.5) {
      const u = (t - 0.14) / 0.36, fl = floorH(cat.lx, cat.lz);
      cat.p.x = lerp(cat.x0, cat.lx, u); cat.p.z = lerp(cat.z0, cat.lz, u);
      cat.y = lerp(PERCH_Y, fl, u * u) + 0.025 * Math.sin(u * Math.PI) * (1 - u);
      cat.sy = lerp(1.3, 1.15, u); cat.sxz = 0.86;
      if (once(0.14, 1)) { sndCat('jump', 0.6); catAnim.play('Jump', 0.1, true, 0.3); }
    } else {
      if (once(0.5, 2)) { sndCat('land', 0.85); sndCat('snap', 0.4, 1.2); catAnim.play('Idle', 0.25); jiggle(0.24);
        emitDrops(cat.p.x, 0.008, cat.p.z, 3, 0.08, 0.15, 0.03, 0.015, 0.01, 0.003); }
      cat.p.x = cat.lx; cat.p.z = cat.lz; cat.y = floorH(cat.lx, cat.lz);
      cat.sy = lerp(0.72, 1, smooth(0.5, 0.62, t)); cat.sxz = lerp(1.15, 1, smooth(0.5, 0.62, t));
    }
    cat.hid = t < 0.4;
    if (t >= 0.66) { setState('free'); cat.sy = cat.sxz = 1; }
  }
}
function startDrop() {
  const pr = perches[cat.ab];
  setState('drop'); cat.roll = 0;
  cat.x0 = cat.p.x; cat.z0 = cat.p.z;
  // land just outside the rung, on the side the cat faces (or pushes toward)
  let dx = Math.sin(cat.yaw), dz = Math.cos(cat.yaw);
  if (inp.on) { dx = inp.x; dz = inp.z; }
  tmpV.set(pr.x + dx * 0.05, 0, pr.z + dz * 0.05); collide(tmpV, CAT_R);
  cat.lx = tmpV.x; cat.lz = tmpV.z;
}
