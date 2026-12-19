// Mesh-fitted collision volumes and a contact solver for the two athletes.
// Torso and head use oriented boxes measured from athlete.glb. Limbs use
// capsules. The volumes contain the skinned surface, including box corners.
// The solver keeps grappling contact: limbs extract along their joints,
// roots move only as far as the remaining overlap requires, then settle
// back toward the authored spacing while the surfaces still clear.

import * as THREE from 'three';

const PAD = 0.01;
const STOP = 0.0015;

const CAPSULES = [
  { name: 'neck', a: 'neck', b: 'Head', bones: ['neck'], core: true },
  { name: 'uarmL', a: 'LeftArm', b: 'LeftForeArm', bones: ['LeftArm'], limb: 'shoulderL', hinge: 'LeftForeArm' },
  { name: 'uarmR', a: 'RightArm', b: 'RightForeArm', bones: ['RightArm'], limb: 'shoulderR', hinge: 'RightForeArm' },
  { name: 'farmL', a: 'LeftForeArm', b: 'LeftHand', bones: ['LeftForeArm'], limb: 'shoulderL', hinge: 'LeftForeArm' },
  { name: 'farmR', a: 'RightForeArm', b: 'RightHand', bones: ['RightForeArm'], limb: 'shoulderR', hinge: 'RightForeArm' },
  { name: 'thighL', a: 'LeftUpLeg', b: 'LeftLeg', bones: ['LeftUpLeg'], limb: 'hipL', hinge: 'LeftLeg', shaft: true },
  { name: 'thighR', a: 'RightUpLeg', b: 'RightLeg', bones: ['RightUpLeg'], limb: 'hipR', hinge: 'RightLeg', shaft: true },
  { name: 'calfL', a: 'LeftLeg', b: 'LeftFoot', bones: ['LeftLeg'], limb: 'hipL', hinge: 'LeftLeg' },
  { name: 'calfR', a: 'RightLeg', b: 'RightFoot', bones: ['RightLeg'], limb: 'hipR', hinge: 'RightLeg' },
  { name: 'footL', a: 'LeftFoot', b: 'LeftToeBase', bones: ['LeftFoot', 'LeftToeBase'], limb: 'hipL', hinge: 'LeftLeg' },
  { name: 'footR', a: 'RightFoot', b: 'RightToeBase', bones: ['RightFoot', 'RightToeBase'], limb: 'hipR', hinge: 'RightLeg' },
];

const SPHERES = [
  { name: 'handL', bone: 'LeftHand', bones: ['LeftHand'], limb: 'shoulderL', hinge: 'LeftForeArm' },
  { name: 'handR', bone: 'RightHand', bones: ['RightHand'], limb: 'shoulderR', hinge: 'RightForeArm' },
  { name: 'toeL', bone: 'LeftToeBase', bones: ['LeftToeBase'], limb: 'hipL', hinge: 'LeftLeg' },
  { name: 'toeR', bone: 'RightToeBase', bones: ['RightToeBase'], limb: 'hipR', hinge: 'RightLeg' },
];

const BOXES = [
  { name: 'pelvis', bone: 'Hips', bones: ['Hips'], hipFlesh: ['LeftUpLeg', 'RightUpLeg'], core: true },
  { name: 'abdomen', bone: 'Spine02', bones: ['Spine02', 'Spine01'], core: true },
  { name: 'chest', bone: 'Spine', bones: ['Spine', 'LeftShoulder', 'RightShoulder', 'neck'], core: true },
  { name: 'head', bone: 'Head', bones: ['Head', 'head_end', 'headfront'], core: true },
];

let FIT = null;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _inv = new THREE.Matrix4();
const _axesA = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _axesB = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

function distPointSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const ab2 = abx * abx + aby * aby + abz * abz;
  let t = ab2 < 1e-12 ? 0 : (apx * abx + apy * aby + apz * abz) / ab2;
  t = Math.max(0, Math.min(1, t));
  return { d: Math.hypot(px - (ax + abx * t), py - (ay + aby * t), pz - (az + abz * t)), t };
}

export function fitCollision(mesh) {
  mesh.updateMatrixWorld(true);
  const bones = mesh.skeleton.bones;
  const byName = {};
  for (const b of bones) byName[b.name] = b;
  const pos = mesh.geometry.attributes.position;
  const si = mesh.geometry.attributes.skinIndex;
  const sw = mesh.geometry.attributes.skinWeight;
  const buckets = {};
  const world = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    let best = 0;
    let bi = 0;
    const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
    const is = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
    for (let k = 0; k < 4; k++) if (ws[k] > best) { best = ws[k]; bi = is[k] | 0; }
    const name = bones[bi]?.name;
    if (!name) continue;
    world.fromBufferAttribute(pos, i);
    mesh.localToWorld(world);
    (buckets[name] || (buckets[name] = [])).push(world.x, world.y, world.z);
  }

  const hips = byName.Hips.getWorldPosition(new THREE.Vector3());
  const capsules = {};
  for (const def of CAPSULES) {
    const a = byName[def.a].getWorldPosition(new THREE.Vector3());
    const b = byName[def.b].getWorldPosition(new THREE.Vector3());
    let maxR = 0.03;
    for (const boneName of def.bones) {
      const arr = buckets[boneName] || [];
      for (let i = 0; i < arr.length; i += 3) {
        const hit = distPointSegment(arr[i], arr[i + 1], arr[i + 2], a.x, a.y, a.z, b.x, b.y, b.z);
        // A single max radius is set by the widest station. Keep it, then
        // worldVolumes rebuilds thighs as a short chain so the hip does not
        // inflate the whole leg. The stored value remains the fallback.
        // Proximal thigh flesh is covered by the pelvis box, so the leg
        // capsule is not inflated to the width of the hip.
        if (def.shaft && hit.t < 0.24) continue;
        if (hit.d > maxR) maxR = hit.d;
      }
    }
    capsules[def.name] = maxR + PAD;
  }

  const spheres = {};
  for (const def of SPHERES) {
    const arr = buckets[def.bone] || [];
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (let i = 0; i < arr.length; i += 3) { cx += arr[i]; cy += arr[i + 1]; cz += arr[i + 2]; n++; }
    n = Math.max(1, n);
    cx /= n; cy /= n; cz /= n;
    let maxR = 0.03;
    for (let i = 0; i < arr.length; i += 3) {
      maxR = Math.max(maxR, Math.hypot(arr[i] - cx, arr[i + 1] - cy, arr[i + 2] - cz));
    }
    const bone = byName[def.bone];
    const local = new THREE.Vector3(cx, cy, cz).applyMatrix4(bone.matrixWorld.clone().invert());
    spheres[def.name] = { local: local.toArray(), r: maxR + PAD };
  }

  const boxes = {};
  for (const def of BOXES) {
    const bone = byName[def.bone];
    const inv = bone.matrixWorld.clone().invert();
    const pts = [];
    const take = (boneName, pred) => {
      const arr = buckets[boneName] || [];
      for (let i = 0; i < arr.length; i += 3) {
        if (pred && !pred(arr[i], arr[i + 1], arr[i + 2])) continue;
        pts.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]).applyMatrix4(inv));
      }
    };
    for (const boneName of def.bones) take(boneName);
    if (def.hipFlesh) {
      for (const boneName of def.hipFlesh) {
        take(boneName, (x, y, z) => Math.hypot(x - hips.x, y - hips.y, z - hips.z) < 0.16);
      }
    }
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
    }
    boxes[def.name] = {
      center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
      half: [(maxX - minX) / 2 + PAD, (maxY - minY) / 2 + PAD, (maxZ - minZ) / 2 + PAD],
    };
  }

  FIT = { capsules, spheres, boxes };
  return FIT;
}

export function fittedVolumes() {
  return FIT;
}

function bonePos(avatar, name, out) {
  return avatar.skeleton[name].getWorldPosition(out);
}

export function worldVolumes(avatar) {
  if (!FIT) throw new Error('fitCollision() before worldVolumes');
  const out = [];
  for (const def of CAPSULES) {
    out.push({
      kind: 'capsule', name: def.name,
      a: bonePos(avatar, def.a, new THREE.Vector3()),
      b: bonePos(avatar, def.b, new THREE.Vector3()),
      r: FIT.capsules[def.name],
      core: !!def.core, limb: def.limb || null, hinge: def.hinge || null,
    });
  }
  for (const def of SPHERES) {
    const bone = avatar.skeleton[def.bone];
    const local = FIT.spheres[def.name].local;
    const c = new THREE.Vector3(local[0], local[1], local[2]);
    bone.localToWorld(c);
    out.push({
      kind: 'sphere', name: def.name, c, r: FIT.spheres[def.name].r,
      core: false, limb: def.limb, hinge: def.hinge,
    });
  }
  for (const def of BOXES) {
    const bone = avatar.skeleton[def.bone];
    const fit = FIT.boxes[def.name];
    const c = new THREE.Vector3(fit.center[0], fit.center[1], fit.center[2]);
    bone.localToWorld(c);
    out.push({
      kind: 'box', name: def.name, c,
      q: bone.getWorldQuaternion(new THREE.Quaternion()),
      hx: fit.half[0], hy: fit.half[1], hz: fit.half[2],
      core: true, limb: null,
    });
  }
  return out;
}

function closestOnSegment(p, a, b, out) {
  _v.subVectors(b, a);
  const ab2 = _v.lengthSq();
  let t = ab2 < 1e-12 ? 0 : _v2.subVectors(p, a).dot(_v) / ab2;
  t = Math.max(0, Math.min(1, t));
  return out.copy(a).addScaledVector(_v, t);
}

function segmentDistance(a0, a1, b0, b1, ca, cb) {
  _v.subVectors(a1, a0);
  _v2.subVectors(b1, b0);
  const w = new THREE.Vector3().subVectors(a0, b0);
  const A = _v.dot(_v);
  const B = _v.dot(_v2);
  const C = _v2.dot(_v2);
  const D = _v.dot(w);
  const E = _v2.dot(w);
  const denom = A * C - B * B;
  let sN, sD = denom, tN, tD = denom;
  const EPS = 1e-8;
  if (denom < EPS) { sN = 0; sD = 1; tN = E; tD = C; }
  else {
    sN = B * E - C * D;
    tN = A * E - B * D;
    if (sN < 0) { sN = 0; tN = E; tD = C; }
    else if (sN > sD) { sN = sD; tN = E + B; tD = C; }
  }
  if (tN < 0) {
    tN = 0;
    if (-D < 0) sN = 0;
    else if (-D > A) sN = sD;
    else { sN = -D; sD = A; }
  } else if (tN > tD) {
    tN = tD;
    if (-D + B < 0) sN = 0;
    else if (-D + B > A) sN = sD;
    else { sN = -D + B; sD = A; }
  }
  const sc = Math.abs(sN) < EPS ? 0 : sN / sD;
  const tc = Math.abs(tN) < EPS ? 0 : tN / tD;
  ca.copy(a0).addScaledVector(_v, sc);
  cb.copy(b0).addScaledVector(_v2, tc);
  return ca.distanceTo(cb);
}

function boxLocal(p, box, out) {
  _inv.compose(box.c, box.q, _v.set(1, 1, 1)).invert();
  return out.copy(p).applyMatrix4(_inv);
}

function boxSDF(p, box) {
  boxLocal(p, box, _c);
  const qx = Math.abs(_c.x) - box.hx;
  const qy = Math.abs(_c.y) - box.hy;
  const qz = Math.abs(_c.z) - box.hz;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  const outside = Math.hypot(ox, oy, oz);
  const inside = Math.min(Math.max(qx, qy, qz), 0);
  return outside + inside;
}

function boxNormal(p, box, out) {
  boxLocal(p, box, _c);
  const qx = Math.abs(_c.x) - box.hx;
  const qy = Math.abs(_c.y) - box.hy;
  const qz = Math.abs(_c.z) - box.hz;
  if (qx > 0 || qy > 0 || qz > 0) {
    _n.set(
      _c.x > 0 ? Math.max(qx, 0) : -Math.max(qx, 0),
      _c.y > 0 ? Math.max(qy, 0) : -Math.max(qy, 0),
      _c.z > 0 ? Math.max(qz, 0) : -Math.max(qz, 0),
    );
  } else if (qx > qy && qx > qz) _n.set(Math.sign(_c.x) || 1, 0, 0);
  else if (qy > qz) _n.set(0, Math.sign(_c.y) || 1, 0);
  else _n.set(0, 0, Math.sign(_c.z) || 1);
  if (_n.lengthSq() < 1e-10) _n.set(0, 1, 0);
  return out.copy(_n).normalize().applyQuaternion(box.q);
}

function fillAxes(box, axes) {
  axes[0].set(1, 0, 0).applyQuaternion(box.q);
  axes[1].set(0, 1, 0).applyQuaternion(box.q);
  axes[2].set(0, 0, 1).applyQuaternion(box.q);
}

function projectBox(box, axes, axis) {
  return Math.abs(axes[0].dot(axis)) * box.hx
    + Math.abs(axes[1].dot(axis)) * box.hy
    + Math.abs(axes[2].dot(axis)) * box.hz;
}

function hitBoxes(a, b) {
  fillAxes(a, _axesA);
  fillAxes(b, _axesB);
  const d = _v.subVectors(b.c, a.c);
  let best = Infinity;
  let nx = 1, ny = 0, nz = 0;
  const consider = (axis) => {
    if (axis.lengthSq() < 1e-8) return true;
    axis.normalize();
    const overlap = projectBox(a, _axesA, axis) + projectBox(b, _axesB, axis) - Math.abs(d.dot(axis));
    if (overlap < best) {
      best = overlap;
      const sign = d.dot(axis) < 0 ? -1 : 1;
      nx = axis.x * sign; ny = axis.y * sign; nz = axis.z * sign;
    }
    return overlap > 0;
  };
  for (let i = 0; i < 3; i++) if (!consider(_axesA[i].clone())) return { pen: best, nx, ny, nz };
  for (let i = 0; i < 3; i++) if (!consider(_axesB[i].clone())) return { pen: best, nx, ny, nz };
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (!consider(new THREE.Vector3().crossVectors(_axesA[i], _axesB[j]))) return { pen: best, nx, ny, nz };
    }
  }
  return { pen: best, nx, ny, nz };
}

function capsuleOf(v) {
  return v.kind === 'sphere' ? { a: v.c, b: v.c, r: v.r } : { a: v.a, b: v.b, r: v.r };
}

function hitCapsuleBox(capV, box, capIsA) {
  const cap = capsuleOf(capV);
  let best = Infinity;
  let bestP = cap.a;
  for (let i = 0; i <= 10; i++) {
    _v.copy(cap.a).lerp(cap.b, i / 10);
    const sdf = boxSDF(_v, box);
    if (sdf < best) { best = sdf; bestP = _v.clone(); }
  }
  const pen = cap.r - best;
  boxNormal(bestP, box, _n);
  // _n points out of the box. Normal is from A toward B.
  if (capIsA) return { pen, nx: _n.x, ny: _n.y, nz: _n.z };
  return { pen, nx: -_n.x, ny: -_n.y, nz: -_n.z };
}

function hitVolumes(va, vb) {
  if (va.kind === 'box' && vb.kind === 'box') return hitBoxes(va, vb);
  if (va.kind !== 'box' && vb.kind !== 'box') {
    const A = capsuleOf(va);
    const B = capsuleOf(vb);
    const ca = new THREE.Vector3();
    const cb = new THREE.Vector3();
    const dist = segmentDistance(A.a, A.b, B.a, B.b, ca, cb);
    const pen = A.r + B.r - dist;
    _n.subVectors(cb, ca);
    if (_n.lengthSq() < 1e-10) _n.subVectors(B.a, A.a);
    if (_n.lengthSq() < 1e-10) _n.set(1, 0, 0);
    _n.normalize();
    return { pen, nx: _n.x, ny: _n.y, nz: _n.z };
  }
  if (va.kind === 'box') return hitCapsuleBox(vb, va, false);
  return hitCapsuleBox(va, vb, true);
}

function collectHits(A, B) {
  const hits = [];
  for (const va of A) {
    for (const vb of B) {
      const h = hitVolumes(va, vb);
      if (h.pen > STOP) hits.push({ va, vb, ...h });
    }
  }
  hits.sort((a, b) => b.pen - a.pen);
  return hits;
}

function snapshot(avatar) {
  const quats = {};
  for (const [name, bone] of Object.entries(avatar.skeleton)) quats[name] = bone.quaternion.clone();
  avatar._authored = {
    quats,
    x: avatar.root.position.x,
    y: avatar.root.position.y,
    z: avatar.root.position.z,
  };
}

function quatAngle(a, b) {
  return 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
}

function keepAboveMat(avatar) {
  const low = avatar.lowest();
  if (Number.isFinite(low) && low < 0.004) {
    avatar.root.position.y += 0.004 - low;
    avatar.root.updateMatrixWorld(true);
  }
}

function settleToAuthored(avatar) {
  const target = avatar._authored?.y ?? avatar.root.position.y;
  if (avatar.root.position.y > target + 0.001) {
    avatar.root.position.y = target;
    avatar.root.updateMatrixWorld(true);
  }
  keepAboveMat(avatar);
}

function tryLimbNudge(avatar, other, hit, mineIsA) {
  const vol = mineIsA ? hit.va : hit.vb;
  if (!vol.limb) return false;
  const proxName = {
    shoulderL: 'LeftArm', shoulderR: 'RightArm', hipL: 'LeftUpLeg', hipR: 'RightUpLeg',
  }[vol.limb];
  const prox = avatar.skeleton[proxName];
  const hinge = vol.hinge ? avatar.skeleton[vol.hinge] : null;
  if (!prox) return false;

  const outward = new THREE.Vector3(
    mineIsA ? -hit.nx : hit.nx,
    mineIsA ? -hit.ny : hit.ny,
    mineIsA ? -hit.nz : hit.nz,
  );
  if (outward.lengthSq() < 1e-8) return false;
  outward.normalize();

  const before = hit.pen;
  const savedProx = prox.quaternion.clone();
  const savedHinge = hinge ? hinge.quaternion.clone() : null;
  const authoredProx = avatar._authored.quats[proxName];
  const authoredHinge = hinge ? avatar._authored.quats[vol.hinge] : null;

  let best = before;
  let bestProx = null;
  let bestHinge = null;

  const consider = () => {
    avatar.root.updateMatrixWorld(true);
    const vols = worldVolumes(avatar);
    const otherVols = worldVolumes(other);
    let pen = 0;
    const mine = vols.find((v) => v.name === vol.name);
    for (const ov of otherVols) {
      const h = hitVolumes(mine, ov);
      if (h.pen > pen) pen = h.pen;
    }
    return pen;
  };

  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), outward.clone()];
  for (const axis of axes) {
    for (const ang of [0.12, -0.12, 0.24, -0.24, 0.40, -0.40, 0.55, -0.55]) {
      prox.quaternion.copy(savedProx);
      prox.quaternion.premultiply(_q.setFromAxisAngle(axis.clone().normalize(), ang));
      if (authoredProx && quatAngle(prox.quaternion, authoredProx) > 0.62) continue;
      const pen = consider();
      if (pen < best - 0.001) {
        best = pen;
        bestProx = prox.quaternion.clone();
        bestHinge = hinge ? hinge.quaternion.clone() : null;
      }
    }
  }
  prox.quaternion.copy(savedProx);

  if (hinge) {
    for (const ang of [0.12, 0.22, 0.34, -0.08]) {
      hinge.quaternion.copy(savedHinge);
      hinge.quaternion.premultiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang));
      if (authoredHinge && quatAngle(hinge.quaternion, authoredHinge) > 0.5) continue;
      const pen = consider();
      if (pen < best - 0.001) {
        best = pen;
        bestHinge = hinge.quaternion.clone();
        bestProx = prox.quaternion.clone();
      }
    }
    hinge.quaternion.copy(savedHinge);
  }

  prox.quaternion.copy(savedProx);
  if (hinge) hinge.quaternion.copy(savedHinge);
  if (best < before - 0.001 && bestProx) {
    prox.quaternion.copy(bestProx);
    if (hinge && bestHinge) hinge.quaternion.copy(bestHinge);
    avatar.root.updateMatrixWorld(true);
    return true;
  }
  avatar.root.updateMatrixWorld(true);
  return false;
}

function shiftRoots(avatarA, avatarB, nx, ny, nz, distance) {
  const before = measureOverlap(avatarA, avatarB).maxPen;
  const saved = {
    ax: avatarA.root.position.x, ay: avatarA.root.position.y, az: avatarA.root.position.z,
    bx: avatarB.root.position.x, by: avatarB.root.position.y, bz: avatarB.root.position.z,
  };
  const pelvisA = avatarA.skeleton.Hips.getWorldPosition(new THREE.Vector3());
  const pelvisB = avatarB.skeleton.Hips.getWorldPosition(new THREE.Vector3());
  const aGround = avatarA.lowest() < 0.045;
  const bGround = avatarB.lowest() < 0.045;
  // Stacked pins separate mostly upward. A sideways shove walks the pin off the body.
  const stacked = Math.abs(ny) > 0.55;
  let dyA = -ny * distance * (stacked ? 0.15 : 0.5);
  let dyB = ny * distance * (stacked ? 0.85 : 0.5);
  // The athlete already on the mat stays there. The free athlete takes the lift.
  if (aGround && !bGround) { dyB += dyA; dyA = 0; }
  else if (bGround && !aGround) { dyA += dyB; dyB = 0; }
  else {
    const aLower = pelvisA.y <= pelvisB.y;
    if (aLower && dyA < 0) { dyB -= dyA; dyA = 0; }
    if (!aLower && dyB < 0) { dyA -= dyB; dyB = 0; }
  }
  if (aGround && dyA > 0.0 && !bGround) dyA = 0;
  if (bGround && dyB > 0.0 && !aGround) dyB = 0;
  const hx = nx * distance * (stacked ? 0.2 : 0.5);
  const hz = nz * distance * (stacked ? 0.2 : 0.5);
  avatarA.root.position.x -= hx;
  avatarA.root.position.z -= hz;
  avatarA.root.position.y += dyA;
  avatarB.root.position.x += hx;
  avatarB.root.position.z += hz;
  avatarB.root.position.y += dyB;
  avatarA.root.updateMatrixWorld(true);
  avatarB.root.updateMatrixWorld(true);
  keepAboveMat(avatarA);
  keepAboveMat(avatarB);
  const after = measureOverlap(avatarA, avatarB).maxPen;
  if (after > before + 0.001) {
    avatarA.root.position.set(saved.ax, saved.ay, saved.az);
    avatarB.root.position.set(saved.bx, saved.by, saved.bz);
    avatarA.root.updateMatrixWorld(true);
    avatarB.root.updateMatrixWorld(true);
  }
}

function pullBack(avatarA, avatarB) {
  const ax = avatarA._authored, bx = avatarB._authored;
  if (!ax || !bx) return;
  for (let i = 0; i < 6; i++) {
    const sax = avatarA.root.position.x, saz = avatarA.root.position.z, say = avatarA.root.position.y;
    const sbx = avatarB.root.position.x, sbz = avatarB.root.position.z, sby = avatarB.root.position.y;
    avatarA.root.position.x += (ax.x - sax) * 0.35;
    avatarA.root.position.z += (ax.z - saz) * 0.35;
    avatarB.root.position.x += (bx.x - sbx) * 0.35;
    avatarB.root.position.z += (bx.z - sbz) * 0.35;
    if (say > ax.y) avatarA.root.position.y += (ax.y - say) * 0.35;
    if (sby > bx.y) avatarB.root.position.y += (bx.y - sby) * 0.35;
    avatarA.root.updateMatrixWorld(true);
    avatarB.root.updateMatrixWorld(true);
    keepAboveMat(avatarA);
    keepAboveMat(avatarB);
    const hits = collectHits(worldVolumes(avatarA), worldVolumes(avatarB));
    if (hits.length && hits[0].pen > 0.004) {
      avatarA.root.position.set(sax, say, saz);
      avatarB.root.position.set(sbx, sby, sbz);
      avatarA.root.updateMatrixWorld(true);
      avatarB.root.updateMatrixWorld(true);
      break;
    }
  }
}

function untangleLimbs(avatar, other) {
  const mine = worldVolumes(avatar);
  const theirs = worldVolumes(other).filter((v) => v.core);
  for (const vol of mine) {
    if (!vol.limb) continue;
    const tip = vol.kind === 'sphere' ? vol.c : vol.b;
    let deepest = null;
    let depth = 0;
    for (const core of theirs) {
      let sdf;
      if (core.kind === 'box') sdf = boxSDF(tip, core);
      else {
        closestOnSegment(tip, core.a, core.b, _c);
        sdf = tip.distanceTo(_c) - core.r;
      }
      if (sdf < depth) { depth = sdf; deepest = core; }
    }
    if (!deepest || depth > -0.01) continue;
    const center = deepest.kind === 'box' ? deepest.c : deepest.a;
    const push = tip.clone().sub(center);
    if (push.lengthSq() < 1e-6) push.set(1, 0, 0);
    push.normalize();
    tryLimbNudge(avatar, other, {
      va: vol, vb: deepest, pen: -depth, nx: -push.x, ny: -push.y, nz: -push.z,
    }, true);
  }
}

function capturePose(avatar) {
  const quats = {};
  for (const [name, bone] of Object.entries(avatar.skeleton)) quats[name] = bone.quaternion.clone();
  return {
    quats,
    x: avatar.root.position.x,
    y: avatar.root.position.y,
    z: avatar.root.position.z,
  };
}

function restorePose(avatar, pose) {
  avatar.root.position.set(pose.x, pose.y, pose.z);
  for (const [name, q] of Object.entries(pose.quats)) {
    if (avatar.skeleton[name]) avatar.skeleton[name].quaternion.copy(q);
  }
  avatar.root.updateMatrixWorld(true);
}

export function separatePair(avatarA, avatarB) {
  snapshot(avatarA);
  snapshot(avatarB);
  avatarA.root.updateMatrixWorld(true);
  avatarB.root.updateMatrixWorld(true);
  const startA = capturePose(avatarA);
  const startB = capturePose(avatarB);
  const startPen = measureOverlap(avatarA, avatarB).maxPen;

  for (let pass = 0; pass < 8; pass++) {
    untangleLimbs(avatarA, avatarB);
    untangleLimbs(avatarB, avatarA);
    const hits = collectHits(worldVolumes(avatarA), worldVolumes(avatarB));
    for (const hit of hits.slice(0, 4)) {
      if (hit.va.limb) tryLimbNudge(avatarA, avatarB, hit, true);
      if (hit.vb.limb) tryLimbNudge(avatarB, avatarA, hit, false);
    }
  }

  let stall = 0;
  let best = Infinity;
  for (let iter = 0; iter < 36; iter++) {
    const hits = collectHits(worldVolumes(avatarA), worldVolumes(avatarB));
    if (!hits.length) break;
    const hit = hits[0];
    if (hit.pen < best - 0.002) { best = hit.pen; stall = 0; }
    else if (++stall >= 5) break;

    const limbA = !!hit.va.limb;
    const limbB = !!hit.vb.limb;
    let moved = false;
    if (limbA) moved = tryLimbNudge(avatarA, avatarB, hit, true) || moved;
    if (limbB) moved = tryLimbNudge(avatarB, avatarA, hit, false) || moved;
    if (!moved || hit.pen > 0.025) {
      shiftRoots(avatarA, avatarB, hit.nx, hit.ny, hit.nz, Math.min(hit.pen * 0.95, 0.12));
    }
  }

  for (let iter = 0; iter < 12; iter++) {
    const hits = collectHits(worldVolumes(avatarA), worldVolumes(avatarB));
    if (!hits.length || hits[0].pen < 0.003) break;
    const hit = hits[0];
    shiftRoots(avatarA, avatarB, hit.nx, hit.ny, hit.nz, Math.min(hit.pen * 0.9, 0.05));
  }

  pullBack(avatarA, avatarB);
  settleToAuthored(avatarA);
  settleToAuthored(avatarB);

  for (let iter = 0; iter < 8; iter++) {
    const hits = collectHits(worldVolumes(avatarA), worldVolumes(avatarB));
    if (!hits.length || hits[0].pen < 0.003) break;
    const hit = hits[0];
    let moved = false;
    if (hit.pen < 0.03) {
      if (hit.va.limb) moved = tryLimbNudge(avatarA, avatarB, hit, true) || moved;
      if (hit.vb.limb) moved = tryLimbNudge(avatarB, avatarA, hit, false) || moved;
    }
    if (!moved) shiftRoots(avatarA, avatarB, hit.nx, hit.ny, hit.nz, Math.min(Math.max(hit.pen, 0.004), 0.03));
  }
  settleToAuthored(avatarA);
  settleToAuthored(avatarB);
  for (let iter = 0; iter < 8; iter++) {
    const hits = collectHits(worldVolumes(avatarA), worldVolumes(avatarB));
    if (!hits.length || hits[0].pen < 0.003) break;
    const hit = hits[0];
    shiftRoots(avatarA, avatarB, hit.nx, hit.ny, hit.nz, Math.min(Math.max(hit.pen, 0.004), 0.025));
  }
  dropTowardContact(avatarA, avatarB);
  dropTowardContact(avatarB, avatarA);
  restoreGrounded(avatarA, avatarB);
  restoreGrounded(avatarB, avatarA);
  dropTowardContact(avatarA, avatarB);
  dropTowardContact(avatarB, avatarA);
  keepAboveMat(avatarA);
  keepAboveMat(avatarB);
  if (measureOverlap(avatarA, avatarB).maxPen > startPen + 0.002) {
    restorePose(avatarA, startA);
    restorePose(avatarB, startB);
  }
}

function restoreGrounded(avatar, other) {
  const authored = avatar._authored;
  if (!authored) return;
  const saved = avatar.root.position.y;
  // An athlete who started on the mat goes back to that plant if the bodies still clear.
  avatar.root.position.y = authored.y;
  avatar.root.updateMatrixWorld(true);
  keepAboveMat(avatar);
  const hits = collectHits(worldVolumes(avatar), worldVolumes(other));
  if (hits.length && hits[0].pen > 0.004) {
    avatar.root.position.y = saved;
    avatar.root.updateMatrixWorld(true);
    keepAboveMat(avatar);
  }
}

function clampDrift(avatar, limit) {
  const a = avatar._authored;
  if (!a) return;
  const dx = avatar.root.position.x - a.x;
  const dz = avatar.root.position.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d > limit) {
    avatar.root.position.x = a.x + dx * (limit / d);
    avatar.root.position.z = a.z + dz * (limit / d);
    avatar.root.updateMatrixWorld(true);
  }
}

function dropTowardContact(avatar, other) {
  const target = Math.min(avatar._authored?.y ?? avatar.root.position.y, avatar.root.position.y);
  const start = avatar.root.position.y;
  if (start <= target + 0.001 && avatar.lowest() <= 0.03) return;
  // Lower the athlete until the authored plant or the mat, stopping if the bodies meet.
  let lo = target;
  let hi = start;
  // First try the authored height directly.
  avatar.root.position.y = target;
  avatar.root.updateMatrixWorld(true);
  keepAboveMat(avatar);
  let hits = collectHits(worldVolumes(avatar), worldVolumes(other));
  if (!hits.length || hits[0].pen < 0.003) return;
  avatar.root.position.y = start;
  avatar.root.updateMatrixWorld(true);
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) * 0.5;
    avatar.root.position.y = mid;
    avatar.root.updateMatrixWorld(true);
    keepAboveMat(avatar);
    hits = collectHits(worldVolumes(avatar), worldVolumes(other));
    if (!hits.length || hits[0].pen < 0.003) hi = avatar.root.position.y;
    else lo = mid;
  }
  avatar.root.position.y = hi;
  avatar.root.updateMatrixWorld(true);
  keepAboveMat(avatar);
}

export function measureOverlap(avatarA, avatarB) {
  const A = worldVolumes(avatarA);
  const B = worldVolumes(avatarB);
  let maxPen = 0;
  let worst = '';
  let severe = 0;
  for (const va of A) {
    for (const vb of B) {
      const h = hitVolumes(va, vb);
      if (h.pen > maxPen) {
        maxPen = h.pen;
        worst = `${va.name}/${vb.name}`;
      }
      if (h.pen > 0.02) severe++;
    }
  }
  return { maxPen: Math.max(0, maxPen), worst, severe };
}

function volumeSDF(p, vol) {
  if (vol.kind === 'box') return boxSDF(p, vol);
  if (vol.kind === 'sphere') return p.distanceTo(vol.c) - vol.r;
  closestOnSegment(p, vol.a, vol.b, _c);
  return p.distanceTo(_c) - vol.r;
}

export function measureMeshPenetration(avatarA, avatarB, stride = 36) {
  const volsB = worldVolumes(avatarB);
  const volsA = worldVolumes(avatarA);
  const sample = (avatar, vols) => {
    const mesh = avatar.meshes[0];
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    let inside = 0;
    let maxDepth = 0;
    let sampled = 0;
    for (let i = 0; i < pos.count; i += stride) {
      mesh.getVertexPosition(i, v);
      mesh.localToWorld(v);
      sampled++;
      let deepest = 0;
      for (const vol of vols) {
        const depth = -volumeSDF(v, vol);
        if (depth > deepest) deepest = depth;
      }
      if (deepest > 0.004) {
        inside++;
        if (deepest > maxDepth) maxDepth = deepest;
      }
    }
    return { inside, maxDepth, sampled };
  };
  const ab = sample(avatarA, volsB);
  const ba = sample(avatarB, volsA);
  return {
    inside: ab.inside + ba.inside,
    maxDepth: Math.max(ab.maxDepth, ba.maxDepth),
    sampled: ab.sampled + ba.sampled,
  };
}
