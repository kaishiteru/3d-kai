// Procedural voxel bust. Grid units are whole voxels, +y is up and the face
// looks down +z. The head's centre sits at the origin so it spins in place.
//
// Every voxel gets a `kind`:
//   solid - always drawn (face, ears, neck, shirt)
//   shell - skull + hair that dissolves away to expose the brain
//   brain - coloured by `region`

const PAL = {
  skin: 0xdfab82,
  skinLight: 0xeabb93,
  skinShade: 0xc48e68,
  skinDeep: 0xa9744f,
  inner: 0x3a2233,
  hair: 0x1b181c,
  hairLight: 0x2f2a31,
  brow: 0x2b2023,
  eyeWhite: 0xf1e9e2,
  eyeDark: 0x1d1416,
  lip: 0xb46a60,
  navy: 0x1e2740,
  navyLight: 0x283355,
  grey: 0xb5b4b2,
  greyDark: 0xa2a19f,
  greyLight: 0xc4c3c0,
  button: 0x4b4b52,
  brain: 0xdba3ad,
};

const key = (x, y, z) => `${x},${y},${z}`;

function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function mix(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

// Rounded-box skull with a tapered jaw.
function inHead(x, y, z, grow = 0) {
  const dy = y - 0.5;
  let kx = 1, kz = 1;
  if (y < -3) {
    // Cheeks angle in along a defined jawline to a square chin.
    const t = Math.min(1, (-3 - y) / 6.5);
    kx = 1 - 0.4 * Math.pow(t, 1.5);
    kz = 1 - 0.12 * Math.pow(t, 1.5);
  }
  const a = 7.6 * kx + grow, b = 10 + grow, c = 8.1 * kz + grow;
  const p = dy < 0 ? 4.5 : 3.2; // boxier below the eyes
  return Math.pow(Math.abs(x) / a, p) + Math.pow(Math.abs(dy) / b, p) + Math.pow(Math.abs(z) / c, p) <= 1;
}

// Lowest y that carries hair for a given column: high forehead with receding
// temples, short sides above the ears, down to the nape at the back.
function hairMinY(x, z) {
  const ax = Math.abs(x);
  if (z < -2) return -5;
  if (z < 1) return 1;
  if (z < 2.5) return -1;
  if (z < 5) return 3.5 + (z - 2.5);
  return 6 + (ax >= 4 && ax <= 5 ? 1 : 0);
}

const BRAIN_C = { x: 0, y: 4.6, z: -0.6 };
const BRAIN_R = { x: 5.7, y: 4.5, z: 6.7 };
const CEREB_C = { x: 0, y: 0.1, z: -4.5 };
const CEREB_R = { x: 4.3, y: 2.4, z: 2.7 };

function brainRegion(x, y, z) {
  const cx = x / CEREB_R.x, cy = (y - CEREB_C.y) / CEREB_R.y, cz = (z - CEREB_C.z) / CEREB_R.z;
  const nx = x / BRAIN_R.x, ny = (y - BRAIN_C.y) / BRAIN_R.y, nz = (z - BRAIN_C.z) / BRAIN_R.z;
  const d = nx * nx + ny * ny + nz * nz;
  if (d <= 1) {
    // Longitudinal fissure: a groove between the hemispheres.
    if (x === 0 && d > 0.42) return null;
    if (Math.abs(x) >= 2 && nz > -0.6 && nz < 0.45) {
      if (ny < -0.25) return x < 0 ? 'ux' : 'research';
      if (x < 0 && ny < 0.15 && nz < 0.05) return 'ux';
    }
    if (nz > 0.5) return 'strategy';
    if (nz > -0.05) return 'thinking';
    if (nz > -0.6) return 'ia';
    return 'ui';
  }
  if (cx * cx + cy * cy + cz * cz <= 1) return 'ai';
  if (Math.abs(x) <= 1 && z >= -3 && z <= -2 && y >= -4 && y <= 0) return 'stem';
  return null;
}

const inZone = (x, y, z) => y >= 2 || (z <= -1 && y >= -3);

export function buildKai() {
  const vox = new Map();
  const put = (x, y, z, color, part) => {
    const k = key(x, y, z);
    if (!vox.has(k)) vox.set(k, { x, y, z, color, part });
    return vox.get(k);
  };

  // --- head ---------------------------------------------------------------
  const head = new Set();
  for (let x = -9; x <= 9; x++)
    for (let y = -11; y <= 12; y++)
      for (let z = -10; z <= 10; z++)
        if (inHead(x, y, z)) head.add(key(x, y, z));

  const isSurface = (x, y, z) =>
    !head.has(key(x + 1, y, z)) || !head.has(key(x - 1, y, z)) ||
    !head.has(key(x, y + 1, z)) || !head.has(key(x, y - 1, z)) ||
    !head.has(key(x, y, z + 1)) || !head.has(key(x, y, z - 1));

  const hairColor = (x, y, z) => (hash(x, y, z) > 0.78 ? PAL.hairLight : PAL.hair);

  for (const k of head) {
    const [x, y, z] = k.split(',').map(Number);
    if (!isSurface(x, y, z)) {
      const region = brainRegion(x, y, z);
      const v = put(x, y, z, PAL.inner, 'inner');
      if (region) { v.part = 'brain'; v.region = region; }
      continue;
    }
    if (y >= hairMinY(x, z)) { put(x, y, z, hairColor(x, y, z), 'hair'); continue; }
    const n = hash(x, y, z);
    let c = n > 0.9 ? mix(PAL.skin, PAL.skinLight, 0.6) : n < 0.08 ? mix(PAL.skin, PAL.skinShade, 0.45) : PAL.skin;
    if (y < -7) c = mix(c, PAL.skinShade, 0.35); // under the jaw
    put(x, y, z, c, 'skin');
  }

  // --- hair ---------------------------------------------------------------
  // A thin layer hugging the skull...
  for (let x = -10; x <= 10; x++)
    for (let y = -6; y <= 13; y++)
      for (let z = -11; z <= 11; z++)
        if (!head.has(key(x, y, z)) && inHead(x, y, z, 1) && y >= hairMinY(x, z))
          put(x, y, z, hairColor(x, y, z), 'hair');

  // ...plus volume on top, swept up and forward into a quiff.
  for (let x = -7; x <= 7; x++)
    for (let y = 8; y <= 14; y++)
      for (let z = -6; z <= 8; z++) {
        const dx = (x - 0.5) / 6, dy = (y - 9.5) / 3.3, dz = (z - 1.2) / 6;
        if (dx * dx + dy * dy + dz * dz <= 1) put(x, y, z, hairColor(x, y, z), 'hair');
      }
  for (let x = -5; x <= 6; x++)
    for (let z = -3; z <= 7; z++) {
      let top = null;
      for (let y = 16; y >= 8; y--) if (vox.get(key(x, y, z))?.part === 'hair') { top = y; break; }
      if (top === null) continue;
      const weight = 0.45 + 0.55 * Math.max(0, (z + 3) / 10) + (x > 0 ? 0.25 : 0);
      const extra = Math.floor(hash(x, 99, z) * 3.2 * weight);
      for (let i = 1; i <= extra; i++) put(x, top + i, z, i === extra ? PAL.hairLight : PAL.hair, 'hair');
    }

  // --- face ---------------------------------------------------------------
  const frontZ = (x, y) => {
    for (let z = 10; z >= 0; z--) if (head.has(key(x, y, z))) return z;
    return null;
  };
  const paint = (x, y, color) => {
    const z = frontZ(x, y);
    if (z === null) return;
    const v = vox.get(key(x, y, z));
    v.color = color;
    v.part = 'skin';
  };
  for (const s of [-1, 1]) {
    for (let i = 2; i <= 5; i++) paint(s * i, 1, PAL.brow);
    for (let i = 2; i <= 5; i++) paint(s * i, 0, mix(PAL.skin, PAL.skinShade, 0.35)); // eyelid
    paint(s * 5, 0, PAL.skinShade);
    for (let i = 4; i <= 5; i++) paint(s * i, -2, mix(PAL.skin, PAL.skinLight, 0.7)); // cheekbone
    // Contour under the cheekbone so the jawline reads from the front.
    for (let y = -7; y <= -4; y++) for (let i = 5; i <= 7; i++) paint(s * i, y, mix(PAL.skin, PAL.skinShade, 0.55));
    paint(s * 2, -1, PAL.eyeWhite);
    paint(s * 3, -1, PAL.eyeDark);
    paint(s * 4, -1, PAL.eyeDark);
    paint(s * 5, -1, PAL.eyeWhite);
    paint(s * 3, -5, mix(PAL.skin, PAL.lip, 0.55)); // corners turn up into a smile
  }
  // nose
  const nz = frontZ(0, -2) + 1;
  put(0, -1, nz, PAL.skinLight, 'skin');
  put(0, -2, nz, PAL.skinLight, 'skin');
  put(0, -3, nz, PAL.skin, 'skin');
  put(-1, -3, nz, PAL.skinShade, 'skin');
  put(1, -3, nz, PAL.skinShade, 'skin');
  paint(0, -4, PAL.skinDeep);
  // mouth + a hint of stubble
  for (let x = -2; x <= 2; x++) {
    paint(x, -6, PAL.lip);
    paint(x, -5, mix(PAL.skin, 0x6b5a52, 0.06));
  }
  for (let x = -1; x <= 1; x++) paint(x, -8, mix(PAL.skin, PAL.skinLight, 0.5)); // chin highlight

  // ears
  for (const s of [-1, 1])
    for (let y = -3; y <= 0; y++)
      for (let z = -1; z <= 1; z++) {
        if ((y === -3 && z === 1) || (y === 0 && z === -1)) continue;
        put(s * 8, y, z, z === 0 && y > -3 && y < 0 ? PAL.skinDeep : PAL.skinShade, 'ear');
      }

  // --- neck ---------------------------------------------------------------
  for (let y = -14; y <= -7; y++)
    for (let x = -4; x <= 4; x++)
      for (let z = -5; z <= 3; z++)
        if (x * x + (z + 1) * (z + 1) <= 4.1 * 4.1)
          put(x, y, z, hash(x, y, z) > 0.5 ? PAL.skinShade : mix(PAL.skinShade, PAL.skinDeep, 0.4), 'neck');

  // --- raglan henley ------------------------------------------------------
  const torso = new Set();
  const inTorso = (x, y, z) => {
    if (y < -23 || y > -11) return false;
    const ax = Math.abs(x), az = Math.abs(z + 1);
    if (Math.pow(ax / 15.6, 4) + Math.pow(az / 5.6, 3) > 1) return false;
    const top = -11.5 - Math.pow(Math.max(0, ax - 4), 1.3) * 0.22 - Math.pow(az / 5.6, 3) * 2;
    return y <= top;
  };
  for (let x = -16; x <= 16; x++)
    for (let y = -23; y <= -11; y++)
      for (let z = -7; z <= 5; z++)
        if (inTorso(x, y, z)) torso.add(key(x, y, z));

  for (const k of torso) {
    const [x, y, z] = k.split(',').map(Number);
    if (vox.has(k)) continue;
    const ax = Math.abs(x);
    const n = hash(x, y, z);
    const isTop = !torso.has(key(x, y + 1, z));
    const isFront = !torso.has(key(x, y, z + 1));
    let c;
    // Measure the raglan seam from the shoulder line, ignoring the rounded edge.
    const ys = y + Math.pow(Math.abs(z + 1) / 5.6, 3) * 2;
    if (ax > 6 + (-11.5 - ys) * 0.8) c = n > 0.8 ? PAL.navyLight : PAL.navy;
    else c = n > 0.8 ? PAL.greyLight : n < 0.2 ? PAL.greyDark : PAL.grey;
    if (isTop && Math.hypot(x, z + 1) <= 6.4) c = PAL.navy; // collar
    if (isFront && x === 0 && y <= -13 && y >= -20) {
      c = y === -15 || y === -18 ? PAL.button : PAL.greyDark; // placket + buttons
    }
    put(x, y, z, c, 'shirt');
  }

  // --- classify -----------------------------------------------------------
  const voxels = [];
  for (const v of vox.values()) {
    if (v.part === 'brain') {
      v.kind = 'brain';
      // Darker wiggly bands read as folds.
      const s = Math.sin(v.x * 1.7 + Math.sin(v.z * 1.3) * 1.5 + v.y * 0.9);
      v.fold = s > 0.5 ? 0.72 : 1;
    } else if (['hair', 'skin', 'inner'].includes(v.part) && inZone(v.x, v.y, v.z)) {
      v.kind = 'shell';
    } else {
      v.kind = 'solid';
    }
    v.rnd = hash(v.x + 31, v.y + 17, v.z + 5);
    voxels.push(v);
  }

  // A point on the outer surface of each region for the tooltips to aim at.
  const anchors = {};
  const byRegion = {};
  for (const v of voxels) if (v.kind === 'brain') (byRegion[v.region] ||= []).push(v);
  for (const [region, list] of Object.entries(byRegion)) {
    const c = { x: 0, y: 0, z: 0 };
    for (const v of list) { c.x += v.x; c.y += v.y; c.z += v.z; }
    c.x /= list.length; c.y /= list.length; c.z /= list.length;
    const d = { x: c.x - BRAIN_C.x, y: c.y - BRAIN_C.y, z: c.z - BRAIN_C.z };
    const len = Math.hypot(d.x, d.y, d.z) || 1;
    let best = list[0], bestDot = -Infinity;
    for (const v of list) {
      // Favour voxels far out along the region's direction but close to its axis.
      const along = ((v.x - c.x) * d.x + (v.y - c.y) * d.y + (v.z - c.z) * d.z) / len;
      const off = Math.hypot(v.x - c.x, v.y - c.y, v.z - c.z);
      const score = along * 2 - off;
      if (score > bestDot) { bestDot = score; best = v; }
    }
    anchors[region] = { x: best.x, y: best.y, z: best.z };
  }

  return { voxels, anchors, brainColor: PAL.brain };
}
