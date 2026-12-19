// Articulated Rapier ragdolls for Blue and Red.
// Each athlete is a set of dynamic bodies joined at the anatomical joints.
// Pose channels become PD orientation targets. Contacts with the other
// athlete and the tatami are solved by Rapier, and the rendered skeleton
// is written back from those solved body transforms.

import * as THREE from 'three';
import RAPIER from './rapier/rapier.es.js';
import { fittedVolumes, measureOverlap } from './collide.js';

const GROUP_MAT = 0x0001;
const GROUP_BLUE = 0x0002;
const GROUP_RED = 0x0004;

const SEGMENTS = [
  { name: 'pelvis', bone: 'Hips', parent: null },
  { name: 'abdomen', bone: 'Spine02', parent: 'pelvis', anchor: 'Spine02' },
  { name: 'chest', bone: 'Spine', parent: 'abdomen', anchor: 'Spine' },
  { name: 'head', bone: 'Head', parent: 'chest', anchor: 'Head' },
  { name: 'uarmL', bone: 'LeftArm', parent: 'chest', anchor: 'LeftArm' },
  { name: 'farmL', bone: 'LeftForeArm', parent: 'uarmL', anchor: 'LeftForeArm', hinge: true },
  { name: 'handL', bone: 'LeftHand', parent: 'farmL', anchor: 'LeftHand' },
  { name: 'uarmR', bone: 'RightArm', parent: 'chest', anchor: 'RightArm' },
  { name: 'farmR', bone: 'RightForeArm', parent: 'uarmR', anchor: 'RightForeArm', hinge: true },
  { name: 'handR', bone: 'RightHand', parent: 'farmR', anchor: 'RightHand' },
  { name: 'thighL', bone: 'LeftUpLeg', parent: 'pelvis', anchor: 'LeftUpLeg' },
  { name: 'calfL', bone: 'LeftLeg', parent: 'thighL', anchor: 'LeftLeg', hinge: true },
  { name: 'footL', bone: 'LeftFoot', parent: 'calfL', anchor: 'LeftFoot' },
  { name: 'thighR', bone: 'RightUpLeg', parent: 'pelvis', anchor: 'RightUpLeg' },
  { name: 'calfR', bone: 'RightLeg', parent: 'thighR', anchor: 'RightLeg', hinge: true },
  { name: 'footR', bone: 'RightFoot', parent: 'calfR', anchor: 'RightFoot' },
];

const CAPSULE_OF = {
  uarmL: { a: 'LeftArm', b: 'LeftForeArm', fit: 'uarmL' },
  farmL: { a: 'LeftForeArm', b: 'LeftHand', fit: 'farmL' },
  uarmR: { a: 'RightArm', b: 'RightForeArm', fit: 'uarmR' },
  farmR: { a: 'RightForeArm', b: 'RightHand', fit: 'farmR' },
  thighL: { a: 'LeftUpLeg', b: 'LeftLeg', fit: 'thighL' },
  calfL: { a: 'LeftLeg', b: 'LeftFoot', fit: 'calfL' },
  footL: { a: 'LeftFoot', b: 'LeftToeBase', fit: 'footL' },
  thighR: { a: 'RightUpLeg', b: 'RightLeg', fit: 'thighR' },
  calfR: { a: 'RightLeg', b: 'RightFoot', fit: 'calfR' },
  footR: { a: 'RightFoot', b: 'RightToeBase', fit: 'footR' },
};

const BOX_OF = {
  pelvis: 'pelvis',
  abdomen: 'abdomen',
  chest: 'chest',
  head: 'head',
};

let ready = null;
let world = null;

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qe = new THREE.Quaternion();
const _va = new THREE.Vector3();
const _vb = new THREE.Vector3();
const _axis = new THREE.Vector3();

function groups(membership, filter) {
  return (membership << 16) | filter;
}

export async function initPhysics() {
  if (ready) return ready;
  ready = RAPIER.init().then(() => {
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 60;
    world.numSolverIterations = 16;
    world.numInternalPgsIterations = 2;
    const mat = RAPIER.ColliderDesc.cuboid(6, 0.04, 6)
      .setTranslation(0, -0.04, 0)
      .setFriction(0.9)
      .setRestitution(0)
      .setCollisionGroups(groups(GROUP_MAT, GROUP_BLUE | GROUP_RED));
    world.createCollider(mat);
    return world;
  });
  return ready;
}

function boneWorld(avatar, name, pos, quat) {
  const bone = avatar.skeleton[name];
  bone.updateWorldMatrix(true, false);
  bone.getWorldPosition(pos);
  bone.getWorldQuaternion(quat);
  return bone;
}

function addCollider(body, desc, membership) {
  desc.setFriction(0.7);
  desc.setRestitution(0);
  desc.setDensity(1.1);
  const other = membership === GROUP_BLUE ? GROUP_RED : GROUP_BLUE;
  desc.setCollisionGroups(groups(membership, GROUP_MAT | other));
  world.createCollider(desc, body);
}

function capsuleCollider(avatar, spec, fit) {
  const a = avatar.skeleton[spec.a].getWorldPosition(new THREE.Vector3());
  const b = avatar.skeleton[spec.b].getWorldPosition(new THREE.Vector3());
  const bone = avatar.skeleton[spec.a];
  const len = Math.max(0.04, a.distanceTo(b));
  const radius = Math.max(0.03, fit);
  const half = Math.max(0.015, len * 0.5 - radius * 0.15);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const localMid = bone.worldToLocal(mid.clone());
  const dir = b.clone().sub(a).normalize();
  const localDir = dir.applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert());
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), localDir.normalize());
  const desc = RAPIER.ColliderDesc.capsule(half, radius);
  desc.setTranslation(localMid.x, localMid.y, localMid.z);
  desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  return desc;
}

function makeAthlete(avatar, membership) {
  avatar.root.updateMatrixWorld(true);
  const fit = fittedVolumes();
  const bodies = {};
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  for (const seg of SEGMENTS) {
    boneWorld(avatar, seg.bone, pos, quat);
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setLinearDamping(2.5)
      .setAngularDamping(6)
      .setCanSleep(false)
      .enabledRotations(true, true, true);
    const body = world.createRigidBody(desc);
    body.enableCcd(true);
    bodies[seg.name] = body;

    if (BOX_OF[seg.name]) {
      const box = fit.boxes[BOX_OF[seg.name]];
      const c = RAPIER.ColliderDesc.cuboid(box.half[0], box.half[1], box.half[2]);
      c.setTranslation(box.center[0], box.center[1], box.center[2]);
      addCollider(body, c, membership);
      if (seg.name === 'head') {
        addCollider(body, capsuleCollider(avatar, { a: 'Head', b: 'neck' }, fit.capsules.neck), membership);
      }
    } else if (CAPSULE_OF[seg.name]) {
      const spec = CAPSULE_OF[seg.name];
      addCollider(body, capsuleCollider(avatar, spec, fit.capsules[spec.fit]), membership);
      if (seg.name === 'footL' || seg.name === 'footR') {
        const toe = seg.name === 'footL' ? 'toeL' : 'toeR';
        const sph = fit.spheres[toe];
        const c = RAPIER.ColliderDesc.ball(Math.max(0.025, sph.r));
        const toeBone = avatar.skeleton[toe === 'toeL' ? 'LeftToeBase' : 'RightToeBase'];
        const local = new THREE.Vector3(sph.local[0], sph.local[1], sph.local[2]);
        toeBone.localToWorld(local);
        avatar.skeleton[seg.bone].worldToLocal(local);
        c.setTranslation(local.x, local.y, local.z);
        addCollider(body, c, membership);
      }
    } else if (seg.name === 'handL' || seg.name === 'handR') {
      const sph = fit.spheres[seg.name];
      const c = RAPIER.ColliderDesc.ball(Math.max(0.03, sph.r));
      c.setTranslation(sph.local[0], sph.local[1], sph.local[2]);
      addCollider(body, c, membership);
    }
  }

  const joints = [];
  for (const seg of SEGMENTS) {
    if (!seg.parent) continue;
    const parentBody = bodies[seg.parent];
    const childBody = bodies[seg.name];
    const anchorWorld = avatar.skeleton[seg.anchor].getWorldPosition(new THREE.Vector3());
    const a1 = parentBody.translation();
    const r1 = parentBody.rotation();
    const a2 = childBody.translation();
    const r2 = childBody.rotation();
    const local1 = worldToLocal(anchorWorld, a1, r1);
    const local2 = worldToLocal(anchorWorld, a2, r2);
    // Spherical joints keep the segments attached without demanding that a
    // posed hinge already sit on the rest-pose revolute axis.
    const joint = world.createImpulseJoint(RAPIER.JointData.spherical(local1, local2), parentBody, childBody, true);
    joint.setContactsEnabled(false);
    joints.push(joint);
  }

  return { avatar, bodies, joints, membership, targets: {} };
}

function worldToLocal(point, translation, rotation) {
  const q = new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w).invert();
  const v = new THREE.Vector3(point.x - translation.x, point.y - translation.y, point.z - translation.z).applyQuaternion(q);
  return { x: v.x, y: v.y, z: v.z };
}

function readTargets(athlete) {
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  for (const seg of SEGMENTS) {
    boneWorld(athlete.avatar, seg.bone, pos, quat);
    athlete.targets[seg.name] = {
      px: pos.x, py: pos.y, pz: pos.z,
      qx: quat.x, qy: quat.y, qz: quat.z, qw: quat.w,
    };
  }
}

function teleport(athlete) {
  for (const seg of SEGMENTS) {
    const t = athlete.targets[seg.name];
    const body = athlete.bodies[seg.name];
    body.setTranslation({ x: t.px, y: t.py, z: t.pz }, true);
    body.setRotation({ x: t.qx, y: t.qy, z: t.qz, w: t.qw }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
}

function applyDrives(athlete, scale = 1) {
  for (const seg of SEGMENTS) {
    const body = athlete.bodies[seg.name];
    body.resetForces(false);
    body.resetTorques(false);
    const t = athlete.targets[seg.name];
    const r = body.rotation();
    _qa.set(r.x, r.y, r.z, r.w);
    _qb.set(t.qx, t.qy, t.qz, t.qw);
    _qe.copy(_qb).multiply(_qa.invert());
    if (_qe.w < 0) { _qe.x *= -1; _qe.y *= -1; _qe.z *= -1; _qe.w *= -1; }
    const w = Math.min(1, Math.max(-1, _qe.w));
    const angle = 2 * Math.acos(w);
    const s = Math.sqrt(Math.max(0, 1 - w * w));
    if (s > 1e-5 && angle > 1e-4) _axis.set(_qe.x / s, _qe.y / s, _qe.z / s);
    else _axis.set(0, 0, 0);
    // Velocity targets stay capped so a contact impulse can still stop a limb
    // instead of the drive forcing the authored pose through the other body.
    const spin = Math.min(5, angle * 7) * scale;
    body.setAngvel({ x: _axis.x * spin, y: _axis.y * spin, z: _axis.z * spin }, true);
    const p = body.translation();
    const maxV = 2.2;
    body.setLinvel({
      x: Math.max(-maxV, Math.min(maxV, (t.px - p.x) * 7)) * scale,
      y: Math.max(-maxV, Math.min(maxV, (t.py - p.y) * 7)) * scale,
      z: Math.max(-maxV, Math.min(maxV, (t.pz - p.z) * 7)) * scale,
    }, true);
  }
}

function setBoneWorld(bone, worldPos, worldQ) {
  bone.parent.updateWorldMatrix(true, false);
  bone.parent.getWorldQuaternion(_qa);
  bone.quaternion.copy(_qa.invert()).multiply(worldQ);
  _va.copy(worldPos);
  bone.parent.worldToLocal(_va);
  bone.position.copy(_va);
}

function syncSkeleton(athlete) {
  const avatar = athlete.avatar;
  for (const seg of SEGMENTS) {
    const body = athlete.bodies[seg.name];
    const p = body.translation();
    const r = body.rotation();
    _vb.set(p.x, p.y, p.z);
    _qb.set(r.x, r.y, r.z, r.w);
    setBoneWorld(avatar.skeleton[seg.bone], _vb, _qb);
    avatar.skeleton[seg.bone].updateWorldMatrix(false, true);
  }
  avatar.root.updateMatrixWorld(true);
}

export function createPair(blue, red) {
  if (!world) throw new Error('initPhysics() before createPair');
  return {
    blue: makeAthlete(blue, GROUP_BLUE),
    red: makeAthlete(red, GROUP_RED),
  };
}

export function drivePair(pair, { reset = false, steps = 8 } = {}) {
  readTargets(pair.blue);
  readTargets(pair.red);
  if (reset) {
    teleport(pair.blue);
    teleport(pair.red);
    // Clear contact warm-start from the previous pose before driving this one.
    for (let i = 0; i < 3; i++) {
      applyDrives(pair.blue, 0);
      applyDrives(pair.red, 0);
      world.step();
    }
  }
  const n = Math.max(0, steps);
  for (let i = 0; i < n; i++) {
    applyDrives(pair.blue);
    applyDrives(pair.red);
    world.step();
  }
  // Contact settle: keep solving after the pose drive so residual
  // penetration is pushed out instead of held by the target velocity.
  for (let i = 0; i < 6; i++) {
    applyDrives(pair.blue);
    applyDrives(pair.red);
    world.step();
  }
  for (let i = 0; i < 48; i++) {
    syncSkeleton(pair.blue);
    syncSkeleton(pair.red);
    if (measureOverlap(pair.blue.avatar, pair.red.avatar).maxPen <= 0.006) break;
    // Drop the pose drive so contact impulses can finish the separation.
    applyDrives(pair.blue, 0);
    applyDrives(pair.red, 0);
    world.step();
  }
  for (let i = 0; i < 12; i++) {
    syncSkeleton(pair.blue);
    syncSkeleton(pair.red);
    const before = measureOverlap(pair.blue.avatar, pair.red.avatar).maxPen;
    if (before <= 0.006) break;
    const saved = snapshot(pair);
    let best = before;
    let bestSnap = null;
    for (const mode of ['apart', 'together', 'lift-blue', 'lift-red']) {
      restore(pair, saved);
      separateBodies(pair, before + 0.008, mode);
      applyDrives(pair.blue, 0);
      applyDrives(pair.red, 0);
      world.step();
      syncSkeleton(pair.blue);
      syncSkeleton(pair.red);
      const after = measureOverlap(pair.blue.avatar, pair.red.avatar).maxPen;
      if (after < best) {
        best = after;
        bestSnap = snapshot(pair);
      }
    }
    if (!bestSnap) {
      restore(pair, saved);
      break;
    }
    restore(pair, bestSnap);
  }
  syncSkeleton(pair.blue);
  syncSkeleton(pair.red);
}

function snapshot(pair) {
  const out = [];
  for (const athlete of [pair.blue, pair.red]) {
    for (const seg of SEGMENTS) {
      const body = athlete.bodies[seg.name];
      const p = body.translation();
      const r = body.rotation();
      out.push({ body, p: { x: p.x, y: p.y, z: p.z }, r: { x: r.x, y: r.y, z: r.z, w: r.w } });
    }
  }
  return out;
}

function restore(pair, saved) {
  for (const item of saved) {
    item.body.setTranslation(item.p, true);
    item.body.setRotation(item.r, true);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
}

function separateBodies(pair, distance, mode = 'apart') {
  const a = pair.blue.bodies.pelvis.translation();
  const b = pair.red.bodies.pelvis.translation();
  let dx = b.x - a.x;
  let dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const shift = (athlete, sx, sy, sz) => {
    for (const seg of SEGMENTS) {
      const body = athlete.bodies[seg.name];
      const p = body.translation();
      body.setTranslation({ x: p.x + sx, y: p.y + sy, z: p.z + sz }, true);
    }
  };
  // Stacked pins have almost no horizontal hip separation. Pushing along a
  // tiny xz vector throws the top athlete through the bottom one.
  if (mode === 'lift-blue') { shift(pair.blue, 0, distance, 0); return; }
  if (mode === 'lift-red') { shift(pair.red, 0, distance, 0); return; }
  if (len < 0.18) {
    const top = a.y >= b.y ? pair.blue : pair.red;
    shift(top, 0, distance, 0);
    return;
  }
  dx /= len;
  dz /= len;
  const sign = mode === 'together' ? -1 : 1;
  shift(pair.blue, -dx * distance * 0.5 * sign, 0, -dz * distance * 0.5 * sign);
  shift(pair.red, dx * distance * 0.5 * sign, 0, dz * distance * 0.5 * sign);
}

export function physicsReady() {
  return !!world;
}
