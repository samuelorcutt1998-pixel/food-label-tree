// Two independent copies of a CC0 rigged human (Grab3D man base mesh,
// CC0-1.0, https://grab3d.com/models/characters/man-base-character/).
// The GLB is a Meshy humanoid: meter-scale vertices, centimeter bone
// translations, and an armature scale of 0.01. preloadFigure puts bones
// and vertices in the same meter space and rebuilds the inverse binds.
// Poses are the studio's flex / abd / twist channels, aimed in the
// character frame rather than painted onto the old capsule skeleton.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

const DEG = Math.PI / 180;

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
  blue: { skin: 0xd7b094, cloth: 0x1d4e96, clothDark: 0x163056, hair: 0x241c18 },
  red: { skin: 0xc99570, cloth: 0x9a3030, clothDark: 0x5c2428, hair: 0x3a2a22 },
};

// Positive flex pitches the torso forward and reaches a limb forward.
// Positive abd carries a limb away from the midline.
const SPINE = [
  { id: 'pelvis', bone: 'Hips' },
  { id: 'lumbar', bone: 'Spine02' },
  { id: 'mid', bone: 'Spine01', drive: 'lumbar', scale: 0.55 },
  { id: 'thoracic', bone: 'Spine' },
  { id: 'neck', bone: 'neck' },
  { id: 'head', bone: 'Head' },
];

const BALLS = [
  { id: 'shoulderL', bone: 'LeftArm', side: 1, frame: 'chest' },
  { id: 'shoulderR', bone: 'RightArm', side: -1, frame: 'chest' },
  { id: 'hipL', bone: 'LeftUpLeg', side: 1, frame: 'pelvis' },
  { id: 'hipR', bone: 'RightUpLeg', side: -1, frame: 'pelvis' },
];

// Hinge sign: positive flex bends the knee heel-to-hamstring and the elbow into a curl.
const HINGES = [
  { id: 'elbowL', bone: 'LeftForeArm', sign: -1 },
  { id: 'elbowR', bone: 'RightForeArm', sign: -1 },
  { id: 'kneeL', bone: 'LeftLeg', sign: 1 },
  { id: 'kneeR', bone: 'RightLeg', sign: 1 },
  { id: 'ankleL', bone: 'LeftFoot', sign: -1 },
  { id: 'ankleR', bone: 'RightFoot', sign: -1 },
  { id: 'footL', bone: 'LeftToeBase', sign: 1 },
  { id: 'footR', bone: 'RightToeBase', sign: 1 },
  { id: 'wristL', bone: 'LeftHand', sign: -1 },
  { id: 'wristR', bone: 'RightHand', sign: -1 },
];

function clampChannel(name, channel, value, sink) {
  const lim = LIMITS[name]?.[channel];
  if (!lim || !Number.isFinite(value)) return value || 0;
  const c = Math.min(lim[1], Math.max(lim[0], value));
  if (sink && Math.abs(c - value) > 0.8) sink.push(`${name}.${channel} ${value.toFixed(0)}→${c.toFixed(0)}`);
  return c;
}

let TEMPLATE = null;
const MAPS = {};

function recolorMap(image, palette) {
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const shirt = palette.cloth;
  const shorts = palette.clothDark;
  const sr = (shirt >> 16) & 255, sg = (shirt >> 8) & 255, sb = shirt & 255;
  const tr = (shorts >> 16) & 255, tg = (shorts >> 8) & 255, tb = shorts & 255;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gc = d[i + 1], b = d[i + 2];
    const lum = (r + gc + b) / 3;
    const sat = Math.max(r, gc, b) - Math.min(r, gc, b);
    const skin = sat > 22 && r > gc + 14 && r > b + 28 && r > 130 && gc > 80 && lum > 100 && lum < 225;
    const hair = !skin && r > b + 12 && gc + 6 > b && r < 170 && b < 115 && lum < 150 && lum > 20 && sat > 12;
    const rust = r > 120 && r > gc + 35 && r > b + 45 && lum < 160;
    if (skin || hair || rust) continue;
    const light = lum > 105;
    const cr = light ? sr : tr, cg = light ? sg : tg, cb = light ? sb : tb;
    const shade = light ? 0.78 + 0.35 * (lum / 255) : 0.5 + 0.65 * (lum / 150);
    d[i] = Math.min(255, cr * shade);
    d[i + 1] = Math.min(255, cg * shade);
    d[i + 2] = Math.min(255, cb * shade);
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function teamMaterial(source, palette) {
  const key = palette.cloth;
  if (!MAPS[key]) MAPS[key] = recolorMap(source.map.image, palette);
  return new THREE.MeshPhysicalMaterial({
    map: MAPS[key],
    normalMap: source.normalMap || null,
    normalScale: source.normalScale ? source.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: source.roughnessMap || null,
    metalnessMap: source.metalnessMap || null,
    roughness: 0.62,
    metalness: 0.02,
    sheen: 0.28,
    sheenColor: new THREE.Color(0xffd8c8),
    sheenRoughness: 0.55,
    clearcoat: 0.06,
    clearcoatRoughness: 0.55,
  });
}

function buildProbes(mesh) {
  const pos = mesh.geometry.attributes.position;
  const pick = (pred, cap) => {
    const out = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (pred(x, y, z)) out.push(i);
      if (out.length >= cap) break;
    }
    return out;
  };
  const probes = {
    soleL: pick((x, y) => x > 0.04 && y < 0.045, 80),
    soleR: pick((x, y) => x < -0.04 && y < 0.045, 80),
    kneelL: pick((x, y, z) => x > 0.06 && y > 0.42 && y < 0.58 && z > 0.04, 60),
    kneelR: pick((x, y, z) => x < -0.06 && y > 0.42 && y < 0.58 && z > 0.04, 60),
    palmL: pick((x, y, z) => x > 0.42 && y > 0.9 && y < 1.15 && z > -0.02 && z < 0.12, 50),
    palmR: pick((x, y, z) => x < -0.42 && y > 0.9 && y < 1.15 && z > -0.02 && z < 0.12, 50),
    seat: pick((x, y, z) => Math.abs(x) < 0.14 && y > 0.88 && y < 1.08 && z < -0.04, 60),
    headBack: pick((x, y, z) => Math.abs(x) < 0.1 && y > 1.62 && z < -0.02, 40),
    scapL: pick((x, y, z) => x > 0.05 && x < 0.22 && y > 1.35 && y < 1.55 && z < -0.02, 30),
    scapR: pick((x, y, z) => x < -0.05 && x > -0.22 && y > 1.35 && y < 1.55 && z < -0.02, 30),
    hull: pick((x, y) => y < 1.7 && (Math.abs(x) + y) % 0.17 < 0.012, 220),
  };
  return probes;
}

export async function preloadFigure() {
  if (TEMPLATE) return TEMPLATE;
  const gltf = await new GLTFLoader().loadAsync(new URL('./athlete.glb', import.meta.url).href);
  const arm = gltf.scene;
  const armature = arm.getObjectByName('Armature') || arm;
  armature.scale.set(1, 1, 1);
  arm.traverse((o) => { if (o.isBone) o.position.multiplyScalar(0.01); });
  arm.updateMatrixWorld(true);
  let mesh = null;
  arm.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; });
  mesh.skeleton.calculateInverses();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const rests = {};
  arm.traverse((o) => { if (o.isBone) rests[o.name] = o.quaternion.clone(); });
  TEMPLATE = { arm, mesh, rests, probes: buildProbes(mesh), sourceMat: mesh.material };
  return TEMPLATE;
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3();

function limbDir(side, flexDeg, abdDeg) {
  const f = flexDeg * DEG;
  const a = abdDeg * DEG * side;
  const y = -Math.cos(f);
  const z = Math.sin(f);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new THREE.Vector3(-y * s, y * c, z).normalize();
}

function channel(body, id, part, sink) {
  return clampChannel(id, part, body.joints?.[id]?.[part] || 0, sink);
}

/**
 * @param {{ id: string, palette: keyof PALETTES }} opts
 */
export function createAvatar(opts) {
  if (!TEMPLATE) throw new Error('preloadFigure() before createAvatar');
  const palette = PALETTES[opts.palette];
  const root = cloneSkeleton(TEMPLATE.arm);
  root.traverse((o) => { o.castShadow = true; o.receiveShadow = true; if (o.isSkinnedMesh) o.frustumCulled = false; });
  let mesh = null;
  root.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; });
  mesh.material = teamMaterial(TEMPLATE.sourceMat, palette);
  const byName = {};
  root.traverse((o) => { if (o.isBone) byName[o.name] = o; });
  const poseBones = {};
  for (const row of [...SPINE, ...BALLS, ...HINGES]) {
    if (row.id && LIMITS[row.id]) poseBones[row.id] = byName[row.bone];
  }
  const rests = TEMPLATE.rests;

  function aimTo(bone, desiredWorld, twistRad) {
    const parentQ = bone.parent.getWorldQuaternion(_q);
    const localDesired = desiredWorld.clone().normalize().applyQuaternion(_q2.copy(parentQ).invert());
    const rest = rests[bone.name];
    const restY = new THREE.Vector3(0, 1, 0).applyQuaternion(rest);
    if (restY.lengthSq() < 1e-8 || localDesired.lengthSq() < 1e-8) return;
    const swing = new THREE.Quaternion().setFromUnitVectors(restY.normalize(), localDesired.normalize());
    bone.quaternion.copy(swing).multiply(rest);
    if (twistRad) bone.quaternion.multiply(_q2.setFromAxisAngle(new THREE.Vector3(0, 1, 0), twistRad));
  }

  function bendSpine(bone, flex, abd, twist) {
    _e.set(flex * DEG, twist * DEG, abd * DEG);
    bone.quaternion.copy(rests[bone.name]).multiply(_q.setFromEuler(_e));
  }

  function hinge(bone, flexDeg, sign) {
    const parentQ = bone.parent.getWorldQuaternion(_q);
    _axis.set(1, 0, 0).applyQuaternion(parentQ).normalize();
    _v.set(0, 1, 0).applyQuaternion(parentQ).normalize();
    _v.applyAxisAngle(_axis, flexDeg * DEG * sign);
    aimTo(bone, _v, 0);
  }

  const clamps = [];
  const probeV = new THREE.Vector3();

  function probeMin(id) {
    const indices = TEMPLATE.probes[id];
    if (!indices || !indices.length) return null;
    let min = Infinity;
    const step = indices.length > 120 ? 2 : 1;
    for (let n = 0; n < indices.length; n += step) {
      mesh.getVertexPosition(indices[n], probeV);
      mesh.localToWorld(probeV);
      if (probeV.y < min) min = probeV.y;
    }
    return min;
  }

  function apply(body) {
    clamps.length = 0;
    root.position.set(body.x || 0, 0, body.z || 0);
    root.rotation.set(0, (body.yaw || 0) * DEG, 0);
    for (const name of Object.keys(rests)) {
      const b = byName[name];
      if (b) b.quaternion.copy(rests[name]);
    }
    root.updateMatrixWorld(true);

    const posed = {};
    for (const row of SPINE) {
      const src = row.drive || row.id;
      const scale = row.scale || 1;
      const flex = channel(body, src, 'flex', row.drive ? null : clamps) * scale;
      const abd = channel(body, src, 'abd', row.drive ? null : clamps) * scale;
      const twist = channel(body, src, 'twist', row.drive ? null : clamps) * scale;
      posed[row.bone] = { flex, abd, twist };
      bendSpine(byName[row.bone], flex, abd, twist);
    }
    root.updateMatrixWorld(true);

    const pel = posed.Hips;
    const chestFlex = pel.flex + posed.Spine02.flex + (posed.Spine01?.flex || 0) + posed.Spine.flex;
    const chestTwist = pel.twist + posed.Spine02.twist + posed.Spine.twist;
    const frames = {
      pelvis: new THREE.Quaternion().setFromEuler(new THREE.Euler(pel.flex * DEG, pel.twist * DEG, pel.abd * DEG, 'YXZ')),
      chest: new THREE.Quaternion().setFromEuler(new THREE.Euler(chestFlex * DEG, chestTwist * DEG, 0, 'YXZ')),
    };
    const yawQ = root.getWorldQuaternion(new THREE.Quaternion());
    frames.pelvis.premultiply(yawQ);
    frames.chest.premultiply(yawQ);

    for (const row of BALLS) {
      const flex = channel(body, row.id, 'flex', clamps);
      const abd = channel(body, row.id, 'abd', clamps);
      const twist = channel(body, row.id, 'twist', clamps);
      const dir = limbDir(row.side, flex, abd).applyQuaternion(frames[row.frame]);
      aimTo(byName[row.bone], dir, twist * DEG * row.side);
      root.updateMatrixWorld(true);
    }
    for (const row of HINGES) {
      const flex = channel(body, row.id, 'flex', clamps);
      hinge(byName[row.bone], flex, row.sign);
      root.updateMatrixWorld(true);
    }

    root.position.y = 0;
    root.updateMatrixWorld(true);
    let shift = -Infinity;
    const contacts = body.contacts?.length ? body.contacts : [{ id: 'soleL', y: 0.02 }, { id: 'soleR', y: 0.02 }];
    for (const c of contacts) {
      const id = typeof c === 'string' ? c : c.id;
      const y = probeMin(id);
      if (y == null || !Number.isFinite(y)) continue;
      const need = ((typeof c === 'string' ? 0.02 : c.y) ?? 0.02) - y;
      if (need > shift) shift = need;
    }
    if (shift === -Infinity) shift = 0;
    root.position.y = shift;
    root.updateMatrixWorld(true);
    let low = Infinity;
    for (const id of ['hull', 'soleL', 'soleR', 'palmL', 'palmR', 'kneelL', 'kneelR']) {
      const y = probeMin(id);
      if (y != null && y < low) low = y;
    }
    if (low < 0.006) {
      root.position.y += 0.006 - low;
      root.updateMatrixWorld(true);
    }
    return clamps;
  }

  function bounds() {
    const box = new THREE.Box3();
    for (const id of ['hull', 'soleL', 'headBack']) {
      const indices = TEMPLATE.probes[id];
      if (!indices) continue;
      const step = Math.max(1, Math.floor(indices.length / 40));
      for (let n = 0; n < indices.length; n += step) {
        mesh.getVertexPosition(indices[n], probeV);
        mesh.localToWorld(probeV);
        box.expandByPoint(probeV);
      }
    }
    return box;
  }

  const glows = {};
  function setHighlight(boneName, hex) {
    const bone = poseBones[boneName];
    if (!bone) return;
    let g = glows[boneName];
    if (!g) {
      g = new THREE.Mesh(
        new THREE.TorusGeometry(0.06, 0.008, 8, 18),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }),
      );
      g.renderOrder = 2;
      bone.add(g);
      glows[boneName] = g;
    }
    g.visible = !!hex;
    if (hex) g.material.color.setHex(hex);
  }
  function clearHighlights() {
    for (const g of Object.values(glows)) g.visible = false;
  }

  return {
    id: opts.id, root, bones: poseBones, markers: {}, meshes: [mesh], apply, bounds,
    setHighlight, clearHighlights, clamps,
    markerWorld: () => null,
  };
}
