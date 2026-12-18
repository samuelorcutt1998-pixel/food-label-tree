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
import { getFigureTemplate, BIND_ABD } from './sculpt.js';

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

let MAPS = null;
function canvasTex(w, h, draw, srgb) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function heightToNormal(src, strength) {
  const w = src.width, h = src.height;
  const s = src.getContext('2d').getImageData(0, 0, w, h).data;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const o = g.createImageData(w, h);
  const H = (x, y) => s[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength;
    const dy = (H(x, y - 1) - H(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    o.data[i] = (dx / l * 0.5 + 0.5) * 255;
    o.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    o.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    o.data[i + 3] = 255;
  }
  g.putImageData(o, 0, 0);
  return c;
}
function textureMaps() {
  if (MAPS || typeof document === 'undefined') return MAPS;
  const skinH = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.35})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1, 1 + Math.random() * 2);
    }
    for (let i = 0; i < 80; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.08})`;
      g.beginPath();
      g.moveTo(Math.random() * w, 0);
      g.lineTo(Math.random() * w, h);
      g.stroke();
    }
  });
  const clothH = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,40,40,.55)';
    for (let x = 0; x < w; x += 3) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    g.strokeStyle = 'rgba(220,220,220,.35)';
    for (let y = 0; y < h; y += 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
  const skinN = new THREE.CanvasTexture(heightToNormal(skinH.image, 2.2));
  const clothN = new THREE.CanvasTexture(heightToNormal(clothH.image, 3.2));
  for (const t of [skinN, clothN]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  const skinR = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = Math.random() < 0.5 ? '#b8b8b8' : '#6e6e6e';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
  MAPS = { skinN, clothN, skinR };
  return MAPS;
}

/**
 * @param {{ id: string, palette: keyof PALETTES }} opts
 */
export function createAvatar(opts) {
  const palette = PALETTES[opts.palette];
  const maps = textureMaps() || {};
  const template = getFigureTemplate();
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: palette.skin,
    roughness: 0.42,
    metalness: 0,
    roughnessMap: maps.skinR || null,
    normalMap: maps.skinN || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    sheen: 0.5,
    sheenColor: new THREE.Color(0xffb394),
    sheenRoughness: 0.48,
    clearcoat: 0.14,
    clearcoatRoughness: 0.48,
    specularIntensity: 0.42,
    specularColor: new THREE.Color(0xffe0d0),
  });
  const headMat = skinMat.clone();
  headMat.vertexColors = true;
  const clothMat = new THREE.MeshPhysicalMaterial({
    color: palette.cloth,
    roughness: 0.72,
    metalness: 0,
    roughnessMap: maps.skinR || null,
    normalMap: maps.clothN || null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    sheen: 0.42,
    sheenColor: new THREE.Color(0xffffff),
    sheenRoughness: 0.62,
    clearcoat: 0.06,
    clearcoatRoughness: 0.7,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: palette.hair,
    roughness: 0.48,
    metalness: 0.02,
    sheen: 0.55,
    sheenColor: new THREE.Color(0xc8b8a4),
    sheenRoughness: 0.35,
    clearcoat: 0.18,
    clearcoatRoughness: 0.4,
  });
  const sclera = new THREE.MeshPhysicalMaterial({ color: 0xf3efe8, roughness: 0.28, clearcoat: 0.4, clearcoatRoughness: 0.2, sheen: 0.15, sheenColor: new THREE.Color(0xffffff) });
  const iris = new THREE.MeshPhysicalMaterial({ color: opts.palette === 'blue' ? 0x3d4f38 : 0x4a3428, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.15 });
  const pupil = new THREE.MeshPhysicalMaterial({ color: 0x0c0b0a, roughness: 0.4 });
  const cornea = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.02, transmission: 0.85, thickness: 0.15,
    transparent: true, opacity: 1, clearcoat: 1, clearcoatRoughness: 0.02, ior: 1.38,
  });

  const root = new THREE.Group();
  root.name = opts.id;
  root.rotation.order = 'YXZ';

  const bones = {};
  const boneList = [];
  let pelvis = null;
  for (const [name, par, x, y, z] of template.hierarchy) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    b.rotation.order = 'YXZ';
    if (par) bones[par].add(b);
    else pelvis = b;
    bones[name] = b;
    boneList.push(b);
  }

  const skinMesh = new THREE.SkinnedMesh(template.skinGeo, skinMat);
  const clothMesh = new THREE.SkinnedMesh(template.clothGeo, clothMat);
  const headMesh = new THREE.SkinnedMesh(template.headGeo, headMat);
  const hairMesh = template.hairGeo ? new THREE.SkinnedMesh(template.hairGeo, hairMat) : null;
  for (const m of [skinMesh, clothMesh, headMesh, hairMesh]) {
    if (!m) continue;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    root.add(m);
  }
  skinMesh.add(pelvis);
  // Match the sculpted A-pose before the bind inverses are captured.
  bones.shoulderL.rotation.z = -BIND_ABD * DEG;
  bones.shoulderR.rotation.z = BIND_ABD * DEG;
  const skeleton = new THREE.Skeleton(boneList);
  root.updateMatrixWorld(true);
  skinMesh.bind(skeleton);
  for (const m of [clothMesh, headMesh, hairMesh]) {
    if (!m) continue;
    m.skeleton = skeleton;
    m.bindMatrix.copy(skinMesh.bindMatrix);
    m.bindMatrixInverse.copy(skinMesh.bindMatrixInverse);
  }

  const eyeGeo = new THREE.SphereGeometry(0.0125, 16, 12);
  const irisGeo = new THREE.SphereGeometry(0.0062, 12, 10);
  const pupilGeo = new THREE.SphereGeometry(0.003, 10, 8);
  const corneaGeo = new THREE.SphereGeometry(0.0132, 16, 12);
  for (const e of template.eyeLocal) {
    const g = new THREE.Group();
    g.position.set(e[0], e[1], e[2]);
    const sc = new THREE.Mesh(eyeGeo, sclera);
    const ir = new THREE.Mesh(irisGeo, iris); ir.position.z = 0.008;
    const pu = new THREE.Mesh(pupilGeo, pupil); pu.position.z = 0.01;
    const co = new THREE.Mesh(corneaGeo, cornea); co.position.z = 0.001;
    for (const m of [sc, ir, pu, co]) { m.castShadow = false; m.receiveShadow = false; g.add(m); }
    bones.head.add(g);
  }
  const browMat = new THREE.MeshPhysicalMaterial({ color: palette.hair, roughness: 0.7 });
  for (const s of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.005, 0.008), browMat);
    brow.position.set(s * 0.032, template.eyeLocal[0][1] + 0.018, template.eyeLocal[0][2] + 0.006);
    brow.rotation.z = s * -0.25;
    bones.head.add(brow);
  }

  const poseBones = {};
  for (const name of Object.keys(SIGN)) poseBones[name] = bones[name];

  const glows = {};
  const meshes = [skinMesh, clothMesh, headMesh, hairMesh].filter(Boolean);

  const clamps = [];
  const v = new THREE.Vector3();
  function curlFingers(body) {
    for (const side of ['L', 'R']) {
      const flex = (body.joints?.['hand' + side]?.flex || 0) * DEG;
      for (let i = 0; i < 4; i++) bones[`f${side}${i}`].rotation.x = -flex * 0.85;
      const thumb = bones['thumb' + side];
      const sign = side === 'L' ? 1 : -1;
      thumb.rotation.z = sign * flex * 0.35;
      thumb.rotation.x = -flex * 0.45;
    }
  }

  function probeMin(id) {
    const head = id === 'headBack';
    const indices = template.probes[id];
    const mesh = head ? headMesh : skinMesh;
    if (!indices || !indices.length || !mesh) return null;
    let min = Infinity;
    const step = indices.length > 400 ? 3 : 1;
    for (let n = 0; n < indices.length; n += step) {
      mesh.getVertexPosition(indices[n], v);
      mesh.localToWorld(v);
      if (v.y < min) min = v.y;
    }
    return min;
  }

  function syncSkeleton() {
    root.updateMatrixWorld(true);
  }

  function apply(body) {
    clamps.length = 0;
    root.position.set(body.x || 0, 0, body.z || 0);
    root.rotation.set(0, (body.yaw || 0) * DEG, 0);
    for (const name of Object.keys(poseBones)) {
      const src = body.joints?.[name] || {};
      const sign = SIGN[name];
      const flex = clampChannel(name, 'flex', src.flex || 0, clamps);
      const abd = clampChannel(name, 'abd', src.abd || 0, clamps);
      const twist = clampChannel(name, 'twist', src.twist || 0, clamps);
      const b = poseBones[name];
      b.rotation.order = 'YXZ';
      b.rotation.y = twist * sign.t * DEG;
      b.rotation.x = flex * sign.f * DEG;
      b.rotation.z = abd * sign.a * DEG;
    }
    curlFingers(body);
    root.position.y = 0;
    syncSkeleton();
    let shift = -Infinity;
    const contacts = body.contacts?.length ? body.contacts : [{ id: 'soleL', y: 0.02 }, { id: 'soleR', y: 0.02 }];
    for (const c of contacts) {
      const y = probeMin(c.id);
      if (y == null || !Number.isFinite(y)) continue;
      const need = (c.y ?? 0.02) - y;
      if (need > shift) shift = need;
    }
    if (shift === -Infinity) shift = 0;
    root.position.y = shift;
    syncSkeleton();
    let low = Infinity;
    for (const id of ['hull', 'soleL', 'soleR', 'palmL', 'palmR', 'kneelL', 'kneelR']) {
      const y = probeMin(id);
      if (y != null && y < low) low = y;
    }
    if (low < 0.006) {
      root.position.y += 0.006 - low;
      syncSkeleton();
    }
    return clamps;
  }

  function bounds() {
    const box = new THREE.Box3();
    for (const id of ['hull', 'soleL', 'soleR', 'headBack']) {
      const indices = template.probes[id];
      const mesh = id === 'headBack' ? headMesh : skinMesh;
      if (!indices || !mesh) continue;
      const step = Math.max(1, Math.floor(indices.length / 80));
      for (let n = 0; n < indices.length; n += step) {
        mesh.getVertexPosition(indices[n], v);
        mesh.localToWorld(v);
        box.expandByPoint(v);
      }
    }
    return box;
  }

  function setHighlight(boneName, hex) {
    const bone = bones[boneName];
    if (!bone) return;
    let g = glows[boneName];
    if (!g) {
      g = new THREE.Mesh(
        new THREE.TorusGeometry(0.055, 0.008, 8, 16),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }),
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
    id: opts.id, root, bones: poseBones, markers: {}, meshes, apply, bounds,
    setHighlight, clearHighlights, clamps,
    markerWorld: () => null,
  };
}
