// Continuous skinned figure for the jiu-jitsu studio.
// The anatomy pages ship BodyParts3D scans (static bone and muscle shells).
// Those meshes are not a rig, so they cannot hold a closed guard or a shot.
// This builds one welded surface — torso, limbs, sculpted head — and binds it
// to the same skeleton the move tree already poses.

import * as THREE from 'three';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

const H = [
  ['pelvis', null, 0, 0, 0],
  ['lumbar', 'pelvis', 0, 0.11, 0],
  ['thoracic', 'lumbar', 0, 0.17, 0],
  ['neck', 'thoracic', 0, 0.25, 0],
  ['head', 'neck', 0, 0.12, 0.012],
  ['shoulderL', 'thoracic', -0.195, 0.175, 0],
  ['elbowL', 'shoulderL', 0, -0.30, 0],
  ['wristL', 'elbowL', 0, -0.25, 0],
  ['handL', 'wristL', 0, -0.075, 0.015],
  ['shoulderR', 'thoracic', 0.195, 0.175, 0],
  ['elbowR', 'shoulderR', 0, -0.30, 0],
  ['wristR', 'elbowR', 0, -0.25, 0],
  ['handR', 'wristR', 0, -0.075, 0.015],
  ['hipL', 'pelvis', -0.105, -0.05, 0],
  ['kneeL', 'hipL', 0, -0.42, 0],
  ['ankleL', 'kneeL', 0, -0.40, 0],
  ['footL', 'ankleL', 0, -0.035, 0.015],
  ['hipR', 'pelvis', 0.105, -0.05, 0],
  ['kneeR', 'hipR', 0, -0.42, 0],
  ['ankleR', 'kneeR', 0, -0.40, 0],
  ['footR', 'ankleR', 0, -0.035, 0.015],
];

// Knuckles in hand-local space. Fingers hang with the palm facing +Z.
function addFingers() {
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const hand = `hand${side}`;
    const xs = side === 'R' ? [-0.006, 0.008, 0.020, 0.030] : [0.006, -0.008, -0.020, -0.030];
    xs.forEach((x, i) => {
      H.push([`f${side}${i}`, hand, x, -0.016, 0.026]);
    });
    H.push([`thumb${side}`, hand, s * 0.022, -0.006, 0.018]);
  }
}
addFingers();

const PARENT = {};
const LOCAL = {};
for (const [name, par, x, y, z] of H) {
  PARENT[name] = par;
  LOCAL[name] = [x, y, z];
}

export function restWorld() {
  const world = {};
  const walk = (name) => {
    if (world[name]) return world[name];
    const par = PARENT[name];
    const l = LOCAL[name];
    if (!par) return (world[name] = [l[0], l[1], l[2]]);
    const p = walk(par);
    return (world[name] = [p[0] + l[0], p[1] + l[1], p[2] + l[2]]);
  };
  for (const [name] of H) walk(name);
  return world;
}

const W = restWorld();

// Arms are sculpted abducted so they do not weld to the thighs. The skeleton
// is bound in the same pose; runtime rotations are absolute from arms-down,
// so the skin only has to travel the difference.
export const BIND_ABD = 38;
function abduct(x, y, z, side) {
  const sh = W['shoulder' + side];
  const th = (side === 'L' ? -1 : 1) * BIND_ABD * Math.PI / 180;
  const c = Math.cos(th), s = Math.sin(th);
  const px = x - sh[0], py = y - sh[1], pz = z - sh[2];
  return [sh[0] + px * c - py * s, sh[1] + px * s + py * c, pz + sh[2]];
}

function sdCap(px, py, pz, ax, ay, az, bx, by, bz, r) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const ab2 = abx * abx + aby * aby + abz * abz || 1e-8;
  let t = (apx * abx + apy * aby + apz * abz) / ab2;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
  return Math.hypot(dx, dy, dz) - r;
}
function sdEll(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const x = (px - cx) / rx, y = (py - cy) / ry, z = (pz - cz) / rz;
  const k0 = Math.hypot(x, y, z);
  const k1 = Math.hypot(x / rx, y / ry, z / rz);
  if (k1 < 1e-8) return -Math.min(rx, ry, rz);
  return k0 * (k0 - 1) / k1;
}
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function smax(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

function limb(a, b, r) {
  const A = W[a], B = W[b];
  return [A[0], A[1], A[2], B[0], B[1], B[2], r];
}

// Flat capsules [ax,ay,az,bx,by,bz,r] and ellipsoids [cx,cy,cz,rx,ry,rz].
function bodyPrimitives() {
  const caps = [];
  const ells = [];
  // group: 0 torso, 1 arm, 2 leg. Arms are not smoothly unioned into the legs,
  // or the hanging arm melts into the thigh and tears into a fin when it lifts.
  let group = 0;
  const addC = (a, b, r) => caps.push([...limb(a, b, r), group]);
  const addE = (x, y, z, rx, ry, rz) => ells.push([x, y, z, rx, ry, rz, group]);
  const P = (n) => W[n];

  addE(0, -0.02, 0.0, 0.145, 0.105, 0.11);
  addE(0, -0.03, -0.045, 0.12, 0.09, 0.08); // glutes
  addC('lumbar', 'thoracic', 0.118);
  addE(0, P('lumbar')[1] + 0.06, 0.02, 0.125, 0.09, 0.1); // abdomen
  const t = P('thoracic');
  addE(t[0], t[1] + 0.06, 0.025, 0.175, 0.12, 0.115); // ribcage
  addE(-0.055, t[1] + 0.05, 0.075, 0.07, 0.055, 0.045); // pec
  addE(0.055, t[1] + 0.05, 0.075, 0.07, 0.055, 0.045);
  addE(0, t[1] + 0.1, -0.04, 0.16, 0.08, 0.07); // lats / upper back
  addE(0, P('neck')[1] - 0.02, -0.015, 0.1, 0.045, 0.06); // traps
  addC('neck', 'head', 0.052);
  for (const s of ['L', 'R']) {
    group = 1;
    const A = (x, y, z) => abduct(x, y, z, s);
    const sh = A(...P('shoulder' + s)), el = A(...P('elbow' + s)), wr = A(...P('wrist' + s)), ha = A(...P('hand' + s));
    addE(sh[0], sh[1], sh[2], 0.072, 0.072, 0.068); // deltoid
    caps.push([sh[0], sh[1], sh[2], el[0], el[1], el[2], 0.048, group]);
    const bc = A((P('shoulder' + s)[0] + P('elbow' + s)[0]) / 2, (P('shoulder' + s)[1] + P('elbow' + s)[1]) / 2 + 0.01, 0.028);
    addE(bc[0], bc[1], bc[2], 0.04, 0.07, 0.04);
    const tc = A((P('shoulder' + s)[0] + P('elbow' + s)[0]) / 2, (P('shoulder' + s)[1] + P('elbow' + s)[1]) / 2, -0.03);
    addE(tc[0], tc[1], tc[2], 0.038, 0.07, 0.036);
    caps.push([el[0], el[1], el[2], wr[0], wr[1], wr[2], 0.038, group]);
    caps.push([wr[0], wr[1], wr[2], ha[0], ha[1], ha[2] + 0.01, 0.028, group]);
    addE(ha[0], ha[1] - 0.01, ha[2] + 0.02, 0.038, 0.02, 0.018);
    for (let i = 0; i < 4; i++) {
      const k0 = A(...P(`f${s}${i}`));
      const k1 = A(P(`f${s}${i}`)[0], P(`f${s}${i}`)[1] - 0.058, P(`f${s}${i}`)[2] + 0.012);
      caps.push([k0[0], k0[1], k0[2], k1[0], k1[1], k1[2], i === 3 ? 0.008 : 0.0095, group]);
    }
    const th0 = A(...P('thumb' + s));
    const dir = s === 'L' ? -1 : 1;
    const th1 = A(P('thumb' + s)[0] + dir * 0.04, P('thumb' + s)[1] - 0.028, P('thumb' + s)[2] + 0.02);
    caps.push([th0[0], th0[1], th0[2], th1[0], th1[1], th1[2], 0.011, group]);
    group = 2;
    const hip = P('hip' + s), kn = P('knee' + s), an = P('ankle' + s), ft = P('foot' + s);
    caps.push([hip[0], hip[1], hip[2], kn[0], kn[1], kn[2], 0.078, group]);
    addE(hip[0], (hip[1] + kn[1]) / 2 + 0.02, 0.035, 0.06, 0.1, 0.055); // quad
    addE(hip[0], (hip[1] + kn[1]) / 2, -0.04, 0.055, 0.09, 0.05); // hamstring
    caps.push([kn[0], kn[1], kn[2], an[0], an[1], an[2], 0.048, group]);
    addE(kn[0], (kn[1] + an[1]) / 2 - 0.02, -0.028, 0.04, 0.08, 0.04); // calf
    caps.push([an[0], an[1] - 0.02, an[2], ft[0], ft[1] - 0.015, ft[2] + 0.12, 0.032, group]);
    addE(ft[0], ft[1] - 0.02, ft[2] + 0.07, 0.04, 0.028, 0.09);
    for (let i = -2; i <= 2; i++) {
      caps.push([ft[0] + i * 0.012, ft[1] - 0.015, ft[2] + 0.13, ft[0] + i * 0.014, ft[1] - 0.012, ft[2] + 0.175, 0.011, group]);
    }
  }
  // knee and elbow hollows so the bend has a fold
  const dents = [];
  for (const s of ['L', 'R']) {
    const kn = P('knee' + s);
    dents.push([kn[0], kn[1], kn[2] - 0.02, 0.03, 0.04, 0.025]);
    const el = P('elbow' + s);
    dents.push([el[0], el[1], el[2] - 0.015, 0.02, 0.025, 0.018]);
  }
  return { caps, ells, dents };
}

const BODY = bodyPrimitives();

function groupField(px, py, pz, prim, g, k) {
  let d = 8;
  for (let i = 0; i < prim.caps.length; i++) {
    const c = prim.caps[i];
    if (c[7] !== g) continue;
    d = smin(d, sdCap(px, py, pz, c[0], c[1], c[2], c[3], c[4], c[5], c[6]), k);
  }
  for (let i = 0; i < prim.ells.length; i++) {
    const e = prim.ells[i];
    if (e[6] !== g) continue;
    d = smin(d, sdEll(px, py, pz, e[0], e[1], e[2], e[3], e[4], e[5]), k);
  }
  return d;
}
function field(px, py, pz, prim) {
  const torso = groupField(px, py, pz, prim, 0, 0.04);
  const arm = groupField(px, py, pz, prim, 1, 0.028);
  const leg = groupField(px, py, pz, prim, 2, 0.035);
  // shoulders blend into the chest; arms stay crisp against the thighs
  let d = smin(torso, arm, 0.03);
  d = Math.min(d, leg);
  d = smin(d, leg, 0.02);
  if (prim.dents) {
    for (let i = 0; i < prim.dents.length; i++) {
      const e = prim.dents[i];
      d = smax(d, -sdEll(px, py, pz, e[0], e[1], e[2], e[3], e[4], e[5]), 0.02);
    }
  }
  return d;
}

function headField(px, py, pz) {
  let d = sdEll(px, py, pz, 0, 0.685, 0.0, 0.08, 0.095, 0.09);
  d = smin(d, sdEll(px, py, pz, 0, 0.605, 0.025, 0.058, 0.048, 0.062), 0.03); // jaw
  d = smin(d, sdEll(px, py, pz, 0, 0.568, 0.05, 0.024, 0.02, 0.022), 0.02); // chin
  d = smin(d, sdCap(px, py, pz, 0, 0.655, 0.05, 0, 0.615, 0.095, 0.013), 0.018); // nose bridge
  d = smin(d, sdEll(px, py, pz, 0, 0.608, 0.098, 0.014, 0.012, 0.016), 0.012); // nose tip
  d = smin(d, sdCap(px, py, pz, -0.045, 0.675, 0.055, 0.045, 0.678, 0.06, 0.012), 0.016); // brow
  d = smin(d, sdEll(px, py, pz, -0.045, 0.63, 0.05, 0.03, 0.022, 0.028), 0.02);
  d = smin(d, sdEll(px, py, pz, 0.045, 0.63, 0.05, 0.03, 0.022, 0.028), 0.02);
  d = smin(d, sdEll(px, py, pz, 0, 0.588, 0.078, 0.03, 0.01, 0.016), 0.012); // lips
  d = smin(d, sdEll(px, py, pz, -0.084, 0.645, -0.005, 0.014, 0.03, 0.02), 0.015); // ear
  d = smin(d, sdEll(px, py, pz, 0.084, 0.645, -0.005, 0.014, 0.03, 0.02), 0.015);
  d = smin(d, sdCap(px, py, pz, 0, 0.5, 0.0, 0, 0.6, 0.012, 0.05), 0.025); // neck
  // shallow orbits so the eyes sit in the face
  d = smax(d, -sdEll(px, py, pz, -0.033, 0.65, 0.078, 0.02, 0.014, 0.016), 0.012);
  d = smax(d, -sdEll(px, py, pz, 0.033, 0.65, 0.078, 0.02, 0.014, 0.016), 0.012);
  // philtrum / mouth crease
  d = smax(d, -sdEll(px, py, pz, 0, 0.582, 0.086, 0.018, 0.004, 0.01), 0.008);
  return d;
}

function hairField(px, py, pz) {
  const scalp = sdEll(px, py, pz, 0, 0.71, -0.015, 0.09, 0.1, 0.098);
  const back = pz - 0.045; // keep hair off the face
  const low = 0.60 - py;
  return smax(smax(scalp, back, 0.02), low, 0.02);
}

const EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

function march(sdf, min, max, res) {
  const nx = Math.ceil((max[0] - min[0]) / res);
  const ny = Math.ceil((max[1] - min[1]) / res);
  const nz = Math.ceil((max[2] - min[2]) / res);
  const sx = (max[0] - min[0]) / nx;
  const sy = (max[1] - min[1]) / ny;
  const sz = (max[2] - min[2]) / nz;
  const dx = nx + 1, dy = ny + 1;
  const field = new Float32Array(dx * dy * (nz + 1));
  const at = (i, j, k) => i + dx * (j + dy * k);
  for (let k = 0; k <= nz; k++) {
    const z = min[2] + k * sz;
    for (let j = 0; j <= ny; j++) {
      const y = min[1] + j * sy;
      for (let i = 0; i <= nx; i++) {
        field[at(i, j, k)] = sdf(min[0] + i * sx, y, z);
      }
    }
  }
  const pos = [];
  const idx = [];
  const vmap = new Map();
  const corner = (i, j, k) => [min[0] + i * sx, min[1] + j * sy, min[2] + k * sz];
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const ci = [
          [i, j, k], [i + 1, j, k], [i + 1, j + 1, k], [i, j + 1, k],
          [i, j, k + 1], [i + 1, j, k + 1], [i + 1, j + 1, k + 1], [i, j + 1, k + 1],
        ];
        let cube = 0;
        const val = new Array(8);
        for (let c = 0; c < 8; c++) {
          val[c] = field[at(ci[c][0], ci[c][1], ci[c][2])];
          if (val[c] < 0) cube |= 1 << c;
        }
        const bits = edgeTable[cube];
        if (bits === 0) continue;
        const vert = new Array(12);
        for (let e = 0; e < 12; e++) {
          if ((bits & (1 << e)) === 0) continue;
          const a = EDGES[e][0], b = EDGES[e][1];
          const ka = at(ci[a][0], ci[a][1], ci[a][2]);
          const kb = at(ci[b][0], ci[b][1], ci[b][2]);
          const key = ka < kb ? ka * 1e7 + kb : kb * 1e7 + ka;
          let id = vmap.get(key);
          if (id === undefined) {
            const pa = corner(ci[a][0], ci[a][1], ci[a][2]);
            const pb = corner(ci[b][0], ci[b][1], ci[b][2]);
            const va = val[a], vb = val[b];
            const t = Math.abs(vb - va) < 1e-8 ? 0.5 : (0 - va) / (vb - va);
            id = pos.length / 3;
            pos.push(pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t);
            vmap.set(key, id);
          }
          vert[e] = id;
        }
        for (let t = 0; triTable[cube * 16 + t] !== -1; t += 3) {
          idx.push(vert[triTable[cube * 16 + t]], vert[triTable[cube * 16 + t + 1]], vert[triTable[cube * 16 + t + 2]]);
        }
      }
    }
  }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}

function smoothMesh(pos, idx, iter, lam) {
  const n = pos.length / 3;
  const nbr = Array.from({ length: n }, () => []);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    nbr[a].push(b, c); nbr[b].push(a, c); nbr[c].push(a, b);
  }
  const acc = new Float32Array(pos.length);
  for (let k = 0; k < iter; k++) {
    acc.fill(0);
    const cnt = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const nb = nbr[i];
      for (let j = 0; j < nb.length; j++) {
        const o = nb[j] * 3;
        acc[i * 3] += pos[o]; acc[i * 3 + 1] += pos[o + 1]; acc[i * 3 + 2] += pos[o + 2];
        cnt[i]++;
      }
    }
    for (let i = 0; i < n; i++) {
      const c = cnt[i] || 1;
      pos[i * 3] += ((acc[i * 3] / c) - pos[i * 3]) * lam;
      pos[i * 3 + 1] += ((acc[i * 3 + 1] / c) - pos[i * 3 + 1]) * lam;
      pos[i * 3 + 2] += ((acc[i * 3 + 2] / c) - pos[i * 3 + 2]) * lam;
    }
  }
}

function segments() {
  const segs = [];
  const tail = {
    head: [0, 0.11, 0.03],
    handL: [0, -0.03, 0.04],
    handR: [0, -0.03, 0.04],
    footL: [0, -0.02, 0.16],
    footR: [0, -0.02, 0.16],
  };
  for (const s of ['L', 'R']) {
    for (let i = 0; i < 4; i++) tail[`f${s}${i}`] = [0, -0.058, 0.012];
    tail['thumb' + s] = [(s === 'L' ? -1 : 1) * 0.04, -0.028, 0.02];
  }
  const child = {};
  for (const [name, par] of H) {
    if (!par) continue;
    if (!child[par]) child[par] = name;
  }
  // spine uses the upward child, not the shoulder
  child.thoracic = 'neck';
  child.pelvis = 'lumbar';
  const sig = {
    pelvis: 0.055, lumbar: 0.05, thoracic: 0.055, neck: 0.035, head: 0.045,
    shoulderL: 0.045, shoulderR: 0.045, elbowL: 0.028, elbowR: 0.028,
    wristL: 0.022, wristR: 0.022, handL: 0.022, handR: 0.022,
    hipL: 0.05, hipR: 0.05, kneeL: 0.026, kneeR: 0.026,
    ankleL: 0.024, ankleR: 0.024, footL: 0.03, footR: 0.03,
  };
  const sideOf = (name) => name.endsWith('L') ? 'L' : name.endsWith('R') ? 'R' : name.includes('L') ? 'L' : name.includes('R') ? 'R' : null;
  const armName = (name) => /^(elbow|wrist|hand|thumb)/.test(name) || /^f[LR]/.test(name);
  const wp = (name) => {
    if (!armName(name)) return W[name];
    const s = sideOf(name);
    const p = W[name];
    return abduct(p[0], p[1], p[2], s);
  };
  for (const [name] of H) {
    const A = name.startsWith('shoulder') ? W[name] : wp(name);
    let B;
    if (tail[name]) {
      const t = tail[name];
      const tip = [W[name][0] + t[0], W[name][1] + t[1], W[name][2] + t[2]];
      B = armName(name) ? abduct(tip[0], tip[1], tip[2], sideOf(name)) : tip;
    } else if (child[name]) B = wp(child[name]);
    else B = [A[0], A[1] + 0.04, A[2]];
    const finger = /^f[LR]\d/.test(name) || name.startsWith('thumb');
    const rad = {
      pelvis: 0.14, lumbar: 0.13, thoracic: 0.17, neck: 0.055, head: 0.11,
      shoulderL: 0.075, shoulderR: 0.075, elbowL: 0.05, elbowR: 0.05,
      wristL: 0.04, wristR: 0.04, handL: 0.045, handR: 0.045,
      hipL: 0.09, hipR: 0.09, kneeL: 0.055, kneeR: 0.055,
      ankleL: 0.05, ankleR: 0.05, footL: 0.055, footR: 0.055,
    };
    segs.push({
      name, i: segs.length, ax: A[0], ay: A[1], az: A[2], bx: B[0], by: B[1], bz: B[2],
      sig: finger ? 0.014 : (sig[name] || 0.04),
      radius: finger ? 0.014 : (rad[name] || 0.05),
    });
  }
  return segs;
}

const SEGS = segments();
const BONE_INDEX = {};
SEGS.forEach((s, i) => { BONE_INDEX[s.name] = i; });

function skinWeights(pos) {
  const n = pos.length / 3;
  const index = new Uint16Array(n * 4);
  const weight = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2];
    const pairs = [];
    const armBone = (n) => n.startsWith('shoulder') || n.startsWith('elbow') || n.startsWith('wrist') || n.startsWith('hand') || n.startsWith('thumb') || /^f[LR]\d/.test(n);
    const legBone = (n) => n.startsWith('hip') || n.startsWith('knee') || n.startsWith('ankle') || n.startsWith('foot');
    for (let s = 0; s < SEGS.length; s++) {
      const g = SEGS[s];
      const d = sdCap(px, py, pz, g.ax, g.ay, g.az, g.bx, g.by, g.bz, 0);
      const w = Math.exp(-(d * d) / (2 * g.sig * g.sig));
      pairs.push([w, s, d]);
    }
    // A surface point belongs to a bone only if it sits inside that limb's radius.
    // Otherwise the hanging arm "steals" the waist, and lifting the arm tears a fin.
    const inArm = pairs.some((p) => armBone(SEGS[p[1]].name) && p[2] < SEGS[p[1]].radius);
    const inLeg = pairs.some((p) => legBone(SEGS[p[1]].name) && p[2] < SEGS[p[1]].radius);
    const eligible = pairs.filter((p) => {
      const n = SEGS[p[1]].name;
      if (inArm && legBone(n)) return false;
      if (inLeg && !inArm && armBone(n)) return false;
      return p[2] < SEGS[p[1]].radius + 0.025;
    });
    const pool = eligible.length ? eligible : [pairs.slice().sort((a, b) => a[2] - b[2])[0]];
    const use = (pool.length ? pool : [pairs[0]]).slice(0, 4);
    use.sort((a, b) => b[0] - a[0]);
    let sum = 0;
    for (let k = 0; k < use.length; k++) sum += use[k][0];
    if (sum < 1e-8) { index[v * 4] = use[0][1]; weight[v * 4] = 1; continue; }
    for (let k = 0; k < use.length; k++) {
      index[v * 4 + k] = use[k][1];
      weight[v * 4 + k] = use[k][0] / sum;
    }
  }
  return { index, weight };
}

function headWeights(count) {
  const index = new Uint16Array(count * 4);
  const weight = new Float32Array(count * 4);
  const hi = BONE_INDEX.head;
  const ni = BONE_INDEX.neck;
  for (let v = 0; v < count; v++) {
    index[v * 4] = hi;
    weight[v * 4] = 1;
    index[v * 4 + 1] = ni;
  }
  return { index, weight };
}

function uvsFor(pos) {
  const uv = new Float32Array(pos.length / 3 * 2);
  for (let i = 0; i < pos.length / 3; i++) {
    uv[i * 2] = pos[i * 3] * 4.2 + pos[i * 3 + 2] * 1.5;
    uv[i * 2 + 1] = pos[i * 3 + 1] * 3.1;
  }
  return uv;
}

function colorsFor(pos, paint) {
  const c = new Float32Array(pos.length);
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let r = 1, g = 1, b = 1;
    paint(x, y, z, (rr, gg, bb) => { r = rr; g = gg; b = bb; });
    c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b;
  }
  return c;
}

function toGeometry(pos, idx, skin, color) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(skin.index, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(skin.weight, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(uvsFor(pos), 2));
  if (color) g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

function clothFrom(pos, idx, skin) {
  const inflated = new Float32Array(pos);
  const n = pos.length / 3;
  const kind = new Uint8Array(n); // 0 skin, 1 rash, 2 shorts
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const hand = y < -0.1 && Math.abs(x) > 0.16;
    const neck = y > 0.54 && Math.abs(x) < 0.07;
    const leg = y < -0.32;
    const shorts = y <= 0.02 && y >= -0.36 && Math.abs(x) < 0.22 && Math.abs(x) > 0.06 && z > -0.1;
    const arm = Math.abs(x) > 0.1 && y < 0.56 && y > -0.12;
    const torso = y > -0.02 && y < 0.54 && Math.abs(x) < 0.2;
    if (hand || neck || (leg && !shorts)) kind[i] = 0;
    else if (shorts && !torso) kind[i] = 2;
    else if (torso || arm) kind[i] = 1;
  }
  // inflate cloth verts along a cheap normal from neighbors later; use a fixed outward bias first
  const geoN = new THREE.BufferGeometry();
  geoN.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geoN.setIndex(new THREE.BufferAttribute(idx, 1));
  geoN.computeVertexNormals();
  const nm = geoN.attributes.normal.array;
  for (let i = 0; i < n; i++) {
    if (!kind[i]) continue;
    const lift = kind[i] === 2 ? 0.0045 : 0.0035;
    inflated[i * 3] += nm[i * 3] * lift;
    inflated[i * 3 + 1] += nm[i * 3 + 1] * lift;
    inflated[i * 3 + 2] += nm[i * 3 + 2] * lift;
  }
  const keep = [];
  const rash = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const k = kind[a] && kind[b] && kind[c];
    if (!k) continue;
    keep.push(a, b, c);
    if (kind[a] === 1 && kind[b] === 1 && kind[c] === 1) rash.push(1);
    else rash.push(0);
  }
  const color = new Float32Array(inflated.length);
  color.fill(1);
  for (let i = 0; i < n; i++) {
    if (kind[i] === 2) {
      color[i * 3] = 0.55; color[i * 3 + 1] = 0.55; color[i * 3 + 2] = 0.62;
      continue;
    }
    if (kind[i] !== 1) continue;
    const y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    // collar, cuff, and a chest panel read lighter than the body of the rashguard
    if (y > 0.42 || y < -0.05) {
      color[i * 3] = color[i * 3 + 1] = color[i * 3 + 2] = 1.45;
    } else if (z > 0.05 && y > 0.26 && y < 0.44 && Math.abs(pos[i * 3]) < 0.08) {
      color[i * 3] = color[i * 3 + 1] = color[i * 3 + 2] = 1.2;
    }
  }
  return { pos: inflated, idx: Uint32Array.from(keep), skin, color, kind };
}

function pickProbes(pos, skin) {
  const n = pos.length / 3;
  const buckets = {};
  const add = (name, i) => {
    (buckets[name] || (buckets[name] = [])).push(i);
  };
  const primary = (v) => {
    let b = 0, w = -1;
    for (let k = 0; k < 4; k++) if (skin.weight[v * 4 + k] > w) { w = skin.weight[v * 4 + k]; b = skin.index[v * 4 + k]; }
    return SEGS[b].name;
  };
  for (let i = 0; i < n; i++) {
    const name = primary(i);
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (name === 'footL' && y < W.footL[1]) add('soleL', i);
    if (name === 'footR' && y < W.footR[1]) add('soleR', i);
    if ((name === 'kneeL' || name === 'hipL') && Math.hypot(x - W.kneeL[0], y - W.kneeL[1], z - W.kneeL[2]) < 0.07) add('kneelL', i);
    if ((name === 'kneeR' || name === 'hipR') && Math.hypot(x - W.kneeR[0], y - W.kneeR[1], z - W.kneeR[2]) < 0.07) add('kneelR', i);
    if (name === 'kneeL' && y < W.kneeL[1] && y > W.ankleL[1] + 0.05) add('shinL', i);
    if (name === 'kneeR' && y < W.kneeR[1] && y > W.ankleR[1] + 0.05) add('shinR', i);
    if ((name === 'handL' || name.startsWith('fL') || name === 'thumbL') && z > W.handL[2]) add('palmL', i);
    if ((name === 'handR' || name.startsWith('fR') || name === 'thumbR') && z > W.handR[2]) add('palmR', i);
    if (name === 'pelvis' && y < 0.02 && z < 0.02) add('seat', i);
    if (name === 'pelvis' && x < -0.06) add('hipSideL', i);
    if (name === 'pelvis' && x > 0.06) add('hipSideR', i);
    if ((name === 'thoracic' || name === 'lumbar') && z < 0) add('back', i);
    if (name === 'thoracic' && x < -0.04 && z < 0.02) add('scapL', i);
    if (name === 'thoracic' && x > 0.04 && z < 0.02) add('scapR', i);
    if (i % 37 === 0) add('hull', i);
  }
  add('hull', 0);
  return buckets;
}

function orientOutward(pos, idx) {
  // Flip if the average normal points inward (volume centroid vs triangle normals).
  let cx = 0, cy = 0, cz = 0;
  const n = pos.length / 3;
  for (let i = 0; i < n; i++) { cx += pos[i * 3]; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; }
  cx /= n; cy /= n; cz /= n;
  let acc = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
    const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
    const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    const mx = (pos[a] + pos[b] + pos[c]) / 3 - cx;
    const my = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - cy;
    const mz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - cz;
    acc += nx * mx + ny * my + nz * mz;
  }
  if (acc < 0) {
    for (let t = 0; t < idx.length; t += 3) {
      const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s;
    }
  }
}

let CACHE = null;

export function getFigureTemplate() {
  if (CACHE) return CACHE;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const body = march((x, y, z) => field(x, y, z, BODY), [-0.42, -1.05, -0.24], [0.42, 0.58, 0.34], 0.012);
  smoothMesh(body.pos, body.idx, 3, 0.5);
  orientOutward(body.pos, body.idx);
  const skinW = skinWeights(body.pos);
  const cloth = clothFrom(body.pos, body.idx, skinW);

  const head = march(headField, [-0.13, 0.47, -0.12], [0.13, 0.84, 0.14], 0.0046);
  smoothMesh(head.pos, head.idx, 2, 0.35);
  orientOutward(head.pos, head.idx);
  const headSkin = headWeights(head.pos.length / 3);
  // blend the lower neck of the head mesh toward the neck bone so it meets the torso
  for (let i = 0; i < head.pos.length / 3; i++) {
    const y = head.pos[i * 3 + 1];
    if (y < 0.58) {
      const u = Math.max(0, Math.min(1, (0.58 - y) / 0.1));
      headSkin.weight[i * 4] = 1 - u;
      headSkin.weight[i * 4 + 1] = u;
      headSkin.index[i * 4] = BONE_INDEX.head;
      headSkin.index[i * 4 + 1] = BONE_INDEX.neck;
    }
  }
  const headColor = colorsFor(head.pos, (x, y, z, set) => {
    const lip = Math.hypot(x / 0.03, (y - 0.586) / 0.012, (z - 0.078) / 0.016);
    const cheek = Math.hypot((Math.abs(x) - 0.04) / 0.025, (y - 0.62) / 0.02, (z - 0.05) / 0.02);
    if (lip < 1) set(1.18, 0.72, 0.68);
    else if (cheek < 1) set(1.08, 0.9, 0.86);
    else if (y > 0.7 && z < 0.02) set(0.92, 0.88, 0.86);
    else set(1, 0.97, 0.94);
  });

  const hair = march(hairField, [-0.14, 0.58, -0.14], [0.14, 0.86, 0.08], 0.007);
  if (hair.idx.length) {
    smoothMesh(hair.pos, hair.idx, 1, 0.4);
    orientOutward(hair.pos, hair.idx);
  }

  const probes = pickProbes(body.pos, skinW);
  // head back probes
  const headBack = [];
  for (let i = 0; i < head.pos.length / 3; i++) {
    if (head.pos[i * 3 + 2] < 0.01 && head.pos[i * 3 + 1] > 0.6) headBack.push(i);
  }
  probes.headBack = headBack;

  const skinGeo = toGeometry(body.pos, body.idx, skinW, null);
  const clothGeo = toGeometry(cloth.pos, cloth.idx, cloth.skin, cloth.color);
  const headGeo = toGeometry(head.pos, head.idx, headSkin, headColor);
  const hairGeo = hair.idx.length ? toGeometry(hair.pos, hair.idx, headWeights(hair.pos.length / 3), null) : null;

  CACHE = {
    skinGeo, clothGeo, headGeo, hairGeo,
    probes,
    headProbePos: head.pos,
    headProbeIndex: headSkin.index,
    headProbeWeight: headSkin.weight,
    boneNames: SEGS.map((s) => s.name),
    hierarchy: H,
    eyeLocal: [
      [-0.033 - W.head[0], 0.648 - W.head[1], 0.082 - W.head[2]],
      [0.033 - W.head[0], 0.648 - W.head[1], 0.082 - W.head[2]],
    ],
  };
  const dt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  CACHE.ms = dt;
  return CACHE;
}

export const BONE_NAMES = () => getFigureTemplate().boneNames;
