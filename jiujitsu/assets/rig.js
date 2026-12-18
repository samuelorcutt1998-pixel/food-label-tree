// Hierarchical anatomical avatar for the Jiu-Jitsu studio.
// Same Three.js generation as anatomy/viewer3d (r160): MeshPhysicalMaterial,
// sheen, and a parented frame chain — here a full skeleton rather than one joint.
//
// Coordinates: Y up, character faces +Z in the zero pose. Root yaw turns the
// whole body. Joint channels are degrees:
//   flex  — sagittal (hip/shoulder/elbow/knee/spine)
//   abd   — away from the midline (0 on hinges)
//   twist — rotation about the bone
// Signs below map those names onto local Euler rotations so left and right
// both flex forward and abduct outward.

import * as THREE from 'three';

const DEG = Math.PI / 180;

// Empirically matched to Three.js YXZ Euler (positive X drops the local +Z axis).
// Positive flex: spine bows forward, hips and shoulders reach forward,
// elbows curl, knees bend the heel toward the hamstring.
export const SIGN = {
  pelvis: { f: 1, a: 1, t: 1 },
  lumbar: { f: 1, a: 1, t: 1 },
  thoracic: { f: 1, a: 1, t: 1 },
  neck: { f: 1, a: 1, t: 1 },
  head: { f: 1, a: 1, t: 1 },
  shoulderL: { f: -1, a: -1, t: 1 },
  shoulderR: { f: -1, a: 1, t: -1 },
  elbowL: { f: -1, a: 0, t: 1 },
  elbowR: { f: -1, a: 0, t: -1 },
  wristL: { f: 1, a: -1, t: 1 },
  wristR: { f: 1, a: 1, t: -1 },
  handL: { f: 1, a: 0, t: 0 },
  handR: { f: 1, a: 0, t: 0 },
  hipL: { f: -1, a: -1, t: 1 },
  hipR: { f: -1, a: 1, t: -1 },
  kneeL: { f: 1, a: 0, t: 0 },
  kneeR: { f: 1, a: 0, t: 0 },
  ankleL: { f: -1, a: -1, t: 1 },
  ankleR: { f: -1, a: 1, t: -1 },
  footL: { f: 1, a: 0, t: 0 },
  footR: { f: 1, a: 0, t: 0 },
};

// Anatomical stops. Values outside these are clamped and reported.
export const LIMITS = {
  pelvis: { flex: [-100, 95], abd: [-28, 28], twist: [-45, 45] },
  lumbar: { flex: [-32, 48], abd: [-28, 28], twist: [-38, 38] },
  thoracic: { flex: [-32, 48], abd: [-28, 28], twist: [-42, 42] },
  neck: { flex: [-42, 52], abd: [-32, 32], twist: [-55, 55] },
  head: { flex: [-32, 42], abd: [-24, 24], twist: [-45, 45] },
  shoulderL: { flex: [-50, 175], abd: [0, 165], twist: [-85, 95] },
  shoulderR: { flex: [-50, 175], abd: [0, 165], twist: [-85, 95] },
  elbowL: { flex: [0, 155], abd: [0, 0], twist: [-25, 25] },
  elbowR: { flex: [0, 155], abd: [0, 0], twist: [-25, 25] },
  wristL: { flex: [-75, 85], abd: [-35, 25], twist: [-45, 45] },
  wristR: { flex: [-75, 85], abd: [-35, 25], twist: [-45, 45] },
  handL: { flex: [0, 90], abd: [0, 0], twist: [0, 0] },
  handR: { flex: [0, 90], abd: [0, 0], twist: [0, 0] },
  hipL: { flex: [-28, 135], abd: [-28, 80], twist: [-50, 65] },
  hipR: { flex: [-28, 135], abd: [-28, 80], twist: [-50, 65] },
  kneeL: { flex: [0, 158], abd: [0, 0], twist: [0, 0] },
  kneeR: { flex: [0, 158], abd: [0, 0], twist: [0, 0] },
  ankleL: { flex: [-70, 110], abd: [-35, 35], twist: [-30, 30] },
  ankleR: { flex: [-70, 110], abd: [-35, 35], twist: [-30, 30] },
  footL: { flex: [-15, 25], abd: [0, 0], twist: [0, 0] },
  footR: { flex: [-15, 25], abd: [0, 0], twist: [0, 0] },
};

export const PALETTES = {
  blue: {
    skin: 0xd7b094,
    cloth: 0x1e4f99,
    clothDark: 0x163872,
    trim: 0xe7eef6,
    hair: 0x241c18,
    sole: 0x2a241e,
  },
  red: {
    skin: 0xc99570,
    cloth: 0x9a3030,
    clothDark: 0x711f1f,
    trim: 0xf6ece8,
    hair: 0x3a2a22,
    sole: 0x2a241e,
  },
};

function clampChannel(name, channel, value, sink) {
  const lim = LIMITS[name]?.[channel];
  if (!lim || !Number.isFinite(value)) return value || 0;
  const c = Math.min(lim[1], Math.max(lim[0], value));
  if (sink && Math.abs(c - value) > 0.8) sink.push(`${name}.${channel} ${value.toFixed(0)}→${c.toFixed(0)}`);
  return c;
}

function addMesh(parent, boneName, geometry, material, position, rotation, scale, contact) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.bone = boneName;
  if (contact) mesh.userData.contact = contact;
  if (position) mesh.position.set(position[0], position[1], position[2]);
  if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  parent.add(mesh);
  return mesh;
}

function capsuleY(len, radius) {
  const total = Math.max(len + radius * 0.35, radius * 2.15);
  const cyl = Math.max(0.012, total - radius * 2);
  return new THREE.CapsuleGeometry(radius, cyl, 4, 10);
}

function link(parent, name, x, y, z) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  g.rotation.order = 'YXZ';
  parent.add(g);
  return g;
}

function marker(parent, name, x, y, z) {
  const m = new THREE.Object3D();
  m.name = name;
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function mat(color, rough, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: rough,
    metalness: 0,
    sheen: extra.sheen ?? 0.25,
    sheenColor: new THREE.Color(extra.sheenColor ?? 0xffe6d8),
    sheenRoughness: 0.6,
    clearcoat: extra.clearcoat ?? 0,
    clearcoatRoughness: 0.4,
  });
}

/**
 * @param {{ id: string, palette: keyof PALETTES }} opts
 */
export function createAvatar(opts) {
  const palette = PALETTES[opts.palette];
  const skin = mat(palette.skin, 0.58, { sheen: 0.35, sheenColor: 0xffe0d0 });
  const cloth = mat(palette.cloth, 0.78, { sheen: 0.12, sheenColor: 0xffffff, clearcoat: 0.08 });
  const clothDark = mat(palette.clothDark, 0.8, { sheen: 0.08, sheenColor: 0xffffff });
  const trim = mat(palette.trim, 0.45, { sheen: 0.2, sheenColor: 0xffffff, clearcoat: 0.25 });
  const hair = mat(palette.hair, 0.72, { sheen: 0.15, sheenColor: 0x888888 });
  const sole = mat(palette.sole, 0.9, { sheen: 0 });
  const eyeW = mat(0xf4f1ea, 0.35, { sheen: 0.1, sheenColor: 0xffffff });
  const eyeD = mat(0x1c1a18, 0.4, { sheen: 0 });

  const root = new THREE.Group();
  root.name = opts.id;
  root.rotation.order = 'YXZ';

  const pelvis = link(root, 'pelvis', 0, 0, 0);
  const lumbar = link(pelvis, 'lumbar', 0, 0.11, 0);
  const thoracic = link(lumbar, 'thoracic', 0, 0.17, 0);
  const neck = link(thoracic, 'neck', 0, 0.25, 0);
  const head = link(neck, 'head', 0, 0.12, 0.012);

  const shoulderL = link(thoracic, 'shoulderL', -0.195, 0.175, 0);
  const elbowL = link(shoulderL, 'elbowL', 0, -0.30, 0);
  const wristL = link(elbowL, 'wristL', 0, -0.25, 0);
  const handL = link(wristL, 'handL', 0, -0.075, 0.015);

  const shoulderR = link(thoracic, 'shoulderR', 0.195, 0.175, 0);
  const elbowR = link(shoulderR, 'elbowR', 0, -0.30, 0);
  const wristR = link(elbowR, 'wristR', 0, -0.25, 0);
  const handR = link(wristR, 'handR', 0, -0.075, 0.015);

  const hipL = link(pelvis, 'hipL', -0.105, -0.05, 0);
  const kneeL = link(hipL, 'kneeL', 0, -0.42, 0);
  const ankleL = link(kneeL, 'ankleL', 0, -0.40, 0);
  const footL = link(ankleL, 'footL', 0, -0.035, 0.015);

  const hipR = link(pelvis, 'hipR', 0.105, -0.05, 0);
  const kneeR = link(hipR, 'kneeR', 0, -0.42, 0);
  const ankleR = link(kneeR, 'ankleR', 0, -0.40, 0);
  const footR = link(ankleR, 'footR', 0, -0.035, 0.015);

  const bones = {
    pelvis, lumbar, thoracic, neck, head,
    shoulderL, elbowL, wristL, handL,
    shoulderR, elbowR, wristR, handR,
    hipL, kneeL, ankleL, footL,
    hipR, kneeR, ankleR, footR,
  };

  const markers = {
    soleL: marker(footL, 'soleL', 0, -0.042, 0.07),
    soleR: marker(footR, 'soleR', 0, -0.042, 0.07),
    kneelL: marker(kneeL, 'kneelL', 0, -0.02, 0.055),
    kneelR: marker(kneeR, 'kneelR', 0, -0.02, 0.055),
    shinL: marker(kneeL, 'shinL', 0, -0.16, 0.04),
    shinR: marker(kneeR, 'shinR', 0, -0.16, 0.04),
    seat: marker(pelvis, 'seat', 0, -0.11, -0.02),
    back: marker(thoracic, 'back', 0, 0.06, -0.115),
    scapL: marker(thoracic, 'scapL', -0.09, 0.1, -0.09),
    scapR: marker(thoracic, 'scapR', 0.09, 0.1, -0.09),
    headBack: marker(head, 'headBack', 0, 0.01, -0.1),
    palmL: marker(handL, 'palmL', 0, -0.02, 0.035),
    palmR: marker(handR, 'palmR', 0, -0.02, 0.035),
    hipSideL: marker(pelvis, 'hipSideL', -0.15, 0, 0),
    hipSideR: marker(pelvis, 'hipSideR', 0.15, 0, 0),
    elbowPtL: marker(elbowL, 'elbowPtL', 0, 0, -0.045),
    elbowPtR: marker(elbowR, 'elbowPtR', 0, 0, -0.045),
  };

  // Volumes. Spine and limb capsules are parented to the joint that swings them
  // and overlap the next joint so the figure reads as one body, not a stick.
  addMesh(pelvis, 'pelvis', new THREE.SphereGeometry(1, 18, 14), clothDark, [0, -0.01, 0], null, [0.155, 0.1, 0.115], 'seat');
  addMesh(pelvis, 'pelvis', new THREE.SphereGeometry(1, 14, 12), clothDark, [0, -0.02, -0.04], null, [0.13, 0.09, 0.09], 'seat');
  addMesh(lumbar, 'lumbar', capsuleY(0.15, 0.105), cloth, [0, 0.07, 0.01], null, [1.15, 1, 0.95]);
  addMesh(thoracic, 'thoracic', new THREE.SphereGeometry(1, 18, 14), cloth, [0, 0.1, 0.015], null, [0.185, 0.15, 0.12], 'back');
  addMesh(thoracic, 'thoracic', capsuleY(0.2, 0.045), cloth, [0, 0.16, 0], [0, 0, Math.PI / 2]);
  addMesh(neck, 'neck', capsuleY(0.1, 0.048), skin, [0, 0.05, 0]);
  addMesh(head, 'head', new THREE.SphereGeometry(1, 20, 16), skin, [0, 0.02, 0.01], null, [0.105, 0.125, 0.115], 'headBack');
  addMesh(head, 'head', new THREE.SphereGeometry(1, 14, 12), hair, [0, 0.07, -0.015], null, [0.108, 0.07, 0.11]);
  addMesh(head, 'head', new THREE.SphereGeometry(0.014, 10, 8), eyeW, [-0.038, 0.03, 0.095]);
  addMesh(head, 'head', new THREE.SphereGeometry(0.014, 10, 8), eyeW, [0.038, 0.03, 0.095]);
  addMesh(head, 'head', new THREE.SphereGeometry(0.007, 8, 6), eyeD, [-0.038, 0.028, 0.106]);
  addMesh(head, 'head', new THREE.SphereGeometry(0.007, 8, 6), eyeD, [0.038, 0.028, 0.106]);
  addMesh(head, 'head', new THREE.SphereGeometry(0.022, 8, 6), skin, [0, -0.005, 0.1], null, [1, 0.7, 0.8]);

  const logo = addMesh(thoracic, 'thoracic', new THREE.CircleGeometry(0.034, 18), trim, [0, 0.11, 0.125]);
  logo.userData.logo = true;

  // Upper arm, forearm — rashguard. Hands — skin, with a thumb so grips read.
  function arm(side, shoulder, elbow, wrist, hand) {
    const s = side === 'L' ? -1 : 1;
    addMesh(shoulder, shoulder.name, new THREE.SphereGeometry(0.068, 14, 12), cloth, [0, -0.02, 0]);
    addMesh(shoulder, shoulder.name, capsuleY(0.3, 0.048), cloth, [0, -0.15, 0]);
    addMesh(shoulder, shoulder.name, capsuleY(0.08, 0.05), trim, [0, -0.08, 0]);
    addMesh(elbow, elbow.name, new THREE.SphereGeometry(0.046, 12, 10), cloth, [0, 0, 0]);
    addMesh(elbow, elbow.name, capsuleY(0.25, 0.04), cloth, [0, -0.125, 0]);
    addMesh(wrist, wrist.name, capsuleY(0.09, 0.032), skin, [0, -0.03, 0.01]);
    addMesh(hand, hand.name, new THREE.BoxGeometry(0.064, 0.034, 0.072), skin, [0, 0.005, 0.02], null, null, hand.name === 'handL' ? 'palmL' : 'palmR');
    addMesh(hand, hand.name, capsuleY(0.045, 0.016), skin, [s * -0.03, -0.01, 0.02], [0.4, 0, s * 0.9]);
  }
  arm('L', shoulderL, elbowL, wristL, handL);
  arm('R', shoulderR, elbowR, wristR, handR);

  function leg(hip, knee, ankle, foot) {
    addMesh(hip, hip.name, capsuleY(0.2, 0.072), clothDark, [0, -0.1, 0]);
    addMesh(hip, hip.name, capsuleY(0.2, 0.058), skin, [0, -0.3, 0]);
    addMesh(knee, knee.name, new THREE.SphereGeometry(0.055, 14, 12), skin, [0, 0, 0.01], null, null, knee.name === 'kneeL' ? 'kneelL' : 'kneelR');
    addMesh(knee, knee.name, capsuleY(0.4, 0.046), skin, [0, -0.2, 0]);
    addMesh(ankle, ankle.name, new THREE.SphereGeometry(0.04, 12, 10), skin, [0, -0.01, 0]);
    addMesh(foot, foot.name, new THREE.BoxGeometry(0.086, 0.042, 0.2), skin, [0, 0.028, 0.045]);
    addMesh(foot, foot.name, new THREE.BoxGeometry(0.078, 0.016, 0.18), sole, [0, 0.006, 0.04], null, null, foot.name === 'footL' ? 'soleL' : 'soleR');
  }
  leg(hipL, kneeL, ankleL, footL);
  leg(hipR, kneeR, ankleR, footR);

  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const baseEmissive = new Map(meshes.map((m) => [m, m.material]));

  const clamps = [];
  const v = new THREE.Vector3();

  function apply(body) {
    clamps.length = 0;
    root.position.set(body.x || 0, 0, body.z || 0);
    root.rotation.set(0, (body.yaw || 0) * DEG, 0);
    for (const name of Object.keys(bones)) {
      const src = body.joints?.[name] || {};
      const sign = SIGN[name];
      const flex = clampChannel(name, 'flex', src.flex || 0, clamps);
      const abd = clampChannel(name, 'abd', src.abd || 0, clamps);
      const twist = clampChannel(name, 'twist', src.twist || 0, clamps);
      const b = bones[name];
      b.rotation.order = 'YXZ';
      b.rotation.y = twist * sign.t * DEG;
      b.rotation.x = flex * sign.f * DEG;
      b.rotation.z = abd * sign.a * DEG;
    }
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const contactY = (id) => {
      let min = Infinity;
      let tagged = false;
      for (const m of meshes) {
        if (m.userData.contact !== id) continue;
        tagged = true;
        box.setFromObject(m);
        if (box.min.y < min) min = box.min.y;
      }
      if (tagged) return min;
      const mk = markers[id];
      if (!mk) return null;
      mk.getWorldPosition(v);
      return v.y;
    };
    let shift = -Infinity;
    const contacts = body.contacts?.length ? body.contacts : [{ id: 'soleL', y: 0.02 }, { id: 'soleR', y: 0.02 }];
    for (const c of contacts) {
      const y = contactY(c.id);
      if (y == null || !Number.isFinite(y)) continue;
      const need = (c.y ?? 0.02) - y;
      if (need > shift) shift = need;
    }
    if (shift === -Infinity) shift = 0;
    root.position.y = shift;
    root.updateMatrixWorld(true);
    // Blends between distant poses can swing a limb through the mat. Plant the
    // lowest mesh without undoing a pose that is already sitting on it.
    box.makeEmpty();
    for (const mesh of meshes) box.expandByObject(mesh);
    if (box.min.y < 0.006) {
      root.position.y += 0.006 - box.min.y;
      root.updateMatrixWorld(true);
    }
    return clamps;
  }

  function markerWorld(id, target) {
    markers[id].getWorldPosition(target || v);
    return (target || v).clone();
  }

  function bounds() {
    const box = new THREE.Box3();
    for (const m of meshes) box.expandByObject(m);
    return box;
  }

  function setHighlight(boneName, hex) {
    for (const m of meshes) {
      if (m.userData.bone !== boneName || m.userData.logo) continue;
      if (!hex) {
        m.material = baseEmissive.get(m);
        continue;
      }
      const c = baseEmissive.get(m).clone();
      c.emissive = new THREE.Color(hex);
      c.emissiveIntensity = 0.55;
      m.material = c;
    }
  }

  function clearHighlights() {
    for (const m of meshes) m.material = baseEmissive.get(m);
  }

  return { id: opts.id, root, bones, markers, meshes, apply, markerWorld, bounds, setHighlight, clearHighlights, clamps };
}
