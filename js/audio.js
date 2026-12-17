'use strict';
// ================= sound helpers (no garbage: small rings of option objects) =================
const SND_N = 12, sndAt = [], sndOpt = [];
for (let i = 0; i < SND_N; i++) { sndAt.push({ x: 0, y: 0, z: 0 }); sndOpt.push({ vol: 1, rate: 1, pan: 0, at: null, delay: 0 }); }
let sndI = 0;
function snd(name, vol, x, y, z, rate, delay) {   // x undefined -> not positional
  const o = sndOpt[sndI], a = sndAt[sndI]; sndI = (sndI + 1) % SND_N;
  o.vol = vol; o.rate = rate || 1; o.pan = 0; o.delay = delay || 0;
  if (x === undefined) o.at = null; else { a.x = x; a.y = y; a.z = z; o.at = a; }
  try { return sfx.play(name, o); } catch (e) { return null; }
}
const sndCat = (name, vol, rate, delay) => snd(name, vol, cat.p.x, cat.y + 0.02, cat.p.z, rate, delay);
const sndMouse = (name, vol, rate, delay) => snd(name, vol, mouse.p.x, mouse.y + 0.03, mouse.p.z, rate, delay);
const sndMouseAt = (m, name, vol, rate, delay) => snd(name, vol, m.p.x, m.y + 0.03, m.p.z, rate, delay);
const loops = { slither: null, ice: null, hum: null };
const loopPos = { slither: { x: 0, y: 0, z: 0 }, ice: { x: 0, y: 0, z: 0 }, hum: { x: FRIDGE_X - 0.2, y: 0.12, z: -2.15 } };
function loopOn(key, name, vol) {
  if (loops[key] || !sfx.unlocked) return loops[key];
  try { loops[key] = sfx.loop(name, { vol, rate: 1, at: loopPos[key], fade: 0.2 }) || null; } catch (e) { loops[key] = null; }
  return loops[key];
}
function loopOff(key, fade) { const h = loops[key]; if (h) { try { h.stop(fade === undefined ? 0.25 : fade); } catch (e) { /* ignore */ } } loops[key] = null; }
function loopSet(key, x, y, z, vol, rate) {
  const h = loops[key]; if (!h) return;
  const p = loopPos[key]; p.x = x; p.y = y; p.z = z;
  try { h.setPos(p); if (vol !== undefined) h.setVol(vol, 0.08); if (rate !== undefined) h.setRate(rate); } catch (e) { /* ignore */ }
}
let roomAudio = false;
function startRoomAudio() {
  if (roomAudio) return; roomAudio = true;
  try { sfx.ambience(true); } catch (e) { /* ignore */ }
  loopOn('hum', 'fridgeHum', 0.55);
}
const lisPos = { x: 0, y: 0, z: 0 }, lisFwd = { x: 0, z: -1 };
// footfalls from the animation phase: fires when the clip's phase crosses one of the contact phases
const stepSt = { catW: -1, catR: -1, mouseW: -1, mouseR: -1 };
function crossedPhase(p0, p1, x, fwd) {
  if (p0 < 0) return false;
  if (fwd) return p1 >= p0 ? (x > p0 && x <= p1) : (x > p0 || x <= p1);
  return p1 <= p0 ? (x < p0 && x >= p1) : (x < p0 || x >= p1);
}
function footsteps(anim, key, e, phases, fn, vol) {
  if (!e.on || e.a.weight < 0.45) { stepSt[key] = -1; return; }
  const ph = ((e.a.time / e.dur) % 1 + 1) % 1, p0 = stepSt[key], fwd = e.a.timeScale >= 0;
  stepSt[key] = ph;
  for (let i = 0; i < phases.length; i++) if (crossedPhase(p0, ph, phases[i], fwd)) fn(vol * (i ? 0.85 : 1));
}
const catStep = v => sndCat('pawJelly', v, 0.95 + Math.random() * 0.1);
const mouseStep = v => sndMouse('mouseStep', v);
const mouseStepAt = (m, v) => sndMouseAt(m, 'mouseStep', v);
