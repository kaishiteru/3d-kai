import * as THREE from '../vendor/three/three.module.min.js';
import { buildKai } from './voxels.js';
import { SKILLS } from './skills.js';

const STOPS = SKILLS.length + 2; // intro + one per skill + outro
const LAST = STOPS - 1;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (cur, target, rate, dt) => (reduceMotion ? target : lerp(cur, target, 1 - Math.exp(-rate * dt)));

// ---- DOM -----------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const sceneCanvas = $('scene'), overlay = $('overlay'), ctx = overlay.getContext('2d');
const intro = $('intro'), outro = $('outro'), hint = $('hint'), track = $('track');

track.style.height = `${STOPS * 100}vh`;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

const tips = SKILLS.map((s, i) => {
  const tip = el('article', `tip tip--${i % 2 ? 'right' : 'left'}`);
  tip.style.setProperty('--c', s.color);
  const meta = el('p', 'tip__meta');
  meta.append(el('b', null, s.lobe), el('span', null, `${String(i + 1).padStart(2, '0')}/${String(SKILLS.length).padStart(2, '0')}`));
  const tags = el('ul', 'tags');
  s.tags.forEach((t) => tags.append(el('li', null, t)));
  tip.append(meta, el('h2', null, s.title), el('p', 'tip__fn', s.fn), el('p', 'tip__text', s.text), tags);
  $('tips').append(tip);
  return tip;
});

const scrollToStop = (i) => {
  const max = document.documentElement.scrollHeight - innerHeight;
  scrollTo({ top: (i / LAST) * max, behavior: reduceMotion ? 'auto' : 'smooth' });
};

const pips = SKILLS.map((s, i) => {
  const b = el('button');
  b.type = 'button';
  b.title = s.title;
  b.setAttribute('aria-label', s.title);
  b.style.setProperty('--c', s.color);
  b.addEventListener('click', () => scrollToStop(i + 1));
  $('pips').append(b);
  return b;
});
$('again').addEventListener('click', () => scrollToStop(0));

// ---- scene ---------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas: sceneCanvas, antialias: false, alpha: true });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
camera.position.set(0, 0, 150);

scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4560, 1.5));
const key = new THREE.DirectionalLight(0xfff0dc, 2.0);
key.position.set(-0.7, 0.9, 1);
scene.add(key);
const rim = new THREE.DirectionalLight(0x8fa8ff, 0.5);
rim.position.set(1, 0.2, -0.6);
scene.add(rim);

const { voxels, anchors, brainColor } = buildKai();
const group = new THREE.Group();
scene.add(group);

const box = new THREE.BoxGeometry(1, 1, 1);
const m4 = new THREE.Matrix4();
const col = new THREE.Color();

const body = voxels.filter((v) => v.kind !== 'brain');
const brain = voxels.filter((v) => v.kind === 'brain');

const bodyMesh = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), body.length);
const shell = []; // [instance index, voxel, dissolve threshold]
body.forEach((v, i) => {
  bodyMesh.setMatrixAt(i, m4.makeTranslation(v.x, v.y, v.z));
  bodyMesh.setColorAt(i, col.set(v.color));
  // The lid lifts from the top down, with a little noise on the edge.
  if (v.kind === 'shell') shell.push([i, v, clamp(0.7 * (1 - (v.y + 5) / 21) + 0.3 * v.rnd)]);
});
bodyMesh.frustumCulled = false;
group.add(bodyMesh);

const brainMesh = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), brain.length);
const regionIndex = Object.fromEntries(SKILLS.map((s, i) => [s.region, i]));
const base = new THREE.Color(brainColor);
const brainColors = brain.map((v, i) => {
  brainMesh.setMatrixAt(i, m4.makeTranslation(v.x, v.y, v.z));
  const idx = regionIndex[v.region];
  const lit = idx == null ? base.clone() : new THREE.Color(SKILLS[idx].color);
  const dim = base.clone().lerp(lit, 0.2).multiplyScalar(0.8 * v.fold);
  lit.multiplyScalar(v.fold);
  return { idx, dim, lit };
});
brainMesh.frustumCulled = false;
group.add(brainMesh);

let appliedOpen = -1;
function setOpen(open) {
  if (Math.abs(open - appliedOpen) < 0.002) return;
  appliedOpen = open;
  for (const [i, v, th] of shell) {
    const s = 1 - smooth(th * 0.7, th * 0.7 + 0.3, open);
    m4.makeScale(s, s, s).setPosition(v.x, v.y, v.z);
    bodyMesh.setMatrixAt(i, m4);
  }
  bodyMesh.instanceMatrix.needsUpdate = true;
}

// ---- layout --------------------------------------------------------------

let W = 0, H = 0, px = 4, mobile = false, tipBottoms = [], tipBottom = 0;
function resize() {
  W = innerWidth; H = innerHeight;
  mobile = W <= 820;
  // On phones the card sits on top and the head is framed in the space below it.
  tipBottoms = tips.map((tip) => tip.offsetTop + tip.offsetHeight);
  if (!tipBottom) tipBottom = tipBottoms[0];
  // One chunky screen pixel per `px` CSS pixels.
  px = Math.max(2, Math.round(Math.min(H, W * 1.8) / 240));
  const lw = Math.ceil(W / px), lh = Math.ceil(H / px);
  renderer.setSize(lw, lh, false);
  overlay.width = lw; overlay.height = lh;
}
addEventListener('resize', resize);
document.fonts?.ready.then(resize);
resize();

// ---- pixel leader lines ---------------------------------------------------

function linePoints(x0, y0, x1, y1, out) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

const v3 = new THREE.Vector3();
function drawLeader(i, amount, time) {
  const s = SKILLS[i], a = anchors[s.region];
  if (!a) return;
  v3.set(a.x, a.y, a.z).applyMatrix4(group.matrixWorld).project(camera);
  const tx = ((v3.x + 1) / 2) * W / px, ty = ((1 - v3.y) / 2) * H / px;

  const r = tips[i].getBoundingClientRect();
  let sx, sy, ex, ey;
  if (mobile) {
    sx = (r.left + r.width / 2) / px; sy = r.bottom / px;
    ex = sx; ey = sy + 4;
  } else {
    const left = i % 2 === 0;
    sx = (left ? r.right : r.left - px) / px; sy = (r.top + 30) / px;
    ex = sx + (left ? 8 : -8); ey = sy;
  }
  const pts = [];
  linePoints(sx, sy, ex, ey, pts);
  linePoints(ex, ey, tx, ty, pts);
  const n = Math.floor((pts.length / 2) * amount);

  for (const [ox, oy, style] of [[1, 1, '#000'], [0, 0, s.color]]) {
    ctx.fillStyle = style;
    for (let k = 0; k < n; k++) ctx.fillRect(pts[k * 2] + ox, pts[k * 2 + 1] + oy, 1, 1);
  }
  if (amount > 0.97) {
    // Target reticle: a blinking pixel square on the region itself.
    const X = Math.round(tx), Y = Math.round(ty);
    const big = reduceMotion || Math.sin(time * 10.4) > 0;
    const h = big ? 4 : 3;
    ctx.fillStyle = '#000';
    ctx.fillRect(X - h - 1, Y - h - 1, h * 2 + 3, h * 2 + 3);
    ctx.fillStyle = s.color;
    ctx.fillRect(X - h, Y - h, h * 2 + 1, h * 2 + 1);
    ctx.clearRect(X - h + 1, Y - h + 1, h * 2 - 1, h * 2 - 1);
    ctx.fillStyle = '#fff';
    ctx.fillRect(X, Y, 1, 1);
  }
}

// ---- scroll-driven pose ----------------------------------------------------

const POSES = [{ yaw: 0, pitch: 0 }, ...SKILLS.map((s) => ({ yaw: s.yaw, pitch: s.pitch })), { yaw: 360, pitch: 0 }];
const RAD = Math.PI / 180;

const state = {
  yaw: 0, pitch: 0, open: 0, end: 0,
  glow: SKILLS.map(() => 0),
  line: SKILLS.map(() => 0),
  active: -2,
};

function scrollT() {
  const max = document.documentElement.scrollHeight - innerHeight;
  return max > 0 ? clamp(scrollY / max) * LAST : 0;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const time = now / 1000;
  const t = scrollT();

  // Hold each pose around its stop, ease between stops.
  const i = Math.min(LAST - 1, Math.floor(t)), f = t - i;
  const e = smooth(0.2, 0.8, f);
  const yawTarget = lerp(POSES[i].yaw, POSES[i + 1].yaw, e);
  // 0 and 360 look the same, so a jump between the two ends should not unwind the spin.
  if (Math.abs(yawTarget - state.yaw) > 300) state.yaw += yawTarget > state.yaw ? 360 : -360;
  state.yaw = damp(state.yaw, yawTarget, 9, dt);
  state.pitch = damp(state.pitch, lerp(POSES[i].pitch, POSES[i + 1].pitch, e), 9, dt);
  const sway = reduceMotion ? 0 : Math.sin(time * 0.65) * 2.5;
  group.rotation.set(state.pitch * RAD, (state.yaw + sway) * RAD, 0);
  group.position.y = reduceMotion ? 0 : Math.round(Math.sin(time * 1.3) * 1.2) * 0.25;

  // Skull opens after the intro and closes again for the outro.
  const openTarget = smooth(0.2, 0.75, t) * (1 - smooth(LAST - 0.7, LAST - 0.2, t));
  state.open = damp(state.open, openTarget, 8, dt);
  setOpen(state.open);

  // Which skill is in focus?
  const nearest = Math.round(t);
  const active = nearest >= 1 && nearest < LAST && Math.abs(t - nearest) < 0.36 ? nearest - 1 : -1;
  if (active !== state.active) {
    state.active = active;
    tips.forEach((tip, k) => tip.classList.toggle('is-active', k === active));
    pips.forEach((p, k) => {
      p.classList.toggle('is-active', k === active);
      p.classList.toggle('is-done', k < t - 1);
      if (k === active) p.setAttribute('aria-current', 'true'); else p.removeAttribute('aria-current');
    });
  }
  intro.classList.toggle('is-hidden', t > 0.3);
  hint.classList.toggle('is-hidden', t > 0.12);
  outro.classList.toggle('is-hidden', t < LAST - 0.3);

  // Brain colours: the active region glows, everything lights up at both ends.
  const allLit = t < 0.6 || t > LAST - 0.6;
  for (let k = 0; k < SKILLS.length; k++) {
    state.glow[k] = damp(state.glow[k], allLit || k === active ? 1 : 0, 7, dt);
    state.line[k] = damp(state.line[k], k === active ? 1 : 0, k === active ? 5 : 14, dt);
  }
  const pulse = reduceMotion ? 1.08 : 1.08 + 0.14 * Math.sin(time * 5.2);
  brainColors.forEach((c, k) => {
    if (c.idx == null) col.copy(c.dim);
    else {
      const g = state.glow[c.idx];
      col.copy(c.dim).lerp(c.lit, g).multiplyScalar(lerp(1, pulse, g));
    }
    brainMesh.setColorAt(k, col);
  });
  brainMesh.instanceColor.needsUpdate = true;

  // Camera: whole bust for the intro, push in on the head while it is open.
  const aspect = W / H, z = state.open;
  state.end = damp(state.end, smooth(LAST - 0.6, LAST, t), 5, dt); // make room for the outro line
  const end = state.end;
  let skillSpan = Math.max(36, 27 / aspect), skillY = 0.5;
  if (mobile) {
    // Follow the height of whichever card is showing.
    if (state.active >= 0) tipBottom = damp(tipBottom, tipBottoms[state.active], 6, dt);
    skillSpan = Math.max(26 / aspect, 24 / (1 - tipBottom / H));
    skillY = tipBottom / H + 10.5 / skillSpan;
  }
  const span = lerp(Math.max(52, 38 / aspect), skillSpan, z) * (1 + 0.14 * end);
  const focusY = lerp(-4, 2, z);
  const screenY = lerp(mobile ? 0.57 : 0.54, skillY, z) - 0.1 * end;
  camera.top = span / 2; camera.bottom = -span / 2;
  camera.right = (span * aspect) / 2; camera.left = -camera.right;
  camera.position.y = focusY + (screenY - 0.5) * span;
  camera.updateProjectionMatrix();

  group.updateMatrixWorld();
  renderer.render(scene, camera);

  ctx.clearRect(0, 0, overlay.width, overlay.height);
  for (let k = 0; k < SKILLS.length; k++) if (state.line[k] > 0.03) drawLeader(k, state.line[k], time);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
