'use strict';
// ================= situational abilities: spots, prompts, actions =================
const SP_GLASS = 1, SP_GAP = 2, SP_PUD = 3, SP_ICE = 4, SP_STOOL = 5;
const spot = { kind: 0, i: -1 };
function spotDist(kind, i) {
  switch (kind) {
    case SP_GLASS: return Math.hypot(cat.p.x - glassX, cat.p.z - glassZ) / GLASS_REACH * SPOT_R;
    case SP_GAP: return Math.hypot(cat.p.x - mouths[i].sx, cat.p.z - mouths[i].sz);
    case SP_PUD: return inPuddle(cat.p.x, cat.p.z, 0.004) ? 0 : 9;
    case SP_ICE: return Math.hypot(cat.p.x - FRIDGE_X, cat.p.z - FRIDGE_Z);
    case SP_STOOL: return Math.hypot(cat.p.x - legs[i].x, cat.p.z - legs[i].z) / LEG_REACH * SPOT_R;
  }
  return 9;
}
function findSpot() {
  if (spot.kind && spotDist(spot.kind, spot.i) < SPOT_R * SPOT_KEEP) return;   // hysteresis: keep the current spot a little longer
  spot.kind = 0; spot.i = -1;
  let bd = SPOT_R;
  const tryS = (k, i) => { const d = spotDist(k, i); if (d < bd) { bd = d; spot.kind = k; spot.i = i; } };
  tryS(SP_GLASS, 0);
  for (let i = 0; i < mouths.length; i++) tryS(SP_GAP, i);
  if (bd >= SPOT_R && inPuddle(cat.p.x, cat.p.z, 0.004)) { spot.kind = SP_PUD; spot.i = 0; bd = 0; }
  tryS(SP_ICE, 0);
  for (let i = 0; i < legs.length; i++) tryS(SP_STOOL, i);
}
function splitReady() {
  return S.splitCd <= 0 && !cat.hid;   // F works anywhere on the floor; the cooldown is the only limit
}
const ICONS = {
  glass: '<svg viewBox="0 0 20 20"><path d="M5 3h10l-1.3 13.3a1.5 1.5 0 0 1-1.5 1.3H7.8a1.5 1.5 0 0 1-1.5-1.3z"/><path d="M6.2 10.5c1.3.8 2.6-.6 3.8 0s2.5.8 3.8 0"/></svg>',
  gap: '<svg viewBox="0 0 20 20"><path d="M2.5 5h15v6h-15z"/><path d="M2.5 15.5c2-1.6 3.5 1.2 5.2 0s3.4-1.5 5 0 3.2.8 4.8 0"/></svg>',
  drop: '<svg viewBox="0 0 20 20"><path d="M10 2.8c2.8 3.7 4.8 6.1 4.8 8.7a4.8 4.8 0 0 1-9.6 0c0-2.6 2-5 4.8-8.7z"/><path d="M3 17.5h14"/></svg>',
  ice: '<svg viewBox="0 0 20 20"><rect x="3.5" y="5" width="13" height="12" rx="3"/><path d="M7 9l2.5-1.6M12.5 13l1.3-1"/><path d="M10 1.5v2.2"/></svg>',
  split: '<svg viewBox="0 0 20 20"><circle cx="6" cy="6.5" r="2.6"/><circle cx="14" cy="6.5" r="2.6"/><circle cx="6" cy="14" r="2.6"/><circle cx="14" cy="14" r="2.6"/></svg>',
  ladder: '<svg viewBox="0 0 20 20"><path d="M7 2.5v15.5M13 2.5v15.5"/><path d="M7 6h6M7 9.5h6M7 13h6M7 16.5h6"/></svg>',
  stretch: '<svg viewBox="0 0 20 20"><path d="M10 2v16"/><path d="M6.5 5.5L10 2l3.5 3.5"/><path d="M4 18h12"/><rect x="7.6" y="7" width="4.8" height="9" rx="2.4"/></svg>',
};
const AB = {   // act: the BIND action whose key shows on the pill (E = interaction, F = split)
  glassIn: { act: 'act', w: 0, t: '유리잔 속으로 숨기', ic: ICONS.glass },
  glassOut: { act: 'act', w: 0, t: '유리잔에서 나오기', ic: ICONS.glass },
  gap: { act: 'act', w: 0, t: '틈새로 스며들기', ic: ICONS.gap },
  puddleIn: { act: 'act', w: 0, t: '물웅덩이에 녹아들기', ic: ICONS.drop },
  puddleOut: { act: 'act', w: 0, t: '웅덩이에서 나오기', ic: ICONS.drop },
  ice: { act: 'act', w: 0, t: '얼음 고양이 되기', ic: ICONS.ice },
  split: { act: 'split', w: 0, t: '넷으로 분열하기', ic: ICONS.split },
  stretch: { act: 'act', w: 0, t: '길게 늘어나 오르기', ic: ICONS.stretch },
  perchOut: { act: 'act', w: 0, t: '아래로 내려가기', ic: ICONS.stretch },
  ladder: { act: 'jump', w: 0, t: '사다리 한 칸 오르기', ic: ICONS.ladder },
};
const pills = [];
for (let i = 0; i < 2; i++) {
  const el = $('pl' + i);
  pills.push({ el, ic: el.querySelector('.ic'), k: el.querySelector('.k'), t: el.querySelector('span'), cur: null, shown: null });
  el.addEventListener('pointerdown', e => {   // the pill is the button on touch; never a drag or a view change
    e.preventDefault(); e.stopPropagation();
    if (pills[i].cur) doAbility(pills[i].cur);
  });
  el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
}
const jumpBtn = $('jump');   // touch jump: same as Space, only while playing and not paused
jumpBtn.addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation();
  if (JC.started && !paused && S.state === 'play') startJump();
});
jumpBtn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
let promptT = -9;
function setPill(i, id) {
  const p = pills[i];
  if (p.cur === id) return;
  p.cur = id;
  if (id) {
    if (p.shown !== id) {
      const a = AB[id];
      p.ic.innerHTML = a.ic; p.k.textContent = keyName(BIND[a.act]); p.k.className = a.w ? 'k w' : 'k'; p.t.textContent = a.t; p.shown = id;
    }
    p.el.classList.add('on');
    if (T - promptT > 0.35) { promptT = T; snd('promptShow', 0.5); }
  } else p.el.classList.remove('on');
}
function updatePrompts() {
  let a = null, b = null;
  if (S.state === 'play') {
    switch (cat.s) {
      case 'free': {
        findSpot();
        let sp = null;
        if (spot.kind === SP_GLASS) sp = 'glassIn';
        else if (spot.kind === SP_GAP) sp = 'gap';
        else if (spot.kind === SP_PUD) sp = 'puddleIn';
        else if (spot.kind === SP_ICE) sp = 'ice';
        else if (spot.kind === SP_STOOL) sp = 'stretch';
        else if (ladderEntry() >= 0) sp = 'ladder';
        if (splitReady()) { a = 'split'; b = sp; } else a = sp;
        break;
      }
      case 'hidden': a = 'glassOut'; break;
      case 'puddle': a = 'puddleOut'; break;
      case 'perch': a = 'perchOut'; break;
      case 'ladder': a = 'ladder'; break;
    }
  }
  if (b && pills[0].cur === b) { const q = a; a = b; b = q; }   // keep a pill in its slot when the other one comes or goes
  else if (!b && a && pills[1].cur === a && !pills[0].cur) { b = a; a = null; }
  setPill(0, a); setPill(1, b);
}
function doAbility(id) {
  if (S.state !== 'play' || !id) return;
  switch (id) {
    case 'glassIn': if (cat.s === 'free' && nearGlass()) startDive(); break;
    case 'glassOut':
      if (cat.s === 'hidden') {
        if (VIEWS[viewI].fp) startExit(Math.sin(cat.yaw), Math.cos(cat.yaw));
        else startExit(-Math.cos(cam.phi), -Math.sin(cam.phi));   // pop out toward the camera
      }
      break;
    case 'gap': if (cat.s === 'free') { findSpot(); if (spot.kind === SP_GAP) startGapIn(spot.i); } break;
    case 'puddleIn': if (cat.s === 'free' && inPuddle(cat.p.x, cat.p.z, 0.004)) startPuddleIn(); break;
    case 'puddleOut': if (cat.s === 'puddle') startPuddleOut(0, 0); break;
    case 'ice': if (cat.s === 'free') { findSpot(); if (spot.kind === SP_ICE) startIceIn(); } break;
    case 'split': if (cat.s === 'free' && splitReady()) startSplit(); break;
    case 'stretch': if (cat.s === 'free') { findSpot(); if (spot.kind === SP_STOOL) startStretch(spot.i); } break;
    case 'perchOut': if (cat.s === 'perch') startDrop(); break;
    case 'ladder': startJump(); break;
  }
}
