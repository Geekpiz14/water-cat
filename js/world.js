'use strict';
// ================= world state =================
let B, phi0 = 0, glassX = 0, glassZ = 0, catSpawnX = 0, catSpawnZ = 0, mouseSpawnX = 0, mouseSpawnZ = 0;
const boxes = [], circles = [];
let catRoot, catModel, mouseRoot, catAnim, mouseAnim, liquid, eyes, eyeMat, shCat, shMouse, eyeAnchor, chestBone, chestRestY = 0;
const S = { state: 'load', fade: 0, grace: 0, ct: 0, respawned: false, splitCd: 0, boost: 0, stage: 0, left: 0, spd: 1, shown: -1, mouseCount: 1,
  mis: [], used: {}, climbed: {}, decoyed: false, winT: 0, ev: 0, d0: { x: 0, y: 0, z: 0 } };   // stage: index into STAGES; left: seconds left; spd: mouse speed scale; mis: stage missions
const cat = { p: new THREE.Vector3(), y: 0, yaw: 0, tYaw: 0, dx: 0, dz: 1, speed: 0, dec: 0.4, runI: false, back: false, s: 'free', t: 0, ev: 0, vis: true, k: 1,
  x0: 0, z0: 0, y0: 0, arcH: 0.08, lx: 0, lz: 0, life: 0, lifeStage: 0, lifeT: 0, lifeWait: 0, joyArmed: false,
  // ability shape + state: squash (sy, sxz), body stretch (sz, chest), pitch about a pivot (pz), jiggle, hidden-from-mouse flag
  sy: 1, sxz: 1, sz: 1, chest: 1, pitch: 0, roll: 0, pz: 0, jA: 0, jT: 9, hid: false, bowl: false,
  ab: -1, gd: 0, gdir: 1, push: 0, vx: 0, vz: 0, spin: 0, iceYaw: 0, dripT: 0, dripS: 0,
  px: 0, pz2: 0, py: 0, perchYaw: 0, perchOut: 0, climbYaw: 0, climbD: 0, fx: 0, fz: 0 };
const mice = [];
for (let i = 0; i < MAX_MICE; i++) mice.push({ p: new THREE.Vector3(), y: 0, yaw: 0, speed: 0, s: 'pause', t: 0, wait: 1, replan: 0, lx: 0, lz: 0, lost: 0,
  dist: 9, wi: 0, wn: 0, decoy: -1, hunt: false, sq: 5, sn: 0.5, bumpT: -9, unreach: 0, ignore: 0, active: false,
  root: null, anim: null, sh: null, wpX: new Float32Array(256), wpZ: new Float32Array(256) });
const mouse = mice[0];   // the first mouse (also used by the story and the debug handle)
const fx = { liq: 0, eyes: 0, blink: 0, blinkT: 3, blinkS: 1, vig: 0, hb: 0, vigShown: 0, fadeShown: 0, dripT: 4,
  dim: 0, dimShown: 0, eg: 0, egShown: 0, ei: 0, eiShown: 0 };
const cam = { phi: 0, d: 0.22, h: 0.06, l: 0.026, dEff: 0.22, px: 0, pz: 0, shake: 0,
  bphi: 0, bel: 0, R: 0.22, tpO: 0, yo: 0, yoT: 0, po: 0, poT: 0, fpw: 0, fpP: 0, fpPT: 0, fpYo: 0, fpYoT: 0,
  ex: 0, ey: 0.03, ez: 0, eyaw: 0, as: 0, asPhi: 0, lift: 0, sf: 0, tsf: 0, bsf: 0, fov: CAM_FOV, near: TP_NEAR, bob: 0 };
let viewI = 0, T = 0;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3(), look = new THREE.Vector3();
const tpPos = new THREE.Vector3(), tpLook = new THREE.Vector3(), fpPos = new THREE.Vector3(), fpLook = new THREE.Vector3();
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), YAX = new THREE.Vector3(0, 1, 0);

// ================= floor height (rugs are a few mm thick) and climbable furniture tops =================
const HG = 0.02;
let hgW = 1, hgH = 1, hgrid = new Float32Array(1), tgrid = new Float32Array(1);
// keep the highest triangle height per 2 cm cell; keep(a,b,c) filters which triangles count
function rasterMax(grid, obj, keep) {
  const g = obj.geometry, pos = g.attributes.position, idx = g.index, mw = obj.matrixWorld;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mw);
    b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mw);
    c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mw);
    if (!keep(a, b, c)) continue;
    const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
    if (Math.abs(det) < 1e-10) continue;
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - B.minX) / HG));
    const x1 = Math.min(hgW - 1, Math.ceil((Math.max(a.x, b.x, c.x) - B.minX) / HG));
    const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - B.minZ) / HG));
    const z1 = Math.min(hgH - 1, Math.ceil((Math.max(a.z, b.z, c.z) - B.minZ) / HG));
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
      const px = B.minX + gx * HG, pz = B.minZ + gz * HG;
      const l1 = ((b.z - c.z) * (px - c.x) + (c.x - b.x) * (pz - c.z)) / det;
      const l2 = ((c.z - a.z) * (px - c.x) + (a.x - c.x) * (pz - c.z)) / det;
      const l3 = 1 - l1 - l2;
      if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
      const y = l1 * a.y + l2 * b.y + l3 * c.y, k = gz * hgW + gx;
      if (y > grid[k]) grid[k] = y;
    }
  }
}
function buildFloorHeight(kitchen) {
  kitchen.updateMatrixWorld(true);
  hgW = Math.ceil((B.maxX - B.minX) / HG) + 1; hgH = Math.ceil((B.maxZ - B.minZ) / HG) + 1;
  hgrid = new Float32Array(hgW * hgH); tgrid = new Float32Array(hgW * hgH);
  const rugs = kitchen.getObjectByName('Rugs'), furn = kitchen.getObjectByName('Furniture');
  if (rugs && rugs.geometry) rasterMax(hgrid, rugs, (a, b, c) => a.y <= 0.03 && b.y <= 0.03 && c.y <= 0.03);
  // flat, up-facing tops of furniture within a sittable/climbable height band (legs and frames are not flat)
  if (furn && furn.geometry) rasterMax(tgrid, furn, (a, b, c) => {
    const y = a.y;
    return y >= CLIMB_MIN && y <= CLIMB_MAX && Math.abs(b.y - y) < 0.002 && Math.abs(c.y - y) < 0.002;
  });
  // draped carpets and tablecloths on furniture: any up-facing triangle in the band counts (they are not flat)
  if (rugs && rugs.geometry) rasterMax(tgrid, rugs, (a, b, c) => {
    const y = (a.y + b.y + c.y) / 3;
    if (y < CLIMB_MIN || y > CLIMB_MAX) return false;
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    return Math.abs(ny) / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12) > 0.7;
  });
}
function floorH(x, z) {
  const gx = Math.round((x - B.minX) / HG), gz = Math.round((z - B.minZ) / HG);
  if (gx < 0 || gz < 0 || gx >= hgW || gz >= hgH) return 0;
  return hgrid[gz * hgW + gx];
}
function topH(x, z) {   // height of the furniture top at x,z (0 if none)
  const gx = Math.round((x - B.minX) / HG), gz = Math.round((z - B.minZ) / HG);
  if (gx < 0 || gz < 0 || gx >= hgW || gz >= hgH) return 0;
  return tgrid[gz * hgW + gx];
}
// the surface under something at height y: a top only counts if it is at most a step above, so a cat can walk under a table
function surfH(x, z, y) {
  const f = floorH(x, z), t = topH(x, z);
  return t > f && t <= y + STEP_UP ? t : f;
}
// cat bowl (lying on its side, mouth toward the room): the cat walks in through the mouth and stands on the inner floor
function bowlProj(x, z) { return (x - BOWL_X) * BOWL_UX + (z - BOWL_Z) * BOWL_UZ; }
function bowlLat(x, z) { return (x - BOWL_X) * BOWL_VX + (z - BOWL_Z) * BOWL_VZ; }
function bowlIn(x, z) {   // in the mouth corridor or inside the bowl: the bowl's collider lets the cat through here
  const pr = bowlProj(x, z), lat = bowlLat(x, z);
  return pr > -BOWL_CAV - 0.005 && pr < BOWL_MOUTH + 0.07 && Math.abs(lat) < 0.045;
}
function bowlSurfH(x, z) {   // 0 = not in the bowl; otherwise the height of the inner floor (a trough along the bowl's axis)
  const pr = bowlProj(x, z), lat = bowlLat(x, z);
  if (pr < -BOWL_CAV || pr > BOWL_MOUTH + 0.02 || Math.abs(lat) > BOWL_CAV) return 0;
  const l = Math.min(Math.abs(lat), BOWL_CAV);
  return BOWL_AXIS_Y - Math.sqrt(Math.max(0, BOWL_IN_R * BOWL_IN_R - l * l));
}
function bowlClamp(p) {   // inside the bowl the inner wall keeps the cat on the inner floor (no walking through the bowl)
  const dx = p.x - BOWL_X, dz = p.z - BOWL_Z;
  if (dx * dx + dz * dz > BOWL_R * BOWL_R) return;
  const pr = dx * BOWL_UX + dz * BOWL_UZ, lat = dx * BOWL_VX + dz * BOWL_VZ;
  if (Math.abs(lat) > 0.05 || pr < -BOWL_CAV - 0.01 || pr > BOWL_MOUTH + 0.08) return;
  const l = clamp(lat, -0.042, 0.042), q = clamp(pr, -BOWL_CAV + 0.006, BOWL_MOUTH + 0.08);
  if (l !== lat || q !== pr) { p.x = BOWL_X + BOWL_UX * q + BOWL_VX * l; p.z = BOWL_Z + BOWL_UZ * q + BOWL_VZ * l; }
}

// ================= puddle area mask (rasterised from the GlassPuddle mesh, 1 cm cells) =================
const PM = 0.01;
let pmask = new Uint8Array(1), pmX0 = 0, pmZ0 = 0, pmW = 0, pmH = 0, pudCX = 0, pudCZ = 0;
function buildPuddleMask(mesh, rugs) {
  if (!mesh || !mesh.geometry) return;
  mesh.updateMatrixWorld(true);
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index, mw = mesh.matrixWorld;
  g.computeBoundingBox();
  const bb = g.boundingBox.clone().applyMatrix4(mw);
  pmX0 = bb.min.x - PM; pmZ0 = bb.min.z - PM; pmW = Math.ceil((bb.max.x - pmX0) / PM) + 2; pmH = Math.ceil((bb.max.z - pmZ0) / PM) + 2;
  pudCX = (bb.min.x + bb.max.x) / 2; pudCZ = (bb.min.z + bb.max.z) / 2;
  pmask = new Uint8Array(pmW * pmH);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mw);
    b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mw);
    c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mw);
    const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
    if (Math.abs(det) < 1e-12) continue;
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - pmX0) / PM)), x1 = Math.min(pmW - 1, Math.ceil((Math.max(a.x, b.x, c.x) - pmX0) / PM));
    const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - pmZ0) / PM)), z1 = Math.min(pmH - 1, Math.ceil((Math.max(a.z, b.z, c.z) - pmZ0) / PM));
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
      const px = pmX0 + (gx + 0.5) * PM, pz = pmZ0 + (gz + 0.5) * PM;
      const l1 = ((b.z - c.z) * (px - c.x) + (c.x - b.x) * (pz - c.z)) / det;
      const l2 = ((c.z - a.z) * (px - c.x) + (a.x - c.x) * (pz - c.z)) / det;
      if (l1 < -0.01 || l2 < -0.01 || 1 - l1 - l2 < -0.01) continue;
      pmask[gz * pmW + gx] = 1;
    }
  }
  // half of the puddle lies under the front rug: only the visible water (plus a small margin) counts
  if (!rugs || !rugs.geometry) return;
  rugs.updateMatrixWorld(true);
  const rp = rugs.geometry.attributes.position, ri = rugs.geometry.index, rw = rugs.matrixWorld, T = [];
  const rn = ri ? ri.count : rp.count;
  for (let i = 0; i + 2 < rn; i += 3) {
    a.fromBufferAttribute(rp, ri ? ri.getX(i) : i).applyMatrix4(rw);
    b.fromBufferAttribute(rp, ri ? ri.getX(i + 1) : i + 1).applyMatrix4(rw);
    c.fromBufferAttribute(rp, ri ? ri.getX(i + 2) : i + 2).applyMatrix4(rw);
    if (Math.min(a.y, b.y, c.y) < 0.005) continue;   // top faces only
    if (Math.max(a.x, b.x, c.x) < bb.min.x - 0.05 || Math.min(a.x, b.x, c.x) > bb.max.x + 0.05) continue;
    if (Math.max(a.z, b.z, c.z) < bb.min.z - 0.05 || Math.min(a.z, b.z, c.z) > bb.max.z + 0.05) continue;
    T.push(a.x, a.z, b.x, b.z, c.x, c.z);
  }
  const inTri = (px, pz) => {
    for (let k = 0; k < T.length; k += 6) {
      const ax = T[k], az = T[k + 1], bx = T[k + 2], bz = T[k + 3], cx = T[k + 4], cz = T[k + 5];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
      if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) return true;
    }
    return false;
  };
  const MG = 0.006;
  for (let gz = 0; gz < pmH; gz++) for (let gx = 0; gx < pmW; gx++) {
    const k = gz * pmW + gx;
    if (!pmask[k]) continue;
    const px = pmX0 + (gx + 0.5) * PM, pz = pmZ0 + (gz + 0.5) * PM;
    if (inTri(px, pz) || inTri(px + MG, pz) || inTri(px - MG, pz) || inTri(px, pz + MG) || inTri(px, pz - MG)) pmask[k] = 0;
  }
}
function inPud(x, z) {
  const i = Math.floor((x - pmX0) / PM), j = Math.floor((z - pmZ0) / PM);
  return i >= 0 && j >= 0 && i < pmW && j < pmH && pmask[j * pmW + i] === 1;
}
function inPuddle(x, z, r) { return inPud(x, z) && inPud(x + r, z) && inPud(x - r, z) && inPud(x, z + r) && inPud(x, z - r); }

// ================= collision =================
function collide(p, r, skipLegs, walkIn) {
  for (let it = 0; it < 2; it++) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i], rx = p.x - b.x, rz = p.z - b.z;
      if (Math.abs(rx) > b.br + r || Math.abs(rz) > b.br + r) continue;
      let lx = b.c * rx - b.s * rz, lz = b.s * rx + b.c * rz;
      const qx = clamp(lx, -b.hw, b.hw), qz = clamp(lz, -b.hd, b.hd);
      const ddx = lx - qx, ddz = lz - qz, d2 = ddx * ddx + ddz * ddz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-12) { const d = Math.sqrt(d2), k = (r - d) / d; lx += ddx * k; lz += ddz * k; }
      else {
        const px = b.hw - Math.abs(lx), pz = b.hd - Math.abs(lz);
        if (px < pz) lx = (lx < 0 ? -1 : 1) * (b.hw + r); else lz = (lz < 0 ? -1 : 1) * (b.hd + r);
      }
      p.x = b.x + b.c * lx + b.s * lz; p.z = b.z - b.s * lx + b.c * lz;
    }
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      if (skipLegs && c.leg) continue;
      if (walkIn && c.bowl && bowlIn(p.x, p.z)) continue;   // the cat walks in through the bowl's mouth; the bowl's walls still block it
      const dx = p.x - c.x, dz = p.z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-6) { p.x = c.x + rr; continue; }
      p.x = c.x + dx * rr / d; p.z = c.z + dz * rr / d;
    }
    p.x = clamp(p.x, B.minX + r, B.maxX - r); p.z = clamp(p.z, B.minZ + r, B.maxZ - r);
  }
}
// ray (origin a, direction d, not normalised) vs box/circle: entry t in units of d, 0 if origin inside, Infinity if missed
function rayBox(b, ax, az, dx, dz, pad) {
  const rx = ax - b.x, rz = az - b.z;
  const lx = b.c * rx - b.s * rz, lz = b.s * rx + b.c * rz;
  const ldx = b.c * dx - b.s * dz, ldz = b.s * dx + b.c * dz;
  const hw = b.hw + pad, hd = b.hd + pad;
  let t0 = 0, t1 = Infinity;
  if (Math.abs(ldx) < 1e-9) { if (lx < -hw || lx > hw) return Infinity; }
  else {
    let ta = (-hw - lx) / ldx, tb = (hw - lx) / ldx;
    if (ta > tb) { const q = ta; ta = tb; tb = q; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
    if (t0 > t1) return Infinity;
  }
  if (Math.abs(ldz) < 1e-9) { if (lz < -hd || lz > hd) return Infinity; }
  else {
    let ta = (-hd - lz) / ldz, tb = (hd - lz) / ldz;
    if (ta > tb) { const q = ta; ta = tb; tb = q; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
    if (t0 > t1) return Infinity;
  }
  return t0;
}
function rayCircle(c, ax, az, dx, dz, pad) {
  const fx_ = ax - c.x, fz_ = az - c.z, r = c.r + pad;
  const A = dx * dx + dz * dz, Bq = 2 * (fx_ * dx + fz_ * dz), Cq = fx_ * fx_ + fz_ * fz_ - r * r;
  if (Cq <= 0) return 0;
  const disc = Bq * Bq - 4 * A * Cq;
  if (disc < 0 || A < 1e-12) return Infinity;
  const t = (-Bq - Math.sqrt(disc)) / (2 * A);
  return t >= 0 ? t : Infinity;
}
function segBlocked(ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  for (let i = 0; i < boxes.length; i++) if (rayBox(boxes[i], ax, az, dx, dz, 0) <= 1) return true;
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    if (c.r < LOS_MIN_R || c.glass) continue;
    if (rayCircle(c, ax, az, dx, dz, 0) <= 1) return true;
  }
  return false;
}

// ================= navigation grid + A* (preallocated, no per-frame garbage) =================
let GW = 0, GH = 0, GN = 0, blocked, reach, freeCells, freeN = 0;
let gS, par, stamp, closed, heapI, heapF, heapN = 0, gen = 0, cellPath, tmpPath;
let mouseSpawns = [];
const wpX = new Float32Array(256), wpZ = new Float32Array(256);
const SQ2 = Math.SQRT2, NB_DX = [1, -1, 0, 0, 1, 1, -1, -1], NB_DZ = [0, 0, 1, -1, 1, -1, 1, -1], NB_C = [1, 1, 1, 1, SQ2, SQ2, SQ2, SQ2];
function clearance(x, z) {
  let d = Math.min(x - B.minX, B.maxX - x, z - B.minZ, B.maxZ - z);
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i], rx = x - b.x, rz = z - b.z;
    const lx = b.c * rx - b.s * rz, lz = b.s * rx + b.c * rz;
    const ex = Math.max(Math.abs(lx) - b.hw, 0), ez = Math.max(Math.abs(lz) - b.hd, 0);
    d = Math.min(d, Math.hypot(ex, ez));
  }
  for (let i = 0; i < circles.length; i++) { const c = circles[i]; d = Math.min(d, Math.hypot(x - c.x, z - c.z) - c.r); }
  return d;
}
const cellCX = c => B.minX + ((c % GW) + 0.5) * GRID;
const cellCZ = c => B.minZ + (((c / GW) | 0) + 0.5) * GRID;
function cellAt(x, z) {
  const i = Math.floor((x - B.minX) / GRID), j = Math.floor((z - B.minZ) / GRID);
  if (i < 0 || j < 0 || i >= GW || j >= GH) return -1;
  return j * GW + i;
}
function buildGrid() {
  GW = Math.ceil((B.maxX - B.minX) / GRID); GH = Math.ceil((B.maxZ - B.minZ) / GRID); GN = GW * GH;
  blocked = new Uint8Array(GN); reach = new Uint8Array(GN);
  for (let c = 0; c < GN; c++) blocked[c] = clearance(cellCX(c), cellCZ(c)) < INFLATE ? 1 : 0;
  gS = new Float32Array(GN); par = new Int32Array(GN); stamp = new Uint32Array(GN); closed = new Uint32Array(GN);
  heapI = new Int32Array(GN * 4); heapF = new Float32Array(GN * 4); cellPath = new Int32Array(GN); tmpPath = new Int32Array(GN);
  // flood fill from the mouse spawn: wander targets come from this component only
  let s = cellAt(mouseSpawnX, mouseSpawnZ);
  if (s < 0 || blocked[s]) { for (let c = 0; c < GN; c++) if (!blocked[c]) { s = c; break; } }
  const q = tmpPath; let qh = 0, qt = 0;
  q[qt++] = s; reach[s] = 1;
  while (qh < qt) {
    const c = q[qh++], cx = c % GW, cz = (c / GW) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = cx + NB_DX[k], nz = cz + NB_DZ[k];
      if (nx < 0 || nz < 0 || nx >= GW || nz >= GH) continue;
      const n = nz * GW + nx;
      if (blocked[n] || reach[n]) continue;
      reach[n] = 1; q[qt++] = n;
    }
  }
  freeCells = new Int32Array(qt); freeN = qt;
  for (let i = 0; i < qt; i++) freeCells[i] = q[i];
  // mice start spread across the kitchen: the hole first, then the free spots farthest from all earlier ones
  mouseSpawns = [{ x: mouseSpawnX, z: mouseSpawnZ }];
  const cand = [];
  for (let i = 0; i < qt; i += 2) cand.push({ x: cellCX(q[i]), z: cellCZ(q[i]) });
  while (mouseSpawns.length < MAX_MICE) {
    let best = null, bs = -1;
    for (let i = 0; i < cand.length; i++) {
      const p = cand[i];
      if (Math.hypot(p.x - catSpawnX, p.z - catSpawnZ) < 0.5) continue;   // not right on the cat's pillow
      let md = 1e9;
      for (let j = 0; j < mouseSpawns.length; j++) { const d = Math.hypot(p.x - mouseSpawns[j].x, p.z - mouseSpawns[j].z); if (d < md) md = d; }
      if (md < 0.45) continue;
      const sc = md + 0.08 * Math.min(3, Math.hypot(p.x - mouseSpawnX, p.z - mouseSpawnZ));
      if (sc > bs) { bs = sc; best = p; }
    }
    if (!best) break;
    mouseSpawns.push(best);
  }
}
function hpush(i, f) {
  if (heapN >= heapI.length) return;
  let k = heapN++;
  while (k > 0) { const p = (k - 1) >> 1; if (heapF[p] <= f) break; heapI[k] = heapI[p]; heapF[k] = heapF[p]; k = p; }
  heapI[k] = i; heapF[k] = f;
}
function hpop() {
  const top = heapI[0];
  heapN--;
  const li = heapI[heapN], lf = heapF[heapN];
  let k = 0;
  for (;;) {
    let c = 2 * k + 1;
    if (c >= heapN) break;
    if (c + 1 < heapN && heapF[c + 1] < heapF[c]) c++;
    if (heapF[c] >= lf) break;
    heapI[k] = heapI[c]; heapF[k] = heapF[c]; k = c;
  }
  heapI[k] = li; heapF[k] = lf;
  return top;
}
function octile(a, b) {
  const dx = Math.abs((a % GW) - (b % GW)), dz = Math.abs(((a / GW) | 0) - ((b / GW) | 0));
  return dx > dz ? dx + (SQ2 - 1) * dz : dz + (SQ2 - 1) * dx;
}
function astar(s, t) {
  gen++; heapN = 0;
  gS[s] = 0; stamp[s] = gen; par[s] = -1; hpush(s, octile(s, t));
  let it = 0;
  while (heapN > 0 && it++ < 30000) {
    const cur = hpop();
    if (cur === t) break;
    if (closed[cur] === gen) continue;
    closed[cur] = gen;
    const cx = cur % GW, cz = (cur / GW) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = cx + NB_DX[k], nz = cz + NB_DZ[k];
      if (nx < 0 || nz < 0 || nx >= GW || nz >= GH) continue;
      const n = nz * GW + nx;
      if (blocked[n] || closed[n] === gen) continue;
      if (k >= 4 && (blocked[cz * GW + nx] || blocked[nz * GW + cx])) continue;
      const g = gS[cur] + NB_C[k];
      if (stamp[n] !== gen || g < gS[n]) { stamp[n] = gen; gS[n] = g; par[n] = cur; hpush(n, g + octile(n, t)); }
    }
  }
  if (stamp[t] !== gen) return 0;
  let n = 0;
  for (let c = t; c !== -1; c = par[c]) { if (n >= tmpPath.length) return 0; tmpPath[n++] = c; }
  for (let i = 0; i < n; i++) cellPath[i] = tmpPath[n - 1 - i];
  return n;
}
function lineFree(ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, n = Math.ceil(Math.hypot(dx, dz) / (GRID * 0.4));
  for (let i = 1; i <= n; i++) { const c = cellAt(ax + dx * i / n, az + dz * i / n); if (c < 0 || blocked[c]) return false; }
  return true;
}
function nearestFree(x, z) {
  const ci = Math.floor((x - B.minX) / GRID), cj = Math.floor((z - B.minZ) / GRID);
  let best = -1, bd = 1e9;
  for (let r = 0; r <= 10; r++) {
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
      if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
      const c = j * GW + i;
      if (blocked[c] || !reach[c]) continue;
      const ddx = cellCX(c) - x, ddz = cellCZ(c) - z, d = ddx * ddx + ddz * ddz;
      if (d < bd) { bd = d; best = c; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
function planPath(m, tx, tz) {
  let s = cellAt(m.p.x, m.p.z);
  if (s < 0 || blocked[s] || !reach[s]) s = nearestFree(m.p.x, m.p.z);
  let t = cellAt(tx, tz), gx = tx, gz = tz;
  if (t < 0 || blocked[t] || !reach[t]) { t = nearestFree(tx, tz); if (t >= 0) { gx = cellCX(t); gz = cellCZ(t); } }
  m.wi = 0;
  if (s < 0 || t < 0) { m.wn = 0; return false; }
  if (lineFree(m.p.x, m.p.z, gx, gz)) { m.wpX[0] = gx; m.wpZ[0] = gz; m.wn = 1; return true; }
  const n = astar(s, t);
  if (!n) { m.wn = 0; return false; }
  let ax = m.p.x, az = m.p.z, wn = 0;
  for (let k = 1; k < n && wn < 252; k++) {
    const px = cellCX(cellPath[k]), pz = cellCZ(cellPath[k]);
    if (!lineFree(ax, az, px, pz)) {
      const qx = cellCX(cellPath[k - 1]), qz = cellCZ(cellPath[k - 1]);
      m.wpX[wn] = qx; m.wpZ[wn] = qz; wn++; ax = qx; az = qz;
    }
  }
  if (!lineFree(ax, az, gx, gz)) { m.wpX[wn] = cellCX(cellPath[n - 1]); m.wpZ[wn] = cellCZ(cellPath[n - 1]); wn++; }
  m.wpX[wn] = gx; m.wpZ[wn] = gz; wn++;
  m.wn = wn;
  return true;
}

