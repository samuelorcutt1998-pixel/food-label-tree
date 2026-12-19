// Jiu-jitsu studio. Three.js r160, same generation as anatomy/viewer3d:
// physical materials, a parented frame chain, orbit controls. Two full skeletons
// instead of one joint, plus a directed tree of attacks and answers.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { preloadFigure, createAvatar, measureOverlap, measureMeshPenetration, fittedVolumes, stanceReport, separatePair } from './rig.js';
import { initPhysics, createPair, drivePair } from './physics.js';
import { OPEN_ROLES, materializeWho, colorize, pairWho } from './poses.js';
import {
  FAMILIES, POSITIONS, MOVES, STEP_T, STEP_NAMES,
  poseMove, finishRoles, movesFrom, branchesOf, lint, getMove,
} from './tree.js';

const $ = (id) => document.getElementById(id);
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const smooth = (t) => t * t * (3 - 2 * t);
const CATEGORIES = ['All', 'Takedown', 'Sweep', 'Pass', 'Submission', 'Escape', 'Transition'];

const state = {
  line: [{ position: 'neutral', roles: { ...OPEN_ROLES }, via: null }],
  focus: 0,
  view: 'rest',
  cursor: 0,
  playing: false,
  loop: false,
  speed: 1,
  query: '',
  category: 'All',
  preset: 'Side View',
  bio: true,
  rolesAtFocus: { ...OPEN_ROLES },
};

await preloadFigure();
await initPhysics();
const avatars = {
  blue: createAvatar({ id: 'blue', palette: 'blue' }),
  red: createAvatar({ id: 'red', palette: 'red' }),
};
const ragdolls = createPair(avatars.blue, avatars.red);
let physicsReset = true;

const viewEl = $('canvas-host');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
renderer.setSize(viewEl.clientWidth, viewEl.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1612);
scene.fog = new THREE.Fog(0x1a1612, 16, 32);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.62;
pmrem.dispose();
scene.add(avatars.blue.root, avatars.red.root);

const camera = new THREE.PerspectiveCamera(38, viewEl.clientWidth / viewEl.clientHeight, 0.08, 40);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0.7, 0);
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 0.8;
controls.maxDistance = 12;
controls.enablePan = true;
controls.zoomSpeed = 0.8;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
renderer.domElement.style.touchAction = 'none';
camera.position.set(3.5, 1.7, 0.4);

buildDojo(scene);

const hemi = new THREE.HemisphereLight(0xfff3e4, 0x2a2118, 0.42);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff6ea, 2.7);
key.position.set(4.2, 7.5, 3.2);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.radius = 2.5;
key.shadow.camera.left = -6;
key.shadow.camera.right = 6;
key.shadow.camera.top = 6;
key.shadow.camera.bottom = -6;
key.shadow.camera.near = 0.5;
key.shadow.camera.far = 22;
key.shadow.bias = -0.00025;
scene.add(key);
const coolRim = new THREE.DirectionalLight(0xc5d6ef, 1.35);
coolRim.position.set(-5.5, 3.2, -4.2);
scene.add(coolRim);
const warmRim = new THREE.DirectionalLight(0xffc9a0, 0.85);
warmRim.position.set(2.5, 2.4, -5);
scene.add(warmRim);
const bounce = new THREE.DirectionalLight(0xffe2c4, 0.35);
bounce.position.set(0, -2, 4);
scene.add(bounce);

const overlay = buildOverlay(scene);

function focusPoint() {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  avatars.blue.bones.pelvis.getWorldPosition(a);
  avatars.red.bones.pelvis.getWorldPosition(b);
  return a.add(b).multiplyScalar(0.5);
}

const PRESETS = {
  'Free Orbit': null,
  'Side View': (c) => ({ pos: [c.x + 3.6, c.y + 0.85, c.z + 0.15], target: [c.x, Math.max(0.55, c.y), c.z] }),
  'Overhead': (c) => ({ pos: [c.x + 0.05, c.y + 5.4, c.z + 0.05], target: [c.x, 0, c.z] }),
  'Close-up': (c) => ({ pos: [c.x + 1.45, c.y + 0.55, c.z + 1.35], target: [c.x, c.y + 0.15, c.z] }),
  'Flip Side': (c) => ({ pos: [c.x - 3.6, c.y + 0.85, c.z - 0.15], target: [c.x, Math.max(0.55, c.y), c.z] }),
};

function applyPreset(name) {
  state.preset = name;
  const spec = PRESETS[name];
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === name));
  if (!spec) return;
  const c = focusPoint();
  const shot = spec(c);
  camera.position.set(shot.pos[0], shot.pos[1], shot.pos[2]);
  controls.target.set(shot.target[0], shot.target[1], shot.target[2]);
}

function entry(i) { return state.line[i]; }

function currentMove() {
  const e = entry(state.focus);
  if (state.view !== 'move' || !e.via) return null;
  return getMove(e.via);
}

function startRolesFor(index) {
  if (index <= 0) return { ...OPEN_ROLES };
  return { ...state.line[index - 1].roles };
}

function poseNow() {
  const e = entry(state.focus);
  const move = currentMove();
  if (!move) {
    const who = colorize(materializeWho(pairWho(e.position)), e.roles);
    return { posed: who, move: null, t: 0, roles: e.roles, end: e.roles };
  }
  const start = startRolesFor(state.focus);
  const i = Math.min(STEP_T.length - 1, Math.floor(state.cursor));
  const f = state.cursor - i;
  const u = state.playing ? smooth(Math.min(1, f)) : Math.min(1, f);
  const t = STEP_T[i] + (STEP_T[Math.min(STEP_T.length - 1, i + 1)] - STEP_T[i]) * u;
  const fromPos = state.focus > 0 ? state.line[state.focus - 1].position : (Array.isArray(move.from) ? move.from[0] : move.from);
  const posed = poseMove(move, start, t, fromPos);
  return { posed, move, t, roles: start, end: finishRoles(move, start), step: nearestStep(t) };
}

function nearestStep(t) {
  let best = 0;
  let d = 99;
  STEP_T.forEach((st, i) => { const dd = Math.abs(st - t); if (dd < d) { d = dd; best = i; } });
  return best;
}

function applyPose(opts = {}) {
  const frame = poseNow();
  avatars.blue.apply(frame.posed.blue);
  avatars.red.apply(frame.posed.red);
  const reset = opts.reset ?? physicsReset;
  drivePair(ragdolls, { reset, steps: reset ? 18 : (state.playing ? 2 : 8) });
  if (measureOverlap(avatars.blue, avatars.red).maxPen > 0.009) {
    separatePair(avatars.blue, avatars.red);
    drivePair(ragdolls, { reset: true, steps: 6 });
  }
  physicsReset = false;
  avatars.blue.clearHighlights();
  avatars.red.clearHighlights();
  updateOverlay(frame);
  return frame;
}

function updateOverlay(frame) {
  overlay.hide();
  if (!state.bio || !frame.move) return;
  const move = frame.move;
  const roles = frame.t > 0.72 ? frame.end : frame.roles;
  const step = frame.step ?? 0;
  const rod = (a, b, color, radius) => {
    if (!a || !b) return;
    const A = a.getWorldPosition(new THREE.Vector3());
    const B = b.getWorldPosition(new THREE.Vector3());
    overlay.rod(A, B, color, radius || 0.012);
  };
  const joint = (role, bone) => {
    const color = roles[role] || role;
    const avatar = avatars[color];
    if (!avatar) return null;
    return avatar.bones[bone] || avatar.markers[bone] || null;
  };
  (move.grips || []).forEach(([r1, b1, r2, b2]) => rod(joint(r1, b1), joint(r2, b2), 0xd7e4f5, 0.012));
  (move.hot || []).forEach(([role, bone]) => {
    const color = roles[role] || role;
    if (avatars[color]) avatars[color].setHighlight(bone, color === 'blue' ? 0x8fb4e0 : 0xe09a8a);
  });
  if (step >= 2 && move.fulcrumBone) {
    const j = joint(move.fulcrumBone[0], move.fulcrumBone[1]);
    if (j) overlay.ring(j.getWorldPosition(new THREE.Vector3()), 0xe2b15a);
  }
  if (step >= 2 && move.choke) {
    const neck = joint(move.choke, 'neck');
    if (neck) {
      const p = neck.getWorldPosition(new THREE.Vector3());
      const x = new THREE.Vector3(1, 0, 0).applyQuaternion(neck.getWorldQuaternion(new THREE.Quaternion())).multiplyScalar(0.08);
      overlay.rod(p.clone().sub(x), p.clone().add(x), 0xe2b15a, 0.016);
    }
  }
  if (step >= 2 && (move.category === 'Pass' || move.category === 'Takedown')) {
    const chest = avatars.blue.bones.thoracic.getWorldPosition(new THREE.Vector3());
    overlay.rod(chest, chest.clone().add(new THREE.Vector3(0, -0.28, 0)), 0xf0e2c4, 0.01);
  }
}

function renderLists() {
  const e = entry(state.focus);
  const move = currentMove();
  const q = state.query.trim().toLowerCase();
  const cat = state.category;
  const match = (m) => {
    if (cat !== 'All' && m.category !== cat) return false;
    if (!q) return true;
    const blob = `${m.name} ${m.category} ${m.from || ''} ${m.to}`.toLowerCase();
    return blob.includes(q);
  };
  let moves = [];
  let counters = [];
  if (move) {
    counters = branchesOf(move.id).filter(match);
    moves = movesFrom(move.to).filter((m) => m.bucket !== 'counter' && match(m));
  } else {
    const all = movesFrom(e.position).filter(match);
    moves = all.filter((m) => m.bucket !== 'counter');
    counters = all.filter((m) => m.bucket === 'counter');
  }
  fill($('moves'), moves, 'No attacks from here.');
  fill($('counters'), counters, move ? 'No branch at this counter window.' : 'No defensive replies from this position.');
  $('moves-label').textContent = move ? 'After this finishes' : 'Moves';
  $('counters-label').textContent = 'Countermoves';
}

function fill(el, moves, empty) {
  el.innerHTML = '';
  if (!moves.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = empty;
    el.appendChild(p);
    return;
  }
  const active = currentMove();
  for (const m of moves) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `mv ${m.bucket === 'counter' || (active && m.branchesFrom === active.id) ? 'counter' : 'move'}`;
    b.innerHTML = `<b>${m.name}</b><span>${m.category} · ${m.actor === 'a' || m.actor === 'top' ? 'initiative' : 'reply'}</span>`;
    b.onclick = () => choose(m.id);
    if (active && active.id === m.id) b.classList.add('on');
    el.appendChild(b);
  }
}

function choose(id) {
  const move = getMove(id);
  const active = currentMove();
  if (active && move.branchesFrom === active.id) {
    state.line = state.line.slice(0, state.focus);
    const prev = state.line[state.line.length - 1];
    const roles = finishRoles(move, prev.roles);
    state.line.push({ position: move.to, roles, via: move.id });
    state.focus = state.line.length - 1;
  } else if (active && (Array.isArray(move.from) ? move.from : [move.from]).includes(active.to)) {
    const prev = entry(state.focus);
    state.line = state.line.slice(0, state.focus + 1);
    state.line.push({ position: move.to, roles: finishRoles(move, prev.roles), via: move.id });
    state.focus = state.line.length - 1;
  } else {
    const froms = Array.isArray(move.from) ? move.from : [move.from];
    const at = entry(state.focus).position;
    if (!froms.includes(at)) {
      const demo = { ...OPEN_ROLES };
      state.line = [{ position: froms[0], roles: demo, via: null }];
      state.focus = 0;
    } else {
      state.line = state.line.slice(0, state.focus + 1);
    }
    const prev = entry(state.focus);
    state.line.push({ position: move.to, roles: finishRoles(move, prev.roles), via: move.id });
    state.focus = state.line.length - 1;
  }
  state.view = 'move';
  state.cursor = 0;
  state.playing = true;
  physicsReset = true;
  render();
}

function gotoPosition(id, roles) {
  state.line = [{ position: id, roles: roles || { ...OPEN_ROLES }, via: null }];
  state.focus = 0;
  state.view = 'rest';
  state.cursor = 0;
  state.playing = false;
  physicsReset = true;
  render();
}

function renderCrumbs() {
  const line = $('line');
  line.innerHTML = '';
  state.line.forEach((e, i) => {
    if (e.via) {
      const mv = document.createElement('button');
      mv.type = 'button';
      mv.className = 'crumb' + (i === state.focus && state.view === 'move' ? ' on' : '');
      mv.textContent = getMove(e.via).name;
      mv.onclick = () => { state.focus = i; state.view = 'move'; state.playing = false; render(); };
      line.appendChild(mv);
    }
    const pos = document.createElement('button');
    pos.type = 'button';
    pos.className = 'crumb' + (i === state.focus && state.view === 'rest' ? ' on' : '');
    pos.innerHTML = `<small>${i === 0 ? 'Start' : 'At'}</small>${POSITIONS[e.position].name}`;
    pos.onclick = () => {
      state.line = state.line.slice(0, i + 1);
      state.focus = i;
      state.view = 'rest';
      state.playing = false;
      state.cursor = 0;
      render();
    };
    line.appendChild(pos);
  });
  const e = entry(state.focus);
  const top = e.roles.top === 'blue' ? 'Blue' : 'Red';
  const bot = e.roles.bottom === 'blue' ? 'Blue' : 'Red';
  $('who').textContent = e.position === 'neutral' && state.view === 'rest'
    ? 'Opening stance · Blue faces Red'
    : `${top} on top · ${bot} on the bottom`;
}

function renderNotes(frame) {
  const move = frame.move;
  const step = move ? frame.step : 0;
  $('phase').innerHTML = move
    ? `${POSITIONS[state.line[Math.max(0, state.focus - 1)].position].name} → <em>${escapeHtml(move.name)}</em>`
    : POSITIONS[entry(state.focus).position].name;
  const flag = $('window-flag');
  flag.hidden = !(move && move.notes[step] && step === (move.window ?? 2));
  const steps = $('steps');
  steps.innerHTML = '';
  if (move) {
    STEP_NAMES.forEach((name, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = `${i + 1} ${name}`;
      if (i === step) b.classList.add('on');
      b.onclick = () => { state.cursor = i; state.playing = false; render(); };
      steps.appendChild(b);
    });
  }
  const note = move ? move.notes[step] : null;
  $('coach').textContent = note ? note.coach : POSITIONS[entry(state.focus).position].blurb;
  const dl = $('bio-list');
  dl.innerHTML = '';
  if (note) {
    for (const [k, label] of [['wedge', 'Wedge'], ['frame', 'Frame'], ['lever', 'Lever'], ['pressure', 'Pressure'], ['error', 'Common error'], ['counter', 'Counter cue']]) {
      if (!note[k]) continue;
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = note[k];
      dl.append(dt, dd);
    }
  }
  $('scrub').max = move ? String(STEP_T.length - 1) : '0';
  $('scrub').value = String(state.cursor);
  $('play').textContent = state.playing ? 'Pause' : 'Play';
  $('step-readout').textContent = move ? `Step ${step + 1} of ${STEP_NAMES.length}` : 'Position';
}

function renderGraph() {
  const host = $('map');
  const colW = 210;
  const rowH = 78;
  const pad = 28;
  const rows = Math.max(...FAMILIES.map((f) => f.positions.length));
  const w = pad * 2 + FAMILIES.length * colW;
  const h = pad * 2 + 24 + rows * rowH;
  const pos = {};
  FAMILIES.forEach((f, c) => f.positions.forEach((id, r) => {
    pos[id] = { x: pad + c * colW + 90, y: pad + 28 + r * rowH + 24 };
  }));
  const active = currentMove();
  const ns = [`<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Variation map">`];
  FAMILIES.forEach((f, c) => {
    ns.push(`<text class="famlabel" x="${pad + c * colW + 16}" y="${pad + 8}">${f.title}</text>`);
  });
  const edge = (m) => {
    const froms = m.from ? (Array.isArray(m.from) ? m.from : [m.from]) : [];
    const a = pos[froms[0]];
    const b = pos[m.to];
    if (!a || !b) return;
    const hot = active && (active.id === m.id || m.branchesFrom === active.id);
    const d = a.x === b.x && Math.abs(a.y - b.y) < 8
      ? `M ${a.x + 54} ${a.y} C ${a.x + 90} ${a.y - 28}, ${a.x + 90} ${a.y + 28}, ${a.x + 54} ${a.y + 4}`
      : `M ${a.x + 52} ${a.y} C ${(a.x + b.x) / 2} ${a.y}, ${(a.x + b.x) / 2} ${b.y}, ${b.x - 52} ${b.y}`;
    ns.push(`<path class="edge-hit" d="${d}" data-move="${m.id}"></path>`);
    ns.push(`<path class="edge${hot ? ' hot' : ''}" d="${d}"></path>`);
  };
  MOVES.forEach(edge);
  for (const [id, p] of Object.entries(pos)) {
    const on = entry(state.focus).position === id;
    ns.push(`<g class="map-node${on ? ' on' : ''}" data-pos="${id}" transform="translate(${p.x - 52},${p.y - 16})">`);
    ns.push(`<rect width="104" height="32" rx="6"></rect>`);
    ns.push(`<text x="52" y="20" text-anchor="middle">${POSITIONS[id].name}</text></g>`);
  }
  ns.push('</svg>');
  host.innerHTML = ns.join('');
  host.querySelectorAll('[data-pos]').forEach((g) => {
    g.addEventListener('click', () => gotoPosition(g.dataset.pos));
  });
  host.querySelectorAll('[data-move]').forEach((p) => {
    p.addEventListener('click', (ev) => { ev.stopPropagation(); openMove(p.dataset.move); });
  });
}

function openMove(id) {
  const move = getMove(id);
  const froms = move.from ? (Array.isArray(move.from) ? move.from : [move.from]) : ['neutral'];
  gotoPosition(froms[0]);
  choose(id);
}

function renderTree() {
  const host = $('full');
  host.innerHTML = '';
  for (const fam of FAMILIES) {
    const det = document.createElement('details');
    det.open = true;
    const sum = document.createElement('summary');
    sum.textContent = fam.title;
    det.appendChild(sum);
    for (const id of fam.positions) {
      const h = document.createElement('button');
      h.type = 'button';
      h.className = 'linkish';
      h.textContent = POSITIONS[id].name;
      h.onclick = () => gotoPosition(id);
      det.appendChild(h);
      for (const m of movesFrom(id)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'linkish';
        b.innerHTML = `${m.name}<span class="cat">${m.category}</span>`;
        b.onclick = () => openMove(m.id);
        det.appendChild(b);
      }
    }
    host.appendChild(det);
  }
}

function render() {
  const frame = applyPose();
  renderCrumbs();
  renderLists();
  renderNotes(frame);
  renderGraph();
  if (state.preset !== 'Free Orbit') {
    /* leave the camera where the last preset put it; orbiting switches to free */
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  if (tick.prev != null && state.playing && currentMove()) {
    const dt = Math.min(0.05, (now - tick.prev) / 1000);
    state.cursor += dt * state.speed * 0.72;
    if (state.cursor >= STEP_T.length - 1) {
      if (state.loop) state.cursor = 0;
      else { state.cursor = STEP_T.length - 1; state.playing = false; }
    }
    applyPose({ reset: false });
    const frame = poseNow();
    renderNotes(frame);
    if (Math.floor(state.cursor) !== tick.step) { tick.step = Math.floor(state.cursor); renderLists(); }
  }
  tick.prev = now;
  controls.update();
  renderer.render(scene, camera);
}
tick.prev = null;
tick.step = 0;

function bind() {
  $('undo').onclick = () => {
    if (state.line.length === 1) { state.view = 'rest'; state.cursor = 0; state.playing = false; render(); return; }
    state.line.pop();
    state.focus = state.line.length - 1;
    state.view = state.line[state.focus].via ? 'move' : 'rest';
    state.cursor = state.view === 'move' ? STEP_T.length - 1 : 0;
    state.playing = false;
    render();
  };
  $('reset').onclick = () => gotoPosition('neutral');
  $('play').onclick = () => {
    if (!currentMove()) return;
    state.playing = !state.playing;
    if (state.playing && state.cursor >= STEP_T.length - 1) state.cursor = 0;
    renderNotes(poseNow());
  };
  $('back').onclick = () => { state.playing = false; state.cursor = Math.max(0, Math.ceil(state.cursor - 1.001)); render(); };
  $('fwd').onclick = () => { state.playing = false; state.cursor = Math.min(STEP_T.length - 1, Math.floor(state.cursor) + 1); render(); };
  $('scrub').oninput = (e) => { state.playing = false; state.cursor = Number(e.target.value); physicsReset = true; render(); };
  $('loop').onclick = () => { state.loop = !state.loop; $('loop').classList.toggle('on', state.loop); };
  document.querySelectorAll('[data-speed]').forEach((b) => {
    b.onclick = () => {
      state.speed = Number(b.dataset.speed);
      document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  document.querySelectorAll('[data-cam]').forEach((b) => { b.onclick = () => applyPreset(b.dataset.cam); });
  controls.addEventListener('start', () => {
    state.preset = 'Free Orbit';
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === 'Free Orbit'));
  });
  $('bio').onchange = (e) => { state.bio = e.target.checked; applyPose(); };
  $('q').oninput = (e) => { state.query = e.target.value; renderLists(); };
  const filters = $('filters');
  CATEGORIES.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = c;
    b.className = c === 'All' ? 'on' : '';
    b.onclick = () => {
      state.category = c;
      filters.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.textContent === c));
      renderLists();
    };
    filters.appendChild(b);
  });
  addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); $('play').onclick(); }
    if (e.code === 'ArrowRight') $('fwd').onclick();
    if (e.code === 'ArrowLeft') $('back').onclick();
  });
  new ResizeObserver(() => {
    const w = viewEl.clientWidth;
    const h = viewEl.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }).observe(viewEl);
}

function boot() {
  const problems = lint();
  if (problems.length) console.error('Jiu-jitsu tree', problems);
  bind();
  renderTree();
  const hash = decodeURIComponent(location.hash.replace('#', ''));
  if (getMove(hash)) openMove(hash);
  else if (POSITIONS[hash]) gotoPosition(hash);
  else gotoPosition('neutral');
  applyPreset('Side View');
  requestAnimationFrame(tick);
  window.__jj = {
    ready: true,
    lint: problems,
    gotoPosition,
    gotoMove: openMove,
    setStep: (i) => { state.cursor = i; state.playing = false; physicsReset = true; render(); },
    branch: choose,
    state: () => ({ ...state, move: currentMove() && currentMove().id, cursor: state.cursor }),
    audit: () => audit(),
    avatars,
    scene,
    camera,
    overlap: () => measureOverlap(avatars.blue, avatars.red),
    settle: () => { physicsReset = true; return applyPose({ reset: true }); },
    meshPen: () => measureMeshPenetration(avatars.blue, avatars.red),
    volumes: () => fittedVolumes(),
    stance: () => ({ blue: stanceReport(avatars.blue), red: stanceReport(avatars.red) }),
    positions: Object.keys(POSITIONS),
    moves: MOVES.map((m) => m.id),
  };
}

function audit() {
  const bad = [];
  const rolesets = [OPEN_ROLES, { ...OPEN_ROLES, top: 'red', bottom: 'blue' }];
  for (const m of MOVES) {
    const from = Array.isArray(m.from) ? m.from[0] : m.from;
    for (const roles of rolesets) {
      for (const t of [0, 0.48, 1]) {
        try {
          const posed = poseMove(m, roles, t, from);
          for (const color of ['blue', 'red']) {
            avatars[color].apply(posed[color]);
            const box = avatars[color].bounds();
            if (!Number.isFinite(box.min.y) || box.min.y < -0.02) bad.push(`${m.id}@${t} ${color} ${box.min.y.toFixed(3)}`);
          }
        } catch (err) {
          bad.push(`${m.id}@${t} ${err.message}`);
        }
      }
    }
  }
  return bad;
}

boot();

function buildDojo(scene) {
  const wood = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),
    new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.86 }),
  );
  wood.rotation.x = -Math.PI / 2;
  wood.position.y = -0.02;
  wood.receiveShadow = true;
  scene.add(wood);

  const matTex = tatamiTexture();
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.92, color: 0xffffff }),
  );
  mat.rotation.x = -Math.PI / 2;
  mat.receiveShadow = true;
  scene.add(mat);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xc4b49a, roughness: 0.9 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.8 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.2), wallMat);
  wall.position.set(0, 1.6, -4.2);
  wall.receiveShadow = true;
  scene.add(wall);
  for (const x of [-3.6, 3.6]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.2, 0.14), postMat);
    post.position.set(x, 1.6, -4.1);
    post.castShadow = true;
    scene.add(post);
  }
  const shoji = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.75 }),
  );
  shoji.position.set(0, 1.7, -4.15);
  scene.add(shoji);
  const barMat = new THREE.MeshStandardMaterial({ color: 0x2c241c, roughness: 0.6 });
  for (const y of [1.15, 1.7, 2.25]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.03, 0.02), barMat);
    bar.position.set(0, y, -4.12);
    scene.add(bar);
  }
  for (const x of [-0.6, 0, 0.6]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.6, 0.02), barMat);
    bar.position.set(x, 1.7, -4.12);
    scene.add(bar);
  }
}

function tatamiTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#c6a56e';
  g.fillRect(0, 0, 1024, 1024);
  // straw weave
  for (let i = 0; i < 2200; i++) {
    g.strokeStyle = `rgba(80,52,24,${0.05 + Math.random() * 0.1})`;
    g.lineWidth = 1;
    g.beginPath();
    const x = Math.random() * 1024;
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 8, 300, x - 8, 700, x + (Math.random() - 0.5) * 14, 1024);
    g.stroke();
  }
  // two tatami panels with a stitched seam
  g.strokeStyle = '#1b4630';
  g.lineWidth = 42;
  g.strokeRect(22, 22, 980, 980);
  g.strokeStyle = '#163c29';
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(512, 28);
  g.lineTo(512, 996);
  g.stroke();
  g.strokeStyle = 'rgba(255,248,230,.75)';
  g.lineWidth = 3;
  g.strokeRect(70, 70, 400, 884);
  g.strokeRect(554, 70, 400, 884);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(512, 80);
  g.lineTo(512, 944);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildOverlay(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const rods = [];
  const mat = () => new THREE.MeshBasicMaterial({ color: 0xffffff });
  function rod(a, b, color, radius) {
    let m = rods.find((r) => !r.userData.used);
    if (!m) {
      const geo = new THREE.CylinderGeometry(1, 1, 1, 6);
      geo.translate(0, 0.5, 0);
      m = new THREE.Mesh(geo, mat());
      m.castShadow = false;
      group.add(m);
      rods.push(m);
    }
    m.userData.used = true;
    m.visible = true;
    m.material.color.setHex(color);
    const d = b.clone().sub(a);
    const len = Math.max(0.02, d.length());
    m.position.copy(a);
    m.scale.set(radius, len, radius);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  }
  let ring = null;
  function showRing(p, color) {
    if (!ring) {
      ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.09, 0.012, 8, 18),
        mat(),
      );
      group.add(ring);
    }
    ring.visible = true;
    ring.position.copy(p);
    ring.material.color.setHex(color);
    ring.lookAt(camera.position);
  }
  return {
    rod,
    ring: showRing,
    hide() {
      rods.forEach((r) => { r.userData.used = false; r.visible = false; });
      if (ring) ring.visible = false;
    },
  };
}
