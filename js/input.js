'use strict';
// ================= input =================
const K = { f: 0, b: 0, l: 0, r: 0 };
let runKey = false;
const BIND_DEF = { fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', run: 'ShiftLeft', jump: 'Space', act: 'KeyE', split: 'KeyF', view: 'KeyP', reset: 'KeyR' };
const BIND_LABEL = { fwd: '앞으로', back: '뒤로', left: '왼쪽', right: '오른쪽', run: '달리기', jump: '점프', act: '능력 사용', split: '분열', view: '시점 전환', reset: '처음 자리로' };
const BIND = Object.assign({}, BIND_DEF);   // action -> KeyboardEvent.code; rebindable in the menu (Esc is fixed as the menu key)
const DIRK = { fwd: 'f', back: 'b', left: 'l', right: 'r' };
const ARROWK = { ArrowUp: 'f', ArrowDown: 'b', ArrowLeft: 'l', ArrowRight: 'r' };   // the arrow keys always move too
const inp = { on: false, x: 0, z: 0, run: false, joy: false, turn: 0, fwd: 0, back: false };
function clearInput() { K.f = K.b = K.l = K.r = 0; runKey = false; }
function actOf(code) { for (const a in BIND) if (BIND[a] === code) return a; return ''; }
function dirOf(code) { return DIRK[actOf(code)] || ARROWK[code] || ''; }
function keyName(c) {
  if (!c) return '?';
  if (c.startsWith('Key')) return c.slice(3);
  if (c.startsWith('Digit')) return c.slice(5);
  const N = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', Enter: 'Enter', Tab: 'Tab', Backspace: 'Bksp', CapsLock: 'Caps' };
  return N[c] || c;
}
function loadBinds() {
  try { const s = JSON.parse(localStorage.getItem('jc-keys') || '{}'); for (const a in BIND_DEF) if (typeof s[a] === 'string') BIND[a] = s[a]; } catch (_) {}
}
function saveBinds() { try { localStorage.setItem('jc-keys', JSON.stringify(BIND)); } catch (_) {} }
loadBinds();
let waitBind = null;   // the menu row waiting for a new key
function refreshKeys() {
  for (const p of pills) if (p.shown) p.k.textContent = keyName(BIND[AB[p.shown].act]);
  renderBinds();
}
function setBind(a, code) {
  for (const b in BIND) if (b !== a && BIND[b] === code) BIND[b] = BIND[a];   // swap, so two actions never share a key
  BIND[a] = code; waitBind = null; saveBinds(); refreshKeys();
}
function renderBinds() {
  const box = $('binds'); if (!box) return;
  box.textContent = '';
  for (const a in BIND_DEF) {
    const row = document.createElement('div'); row.className = 'bind';
    const name = document.createElement('span'); name.textContent = BIND_LABEL[a];
    const btn = document.createElement('button'); btn.type = 'button';
    const wait = waitBind === a;
    btn.className = wait ? 'wait' : ''; btn.textContent = wait ? '새 키 입력' : keyName(BIND[a]);
    btn.addEventListener('click', () => { waitBind = wait ? null : a; renderBinds(); });
    row.append(name, btn); box.append(row);
  }
}
addEventListener('keydown', e => {
  const code = e.code || '';
  if (waitBind) {   // rebinding: the next key becomes the binding (Esc cancels)
    e.preventDefault();
    if (code && code !== 'Escape') setBind(waitBind, code); else { waitBind = null; renderBinds(); }
    return;
  }
  if (code === 'Escape') { e.preventDefault(); if (!e.repeat && JC.started && S.state === 'play') setPaused(!paused); return; }
  if (!JC.started || paused || S.state !== 'play') return;   // keys only drive the cat while a stage is running (not on the home screen)
  const dir = dirOf(code);
  if (dir) { e.preventDefault(); K[dir] = 1; return; }
  const a = actOf(code);
  if (!a) return;
  if (a === 'jump') { e.preventDefault(); if (!e.repeat) startJump(); return; }
  if (a === 'run') { runKey = true; return; }
  if (e.repeat) return;
  if (a === 'act') { const p = pills.find(q => q.cur && q.cur !== 'split'); if (p) doAbility(p.cur); }   // E: the shown interaction; F is the split
  else if (a === 'split') doAbility('split');
  else if (a === 'view') { e.preventDefault(); cycleView(); }
  else if (a === 'reset') { e.preventDefault(); resetKey(); }
});
addEventListener('keyup', e => {
  const code = e.code || '';
  const dir = dirOf(code);
  if (dir) K[dir] = 0;
  if (actOf(code) === 'run') runKey = false;
});
addEventListener('blur', clearInput);

const joy = $('joy'), knob = $('knob');
let jid = null, joyX = 0, joyY = 0, joyMag = 0;
function setKnob(dx, dy) { knob.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)'; }
function joyMove(e) {
  const r = joy.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const m = Math.hypot(dx, dy);
  if (m > JOY_R) { dx *= JOY_R / m; dy *= JOY_R / m; }
  setKnob(dx, dy);
  joyX = dx / JOY_R; joyY = dy / JOY_R; joyMag = Math.min(1, m / JOY_R);
}
joy.addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation();
  if (!JC.started) return;
  jid = e.pointerId;
  try { joy.setPointerCapture(jid); } catch (_) {}
  joyMove(e);
});
joy.addEventListener('pointermove', e => { if (e.pointerId === jid) joyMove(e); });
const joyEnd = e => { if (e.pointerId !== jid) return; jid = null; joyX = joyY = joyMag = 0; setKnob(0, 0); };
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => joy.addEventListener(ev, joyEnd));

// drag to look (per pointer, so one finger can hold the joystick while another drags); a short tap still taps the glass
const drags = [];
for (let i = 0; i < 5; i++) drags.push({ id: -1, x0: 0, y0: 0, lx: 0, ly: 0, drag: false });
function dragRec(id) { for (let i = 0; i < drags.length; i++) if (drags[i].id === id) return drags[i]; return null; }
function anyDragging() { for (let i = 0; i < drags.length; i++) if (drags[i].id !== -1 && drags[i].drag) return true; return false; }
canvas.addEventListener('pointerdown', e => {
  if (!JC.started || S.state === 'load') return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (!document.pointerLockElement) captureMouse();   // a click takes the mouse: fullscreen + pointer lock
  let r = dragRec(e.pointerId);
  if (!r) r = dragRec(-1);
  if (!r) return;
  r.id = e.pointerId; r.x0 = r.lx = e.clientX; r.y0 = r.ly = e.clientY; r.drag = false;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
});
canvas.addEventListener('pointermove', e => {
  const r = dragRec(e.pointerId);
  if (!r) return;
  if (!r.drag && Math.hypot(e.clientX - r.x0, e.clientY - r.y0) > DRAG_TH) { r.drag = true; r.lx = e.clientX; r.ly = e.clientY; document.body.classList.add('grabbing'); }
  if (r.drag) { applyDrag(e.clientX - r.lx, e.clientY - r.ly); r.lx = e.clientX; r.ly = e.clientY; }
});
function dragEnd(e) {
  const r = dragRec(e.pointerId);
  if (!r) return;
  const wasDrag = r.drag;
  r.id = -1; r.drag = false;
  if (!anyDragging()) document.body.classList.remove('grabbing');
  if (e.type === 'pointerup' && !wasDrag && !document.pointerLockElement && S.state === 'play' && glassHit(e.clientX, e.clientY)) {
    if (cat.s === 'hidden') doAbility('glassOut');
    else if (cat.s === 'free' && nearGlass()) doAbility('glassIn');
  }
}
canvas.addEventListener('pointerup', dragEnd);
canvas.addEventListener('pointercancel', dragEnd);
function canTurn() { const s = cat.s; return s === 'free' || s === 'jump' || s === 'hidden' || s === 'puddle' || s === 'ice' || s === 'split' || s === 'perch'; }
function applyDrag(dx, dy) {
  if (S.state === 'load') return;
  const w = Math.max(innerWidth, 1), h = Math.max(innerHeight, 1);
  if (VIEWS[viewI].fp) {
    const a = dx / w * DRAG_YAW;
    if (canTurn()) { cat.yaw = wrapA(cat.yaw - a); cat.tYaw = cat.yaw; if (cat.s === 'ice') cat.iceYaw = cat.yaw; }
    else cam.fpYoT = wrapA(cam.fpYoT - a);
    cam.fpPT = clamp(cam.fpPT - dy / h * DRAG_PITCH, -FP_PMAX, FP_PMAX);
  } else {
    cam.yoT += dx / w * DRAG_YAW;
    const V = VIEWS[viewI], R = Math.hypot(V.d, V.h - V.l), baseEl = Math.atan2(V.h - V.l, V.d);
    const elMin = Math.asin(clamp((0.014 - V.l) / R, -1, 1));
    cam.poT = clamp(cam.poT + dy / h * DRAG_PITCH, elMin - baseEl, EL_MAX - baseEl);
  }
}

document.addEventListener('mousemove', e => {   // mouse-locked: moving the mouse looks around, no button needed
  if (paused || S.state !== 'play' || document.pointerLockElement !== canvas) return;
  applyDrag(e.movementX, e.movementY);
});
$('mResume').addEventListener('click', () => { setPaused(false); captureMouse(); });
$('menuBtn').addEventListener('click', () => { if (S.state === 'play' && !paused) setPaused(true); });
$('mReset').addEventListener('click', () => { Object.assign(BIND, BIND_DEF); waitBind = null; saveBinds(); refreshKeys(); });

function readInput() {
  let ix = (K.r ? 1 : 0) - (K.l ? 1 : 0), iy = (K.f ? 1 : 0) - (K.b ? 1 : 0), run = runKey;
  inp.joy = false;
  if (jid !== null && joyMag > JOY_DEAD) { ix = joyX; iy = -joyY; run = joyMag > JOY_RUN; inp.joy = true; }
  inp.run = run; inp.turn = 0; inp.fwd = 0; inp.back = false;
  if (S.state !== 'play') { inp.on = false; return; }
  if (VIEWS[viewI].fp) {
    // first person: forward / back along the heading, left / right turn the cat (and the view)
    let tx = ix, fy = iy;
    if (inp.joy) {
      tx = Math.abs(ix) < 0.22 ? 0 : (ix - Math.sign(ix) * 0.22) / 0.78;
      fy = Math.abs(iy) < 0.2 ? 0 : iy;
    }
    inp.turn = tx; inp.fwd = fy; inp.back = fy < 0;
    inp.on = Math.abs(fy) > 1e-3;
    fpDir();
    return;
  }
  const m = Math.hypot(ix, iy);
  if (m < 1e-3) { inp.on = false; return; }
  ix /= m; iy /= m;
  const fx_ = Math.cos(cam.phi), fz_ = Math.sin(cam.phi);   // screen-up = away from the camera
  inp.x = fx_ * iy - fz_ * ix; inp.z = fz_ * iy + fx_ * ix;
  inp.on = true;
}
function fpDir() { const s = inp.fwd < 0 ? -1 : 1; inp.x = Math.sin(cat.yaw) * s; inp.z = Math.cos(cat.yaw) * s; }
function fpTurn(dt) {   // first person: A/D or the stick's x turn the heading
  if (!VIEWS[viewI].fp || !inp.turn) return;
  cat.yaw = wrapA(cat.yaw - inp.turn * FP_TURN * (inp.run ? 1.2 : 1) * dt); cat.tYaw = cat.yaw;
  fpDir();
}
function cycleView() {
  viewI = (viewI + 1) % VIEWS.length;
  cam.yoT = cam.poT = cam.fpPT = cam.fpYoT = 0;
  snd('viewSwitch', 0.6);
}
function nearGlass() { return Math.hypot(cat.p.x - glassX, cat.p.z - glassZ) < GLASS_REACH; }
function glassHit(x, y) {
  const w = innerWidth, h = innerHeight;
  tmpV.set(glassX, 0, glassZ).project(camera); tmpV2.set(glassX, GLASS_TOP, glassZ).project(camera);
  if (tmpV.z > 1 || tmpV2.z > 1) return false;
  const ax = (tmpV.x * 0.5 + 0.5) * w, ay = (-tmpV.y * 0.5 + 0.5) * h;
  const bx = (tmpV2.x * 0.5 + 0.5) * w, by = (-tmpV2.y * 0.5 + 0.5) * h;
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1) : 0;
  const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
  return d < Math.max(60, Math.sqrt(L2) * 0.35 + 30);
}
