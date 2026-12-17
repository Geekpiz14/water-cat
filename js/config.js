'use strict';

const JC = window.JC;
const $ = id => document.getElementById(id);
const coarse = matchMedia('(pointer:coarse)').matches;
const sfx = createSfx();   // sound effects (sfx.js): synthesised acoustic sounds, unlocked by the first tap or key

// ================= tuning =================
const D2R = Math.PI / 180;
const CAT_SCALE = 0.15, MOUSE_SCALE = 1.25;
const CAT_R = 0.02, MOUSE_R = 0.03, GLASS_R = 0.036;              // collision circles (m)
const CAT_WALK = 0.10, CAT_RUN = 0.28;                             // m/s
const CAT_ACCEL = 1.6, CAT_DECEL_WALK = 0.4, CAT_STOP_TIME = 0.25, CAT_TURN = 12;
const CAT_WALK_TS = 4.0, CAT_RUN_TS = 3.3;                         // anim timeScale at full walk/run speed (~75-80% foot sync)
const MOUSE_WALK = 0.07, MOUSE_TROT = 0.12, MOUSE_RUN = 0.22;      // wander / search / chase m/s
const MOUSE_WALK_TS = MOUSE_WALK / (0.06 * MOUSE_SCALE), MOUSE_RUN_TS = MOUSE_RUN / (0.19 * MOUSE_SCALE);
// missions: 3 to 6 per stage; finish all of them before the stage's time limit runs out
const MISSIONS = {
  table: { name: '식탁 올라가기', need: 1 },
  chair: { name: '의자 올라가기', need: 1 },
  bench: { name: '벤치 올라가기', need: 1 },
  allClimb: { name: '모든 곳에 올라가기', need: 3 },
  interact3: { name: '상호작용 3가지', need: 3 },
  interact4: { name: '상호작용 4가지', need: 4 },
  interact5: { name: '상호작용 5가지', need: 5 },
  interact6: { name: '상호작용 6가지', need: 6 },
  interactAll: { name: '모든 상호작용 해보기', need: 10 },
  glass: { name: '유리잔에 숨기', need: 1 },
  gap: { name: '틈새로 이동하기', need: 1 },
  puddle: { name: '물웅덩이에 녹기', need: 1 },
  ice: { name: '얼음 고양이 되기', need: 1 },
  stool: { name: '스툴 가로대 오르기', need: 1 },
  split: { name: '분열하기', need: 1 },
  bowl: { name: '밥그릇에 들어가기', need: 1 },
  sniff: { name: '밥그릇 냄새 맡기', need: 1 },
  trash: { name: '쓰레기통에 숨기', need: 1 },
  sideboard: { name: '사이드보드 밑에 숨기', need: 1 },
  decoy: { name: '분열로 쥐 속이기', need: 1 },
};
// stages: clear every mission before `time` seconds run out; `mice` = number of mice (3 in stage 1, more each stage); `spd` scales every mouse speed
const STAGES = [
  { time: 75, mice: 3, spd: 1.05, missions: ['table', 'bowl', 'sniff', 'interact3'] },
  { time: 85, mice: 4, spd: 1.12, missions: ['chair', 'split', 'puddle', 'interact4'] },
  { time: 95, mice: 5, spd: 1.2, missions: ['bench', 'ice', 'gap', 'trash', 'interact5'] },
  { time: 110, mice: 6, spd: 1.3, missions: ['allClimb', 'stool', 'sideboard', 'decoy', 'glass', 'interact6'] },
  { time: 120, mice: 7, spd: 1.4, missions: ['allClimb', 'interactAll', 'decoy', 'ice', 'gap', 'trash'] },
];
const MAX_MICE = 8;
const SIGHT = 1.35, SIGHT_COS = Math.cos(138 * D2R), HEAR = 0.45, LOS_MIN_R = 0.07;   // mice see far, wide and hear well
const LOST_TIME = 2.0, REPLAN = 0.3, ALERT_TIME = 0.35;
const LUNGE_DIST = 0.12, LUNGE_SPEED = 0.5, CATCH_DIST = 0.036, CATCH_DY = 0.15, GRACE = 2.0;   // CATCH_DIST: mouse nose to cat centre; CATCH_DY: max height gap (a mouse on the floor cannot bite a cat on a seat); GRACE: 2 s invincibility at stage start and on respawn
const GRID = 0.045, INFLATE = MOUSE_R + 0.014;
const GLASS_REACH = 0.155, GLASS_TOP = 0.10, RIM_CLEAR = 0.097;
const DIVE_T0 = 0.2, DIVE_DUR = 0.55, DIVE_END_Y = 0.035;
const EXIT_T0 = 0.1, EXIT_DUR = 0.46, EXIT_DIST = 0.12, EXIT_H = 0.1, EXIT_Y0 = 0.04;
const LIQ_BASE = 0.0105, LIQ_H = 0.0345, LIQ_RISE = 0.55, LIQ_DRAIN = 0.45;   // 0.0105 + 0.0345 = 45% of 0.10
const EYE_Y = 0.028, EYE_R = 0.0284, EYE_W = 0.034, EYE_H = 0.017;
const IDLE_LIFE = 6.0;
const JOY_R = 44, JOY_DEAD = 0.18, JOY_RUN = 0.75;
const CAM_FOV = 64, CAM_MIN_HFOV = 70, CAM_DAMP = 5, CAM_FOLLOW = 10, CAM_AHEAD = 0.06, CAM_PAD = 0.014;
const VIEWS = [
  { o: 0, d: 0.27, h: 0.08, l: 0.03, fp: false },          // back (yaw from the reference camera): a little farther and wider
  { o: Math.PI, d: 0.27, h: 0.08, l: 0.03, fp: false },    // front
  { o: 0, d: 0.27, h: 0.08, l: 0.03, fp: true },           // first person: the cat's eyes
];
// drag-to-look: ~180 deg per screen width; third person orbits around the cat, first person turns the head
const DRAG_TH = 6, DRAG_YAW = Math.PI, DRAG_PITCH = Math.PI * 0.5;
const EL_MAX = Math.atan2(0.55, 0.10);   // orbit ceiling: the old top view's elevation
const FP_FOV = 72, FP_MIN_HFOV = 80, FP_NEAR = 0.0015, TP_NEAR = 0.004, FP_TURN = 2.6, FP_BACK = 0.045, FP_PMAX = 50 * D2R;

// ---- abilities (positions measured in assets/kitchen_full.blend with work/abilities/probe_*.py; three.js coords) ----
const SPOT_R = 0.075, SPOT_KEEP = 1.35;                 // spot radius, hysteresis factor before the pill hides
const GAP_SPEED = 1.1, GAP_STAND = 0.123;               // m/s along the tunnel; stand point in front of the plinth
const PUD_SPEED = 0.05, PUD_R = 0.03, PUD_H = 0.0065;   // puddle cat: slither speed, blob radius / height
const ICE_T = 7.0, ICE_HALF = 0.029, ICE_R = 0.033, ICE_ACC = 0.6, ICE_MAX = 0.5, ICE_FRIC = 0.3, ICE_K = 0.8;
const SPLIT_CD = 10, SPLIT_T = 3.0, DECOY_T = 4.0, BLOB_R = 0.012, BLOB_SPEED = 0.2, DECOY_SPEED = 0.17;
// jump: real gravity, timed to the 0.8 s Jump clip (crouch, launch at 0.17 s, apex 0.40 s, touchdown 0.63 s, landing settle to 0.80 s)
const JUMP_TA = 0.17, JUMP_V0 = 0.91, JUMP_G = 3.96, JUMP_REC = 0.17, JUMP_END = 0.80;   // launch speed (m/s), gravity (m/s²), landing recover (s)
const JUMP_VMAX = JUMP_V0;                                                               // stretch reference (peak upward speed)
const PERCH_Y = 0.231, LEG_REACH = 0.09;
const STEP_UP = 0.035, CAT_HEAD = 0.2;                   // a top this much above the cat is a step; a top this close overhead blocks climbing
const CLIMB_MIN = 0.40, CLIMB_MAX = 0.8;                 // height band of furniture tops the cat can stand on (ladders are the only way up)
const FALL_G = 4.2, SPLAT_V = 1.6, LEG_SKIP_Y = 0.3;     // fall gravity (starts slow, speeds up); faster impacts splash into a slime puddle; above LEG_SKIP_Y the cat is on a table, so its legs don't block
// ladders lean from the floor (base x,z; dx,dz = direction up) onto a surface (H); N rungs between; a jump hops one rung
const LADDERS = [
  { x: -1.2, z: -0.75, dx: 1, dz: 0, L: 0.48, H: 0.71, N: 6 },   // table: top rung lands on the table edge (x -0.72)
  { x: -1.1, z: -1.16, dx: 1, dz: 0, L: 0.5, H: 0.525, N: 5 },   // chair seat (edge x -0.62)
  { x: 1.12, z: -0.2, dx: 0, dz: -1, L: 0.5, H: 0.55, N: 5 },    // bench seat (edge z -0.66)
];
const LAD_R = 0.1, LAD_HOP = 0.32, LAD_ARC = 0.035;
// gap tunnels follow the foot of the plinths (kick boards recessed 6 cm under the doors, 9 cm tall); each end is a mouth
const TUNNEL_PTS = [
  // left wall: under cabLeft, past the fridge grille, behind the stove, out under cabBack by the stove
  [-1.708, -0.80, -1.708, -1.985, -1.708, -2.08, -1.475, -2.08, -1.415, -2.32, -0.63, -2.32, -0.60, -2.208, -0.42, -2.208],
  // back right: under cabBack between the stools, round the corner cabinet, out under cabRight
  [0.98, -2.208, 1.668, -2.208, 1.708, -2.165, 1.708, -1.30],
];
const TUNNEL_N = [[1, 0, 0, 1], [0, 1, -1, 0]];   // outward normals of the start and end mouths
const GAP_LINES = [ // dark shadow gap along the foot of each plinth: centre x, z, outward nx, nz, half length
  [-1.7085, -1.115, 1, 0, 0.86], [0.505, -2.2085, 0, 1, 1.12], [1.7085, -1.635, -1, 0, 0.51],
];
const STOOL_RUNGS = [ // rung axis ends at y 0.22 (x0, z0, x1, z1)
  [0.6526, -1.83, 0.493, -1.9332], [0.49, -1.9326, 0.3868, -1.773], [0.3874, -1.77, 0.547, -1.6668], [0.55, -1.6674, 0.6532, -1.827],
  [1.3078, -2.0157, 1.1645, -1.8909], [1.1643, -1.8878, 1.2891, -1.7445], [1.2922, -1.7443, 1.4355, -1.8691], [1.4357, -1.8722, 1.3109, -2.0155],
];
const FRIDGE_X = -1.535, FRIDGE_Z = -1.99, FRIDGE_UNDER = -2.07, ICE_Z0 = -2.052, ICE_Z1 = -1.945;   // reachable strip of the fridge front
// extra interaction spots (measured from the kitchen GLB): cat bowl, trash can, sideboard underside
const BOWL_X = -1.421, BOWL_Z = -0.08, BOWL_R = 0.103, BOWL_REACH = 0.085;
// the bowl lies on its side, mouth toward (+x,-z): the cat walks in through the mouth and stands on the inner floor
const BOWL_UX = 0.579, BOWL_UZ = -0.816;   // axis toward the mouth (unit, horizontal)
const BOWL_VX = 0.816, BOWL_VZ = 0.579;    // lateral axis (unit, horizontal)
const BOWL_MOUTH = 0.073, BOWL_CAV = 0.06, BOWL_IN_R = 0.070, BOWL_AXIS_Y = 0.078;   // mouth plane, cavity length, inner radius, axis height
const SNIFF_BOOST = 8.0, SNIFF_SPEED = 1.45;   // sniffing the bowl: +45% walk/run speed for 8 seconds
const TRASH_X = 0.15, TRASH_Z = -1.97, TRASH_R = 0.143, TRASH_H = 0.405, TRASH_REACH = 0.09;
const UNDER_X0 = 1.80, UNDER_X1 = 1.98, UNDER_Z0 = -0.2, UNDER_Z1 = 0.8;   // sideboard front edge and hide spot under it
const FOOT = { catWalk: [0.0, 0.5], catRun: [0.0, 0.57], mouseWalk: [0.0, 0.5], mouseRun: [0.45, 0.95] };   // footfall phases (probe_feet.py)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (lambda, dt) => 1 - Math.exp(-lambda * dt);
const lerp = (a, b, t) => a + (b - a) * t;
function kf(t, TT, VV) {   // smooth piecewise curve through keyframes (constant arrays, no allocation)
  if (t <= TT[0]) return VV[0];
  for (let i = 1; i < TT.length; i++) if (t < TT[i]) { const u = (t - TT[i - 1]) / (TT[i] - TT[i - 1]); return VV[i - 1] + (VV[i] - VV[i - 1]) * u * u * (3 - 2 * u); }
  return VV[VV.length - 1];
}
// shared squash curves: melt into liquid (anticipation squash, pop up, flatten) and reform (rise, overshoot, settle)
const KM_T = [0, 0.13, 0.22, 0.5], KM_SY = [1, 0.76, 1.08, 0.12], KM_SX = [1, 1.14, 0.94, 1.7];
const KR_T = [0, 0.16, 0.27, 0.4], KR_SY = [0.14, 1.22, 0.9, 1], KR_SX = [1.6, 0.88, 1.05, 1];
