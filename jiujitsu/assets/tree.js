// Directed study of Brazilian jiu-jitsu: positions are nodes, techniques are edges.
// A step does not store a skeleton. It stores where it sits between the position
// you left and the position you are entering, so playback can interpolate.

import { pairWho, materializeWho, materializeBody, colorize, blendWho, resolveFinish } from './poses.js';

export const STEP_T = [0, 0.22, 0.48, 0.75, 1];
export const STEP_NAMES = [
  'Setup & Grips',
  'Off-Balance / Kuzushi',
  'Entry & Hip Angle',
  'Mechanics / Control',
  'Finish',
];

export const FAMILIES = [
  { id: 'standing', title: 'Standing', positions: ['neutral'] },
  { id: 'guard', title: 'Guard', positions: ['closed-guard'] },
  { id: 'pins', title: 'Pins', positions: ['side-control', 'mount'] },
  { id: 'back', title: 'Back & turtle', positions: ['back-control', 'turtle'] },
];

export const POSITIONS = {
  neutral: {
    name: 'Standing / Neutral',
    family: 'standing',
    blurb: 'Both athletes in a staggered stance, hands up, neither base committed. Every grip from here is a question the other person can answer.',
  },
  'closed-guard': {
    name: 'Closed Guard',
    family: 'guard',
    blurb: 'Ankles crossed, hips close, two hands on the posture. The bottom athlete owns the distance. The top athlete owns the posts.',
  },
  'side-control': {
    name: 'Side Control',
    family: 'pins',
    blurb: 'Chest on chest, hips low, knees wide. The pin is a wedge. The escape is a frame and a shrimp.',
  },
  mount: {
    name: 'Mount',
    family: 'pins',
    blurb: 'Knees on the mat, hips heavy on the belly, hooks or feet tucked. Height is the weapon and the liability.',
  },
  'back-control': {
    name: 'Back Control',
    family: 'back',
    blurb: 'Seatbelt and hooks. The spine of the bottom athlete is the axis. Hands fight the choking arm, not the body.',
  },
  turtle: {
    name: 'Turtle',
    family: 'back',
    blurb: 'Knees and hands on the mat, elbows tight, forehead heavy. A shell. The top athlete wants a hook, a clock, or a crucifix.',
  },
};


const N = (coach, wedge, frame, lever, pressure, error, counter) =>
  ({ coach, wedge, frame, lever, pressure, error, counter });

function story(p) {
  return [
    N(
      `${p.name}. ${p.grip}`,
      p.wedge,
      p.frame,
      'Bend the elbows and shorten the lever before you pull.',
      'Hands first, weight second.',
      p.gripError || 'Gripping so hard the arms straighten and the counter arrives for free.',
      p.counter,
    ),
    N(
      `Kuzushi: ${p.off}`,
      p.wedge,
      'The frame that matters is the one in front of their shoulder, not the one you abandoned.',
      p.lever,
      'Move the head past the base. The hips follow a head that has nowhere to post.',
      'Yanking without first taking the post away.',
      p.counter,
    ),
    N(
      `Entry, and the counter window: ${p.entry}`,
      p.wedge,
      p.frame,
      p.lever,
      p.pressure,
      'Committing the hips before the angle exists. This is where the line branches.',
      p.window || p.counter,
    ),
    N(
      `Mechanics: ${p.mech}`,
      p.wedge,
      p.frame,
      p.fulcrum || p.lever,
      p.pressure,
      p.error,
      p.counter,
    ),
    N(
      `Finish: ${p.finish}`,
      p.wedge,
      'Keep the frame you used to enter. A finish that lets the frame die gives the escape its wedge.',
      p.fulcrum || p.lever,
      p.finishPressure || p.pressure,
      p.finishError || p.error,
      p.counter,
    ),
  ];
}

function mv(partial) {
  const notes = partial.notes || story(partial);
  return { window: 2, bucket: 'move', ...partial, notes };
}

const arm = (who, joints) => ({ [who]: { joints } });

export const MOVES = [
  mv({
    id: 'double-leg', name: 'Double Leg Takedown', category: 'Takedown', actor: 'a',
    from: 'neutral', to: 'side-control', finish: { top: 'a', bottom: 'b' },
    grip: 'Collar tie or elbow-and-wrist, lead foot outside their lead foot, eyes on the chest.',
    wedge: 'The shoulder becomes the wedge against the thigh, not the forehead against the knee.',
    frame: 'Their hands on your shoulders are the frames you have to beat before the level change.',
    lever: 'Your hips are the fulcrum. The head stays outside so their weight falls onto the forefoot.',
    pressure: 'Drive through the thighs toward their heels, chest close, back heel off last.',
    off: 'A sharp level change pulls their posture onto the toes before the knees ever touch the mat.',
    entry: 'Rear knee down, lead knee outside, head on the outside hip, both arms around the thighs.',
    mech: 'The shoulder turns the corner and the hips finish square. You run the legs, you do not lift them.',
    finish: 'They land and you climb to a chest-to-chest side pin, knees wide, hips low.',
    error: 'Shooting from too far and arriving with straight arms and a floating head.',
    counter: 'Sprawl the hips back and down the instant the shoulder passes the thigh.',
    mid: {
      blue: { base: 'shot', x: 0.14, z: -0.18, yaw: 12 },
      red: { base: 'bent', x: 0, z: 0.42, yaw: 180 },
    },
  }),
  mv({
    id: 'sprawl', name: 'Sprawl', category: 'Escape', bucket: 'counter', actor: 'b',
    from: 'neutral', to: 'turtle', finish: 'swap', branchOnly: true, branchesFrom: 'double-leg',
    startFrom: { id: 'double-leg', t: 0.48 },
    grip: 'Hands find the near shoulder and the hip as the shot arrives. The elbows stay heavy.',
    wedge: 'Hips thrown back and down, so their shoulder meets the mat instead of your center.',
    frame: 'A forearm across the upper back keeps their head from coming back up.',
    lever: 'Your hips are behind their head. Their spine is the lever you fold.',
    pressure: 'Chest on the upper back, hips heavier than your hands.',
    off: 'The shot already took their posture. You answer by taking your hips off their line of drive.',
    entry: 'Both feet kick back, hips land heavy, head comes up as they shell.',
    mech: 'Walk the hips toward the near shoulder and keep your chest on their back.',
    finish: 'Turtle: their knees and hands on the mat, your chest on the upper back.',
    error: 'Sprawling up instead of down, which leaves a pocket for the shot to regather.',
    counter: 'If the hips are late, circle off the shot and face them before the hands lock.',
    mid: {
      top: { base: 'sprawl', x: 0.04, z: -0.66, yaw: 8 },
      bottom: { base: 'shot', x: 0.1, z: 0.46, yaw: 16, contacts: ['soleL', 'kneelR'] },
    },
  }),
  mv({
    id: 'guard-pull', name: 'Guard Pull', category: 'Transition', actor: 'a',
    from: 'neutral', to: 'closed-guard', finish: { top: 'b', bottom: 'a' },
    grip: 'Sleeve and collar, with a foot already on the hip.',
    wedge: 'The foot on the hip keeps them from following you down into a smash.',
    frame: 'Your shin on their belt line is a frame. Their posture is the frame you are about to break.',
    lever: 'You sit under them. Their weight, pulled forward, closes your guard.',
    pressure: 'Pull them forward and sit straight down. Do not jump from a distance.',
    off: 'A seated level change, foot on the hip, breaks their stance onto the front foot.',
    entry: 'You sit, the second foot finds the hip, and the knees open as they catch their balance.',
    mech: 'Ankles cross behind them only after the hips are close.',
    finish: 'Closed guard, broken posture, two hands on the collar or the sleeve.',
    error: 'Falling backward with straight arms and no foot on the hip.',
    counter: 'Posture up, hands on the biceps, and start the pass as the hips hit the mat.',
    mid: {
      top: { base: 'topGuard', x: 0, z: 0.34, yaw: 180 },
      bottom: { base: 'seated', x: 0, z: -0.22, yaw: 0 },
    },
  }),
  mv({
    id: 'scissor', name: 'Scissor Sweep', category: 'Sweep', actor: 'bottom',
    from: 'closed-guard', to: 'mount', finish: 'swap',
    grip: 'Sleeve and collar. The sleeve hand pins the wrist so they cannot post.',
    wedge: 'The shin across the belt is the wedge. The other leg chops the near knee.',
    frame: 'Their posted hand is the frame that kills the sweep. Control the wrist first.',
    lever: 'Your legs are a scissors. Their base is the load.',
    pressure: 'Chop and pull together. The sweep is a cut, not a shove.',
    off: 'Open the guard and angle your hips so their head is behind their heels.',
    entry: 'Shin across the stomach, other foot on the mat, wrist pinned.',
    mech: 'The top leg drives across as the bottom leg cuts. Look where you want them to fall.',
    finish: 'You come up to mount, knees wide, hips on the belly.',
    error: 'Scissoring without the wrist. They post and the sweep dies.',
    counter: 'Post the hand on the mat and drive the knee through before the chop lands.',
    mid: {
      top: { base: 'topGuard', x: 0.32, z: 0.62, yaw: 160 },
      bottom: { base: 'guardBottom', x: -0.16, z: -0.32, yaw: 18, joints: { hipL: { abd: 72 }, hipR: { abd: 72 }, kneeL: { flex: 54 }, kneeR: { flex: 54 } } },
    },
  }),
  mv({
    id: 'knee-cut', name: 'Knee Cut Pass', category: 'Pass', actor: 'top',
    from: 'closed-guard', to: 'side-control', finish: 'keep', branchesFrom: 'scissor',
    startFrom: { id: 'scissor', t: 0.48 },
    grip: 'Crossface or collar, far knee pinching their thigh.',
    wedge: 'The cutting knee is the wedge that splits the guard.',
    frame: 'Their knee shield is the frame. Kill it before the hips slide through.',
    lever: 'Your hips are the lever. The cut is a slide, not a jump.',
    pressure: 'Shoulder heavy, hips low, the free leg long behind you.',
    off: 'They opened for the sweep. Use that opening to put the knee across.',
    entry: 'Knee slices across the thigh, head stays tight to their chest.',
    mech: 'Clear the bottom leg and settle the hips beside theirs.',
    finish: 'Side control, chest on chest, knees wide.',
    error: 'Cutting with the hips high, which lets them recover guard.',
    counter: 'Shrimp as the knee crosses and put a knee back inside.',
    mid: {
      top: { base: 'halfTop', x: -0.40, z: 0.18, yaw: 78 },
      bottom: { base: 'halfBottom', x: 0.10, z: -0.12, yaw: 0 },
    },
  }),
  mv({
    id: 'guard-pass', name: 'Knee Cut to Side Control', category: 'Pass', actor: 'top',
    from: 'closed-guard', to: 'side-control', finish: 'keep',
    grip: 'Collar and sleeve, or a crossface as the knee comes through.',
    wedge: 'The knee across the thigh is the wedge.',
    frame: 'Their legs are the frames. Open them before you commit the hips.',
    lever: 'Hips low, the pass is a slide around the legs.',
    pressure: 'Chest heavy once the knee clears. Do not stall in the half.',
    off: 'Break the closed ankles by standing the posture and pinning a knee.',
    entry: 'One knee cuts across, the other leg steps free.',
    mech: 'Clear the last hook and drop the hips beside them.',
    finish: 'Side control, chest on chest.',
    error: 'Passing with the head high and the hips back.',
    counter: 'Recover closed guard before the knee clears the hip.',
    mid: {
      top: { base: 'halfTop', x: -0.54, z: 0.28, yaw: 60 },
      bottom: { base: 'guardBottom', x: 0.04, z: -0.08, yaw: 0, joints: { hipL: { flex: 68, abd: 62 }, hipR: { flex: 68, abd: 62 }, kneeL: { flex: 64 }, kneeR: { flex: 64 } } },
    },
  }),
  mv({
    id: 'to-mount', name: 'Knee to Mount', category: 'Transition', actor: 'top',
    from: 'side-control', to: 'mount', finish: 'keep',
    grip: 'Crossface and underhook, or a far-side collar.',
    wedge: 'The knee sliding over the belly is the wedge.',
    frame: 'Their near elbow is the frame. Pin it before the knee travels.',
    lever: 'Your hips stay low. The mount is a slide, not a hop.',
    pressure: 'Chest stays on them until the second knee clears.',
    off: 'They turn in. Take the space the turn just gave you.',
    entry: 'Near knee slides over the belt, foot stays heavy.',
    mech: 'The far knee follows. Sit the hips down as the knees land.',
    finish: 'Mount, knees on the mat, hips on the belly.',
    error: 'Jumping to mount and leaving a knee in the air.',
    counter: 'Shrimp as the knee lifts and put your own knee back inside.',
    mid: {
      top: { base: 'topMount', x: -0.06, z: 0.04, yaw: 140 },
      bottom: { base: 'supine', x: 0, z: 0, yaw: 0 },
    },
  }),
  mv({
    id: 'shrimp', name: 'Shrimp to Guard', category: 'Escape', bucket: 'counter', actor: 'bottom',
    from: 'side-control', to: 'closed-guard', finish: 'keep',
    grip: 'Frames on the hip and the shoulder. The frames make the space.',
    wedge: 'The near knee coming back inside is the wedge.',
    frame: 'Forearm on the hip, other hand on the shoulder. Both frames stay.',
    lever: 'Your hips shrimp away. Their chest is the load you move off.',
    pressure: 'Make space first, then put the knee in. Do not bench-press the pin.',
    off: 'Turn to your side and shrimp until a knee can enter.',
    entry: 'Hips slide away, near knee comes inside their hip.',
    mech: 'The second knee follows and the ankles close.',
    finish: 'Closed guard, their posture broken.',
    error: 'Shrimping flat on your back with no frames.',
    counter: 'Follow the shrimp and keep the chest heavy before the knee enters.',
    mid: {
      top: { base: 'topSide', x: -0.52, z: 0.12, yaw: 90 },
      bottom: { base: 'supine', x: 0.14, z: -0.18, yaw: 12, joints: { hipL: { flex: 70 }, kneeL: { flex: 80 }, shoulderL: { abd: 70 }, shoulderR: { abd: 70 } } },
    },
  }),
  mv({
    id: 'armbar-mt', name: 'Armbar from Mount', category: 'Submission', actor: 'top',
    from: 'mount', to: 'mount', finish: 'keep',
    toOver: { top: { joints: { hipL: { flex: 40, abd: 30 }, hipR: { flex: 70, abd: 20 }, kneeL: { flex: 80 }, shoulderR: { flex: 50 }, elbowR: { flex: 20 } } }, bottom: { joints: { shoulderR: { flex: 80, abd: 10 }, elbowR: { flex: 16 } } } },
    grip: 'Two hands on one wrist, elbow pinned. Thumb side up.',
    wedge: 'Your hips, turned, wedge the elbow against your body.',
    frame: 'Their free hand will push your hip. The leg over the head denies the turn.',
    lever: 'The elbow is a hinge. Your hips are the force.',
    pressure: 'Hips heavy, a small bite, knees pinching the arm.',
    off: 'They push. Climb the hips and isolate the arm before you swing the leg.',
    entry: 'Leg over the face, hips turn, the arm stays trapped.',
    mech: 'Knees pinch. Thumb points up. Hips lift only as far as the elbow allows.',
    finish: 'A short hip extension. Hold and ask for the tap.',
    error: 'An armbar with the thumb down, which lets the elbow hitchhike out.',
    counter: 'Trap the foot and roll before the hips turn.',
    fulcrum: 'Fulcrum: their elbow, held still between your thighs.',
    mid: {
      top: { base: 'topMount', x: 0.08, z: 0.22, yaw: 150, joints: { hipR: { flex: 40 } } },
      bottom: { base: 'supine', x: 0, z: -0.06, yaw: 0 },
    },
  }),
  mv({
    id: 'upa', name: 'Upa / Trap and Roll', category: 'Escape', bucket: 'counter', actor: 'bottom',
    from: 'mount', to: 'closed-guard', finish: 'swap',
    grip: 'Trap the arm and the same-side foot. Both traps stay.',
    wedge: 'The bridge turns them over the trapped side.',
    frame: 'Their posted hand is the frame. The trap removes it.',
    lever: 'Your hips are the lever. Their trapped base is the fulcrum.',
    pressure: 'Bridge toward the trapped shoulder, then roll.',
    off: 'They sit high. Trap before they post.',
    entry: 'Arm pinned to your chest, foot hooked over theirs.',
    mech: 'Bridge and turn. Follow them over and land in their guard.',
    finish: 'You are inside closed guard, posture still broken.',
    error: 'Bridging straight up with nothing trapped.',
    counter: 'Post the free hand wide and ride the bridge.',
    mid: {
      top: { base: 'topMount', x: 0.16, z: 0.28, yaw: 150 },
      bottom: { base: 'supine', x: -0.08, z: -0.12, yaw: 20, joints: { pelvis: { flex: -60 }, hipL: { flex: 40 } } },
    },
  }),
  mv({
    id: 'back-take', name: 'Back Take from Turtle', category: 'Transition', actor: 'top',
    from: 'turtle', to: 'back-control', finish: 'keep',
    grip: 'Seatbelt: one arm over the shoulder, one under the armpit, hands clasped.',
    wedge: 'The first hook is the wedge that stops them turning in.',
    frame: 'Their elbow on the mat is the frame. Lift it before the hook enters.',
    lever: 'Your chest stays on their back. The hips follow the hook.',
    pressure: 'Heavy chest, then the second hook.',
    off: 'They shell. Break the shell by lifting the near elbow.',
    entry: 'Seatbelt locked, near hook slides inside the thigh.',
    mech: 'Roll them or sit them up as the second hook enters.',
    finish: 'Back control, chest to back, hooks in, seatbelt closed.',
    error: 'Chasing the neck before the hooks are in.',
    counter: 'Sit to the hip and face them before the second hook lands.',
    mid: {
      top: { base: 'topBack', x: 0.12, z: -0.58, yaw: 16 },
      bottom: { base: 'turtle', x: 0, z: 0.18, yaw: 0 },
    },
  }),
  mv({
    id: 'rnc', name: 'Rear Naked Choke', category: 'Submission', actor: 'top',
    from: 'back-control', to: 'back-control', finish: 'keep',
    toOver: { top: { joints: { shoulderR: { flex: 78, abd: 12 }, elbowR: { flex: 118 }, shoulderL: { flex: 64 }, elbowL: { flex: 96 } } }, bottom: { joints: { neck: { flex: 16 } } } },
    grip: 'The choking arm slides under the chin. The other hand covers the biceps.',
    wedge: 'Your chest on their back is the wedge. The hooks keep the hips from sliding out.',
    frame: 'Their hands on the choking wrist are the frame. Hide the wrist in the elbow.',
    lever: 'The forearm is the lever. The neck is not a handle to yank.',
    pressure: 'Chest tight, elbows in, a small squeeze.',
    off: 'They defend the collar. Swim the arm under the chin while the seatbelt stays.',
    entry: 'Wrist past the chin, hand to the opposite shoulder.',
    mech: 'Second hand covers the biceps. Elbows close.',
    finish: 'A short squeeze. Release when they tap.',
    error: 'A shallow arm on the jaw.',
    counter: 'Two-on-one the choking wrist and turn in before the second hand covers.',
    choke: 'bottom',
    mid: {
      top: { base: 'topBack', x: 0, z: -0.28, yaw: 0, joints: { shoulderR: { flex: 70 }, elbowR: { flex: 100 } } },
      bottom: { base: 'seated', x: 0, z: 0.22, yaw: 0 },
    },
  }),
  mv({
    id: 'hand-fight', name: 'Hand Fight Escape', category: 'Escape', bucket: 'counter', actor: 'bottom',
    from: 'back-control', to: 'turtle', finish: 'keep',
    grip: 'Two hands on the choking wrist. The chin stays tucked.',
    wedge: 'Your hip sliding to the mat is the wedge that clears the hook.',
    frame: 'The two-on-one is the frame. Do not reach behind you.',
    lever: 'Turn toward the choking arm. Their chest is the load you slip.',
    pressure: 'Hands first, then the hip, then the turn.',
    off: 'They commit the choke. Peel the wrist before the second hand covers.',
    entry: 'Wrist controlled, near hip drops, shoulder turns in.',
    mech: 'Clear the hook and come to your knees facing away, then shell.',
    finish: 'Turtle, their chest no longer glued to your back.',
    error: 'Turning the wrong way, into the choking arm.',
    counter: 'Follow the turn and put the hook back before they face you.',
    mid: {
      top: { base: 'topBack', x: 0.04, z: -0.06, yaw: 10 },
      bottom: { base: 'seated', x: 0, z: 0.12, yaw: 16, joints: { thoracic: { twist: 18 } } },
    },
  }),
  mv({
    id: 'standup', name: 'Stand Up', category: 'Escape', bucket: 'counter', actor: 'bottom',
    from: 'turtle', to: 'neutral', finish: 'reset',
    grip: 'Hands on your own knees, head up last.',
    wedge: 'The first posted foot is the wedge that builds the base.',
    frame: 'Elbows stay inside the knees until the foot is posted.',
    lever: 'The legs stand you up. The back stays rounded until both feet are down.',
    pressure: 'Back foot up, head up, hands fighting whatever is on the waist.',
    off: 'They are heavy on the shell. Build the base before you turn.',
    entry: 'One foot between the hands, post, second foot finds the floor.',
    mech: 'Turn to face them as you rise.',
    finish: 'Neutral stance, hands up.',
    error: 'Standing with the head still down.',
    counter: 'Chop the posted ankle and put the chest back on the shoulders.',
    mid: {
      top: { base: 'topSide', x: 0.08, z: -0.42, yaw: 10, contacts: ['kneelL', 'kneelR'] },
      bottom: { base: 'bent', x: 0, z: 0.22, yaw: 0 },
    },
  }),
];


const byId = Object.fromEntries(MOVES.map((m) => [m.id, m]));

export function getMove(id) {
  return byId[id];
}

export function movesFrom(positionId) {
  return MOVES.filter((m) => !m.branchOnly && (Array.isArray(m.from) ? m.from : [m.from]).includes(positionId));
}

export function branchesOf(moveId) {
  return MOVES.filter((m) => m.branchesFrom === moveId);
}

function realize(positionId, over, roles) {
  return colorize(materializeWho(pairWho(positionId, over)), roles);
}

function realizeColors(spec) {
  return { blue: materializeBody(spec.blue), red: materializeBody(spec.red) };
}

export function poseMove(move, roles, t, fromPosition, depth = 0) {
  if (depth > 5) throw new Error(`Counter chain too deep at ${move.id}`);
  let A;
  if (move.startFrom) {
    const parent = byId[move.startFrom.id];
    if (!parent) throw new Error(`${move.id} starts from missing ${move.startFrom.id}`);
    A = poseMove(parent, roles, move.startFrom.t ?? 0.48, null, depth + 1);
  } else {
    const fromPos = fromPosition && (Array.isArray(move.from) ? move.from : [move.from]).includes(fromPosition)
      ? fromPosition
      : (Array.isArray(move.from) ? move.from[0] : move.from);
    A = realize(fromPos, move.fromOver, roles);
  }
  const end = resolveFinish(move.finish, roles);
  const B = realize(move.to, move.toOver, end);
  const u = Math.min(1, Math.max(0, t));
  if (move.mid) {
    const M = move.mid.blue || move.mid.red
      ? realizeColors(move.mid)
      : colorize(materializeWho(move.mid), roles);
    if (u <= 0.48) return blendWho(A, M, u / 0.48);
    return blendWho(M, B, (u - 0.48) / 0.52);
  }
  return blendWho(A, B, u);
}

export function finishRoles(move, roles) {
  return resolveFinish(move.finish, roles);
}

export function lint() {
  const problems = [];
  const ids = new Set();
  for (const m of MOVES) {
    if (ids.has(m.id)) problems.push(`duplicate ${m.id}`);
    ids.add(m.id);
    if (!POSITIONS[m.to]) problems.push(`${m.id} → unknown ${m.to}`);
    const froms = m.from ? (Array.isArray(m.from) ? m.from : [m.from]) : [];
    for (const f of froms) if (!POSITIONS[f]) problems.push(`${m.id} from unknown ${f}`);
    if (m.startFrom && !byId[m.startFrom.id]) problems.push(`${m.id} startFrom ${m.startFrom.id}`);
    if (m.branchesFrom && !byId[m.branchesFrom]) problems.push(`${m.id} branch ${m.branchesFrom}`);
    if (!m.notes || m.notes.length !== 5) problems.push(`${m.id} notes`);
    for (const n of m.notes || []) {
      for (const k of ['coach', 'wedge', 'frame', 'lever', 'pressure', 'error', 'counter']) {
        if (!n[k]) problems.push(`${m.id} missing ${k}`);
      }
    }
  }
  for (const fam of FAMILIES) for (const id of fam.positions) if (!POSITIONS[id]) problems.push(`family ${id}`);
  return problems;
}
