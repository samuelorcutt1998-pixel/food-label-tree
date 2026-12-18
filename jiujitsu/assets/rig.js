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

// Aim hinges swing the child off the parent's long axis.
// Positive flex curls the elbow toward the chest and the knee toward the hamstring.
// Parent local +X is the hinge; parent local +Z is the curl direction on this rig.
const AIM_HINGES = [
  { id: 'elbowL', bone: 'LeftForeArm', sign: 1 },
  { id: 'elbowR', bone: 'RightForeArm', sign: 1 },
  { id: 'kneeL', bone: 'LeftLeg', sign: 1 },
  { id: 'kneeR', bone: 'RightLeg', sign: 1 },
  { id: 'wristL', bone: 'LeftHand', sign: -1 },
  { id: 'wristR', bone: 'RightHand', sign: -1 },
];

// Rest hinges keep the bind pose at flex 0. On this skeleton the foot bone
// already plants the sole; positive ankle flex dorsiflexes from that flat foot.
const REST_HINGES = [
  { id: 'ankleL', bone: 'LeftFoot', sign: -1 },
  { id: 'ankleR', bone: 'RightFoot', sign: -1 },
  { id: 'footL', bone: 'LeftToeBase', sign: 1 },
  { id: 'footR', bone: 'RightToeBase', sign: 1 },
];

const HINGES = [...AIM_HINGES, ...REST_HINGES];

function clampChannel(name, channel, value, sink) {
  const lim = LIMITS[name]?.[channel];
  if (!lim || !Number.isFinite(value)) return value || 0;
  const c = Math.min(lim[1], Math.max(lim[0], value));
  if (sink && Math.abs(c - value) > 0.8) sink.push(`${name}.${channel} ${value.toFixed(0)}→${c.toFixed(0)}`);
  return c;
}

let TEMPLATE = null;
const MAPS = {};

function buildClothMask(mesh) {
  const geo = mesh.geometry;
  const uv = geo.attributes.uv;
  const si = geo.attributes.skinIndex;
  const sw = geo.attributes.skinWeight;
  const index = geo.index;
  if (!uv || !si || !sw || !index) return null;
  const bones = mesh.skeleton.bones;
  const names = new Set(['Spine', 'Spine01', 'Spine02', 'LeftShoulder', 'RightShoulder', 'Hips']);
  const thigh = new Set(['LeftUpLeg', 'RightUpLeg']);
  const pos = geo.attributes.position;
  const cloth = new Uint8Array(pos.count);
  for (let i = 0; i < cloth.length; i++) {
    const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
    const is = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
    let best = 0;
    let bi = 0;
    for (let k = 0; k < 4; k++) if (ws[k] > best) { best = ws[k]; bi = is[k]; }
    const name = bones[bi | 0]?.name;
    if (names.has(name) || (thigh.has(name) && pos.getY(i) > 0.82)) cloth[i] = 1;
  }
  const w = 1024;
  const h = 1024;
  const mask = new Uint8Array(w * h);
  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    if (!cloth[ia] && !cloth[ib] && !cloth[ic]) continue;
    if ((cloth[ia] + cloth[ib] + cloth[ic]) < 2) continue;
    const ax = uv.getX(ia) * (w - 1);
    const ay = uv.getY(ia) * (h - 1);
    const bx = uv.getX(ib) * (w - 1);
    const by = uv.getY(ib) * (h - 1);
    const cx = uv.getX(ic) * (w - 1);
    const cy = uv.getY(ic) * (h - 1);
    let minX = Math.floor(Math.min(ax, bx, cx));
    let maxX = Math.ceil(Math.max(ax, bx, cx));
    let minY = Math.floor(Math.min(ay, by, cy));
    let maxY = Math.ceil(Math.max(ay, by, cy));
    if (maxX - minX > w * 0.4 || maxY - minY > h * 0.4) continue;
    minX = Math.max(0, minX);
    maxX = Math.min(w - 1, maxX);
    minY = Math.max(0, minY);
    maxY = Math.min(h - 1, maxY);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 0.05) continue;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = (bx - px) * (cy - py) - (cx - px) * (by - py);
        const w1 = (cx - px) * (ay - py) - (ax - px) * (cy - py);
        const w2 = (ax - px) * (by - py) - (bx - px) * (ay - py);
        const inside = area > 0 ? (w0 >= 0 && w1 >= 0 && w2 >= 0) : (w0 <= 0 && w1 <= 0 && w2 <= 0);
        if (inside) mask[y * w + x] = 1;
      }
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const src = mask.slice();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (src[p]) continue;
        if (src[p - 1] || src[p + 1] || src[p - w] || src[p + w]) mask[p] = 1;
      }
    }
  }
  return { data: mask, w, h };
}

function recolorMap(image, palette, clothMask) {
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
  const paintCloth = (i, lum) => {
    const light = lum > 105;
    const cr = light ? sr : tr, cg = light ? sg : tg, cb = light ? sb : tb;
    // Keep the weave, but cap the gain so baked highlights don't blow out to white.
    const shade = light ? 0.62 + 0.28 * (lum / 255) : 0.42 + 0.5 * (lum / 150);
    d[i] = Math.min(255, cr * shade);
    d[i + 1] = Math.min(255, cg * shade);
    d[i + 2] = Math.min(255, cb * shade);
  };
  const cls = new Uint8Array((d.length / 4) | 0);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gc = d[i + 1], b = d[i + 2];
    const lum = (r + gc + b) / 3;
    const sat = Math.max(r, gc, b) - Math.min(r, gc, b);
    const skin = sat > 22 && r > gc + 14 && r > b + 28 && r > 130 && gc > 80 && lum > 100 && lum < 225;
    const hair = !skin && r > b + 12 && gc + 6 > b && r < 170 && b < 115 && lum < 150 && lum > 20 && sat > 12;
    const rust = r > 120 && r > gc + 35 && r > b + 45 && lum < 160;
    if (skin || hair || rust) continue;
    paintCloth(i, lum);
    cls[i >> 2] = 1;
  }
  // Skin-colored scratches sit inside the shirt triangles. Repaint only
  // those texels, so the fill cannot crawl onto the arms or the face.
  if (clothMask) {
    const mw = clothMask.w;
    const mh = clothMask.h;
    const md = clothMask.data;
    for (let y = 0; y < c.height; y++) {
      const my = Math.min(mh - 1, (y * mh / c.height) | 0);
      const row = y * c.width;
      for (let x = 0; x < c.width; x++) {
        const p = row + x;
        if (cls[p]) continue;
        const mx = Math.min(mw - 1, (x * mw / c.width) | 0);
        if (!md[my * mw + mx]) continue;
        const i = p * 4;
        paintCloth(i, (d[i] + d[i + 1] + d[i + 2]) / 3);
      }
    }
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
  if (!MAPS[key]) MAPS[key] = recolorMap(source.map.image, palette, TEMPLATE.clothMask);
  return new THREE.MeshPhysicalMaterial({
    map: MAPS[key],
    normalMap: source.normalMap || null,
    normalScale: source.normalScale ? source.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: source.roughnessMap || null,
    metalnessMap: source.metalnessMap || null,
    roughness: 0.72,
    metalness: 0.0,
    sheen: 0.04,
    sheenColor: new THREE.Color(palette.cloth),
    sheenRoughness: 0.8,
    clearcoat: 0.0,
    clearcoatRoughness: 0.6,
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
  const probes = buildProbes(mesh);
  const pos = mesh.geometry.attributes.position;
  const splitSole = (indices) => {
    const ranked = indices.map((i) => ({ i, z: pos.getZ(i) })).sort((a, b) => a.z - b.z);
    const mid = Math.max(1, Math.floor(ranked.length / 2));
    return {
      heel: ranked.slice(0, mid).map((t) => t.i),
      toe: ranked.slice(mid).map((t) => t.i),
    };
  };
  TEMPLATE = {
    arm, mesh, rests, probes, sourceMat: mesh.material,
    soleSplit: { soleL: splitSole(probes.soleL), soleR: splitSole(probes.soleR) },
    clothMask: buildClothMask(mesh),
  };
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

  function preX(bone, delta) {
    bone.quaternion.premultiply(_q.setFromAxisAngle(_axis.set(1, 0, 0), delta));
  }

  function restHinge(bone, flexDeg, sign) {
    bone.quaternion.copy(_q.setFromAxisAngle(_axis.set(1, 0, 0), flexDeg * DEG * sign)).multiply(rests[bone.name]);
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

  function probeAvg(indices) {
    if (!indices || !indices.length) return null;
    let sum = 0;
    let n = 0;
    const step = indices.length > 48 ? 2 : 1;
    for (let i = 0; i < indices.length; i += step) {
      mesh.getVertexPosition(indices[i], probeV);
      mesh.localToWorld(probeV);
      sum += probeV.y;
      n++;
    }
    return sum / n;
  }

  function contactIds(body) {
    const list = body.contacts?.length ? body.contacts : [{ id: 'soleL', y: 0.02 }, { id: 'soleR', y: 0.02 }];
    const ids = new Set();
    for (const c of list) ids.add(typeof c === 'string' ? c : c.id);
    return ids;
  }

  // A staggered stance leaves the straighter leg longer, so that foot sits
  // lower. Bend the low knee (whichever direction actually raises the sole)
  // until both feet share a height, then the ground shift plants them together.
  // Bend the lower knee until both soles share a height. Measured on the
  // average, which ankle leveling (a rotation about the ankle) leaves put.
  function equalizeFeet(body) {
    const ids = contactIds(body);
    if (!ids.has('soleL') || !ids.has('soleR')) return;
    const knees = { soleL: byName.LeftLeg, soleR: byName.RightLeg };
    const height = (id) => soleSpan(id)?.min;
    for (let iter = 0; iter < 6; iter++) {
      root.updateMatrixWorld(true);
      const yL = height('soleL');
      const yR = height('soleR');
      if (yL == null || yR == null || Math.abs(yL - yR) < 0.008) return;
      const id = yL < yR ? 'soleL' : 'soleR';
      const y0 = id === 'soleL' ? yL : yR;
      const target = id === 'soleL' ? yR : yL;
      const bone = knees[id];
      const saved = bone.quaternion.clone();
      let best = 0;
      let bestY = y0;
      for (const delta of [-0.3, -0.16, 0.16, 0.3]) {
        bone.quaternion.copy(saved);
        preX(bone, delta);
        root.updateMatrixWorld(true);
        const y1 = height(id);
        if (y1 == null) continue;
        if (Math.abs(y1 - target) < Math.abs(bestY - target) - 0.003) {
          best = delta;
          bestY = y1;
        }
      }
      bone.quaternion.copy(saved);
      if (!best) return;
      const gain = THREE.MathUtils.clamp(Math.abs(target - y0) / Math.max(0.008, Math.abs(bestY - y0)), 0.4, 1.1);
      preX(bone, THREE.MathUtils.clamp(best * gain, -0.38, 0.38));
    }
    root.updateMatrixWorld(true);
  }

  // Weight-bearing soles: rotate the ankle around its hinge until the heel
  // and the forefoot sit at the same height. Feet in the air keep the authored angle.
  function plantSoles(body) {
    const ids = contactIds(body);
    let low = Infinity;
    for (const id of ids) {
      const y = probeMin(id);
      if (y != null && y < low) low = y;
    }
    for (const foot of [{ id: 'soleL', bone: 'LeftFoot' }, { id: 'soleR', bone: 'RightFoot' }]) {
      if (!ids.has(foot.id)) continue;
      const split = TEMPLATE.soleSplit[foot.id];
      const bone = byName[foot.bone];
      if (!split || !bone) continue;
      root.updateMatrixWorld(true);
      const startHeel = probeAvg(split.heel);
      const startToe = probeAvg(split.toe);
      if (startHeel == null || startToe == null) continue;
      if (Math.min(startHeel, startToe) > low + 0.18) continue;
      for (let iter = 0; iter < 5; iter++) {
        root.updateMatrixWorld(true);
        const hy = probeAvg(split.heel);
        const ty = probeAvg(split.toe);
        const err = ty - hy;
        if (Math.abs(err) < 0.006) break;
        const saved = bone.quaternion.clone();
        preX(bone, 0.04);
        root.updateMatrixWorld(true);
        const err2 = probeAvg(split.toe) - probeAvg(split.heel);
        bone.quaternion.copy(saved);
        const deriv = (err2 - err) / 0.04;
        if (!Number.isFinite(deriv) || Math.abs(deriv) < 1e-3) break;
        preX(bone, THREE.MathUtils.clamp(-err / deriv, -0.45, 0.45));
      }
    }
    root.updateMatrixWorld(true);
  }

  function soleSpan(id) {
    const indices = TEMPLATE.probes[id];
    if (!indices || !indices.length) return null;
    let min = Infinity;
    let max = -Infinity;
    for (let n = 0; n < indices.length; n += 2) {
      mesh.getVertexPosition(indices[n], probeV);
      mesh.localToWorld(probeV);
      if (probeV.y < min) min = probeV.y;
      if (probeV.y > max) max = probeV.y;
    }
    return { min, max, span: max - min };
  }

  function lowest() {
    let low = Infinity;
    for (const id of ['hull', 'soleL', 'soleR', 'palmL', 'palmR', 'kneelL', 'kneelR', 'seat', 'headBack']) {
      const y = probeMin(id);
      if (y != null && y < low) low = y;
    }
    return low;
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
    for (const row of AIM_HINGES) {
      const flex = channel(body, row.id, 'flex', clamps);
      hinge(byName[row.bone], flex, row.sign);
      root.updateMatrixWorld(true);
    }
    for (const row of REST_HINGES) {
      const flex = channel(body, row.id, 'flex', clamps);
      restHinge(byName[row.bone], flex, row.sign);
    }
    root.updateMatrixWorld(true);
    plantSoles(body);
    equalizeFeet(body);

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
    id: opts.id, root, bones: poseBones, skeleton: byName, markers: {}, meshes: [mesh], apply, bounds,
    setHighlight, clearHighlights, clamps, lowest, soleSpan,
    markerWorld: () => null,
  };
}

const CAPSULES = [
  { name: 'head', a: 'Head', b: 'head_end', r: 0.09, core: true, inset: 0.08 },
  { name: 'chest', a: 'Spine', b: 'neck', r: 0.11, core: true, inset: 0.08 },
  { name: 'abdomen', a: 'Spine02', b: 'Spine', r: 0.1, core: true, inset: 0.06 },
  { name: 'pelvis', a: 'Hips', b: 'Spine02', r: 0.09, core: true, inset: 0.1 },
  { name: 'uarmL', a: 'LeftArm', b: 'LeftForeArm', r: 0.05, limb: 'LeftArm', inset: 0.12 },
  { name: 'uarmR', a: 'RightArm', b: 'RightForeArm', r: 0.05, limb: 'RightArm', inset: 0.12 },
  { name: 'farmL', a: 'LeftForeArm', b: 'LeftHand', r: 0.042, limb: 'LeftForeArm', inset: 0.1 },
  { name: 'farmR', a: 'RightForeArm', b: 'RightHand', r: 0.042, limb: 'RightForeArm', inset: 0.1 },
  { name: 'thighL', a: 'LeftUpLeg', b: 'LeftLeg', r: 0.055, limb: 'LeftUpLeg', inset: 0.2 },
  { name: 'thighR', a: 'RightUpLeg', b: 'RightLeg', r: 0.055, limb: 'RightUpLeg', inset: 0.2 },
  { name: 'calfL', a: 'LeftLeg', b: 'LeftFoot', r: 0.045, limb: 'LeftLeg', inset: 0.12 },
  { name: 'calfR', a: 'RightLeg', b: 'RightFoot', r: 0.045, limb: 'RightLeg', inset: 0.12 },
];

const _sa = new THREE.Vector3();
const _sb = new THREE.Vector3();
const _u = new THREE.Vector3();
const _wseg = new THREE.Vector3();
const _ca = new THREE.Vector3();
const _cb = new THREE.Vector3();
const _dA = new THREE.Vector3();
const _dB = new THREE.Vector3();
const _axisW = new THREE.Vector3();
const _localAxis = new THREE.Vector3();

export function boneCapsules(skeleton) {
  const out = [];
  for (const def of CAPSULES) {
    const ba = skeleton[def.a];
    const bb = skeleton[def.b];
    if (!ba || !bb) continue;
    const a = ba.getWorldPosition(new THREE.Vector3());
    const b = bb.getWorldPosition(new THREE.Vector3());
    const inset = def.inset || 0;
    if (inset) {
      const mid = a.clone().lerp(b, 0.5);
      a.lerp(mid, inset);
      b.lerp(mid, inset);
    }
    out.push({
      name: def.name,
      a, b,
      r: def.r,
      core: !!def.core,
      limb: def.limb || null,
    });
  }
  return out;
}

/** Closest points on two segments. Normal points from A toward B. */
function segmentHit(a0, a1, b0, b1) {
  _u.subVectors(a1, a0);
  const v = _sb.subVectors(b1, b0);
  _wseg.subVectors(a0, b0);
  const a = _u.dot(_u);
  const b = _u.dot(v);
  const c = v.dot(v);
  const d = _u.dot(_wseg);
  const e = v.dot(_wseg);
  const D = a * c - b * b;
  let sN;
  let sD = D;
  let tN;
  let tD = D;
  const EPS = 1e-8;
  if (D < EPS) {
    sN = 0;
    sD = 1;
    tN = e;
    tD = c;
  } else {
    sN = b * e - c * d;
    tN = a * e - b * d;
    if (sN < 0) {
      sN = 0;
      tN = e;
      tD = c;
    } else if (sN > sD) {
      sN = sD;
      tN = e + b;
      tD = c;
    }
  }
  if (tN < 0) {
    tN = 0;
    if (-d < 0) sN = 0;
    else if (-d > a) sN = sD;
    else { sN = -d; sD = a; }
  } else if (tN > tD) {
    tN = tD;
    if (-d + b < 0) sN = 0;
    else if (-d + b > a) sN = sD;
    else { sN = -d + b; sD = a; }
  }
  const sc = Math.abs(sN) < EPS ? 0 : sN / sD;
  const tc = Math.abs(tN) < EPS ? 0 : tN / tD;
  _ca.copy(a0).addScaledVector(_u, sc);
  _cb.copy(b0).addScaledVector(v, tc);
  _sa.subVectors(_cb, _ca);
  const dist = _sa.length();
  if (dist > 1e-6) _sa.multiplyScalar(1 / dist);
  else _sa.set(1, 0, 0);
  return { dist, n: _sa };
}

function slopFor(ca, cb) {
  if (ca.core && cb.core) return 0.018;
  if (ca.core || cb.core) return 0.028;
  return 0.04;
}

function keepAboveMat(avatar) {
  const low = avatar.lowest();
  if (Number.isFinite(low) && low < 0.004) {
    avatar.root.position.y += 0.004 - low;
    avatar.root.updateMatrixWorld(true);
  }
}

function limbClearance(self, other) {
  const cores = boneCapsules(other.skeleton).filter((c) => c.core);
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  for (const def of CAPSULES) {
    if (!def.limb) continue;
    const bone = self.skeleton[def.limb];
    const jointA = self.skeleton[def.a];
    const jointB = self.skeleton[def.b];
    if (!bone || !jointA || !jointB) continue;
    let bestPen = -Infinity;
    let bestCore = null;
    for (const core of cores) {
      jointA.getWorldPosition(p0);
      jointB.getWorldPosition(p1);
      const hit = segmentHit(p0, p1, core.a, core.b);
      const pen = def.r + core.r - hit.dist;
      if (pen > bestPen) {
        bestPen = pen;
        bestCore = core;
      }
    }
    if (!bestCore || bestPen < 0.04) continue;
    const gap = () => {
      jointA.getWorldPosition(p0);
      jointB.getWorldPosition(p1);
      return segmentHit(p0, p1, bestCore.a, bestCore.b).dist;
    };
    const saved = bone.quaternion.clone();
    const before = gap();
    let pick = 0;
    let best = before;
    for (const delta of [0.16, -0.16]) {
      bone.quaternion.copy(saved);
      bone.quaternion.premultiply(_q.setFromAxisAngle(_axis.set(1, 0, 0), delta));
      self.root.updateMatrixWorld(true);
      const dist = gap();
      if (dist > best + 0.008) {
        best = dist;
        pick = delta;
      }
    }
    bone.quaternion.copy(saved);
    if (pick) {
      const ang = Math.sign(pick) * Math.min(0.14, Math.abs(pick));
      bone.quaternion.premultiply(_q.setFromAxisAngle(_axis.set(1, 0, 0), ang));
    }
    self.root.updateMatrixWorld(true);
  }
}

/**
 * Push Blue and Red apart where their body capsules overlap.
 * Roots separate and lift; a penetrating limb may flex along its hinge
 * so the elbow and knee never twist behind the joint.
 */
function shiftPair(avatarA, avatarB, normal, distance) {
  const pelvisA = avatarA.skeleton.Hips.getWorldPosition(_ca);
  const pelvisB = avatarB.skeleton.Hips.getWorldPosition(_cb);
  const aUp = pelvisA.y >= pelvisB.y;
  let downA = -normal.y * distance * 0.5;
  let downB = normal.y * distance * 0.5;
  // The athlete already on the mat cannot sink, so the one on top takes the lift.
  const roomA = Math.max(0, avatarA.lowest() - 0.004);
  const roomB = Math.max(0, avatarB.lowest() - 0.004);
  if (downA < -roomA) {
    downB += -roomA - downA;
    downA = -roomA;
  }
  if (downB < -roomB) {
    downA += -roomB - downB;
    downB = -roomB;
  }
  if (!aUp && downA < 0 && downB > 0) {
    downB += -downA;
    downA = 0;
  }
  const hx = normal.x * distance * 0.5;
  const hz = normal.z * distance * 0.5;
  avatarA.root.position.x -= hx;
  avatarA.root.position.z -= hz;
  avatarA.root.position.y += downA;
  avatarB.root.position.x += hx;
  avatarB.root.position.z += hz;
  avatarB.root.position.y += downB;
  avatarA.root.updateMatrixWorld(true);
  avatarB.root.updateMatrixWorld(true);
  keepAboveMat(avatarA);
  keepAboveMat(avatarB);
}

export function separatePair(avatarA, avatarB) {
  // Resolve the deepest overlap each pass so a limb through a torso
  // cannot be cancelled by a pile of shallow contacts.
  let bestPush = Infinity;
  let stall = 0;
  for (let iter = 0; iter < 12; iter++) {
    const A = boneCapsules(avatarA.skeleton);
    const B = boneCapsules(avatarB.skeleton);
    let push = 0;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (const ca of A) {
      for (const cb of B) {
        const hit = segmentHit(ca.a, ca.b, cb.a, cb.b);
        const pen = ca.r + cb.r - hit.dist;
        const allow = slopFor(ca, cb);
        if (pen - allow > push) {
          push = pen - allow;
          nx = hit.n.x;
          ny = hit.n.y;
          nz = hit.n.z;
        }
      }
    }
    if (push < 0.004) break;
    if (push < bestPush - 0.004) {
      bestPush = push;
      stall = 0;
    } else if (++stall >= 3) break;
    const step = Math.min(push * 0.72, 0.09);
    shiftPair(avatarA, avatarB, { x: nx, y: ny, z: nz }, step);
  }
  for (let pass = 0; pass < 3; pass++) {
    limbClearance(avatarA, avatarB);
    limbClearance(avatarB, avatarA);
  }
  keepAboveMat(avatarA);
  keepAboveMat(avatarB);
}

export function measureOverlap(avatarA, avatarB) {
  const A = boneCapsules(avatarA.skeleton);
  const B = boneCapsules(avatarB.skeleton);
  let maxPen = 0;
  let worst = '';
  let severe = 0;
  for (const ca of A) {
    for (const cb of B) {
      const hit = segmentHit(ca.a, ca.b, cb.a, cb.b);
      const pen = ca.r + cb.r - hit.dist;
      if (pen > maxPen) {
        maxPen = pen;
        worst = `${ca.name}/${cb.name}`;
      }
      if (pen > 0.045) severe++;
    }
  }
  return { maxPen, worst, severe };
}

export function stanceReport(avatar) {
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(avatar.root.getWorldQuaternion(new THREE.Quaternion()));
  const chest = avatar.skeleton.Spine.getWorldPosition(new THREE.Vector3());
  const left = avatar.skeleton.LeftHand.getWorldPosition(new THREE.Vector3());
  const right = avatar.skeleton.RightHand.getWorldPosition(new THREE.Vector3());
  return {
    aheadL: left.sub(chest).dot(forward),
    aheadR: right.sub(avatar.skeleton.Spine.getWorldPosition(new THREE.Vector3())).dot(forward),
    soleL: avatar.soleSpan('soleL'),
    soleR: avatar.soleSpan('soleR'),
    low: avatar.lowest(),
  };
}
