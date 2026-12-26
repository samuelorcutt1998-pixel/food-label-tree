// Pose library. Bases are full-body shapes. Pairs place two roles on the mat.
// A body spec stores only the channels that differ from its base.
//
// Roles:
//   a / b     — the opening stance (a faces +Z, b faces the other way)
//   top       — the athlete on top, passing, or holding the back
//   bottom    — the athlete on the mat, in guard, or in turtle

import { LIMITS } from './rig.js';

const MAT = 0.02;

export const BASES = {
  stand: {
    contacts: ['soleL', 'soleR'],
    joints: {
      pelvis: { flex: 10 },
      lumbar: { flex: 6 },
      thoracic: { flex: -6 },
      neck: { flex: -2 },
      head: { flex: 4 },
      shoulderL: { flex: 52, abd: 36, twist: 18 },
      shoulderR: { flex: 46, abd: 34, twist: 8 },
      elbowL: { flex: 92 },
      elbowR: { flex: 84 },
      wristL: { flex: -8 },
      wristR: { flex: -8 },
      handL: { flex: 28 },
      handR: { flex: 24 },
      hipL: { flex: 28, abd: 12, twist: 4 },
      hipR: { flex: 22, abd: 10, twist: -2 },
      kneeL: { flex: 34 },
      kneeR: { flex: 30 },
      ankleL: { flex: 10 },
      ankleR: { flex: 8 },
    },
  },
  bent: {
    contacts: ['soleL', 'soleR'],
    joints: {
      pelvis: { flex: 32 }, lumbar: { flex: 16 }, thoracic: { flex: 12 }, neck: { flex: -10 }, head: { flex: -4 },
      shoulderL: { flex: 70, abd: 24 }, shoulderR: { flex: 64, abd: 22 }, elbowL: { flex: 40 }, elbowR: { flex: 36 },
      handL: { flex: 16 }, handR: { flex: 14 },
      hipL: { flex: 48, abd: 8 }, hipR: { flex: 30, abd: 8 }, kneeL: { flex: 50 }, kneeR: { flex: 28 },
      ankleL: { flex: 12 }, ankleR: { flex: 8 },
    },
  },
  shot: {
    contacts: ['soleL', 'kneelR'],
    joints: {
      pelvis: { flex: 14 }, lumbar: { flex: 6 }, thoracic: { flex: 6 }, neck: { flex: -4 }, head: { flex: -2 },
      shoulderL: { flex: 78, abd: 20 }, shoulderR: { flex: 72, abd: 18 }, elbowL: { flex: 28 }, elbowR: { flex: 24 },
      handL: { flex: 18 }, handR: { flex: 16 },
      hipL: { flex: 100, abd: 14 }, hipR: { flex: 10, abd: 8 }, kneeL: { flex: 92 }, kneeR: { flex: 125 },
      ankleL: { flex: 15 }, ankleR: { flex: 35 },
    },
  },
  sprawl: {
    contacts: ['palmL', 'palmR', 'soleL', 'soleR'],
    joints: {
      pelvis: { flex: 66 }, lumbar: { flex: 10 }, thoracic: { flex: 8 }, neck: { flex: -12 }, head: { flex: -4 },
      shoulderL: { flex: 122, abd: 28 }, shoulderR: { flex: 122, abd: 28 }, elbowL: { flex: 10 }, elbowR: { flex: 10 },
      handL: { flex: 6 }, handR: { flex: 6 },
      hipL: { flex: 8, abd: 18 }, hipR: { flex: 8, abd: 18 }, kneeL: { flex: 32 }, kneeR: { flex: 32 },
      ankleL: { flex: 12 }, ankleR: { flex: 12 },
    },
  },
  supine: {
    contacts: ['seat', 'headBack', 'soleL', 'soleR'],
    joints: {
      pelvis: { flex: -84 }, lumbar: { flex: 2 }, thoracic: { flex: -2 }, neck: { flex: 10 }, head: { flex: 2 },
      shoulderL: { flex: 8, abd: 28 }, shoulderR: { flex: 8, abd: 28 }, elbowL: { flex: 10 }, elbowR: { flex: 10 },
      handL: { flex: 6 }, handR: { flex: 6 },
      hipL: { flex: 6, abd: 12 }, hipR: { flex: 6, abd: 12 }, kneeL: { flex: 8 }, kneeR: { flex: 8 },
      ankleL: { flex: 4 }, ankleR: { flex: 4 },
    },
  },
  guardBottom: {
    contacts: ['seat', 'headBack'],
    joints: {
      pelvis: { flex: -78 }, lumbar: { flex: 8 }, thoracic: { flex: 4 }, neck: { flex: 8 }, head: { flex: 2 },
      shoulderL: { flex: 68, abd: 24 }, shoulderR: { flex: 68, abd: 24 }, elbowL: { flex: 82 }, elbowR: { flex: 82 },
      handL: { flex: 22 }, handR: { flex: 22 },
      hipL: { flex: 100, abd: 46, twist: 12 }, hipR: { flex: 100, abd: 46, twist: 12 },
      kneeL: { flex: 96 }, kneeR: { flex: 96 }, ankleL: { flex: 8 }, ankleR: { flex: 8 },
    },
  },
  seated: {
    contacts: ['seat', 'soleL', 'soleR'],
    joints: {
      pelvis: { flex: -16 }, lumbar: { flex: 8 }, thoracic: { flex: 2 }, neck: { flex: 2 },
      shoulderL: { flex: 42, abd: 26 }, shoulderR: { flex: 42, abd: 26 }, elbowL: { flex: 62 }, elbowR: { flex: 62 },
      handL: { flex: 16 }, handR: { flex: 16 },
      hipL: { flex: 112, abd: 20 }, hipR: { flex: 112, abd: 20 }, kneeL: { flex: 118 }, kneeR: { flex: 118 },
      ankleL: { flex: 8 }, ankleR: { flex: 8 },
    },
  },
  butterfly: {
    contacts: ['seat', 'soleL', 'soleR'],
    joints: {
      pelvis: { flex: -12 }, lumbar: { flex: 6 }, thoracic: { flex: 2 },
      shoulderL: { flex: 50, abd: 24 }, shoulderR: { flex: 50, abd: 24 }, elbowL: { flex: 70 }, elbowR: { flex: 70 },
      handL: { flex: 18 }, handR: { flex: 18 },
      hipL: { flex: 95, abd: 42, twist: 12 }, hipR: { flex: 95, abd: 42, twist: 12 },
      kneeL: { flex: 112 }, kneeR: { flex: 112 }, ankleL: { flex: 10 }, ankleR: { flex: 10 },
    },
  },
  turtle: {
    contacts: ['kneelL', 'kneelR', 'palmL', 'palmR'],
    joints: {
      pelvis: { flex: 72 }, lumbar: { flex: 12 }, thoracic: { flex: 10 }, neck: { flex: -18 }, head: { flex: -6 },
      shoulderL: { flex: 138, abd: 22 }, shoulderR: { flex: 138, abd: 22 }, elbowL: { flex: 8 }, elbowR: { flex: 8 },
      handL: { flex: 4 }, handR: { flex: 4 },
      hipL: { flex: 38, abd: 16 }, hipR: { flex: 38, abd: 16 }, kneeL: { flex: 100 }, kneeR: { flex: 100 },
      ankleL: { flex: 20 }, ankleR: { flex: 20 },
    },
  },
  topGuard: {
    contacts: ['kneelL', 'kneelR'],
    joints: {
      pelvis: { flex: 6 }, lumbar: { flex: 4 }, thoracic: { flex: -6 }, neck: { flex: 2 },
      shoulderL: { flex: 36, abd: 32, twist: 8 }, shoulderR: { flex: 36, abd: 32, twist: 8 },
      elbowL: { flex: 86 }, elbowR: { flex: 86 }, handL: { flex: 14 }, handR: { flex: 14 },
      hipL: { flex: 6, abd: 16 }, hipR: { flex: 6, abd: 16 }, kneeL: { flex: 145 }, kneeR: { flex: 145 },
      ankleL: { flex: 20 }, ankleR: { flex: 20 },
    },
  },
  topSide: {
    contacts: ['kneelL', 'soleR', 'palmL'],
    joints: {
      pelvis: { flex: 72 }, lumbar: { flex: 10 }, thoracic: { flex: 8 }, neck: { flex: 6 }, head: { flex: 4 },
      shoulderL: { flex: 58, abd: 28 }, shoulderR: { flex: 36, abd: 34 }, elbowL: { flex: 70 }, elbowR: { flex: 62 },
      handL: { flex: 12 }, handR: { flex: 8 },
      hipL: { flex: 78, abd: 22 }, hipR: { flex: 42, abd: 28 }, kneeL: { flex: 118 }, kneeR: { flex: 96 },
      ankleL: { flex: 18 }, ankleR: { flex: 12 },
    },
  },
  topMount: {
    contacts: ['kneelL', 'kneelR'],
    joints: {
      pelvis: { flex: 8 }, lumbar: { flex: 4 }, thoracic: { flex: 2 }, neck: { flex: 8 }, head: { flex: 4 },
      shoulderL: { flex: 24, abd: 28 }, shoulderR: { flex: 24, abd: 28 }, elbowL: { flex: 48 }, elbowR: { flex: 48 },
      handL: { flex: 10 }, handR: { flex: 10 },
      hipL: { flex: 58, abd: 76 }, hipR: { flex: 58, abd: 76 }, kneeL: { flex: 122 }, kneeR: { flex: 122 },
      ankleL: { flex: 16 }, ankleR: { flex: 16 },
    },
  },
  topKob: {
    contacts: ['soleR'],
    joints: {
      pelvis: { flex: 8 }, lumbar: { flex: 4 }, thoracic: { flex: -4 }, neck: { flex: 2 },
      shoulderL: { flex: 28, abd: 22 }, shoulderR: { flex: 48, abd: 18 }, elbowL: { flex: 24 }, elbowR: { flex: 55 },
      handL: { flex: 8 }, handR: { flex: 12 },
      hipL: { flex: 78, abd: 10 }, hipR: { flex: 22, abd: 14 }, kneeL: { flex: 88 }, kneeR: { flex: 36 },
      ankleL: { flex: 30 }, ankleR: { flex: 12 },
    },
  },
  topBack: {
    contacts: ['seat'],
    joints: {
      pelvis: { flex: -4 }, lumbar: { flex: 8 }, thoracic: { flex: 6 }, neck: { flex: 4 },
      shoulderL: { flex: 62, abd: 22 }, shoulderR: { flex: 58, abd: 20 }, elbowL: { flex: 84 }, elbowR: { flex: 78 },
      handL: { flex: 18 }, handR: { flex: 16 },
      hipL: { flex: 72, abd: 54, twist: 6 }, hipR: { flex: 72, abd: 54, twist: 6 },
      kneeL: { flex: 112 }, kneeR: { flex: 112 }, ankleL: { flex: 12 }, ankleR: { flex: 12 },
    },
  },
  topKnee: {
    contacts: ['soleR', 'kneelL'],
    joints: {
      pelvis: { flex: 28 }, lumbar: { flex: 8 }, thoracic: { flex: 4 }, neck: { flex: 4 },
      shoulderL: { flex: 36, abd: 22 }, shoulderR: { flex: 28, abd: 18 }, elbowL: { flex: 40 }, elbowR: { flex: 30 },
      hipL: { flex: 70, abd: 12 }, hipR: { flex: 24, abd: 10 }, kneeL: { flex: 100 }, kneeR: { flex: 40 },
      ankleL: { flex: 18 }, ankleR: { flex: 10 },
    },
  },
  halfBottom: {
    contacts: ['seat', 'headBack', 'scapR'],
    joints: {
      pelvis: { flex: -68, twist: 16 }, lumbar: { flex: 4, twist: 8 }, thoracic: { flex: 2, twist: 6 },
      neck: { flex: 8 }, head: { flex: 2 },
      shoulderL: { flex: 36, abd: 18 }, shoulderR: { flex: 64, abd: 16 }, elbowL: { flex: 40 }, elbowR: { flex: 80 },
      handL: { flex: 10 }, handR: { flex: 16 },
      hipL: { flex: 62, abd: 16 }, hipR: { flex: 90, abd: 10 }, kneeL: { flex: 60 }, kneeR: { flex: 95 },
    },
  },
  halfTop: {
    contacts: ['kneelL', 'soleR'],
    joints: {
      pelvis: { flex: 42 }, lumbar: { flex: 10 }, thoracic: { flex: 6 }, neck: { flex: 6 },
      shoulderL: { flex: 64, abd: 16 }, shoulderR: { flex: 36, abd: 20 }, elbowL: { flex: 70 }, elbowR: { flex: 45 },
      hipL: { flex: 55, abd: 12 }, hipR: { flex: 28, abd: 14 }, kneeL: { flex: 110 }, kneeR: { flex: 55 },
      ankleL: { flex: 16 }, ankleR: { flex: 10 },
    },
  },
  deepHalf: {
    contacts: ['seat', 'headBack'],
    joints: {
      pelvis: { flex: -74, twist: -10 }, lumbar: { flex: 6 }, thoracic: { flex: 4 }, neck: { flex: 8 },
      shoulderL: { flex: 24, abd: 18 }, shoulderR: { flex: 18, abd: 14 }, elbowL: { flex: 30 }, elbowR: { flex: 24 },
      hipL: { flex: 118, abd: 18, twist: 12 }, hipR: { flex: 36, abd: 8 }, kneeL: { flex: 60 }, kneeR: { flex: 24 },
    },
  },
  dlrBottom: {
    contacts: ['seat', 'headBack'],
    joints: {
      pelvis: { flex: -80 }, lumbar: { flex: 6 }, thoracic: { flex: 4 }, neck: { flex: 8 },
      shoulderL: { flex: 76, abd: 18 }, shoulderR: { flex: 55, abd: 20 }, elbowL: { flex: 60 }, elbowR: { flex: 45 },
      handL: { flex: 16 }, handR: { flex: 12 },
      hipL: { flex: 64, abd: 34, twist: 16 }, hipR: { flex: 88, abd: 16 }, kneeL: { flex: 48 }, kneeR: { flex: 96 },
    },
  },
  frontHeadTop: {
    contacts: ['palmL', 'palmR', 'soleL', 'soleR'],
    joints: {
      pelvis: { flex: 62 }, lumbar: { flex: 8 }, thoracic: { flex: 6 }, neck: { flex: -6 }, head: { flex: -4 },
      shoulderL: { flex: 110, abd: 22 }, shoulderR: { flex: 80, abd: 26 }, elbowL: { flex: 24 }, elbowR: { flex: 70 },
      handL: { flex: 8 }, handR: { flex: 12 },
      hipL: { flex: 12, abd: 16 }, hipR: { flex: 10, abd: 14 }, kneeL: { flex: 28 }, kneeR: { flex: 24 },
      ankleL: { flex: 10 }, ankleR: { flex: 8 },
    },
  },
  frontHeadBottom: {
    contacts: ['kneelL', 'kneelR', 'palmL', 'palmR'],
    joints: {
      pelvis: { flex: 62 }, lumbar: { flex: 10 }, thoracic: { flex: 8 }, neck: { flex: -16 }, head: { flex: -8 },
      shoulderL: { flex: 120, abd: 16 }, shoulderR: { flex: 110, abd: 16 }, elbowL: { flex: 12 }, elbowR: { flex: 16 },
      handL: { flex: 4 }, handR: { flex: 4 },
      hipL: { flex: 42, abd: 12 }, hipR: { flex: 36, abd: 10 }, kneeL: { flex: 105 }, kneeR: { flex: 100 },
      ankleL: { flex: 16 }, ankleR: { flex: 12 },
    },
  },
  crucifixBottom: {
    contacts: ['seat', 'headBack'],
    joints: {
      pelvis: { flex: -70, twist: 42 }, lumbar: { twist: 10 }, thoracic: { twist: 8 }, neck: { flex: 6, twist: -8 },
      shoulderL: { flex: 96, abd: 55 }, shoulderR: { flex: 50, abd: 24 }, elbowL: { flex: 16 }, elbowR: { flex: 36 },
      hipL: { flex: 36, abd: 14 }, hipR: { flex: 64, abd: 8 }, kneeL: { flex: 36 }, kneeR: { flex: 72 },
    },
  },
  crucifixTop: {
    contacts: ['kneelL', 'kneelR'],
    joints: {
      pelvis: { flex: 36 }, lumbar: { flex: 8 }, thoracic: { flex: 6 }, neck: { flex: 4 },
      shoulderL: { flex: 64, abd: 18 }, shoulderR: { flex: 84, abd: 14 }, elbowL: { flex: 72 }, elbowR: { flex: 50 },
      handL: { flex: 12 }, handR: { flex: 10 },
      hipL: { flex: 50, abd: 14 }, hipR: { flex: 42, abd: 16 }, kneeL: { flex: 108 }, kneeR: { flex: 96 },
      ankleL: { flex: 16 }, ankleR: { flex: 14 },
    },
  },
  sMount: {
    contacts: ['kneelR', 'soleL', 'soleR'],
    joints: {
      pelvis: { flex: 16, twist: -12 }, lumbar: { flex: 4, twist: -6 }, thoracic: { flex: 2 }, neck: { flex: 8 },
      shoulderL: { flex: 28, abd: 18 }, shoulderR: { flex: 64, abd: 14 }, elbowL: { flex: 36 }, elbowR: { flex: 84 },
      handL: { flex: 8 }, handR: { flex: 14 },
      hipL: { flex: 72, abd: 22 }, hipR: { flex: 40, abd: 32 }, kneeL: { flex: 70 }, kneeR: { flex: 108 },
      ankleL: { flex: 16 }, ankleR: { flex: 20 },
    },
  },
};

export const PAIRS = {
  neutral: {
    a: { base: 'stand', x: 0, z: -0.78, yaw: 0 },
    b: { base: 'stand', x: 0, z: 0.78, yaw: 180 },
  },
  'side-control': {
    top: { base: 'topSide', x: -0.68, z: -0.01, yaw: 98, joints: {
      shoulderL: { flex: 18, abd: 36 }, shoulderR: { flex: 18, abd: 40 },
      elbowL: { flex: 80 }, elbowR: { flex: 80 },
      hipL: { flex: 74, abd: 28 }, hipR: { flex: 41, abd: 28 },
      kneeL: { flex: 82 }, kneeR: { flex: 66 },
    } },
    bottom: { base: 'supine', x: 0, z: 0, yaw: 0, joints: {
      shoulderL: { flex: 49, abd: 69 }, shoulderR: { flex: 25, abd: 61 },
      elbowL: { flex: 28 }, elbowR: { flex: 35 },
    } },
  },
  mount: {
    top: { base: 'topMount', x: 0, z: 0.14, yaw: 180, joints: {
      hipL: { flex: 50, abd: 78 }, hipR: { flex: 50, abd: 78 },
      kneeL: { flex: 110 }, kneeR: { flex: 110 },
    } },
    bottom: { base: 'supine', x: 0, z: 0, yaw: 0, joints: {
      shoulderL: { flex: 12, abd: 50 }, shoulderR: { flex: 12, abd: 50 },
      hipL: { flex: 4, abd: 16 }, hipR: { flex: 4, abd: 16 },
    } },
  },
  's-mount': {
    top: { base: 'sMount', x: 0.02, z: -0.12, yaw: 180 },
    bottom: { base: 'supine', x: 0, z: 0, yaw: 0 },
  },
  'knee-on-belly': {
    top: { base: 'topKob', x: -0.2, z: 0.02, yaw: 80 },
    bottom: { base: 'supine', x: 0, z: 0, yaw: 0 },
  },
  'closed-guard': {
    top: { base: 'topGuard', x: 0, z: 0.50, yaw: 180, joints: {
      hipL: { abd: 28 }, hipR: { abd: 28 }, kneeL: { flex: 130 }, kneeR: { flex: 130 },
    } },
    bottom: { base: 'guardBottom', x: 0, z: -0.10, yaw: 0, joints: {
      hipL: { flex: 68, abd: 62 }, hipR: { flex: 68, abd: 62 },
      kneeL: { flex: 64 }, kneeR: { flex: 64 },
    } },
  },
  butterfly: {
    top: { base: 'topGuard', x: 0, z: 0.22, yaw: 180 },
    bottom: { base: 'butterfly', x: 0, z: -0.12, yaw: 0 },
  },
  dlr: {
    top: { base: 'stand', x: 0.05, z: 0.62, yaw: 180, joints: { hipL: { flex: 18 }, kneeL: { flex: 22 }, hipR: { flex: 8 }, kneeR: { flex: 12 } } },
    bottom: { base: 'dlrBottom', x: 0, z: 0, yaw: 0 },
  },
  'collar-sleeve': {
    top: { base: 'stand', x: 0, z: 0.7, yaw: 180 },
    bottom: { base: 'supine', x: 0, z: 0, yaw: 0, joints: {
      shoulderL: { flex: 90, abd: 18 }, shoulderR: { flex: 70, abd: 22 },
      elbowL: { flex: 55 }, elbowR: { flex: 40 },
      hipL: { flex: 55, abd: 20 }, hipR: { flex: 40, abd: 16 },
      kneeL: { flex: 40 }, kneeR: { flex: 30 },
    } },
  },
  'half-guard': {
    top: { base: 'halfTop', x: -0.16, z: 0.08, yaw: 80 },
    bottom: { base: 'halfBottom', x: 0, z: 0, yaw: 0 },
  },
  dogfight: {
    top: { base: 'shot', x: 0, z: 0.28, yaw: 180, contacts: ['kneelL', 'kneelR'] },
    bottom: { base: 'shot', x: 0, z: -0.28, yaw: 0, contacts: ['kneelL', 'kneelR'], joints: {
      shoulderL: { flex: 40, abd: 20 }, elbowL: { flex: 70 },
    } },
  },
  'deep-half': {
    top: { base: 'bent', x: 0.08, z: 0.35, yaw: 170 },
    bottom: { base: 'deepHalf', x: 0, z: 0.05, yaw: 0 },
  },
  'front-headlock': {
    top: { base: 'frontHeadTop', x: 0.05, z: -0.42, yaw: 8 },
    bottom: { base: 'frontHeadBottom', x: 0, z: 0.22, yaw: 0 },
  },
  'back-control': {
    top: { base: 'topBack', x: 0, z: -0.48, yaw: 0, joints: { hipL: { abd: 66 }, hipR: { abd: 66 } } },
    bottom: { base: 'seated', x: 0, z: 0.08, yaw: 0, joints: { thoracic: { flex: 8 }, lumbar: { flex: 6 } } },
  },
  turtle: {
    top: { base: 'frontHeadTop', x: -0.01, z: -0.54, yaw: 4, joints: {
      shoulderL: { flex: 31, abd: 54 }, shoulderR: { flex: 31, abd: 54 },
      elbowL: { flex: 54 }, elbowR: { flex: 54 },
    } },
    bottom: { base: 'turtle', x: 0, z: 0.06, yaw: 0, joints: { hipL: { abd: 30 }, hipR: { abd: 30 } } },
  },
  crucifix: {
    top: { base: 'crucifixTop', x: 0.05, z: -0.2, yaw: 20 },
    bottom: { base: 'crucifixBottom', x: 0, z: 0, yaw: 0 },
  },
  'single-leg': {
    top: { base: 'shot', x: 0.16, z: -0.22, yaw: 16, contacts: ['soleL', 'kneelR'] },
    bottom: { base: 'stand', x: 0, z: 0.38, yaw: 180, joints: {
      hipL: { flex: 62, abd: 12 }, kneeL: { flex: 74 },
      hipR: { flex: 12 }, kneeR: { flex: 16 },
    } },
  },
};

export function mergeJoints(baseJoints, over) {
  const out = {};
  const keys = new Set([...Object.keys(baseJoints || {}), ...Object.keys(over || {})]);
  for (const k of keys) {
    out[k] = { flex: 0, abd: 0, twist: 0, ...(baseJoints?.[k] || {}), ...(over?.[k] || {}) };
  }
  return out;
}

export function materializeBody(spec) {
  const base = BASES[spec.base];
  if (!base) throw new Error(`Unknown base "${spec.base}"`);
  const contacts = (spec.contacts || base.contacts).map((c) => (
    typeof c === 'string' ? { id: c, y: MAT } : { id: c.id, y: c.y ?? MAT }
  ));
  return {
    base: spec.base,
    x: spec.x || 0,
    z: spec.z || 0,
    yaw: spec.yaw || 0,
    joints: mergeJoints(base.joints, spec.joints),
    contacts,
  };
}

export function materializeWho(who) {
  const out = {};
  for (const role of Object.keys(who)) out[role] = materializeBody(who[role]);
  return out;
}

/** Canonical pair, plus per-role overrides (base change drops the pair's joint deltas). */
export function pairWho(id, over = {}) {
  const pair = PAIRS[id];
  if (!pair) throw new Error(`Unknown pair "${id}"`);
  const who = {};
  for (const role of Object.keys(pair)) {
    const src = pair[role];
    const o = over[role] || {};
    const baseChanged = o.base && o.base !== src.base;
    who[role] = {
      base: o.base || src.base,
      x: o.x ?? src.x,
      z: o.z ?? src.z,
      yaw: o.yaw ?? src.yaw,
      joints: mergeJoints(baseChanged ? {} : src.joints, o.joints),
      contacts: o.contacts || (baseChanged ? undefined : src.contacts),
    };
  }
  return who;
}

export function raw(base, x, z, yaw, joints, contacts) {
  return { base, x, z, yaw, joints: joints || {}, contacts };
}

function lerp(a, b, t) { return a + (b - a) * t; }

export function lerpAngle(a, b, t) {
  const d = ((b - a + 540) % 360) - 180;
  return a + d * t;
}

export function lerpBody(a, b, t) {
  const joints = {};
  const keys = new Set([...Object.keys(a.joints), ...Object.keys(b.joints)]);
  for (const k of keys) {
    const A = a.joints[k] || {};
    const B = b.joints[k] || {};
    joints[k] = {
      flex: lerp(A.flex || 0, B.flex || 0, t),
      abd: lerp(A.abd || 0, B.abd || 0, t),
      twist: lerp(A.twist || 0, B.twist || 0, t),
    };
  }
  return {
    x: lerp(a.x, b.x, t),
    z: lerp(a.z, b.z, t),
    yaw: lerpAngle(a.yaw, b.yaw, t),
    joints,
    contacts: t < 0.65 ? a.contacts : b.contacts,
  };
}

export function sampleWho(whoA, whoB, t) {
  const A = materializeWho(whoA);
  const B = materializeWho(whoB);
  const out = {};
  for (const k of Object.keys(A)) {
    if (!B[k]) throw new Error(`Step is missing role "${k}"`);
    out[k] = lerpBody(A[k], B[k], t);
  }
  return out;
}

export const OPEN_ROLES = { a: 'blue', b: 'red', top: 'blue', bottom: 'red' };

/** Map role-keyed bodies onto rashguard colors. */
export function colorize(who, roles) {
  const out = {};
  for (const role of Object.keys(who)) {
    const color = roles[role];
    if (color !== 'blue' && color !== 'red') throw new Error(`Role "${role}" has no rashguard in the line`);
    if (out[color]) throw new Error(`Both roles landed on ${color}`);
    out[color] = who[role];
  }
  if (!out.blue || !out.red) throw new Error('A pose must place both athletes');
  return out;
}

export function blendWho(A, B, t) {
  const out = {};
  for (const k of Object.keys(A)) {
    if (!B[k]) throw new Error(`Blend is missing ${k}`);
    out[k] = lerpBody(A[k], B[k], t);
  }
  return out;
}

export function resolveFinish(finish, roles) {
  if (!finish || finish === 'keep') return { ...roles };
  if (finish === 'swap') return { ...roles, top: roles.bottom, bottom: roles.top };
  if (finish === 'reset') return { ...OPEN_ROLES };
  const next = { ...roles };
  for (const [slot, src] of Object.entries(finish)) next[slot] = roles[src] || src;
  return next;
}

export function assertInLimits(joints, label, sink) {
  for (const [name, j] of Object.entries(joints)) {
    const lim = LIMITS[name];
    if (!lim) continue;
    for (const ch of ['flex', 'abd', 'twist']) {
      const v = j[ch] || 0;
      if (v < lim[ch][0] - 0.1 || v > lim[ch][1] + 0.1) sink.push(`${label} ${name}.${ch} ${v}`);
    }
  }
}
