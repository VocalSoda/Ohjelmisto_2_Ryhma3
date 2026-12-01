// game.js - Runway Hop v3: smooth chase-camera taxi run with ramping speed and take-off.
// Hold throttle: roll slowly, after ~1.2 s the plane accelerates harder and harder.
// Reach full speed (324 km/h) and the plane lifts off for ~1.7 s (traffic cannot hit it), then drops back down.
// Coordinates: world x = x, world z = -pos. One cell = one world unit.
import * as THREE from 'three';

//  Tunables 
const SPEED_BASE = 2.6;        // cells/sec right after pressing throttle
const HOLD_DELAY = 1.2;        // seconds of holding before the plane starts to speed up
const RAMP = 4.0;              // extra cells/sec gained per second of holding (after the delay)
const MAX_SPEED = 18;          // top speed in cells/sec: reaching it makes the plane lift off
const KMH = 18;                // speedometer factor: 18 cells/sec = 324 km/h
const FLIGHT_TIME = 1.7;       // seconds the plane stays in the air before dropping back down
const FLIGHT_PEAK = 3.2;       // peak height of the short flight
const ACCEL = 6;               // how fast actual speed follows the target (cells/sec^2)
const BRAKE = 12;              // braking when throttle is released
const PLANE_SCALE = 1.4;
const HIT_HALF_LEN = 1.5;
const HIT_HALF_W = 1.5;
const BATTERY_PER_CELL = 0.22; // lots of battery: roughly 100 -> 0 over ~450 cells
const BATTERY_PER_SEC = 0.3;
const WRAP_HALF = 30;          // vehicles wrap at +-this (hidden inside the terminals)
const START_GAP = 14;          // empty runway before the first vehicle lane
const LANE_GAP = 9;            // rows between vehicle lanes
const END_GAP = 14;            // empty runway after the last lane
const CAM_Y = 3.3, CAM_Z = 6.2;

const ROAD = 4;                // half width of the main runway strip
const APRON = 13;              // half width of the paved area; terminals start here

const SKY = 0xcfe4f4;          // horizon / fog colour
const COLORS = { grass: 0x6fbf5a, goal: 0xf2c230 };
const LINE = 0xf4f1e8, TAXI = 0xf2c230;

// Vehicles: a small, calm palette (airport yellow / white / orange + navy or red trim)
const VEH = [0xf2c230, 0xeceff2, 0xe8742a, 0xeceff2];
const VTRIM = [0x1b4f8a, 0xc62828];

//  Airport themes (picked from the ICAO code) -
const THEMES = {
  nordic: { name: 'Nordic', weather: 'clear', sky: [0x2f86dc, 0xcfe4f4], fog: [30, 90],
    sun: true, sunY: 0.36, sunCol: 0xfff6c8, sunGlow: 0xffe9a0, cloud: [0xffffff, 0.92],
    hemi: [0xffffff, 0x6a7a8a, 0.9], dir: [0xfff1d0, 0.95],
    body: [0xe9edf1, 0xdfe5eb, 0xf2f4f6], accent: 0x1b6ca8, trim: 0x3d5a73, roof: 0x4a5d70, sign: 0xffd23f,
    glass: [0x9fd0f5, 0x7fb8e6], windows: 'band', style: 'flat', grass: 0x79b862,
    apron: [0x646a73, 0x5d636c], road: 0x33373d, bays: [0x2f6fb0, 0x2f8f9e], trees: 'pine' },
  uk: { name: 'London (rain)', weather: 'rain', sky: [0x66747f, 0xa7b1ba], fog: [16, 58],
    sun: false, sunY: 0.36, sunCol: 0xfff6c8, sunGlow: 0xffe9a0, cloud: [0x8a95a0, 0.97],
    hemi: [0xcfd6de, 0x4a525c, 0.8], dir: [0xdfe6ee, 0.45],
    body: [0x9a6a58, 0x8b5e4e, 0xb4aca0], accent: 0x2f3d4f, trim: 0x30363e, roof: 0x3a3f46, sign: 0xe8e8e8,
    glass: [0x6f8396, 0x7b8fa2], windows: 'grid', style: 'flat', grass: 0x4f7a49,
    apron: [0x4b5058, 0x464b53], road: 0x2a2e34, bays: [0x3b5b7a, 0x4a6b52], trees: 'oak' },
  us: { name: 'New York (golden hour)', weather: 'clear', sky: [0x35609f, 0xf6cfa4], fog: [30, 95],
    sun: true, sunY: 0.17, sunCol: 0xffe2a8, sunGlow: 0xffb866, cloud: [0xffd9c0, 0.85],
    hemi: [0xffe6cc, 0x6b6e78, 0.85], dir: [0xffd8a8, 1.0],
    body: [0xb8bcc2, 0xa4a9b0, 0xc4a48e], accent: 0x1f3a63, trim: 0x3a424c, roof: 0x3f464f, sign: 0xff9a1f,
    glass: [0x8fb8d8, 0xb8d6ec], windows: 'band', style: 'flat', grass: 0x8aa95a,
    apron: [0x6b6e72, 0x65686c], road: 0x34373b, bays: [0x2f5f8f, 0x8a4f3a], trees: null },
  japan: { name: 'Japan (spring)', weather: 'petals', sky: [0x5a9be0, 0xf5e1e8], fog: [34, 100],
    sun: true, sunY: 0.34, sunCol: 0xfff3d0, sunGlow: 0xffd9d0, cloud: [0xfff5f7, 0.9],
    hemi: [0xfff3f6, 0x7a7480, 0.92], dir: [0xfff0dc, 0.9],
    body: [0xf4efe6, 0xe9e1d3, 0xf7f3ea], accent: 0xc8302b, trim: 0x7a4b2b, roof: 0x2c2c33, sign: 0xe0443a,
    glass: [0xf8edc8, 0xf3e2b0], windows: 'shoji', style: 'pagoda', grass: 0x82c46d,
    apron: [0x6b6f76, 0x646871], road: 0x35383e, bays: [0x3a6ea5, 0xb3342f], trees: 'sakura', torii: true, lanterns: true },
  asia: { name: 'Asia (humid)', weather: 'clear', sky: [0x4a9bd6, 0xe4ecdf], fog: [28, 90],
    sun: true, sunY: 0.38, sunCol: 0xfff3c0, sunGlow: 0xffe29a, cloud: [0xffffff, 0.88],
    hemi: [0xffffff, 0x70806f, 0.9], dir: [0xfff0cc, 0.95],
    body: [0xf1ead8, 0xe6ddc6, 0xf6f1e4], accent: 0x0f7c78, trim: 0x2f6f5e, roof: 0x2f6f5e, sign: 0xffc83d,
    glass: [0xa5dcdc, 0x8fcbcb], windows: 'band', style: 'flat', grass: 0x6dbf58,
    apron: [0x6a6e74, 0x62666d], road: 0x34373d, bays: [0x0f7c78, 0xc8302b], trees: 'palm' },
  desert: { name: 'Desert', weather: 'clear', sky: [0x2a7fd6, 0xf2e2c4], fog: [34, 110],
    sun: true, sunY: 0.42, sunCol: 0xfffbe0, sunGlow: 0xffe9a0, cloud: [0xffffff, 0.6],
    hemi: [0xfff4e0, 0x8a7a60, 0.95], dir: [0xfff0c8, 1.0],
    body: [0xe2cfa6, 0xd8c093, 0xeadbb9], accent: 0xa65e2e, trim: 0x8a5a3a, roof: 0x8a5a3a, sign: 0xffd23f,
    glass: [0xa8d0e6, 0x8fbcd8], windows: 'band', style: 'flat', grass: 0xc9b27a,
    apron: [0x8a8478, 0x827c70], road: 0x3a3a3c, bays: [0x3b6a8a, 0xa65e2e], trees: 'palm' },
};
function themeFor(icao = '') {
  const c = String(icao).toUpperCase();
  if (c.startsWith('EG') || c.startsWith('EI')) return THEMES.uk;
  if (c[0] === 'K' || c[0] === 'P') return THEMES.us;
  if (c.startsWith('RJ')) return THEMES.japan;
  if (/^[RZVW]/.test(c)) return THEMES.asia;
  if (c[0] === 'O' || c.startsWith('HE')) return THEMES.desert;
  return THEMES.nordic;
}

const matCache = new Map();
const mat = (color) => {
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshLambertMaterial({ color }));
  return matCache.get(color);
};
const basicCache = new Map();
const bmat = (color) => {
  if (!basicCache.has(color)) basicCache.set(color, new THREE.MeshBasicMaterial({ color }));
  return basicCache.get(color);
};
const box = (w, h, d, color, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  return m;
};
const glow = (w, h, d, color, x = 0, y = 0, z = 0) => {   // unlit: lights, windows
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bmat(color));
  m.position.set(x, y, z);
  return m;
};
const cyl = (r, len, color, x, y, z, axis = 'z') => {
  const geo = new THREE.CylinderGeometry(r, r, len, 24);
  if (axis === 'z') geo.rotateX(Math.PI / 2); else geo.rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(x, y, z);
  return m;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

//  Geometry merging (keeps draw calls low so the game runs smoothly) -
function mergeGeos(geos) {
  let vCount = 0, iCount = 0;
  for (const g of geos) { vCount += g.attributes.position.count; iCount += g.index.count; }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), idx = new Uint32Array(iCount);
  let vo = 0, io = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += g.attributes.position.count; io += gi.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

// Bake every mesh inside `group` into one mesh per material.
function bake(group) {
  group.updateMatrixWorld(true);
  const buckets = new Map(), olds = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
    olds.push(o.geometry);
  });
  olds.forEach((g) => g.dispose());
  group.clear();
  for (const [m, list] of buckets) group.add(new THREE.Mesh(mergeGeos(list), m));
  return group;
}

//  Procedural models -
const WHITE = 0xf4f6f8, SKYB = 0x1b8fd8, GOLD = 0xf2b632, DARK = 0x16212e, GREY = 0x8d949c, ORANGE = 0xff9a1f, GLASS = 0x8fd8ff, TYRE = 0x1c1c1c;

// Airport vehicles, built facing +x (mirrored with scale.x). Every vehicle gets its own colours from `seed`.
function buildObstacle(type, w, seed) {
  const g = new THREE.Group();
  const col = VEH[seed % VEH.length], acc = VTRIM[seed % VTRIM.length];
  const cab = (x, c) => {
    g.add(box(1.0, 0.55, 0.74, c, x, 0.45, 0));
    g.add(box(0.5, 0.3, 0.66, DARK, x + 0.2, 0.88, 0));
    g.add(box(0.5, 0.06, 0.7, WHITE, x + 0.2, 1.05, 0));
    g.add(box(0.06, 0.14, 0.76, 0x222222, x + 0.52, 0.28, 0));
    [-0.24, 0.24].forEach((z) => g.add(glow(0.06, 0.12, 0.14, 0xfff2a0, x + 0.52, 0.5, z)));
    g.add(glow(0.14, 0.12, 0.14, ORANGE, x - 0.2, 1.12, 0));
  };
  const wheel = (x, z) => { g.add(cyl(0.19, 0.14, TYRE, x, 0.19, z)); g.add(cyl(0.09, 0.16, 0xcfd4da, x, 0.19, z)); };
  const wheels = (...xs) => xs.forEach((x) => [-0.38, 0.38].forEach((z) => wheel(x, z)));
  if (type === 'service') {                                   // baggage train
    const f = w / 2 - 0.5; cab(f, col); wheels(f);
    let i = 0;
    for (let x = f - 1.1; x >= -w / 2 + 0.45; x -= 1.05) {
      g.add(box(0.95, 0.16, 0.66, GREY, x, 0.3, 0));
      g.add(box(0.85, 0.4, 0.6, i++ % 2 ? 0x5b7a99 : 0xc9a46a, x, 0.58, 0));
      g.add(box(0.87, 0.06, 0.62, 0x222a33, x, 0.8, 0));
      g.add(box(0.1, 0.1, 0.1, GREY, x + 0.55, 0.28, 0));
      wheels(x);
    }
  } else if (type === 'taxiway') {
    if (w >= 6) {                                             // bus
      g.add(box(w, 0.8, 0.85, col, 0, 0.6, 0));
      g.add(box(w, 0.1, 0.87, WHITE, 0, 1.05, 0));
      g.add(box(w, 0.12, 0.87, acc, 0, 0.42, 0));
      for (let x = -w / 2 + 0.7; x <= w / 2 - 1.2; x += 0.9) g.add(box(0.7, 0.3, 0.88, GLASS, x, 0.82, 0));
      g.add(box(0.9, 0.5, 0.88, DARK, w / 2 - 0.5, 0.78, 0));
      [-0.3, 0.3].forEach((z) => g.add(glow(0.06, 0.12, 0.14, 0xfff2a0, w / 2 + 0.01, 0.45, z)));
      g.add(glow(0.5, 0.08, 0.2, 0xff3b30, 0, 1.14, 0));
      wheels(w / 2 - 1, -w / 2 + 1);
    } else if (w >= 4) {                                      // fuel tanker
      const f = w / 2 - 0.5; cab(f, col); wheels(f, -w / 2 + 0.7);
      g.add(cyl(0.42, w - 1.4, WHITE, -0.55, 0.72, 0, 'x'));
      for (let x = -w / 2 + 1.0; x < f - 1.0; x += 0.8) g.add(cyl(0.43, 0.22, acc, x, 0.72, 0, 'x'));
      g.add(box(w - 1.6, 0.1, 0.5, GREY, -0.55, 0.28, 0));
      g.add(box(0.3, 0.1, 0.3, ORANGE, -0.55, 1.18, 0));
    } else {                                                  // tug
      g.add(box(w, 0.4, 0.8, acc, 0, 0.35, 0)); cab(w / 2 - 0.5, col); wheels(w / 2 - 0.5, -w / 2 + 0.5);
    }
  } else {                                                    // crossing airliner
    g.add(cyl(0.3, w, WHITE, 0, 0.6, 0, 'x'));
    g.add(cyl(0.31, 0.7, acc, w / 2 - 0.35, 0.6, 0, 'x'));
    g.add(box(0.3, 0.14, 0.34, DARK, w / 2 - 0.1, 0.78, 0));
    for (let x = -w / 2 + 1.1; x < w / 2 - 1; x += 0.42) [-1, 1].forEach((s) => g.add(box(0.16, 0.1, 0.04, GLASS, x, 0.7, s * 0.3)));
    g.add(cyl(0.305, 0.12, acc, 0, 0.6, 0, 'x'));
    g.add(box(0.8, 0.08, 2.4, WHITE, 0.2, 0.55, 0));
    [-1, 1].forEach((s) => g.add(box(0.3, 0.2, 0.08, acc, 0.6, 0.62, s * 1.2)));
    g.add(box(0.5, 0.8, 0.08, acc, -w / 2 + 0.4, 1.05, 0));
    g.add(box(0.5, 0.06, 1.1, WHITE, -w / 2 + 0.4, 0.7, 0));
    [-0.7, 0.7].forEach((z) => { g.add(cyl(0.13, 0.5, GREY, 0.2, 0.35, z, 'x')); g.add(cyl(0.135, 0.08, ORANGE, 0.45, 0.35, z, 'x')); });
  }
  return bake(g);
}

// The player: a long white / sky-blue airliner with red accents, nose towards -z.
function buildPlayer() {
  const g = new THREE.Group();
  const parts = new THREE.Group();
  const fus = (r, len, color, y, sy = 1) => {
    const geo = new THREE.CapsuleGeometry(r, len, 8, 24);
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, mat(color));
    m.position.y = y; m.scale.y = sy;
    return m;
  };
  parts.add(fus(0.3, 2.3, WHITE, 0.5));
  parts.add(fus(0.31, 1.9, SKYB, 0.38, 0.45));
  parts.add(box(0.38, 0.1, 0.25, DARK, 0, 0.72, -1.05));
  for (let z = -0.75; z <= 0.95; z += 0.2) [-1, 1].forEach((s) => parts.add(box(0.03, 0.07, 0.09, GLASS, s * 0.295, 0.58, z)));
  [-1, 1].forEach((s) => {
    const wing = box(1.5, 0.06, 0.5, WHITE, s * 0.8, 0.45, -0.1);
    wing.rotation.y = -s * 0.3;
    parts.add(wing);
    parts.add(box(0.06, 0.3, 0.3, 0xe63946, s * 1.5, 0.6, 0.15));
    parts.add(cyl(0.13, 0.5, GREY, s * 0.65, 0.28, -0.2));
    parts.add(cyl(0.135, 0.08, 0xe63946, s * 0.65, 0.28, -0.44));
  });
  parts.add(box(0.05, 0.75, 0.55, 0xe63946, 0, 0.95, 1.05));
  parts.add(box(0.07, 0.14, 0.14, GOLD, 0, 1.0, 1.05));
  parts.add(box(1.1, 0.05, 0.32, WHITE, 0, 0.62, 1.2));
  parts.add(box(0.2, 0.05, 0.3, 0xe63946, 0.5, 0.62, 1.2));
  parts.add(box(0.2, 0.05, 0.3, 0xe63946, -0.5, 0.62, 1.2));
  g.add(bake(parts));
  g.scale.setScalar(PLANE_SCALE);
  g.userData = { parts };
  return g;
}

function blobShadow(w, d) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(1, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.scale.set(w, d, 1);
  m.position.y = 0.02;
  return m;
}

//  Explosion assets 
const partGeo = new THREE.BoxGeometry(1, 1, 1);
const fireMats = [0xff5a1a, 0xffb000, 0xffe27a, 0x2b2b2b, 0xff3a00].map((c) => new THREE.MeshBasicMaterial({ color: c }));

//  Public factory -
export function createGame(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 30, 90);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 700);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x6a7a8a, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d0, 0.95);
  sun.position.set(5, 10, 3);
  scene.add(sun);

  //  Sky: gradient dome, sun with glow, clouds. The rig follows the camera. 
  const skyRig = new THREE.Group();
  const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x2f86dc) }, bottom: { value: new THREE.Color(SKY) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y * 1.7, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.65)), 1.0);\n#include <colorspace_fragment>\n }',
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), domeMat);
  dome.renderOrder = -10; dome.frustumCulled = false;
  skyRig.add(dome);
  const sunDir = new THREE.Vector3(0.12, 0.36, -0.93).normalize().multiplyScalar(420);
  const skyBasic = (color, opacity, additive) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, fog: false, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const sunMeshes = [];
  [[22, 0xfff6c8, 1, false], [48, 0xffe9a0, 0.28, true], [95, 0xffe2a0, 0.14, true]].forEach(([r, c, o, add], i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), skyBasic(c, o, add));
    m.position.copy(sunDir); m.renderOrder = -9 + i; m.frustumCulled = false;
    skyRig.add(m); sunMeshes.push(m);
  });
  const cloudMat = skyBasic(0xffffff, 0.92, false);
  for (let i = 0; i < 16; i++) {
    const az = -1.5 + i * (3.0 / 15), el = 0.13 + (((i * 37) % 10) / 10) * 0.32, dist = 430;
    const cloud = new THREE.Group();
    const size = 26 + ((i * 53) % 7) * 6;
    [[0, 0, 1], [0.9, -0.1, 0.8], [-0.9, -0.15, 0.75], [0.45, 0.2, 0.7], [-0.4, 0.22, 0.65]].forEach(([dx, dy, k]) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(size * k * 0.55, 12, 8), cloudMat);
      puff.position.set(dx * size, dy * size * 0.5, 0); puff.scale.y = 0.45; puff.frustumCulled = false;
      cloud.add(puff);
    });
    cloud.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, -Math.cos(az) * Math.cos(el) * dist);
    cloud.lookAt(0, 0, 0); cloud.renderOrder = -8;
    skyRig.add(cloud);
  }
  scene.add(skyRig);

  //  Weather particles (rain / cherry petals), always around the camera 
  const precipRig = new THREE.Group();
  scene.add(precipRig);
  const N = 900, PETALS = 260;
  const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N);
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < N; i++) { px[i] = rnd(-15, 15); py[i] = rnd(-3.4, 9); pz[i] = rnd(-36, 6); }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xcfdcea, transparent: true, opacity: 0.55, fog: false }));
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PETALS * 3), 3));
  const petals = new THREE.Points(petalGeo, new THREE.PointsMaterial({ color: 0xffb7c9, size: 0.17, transparent: true, opacity: 0.9, fog: false }));
  rain.frustumCulled = false; petals.frustumCulled = false; rain.visible = false; petals.visible = false;
  precipRig.add(rain, petals);
  let theme = THEMES.nordic;

  function applyTheme(T) {
    theme = T;
    scene.background.setHex(T.sky[1]);
    scene.fog.color.setHex(T.sky[1]); scene.fog.near = T.fog[0]; scene.fog.far = T.fog[1];
    domeMat.uniforms.top.value.setHex(T.sky[0]); domeMat.uniforms.bottom.value.setHex(T.sky[1]);
    const sp = new THREE.Vector3(0.12, T.sunY, -0.93).normalize().multiplyScalar(420);
    sunMeshes.forEach((m, i) => { m.visible = T.sun; m.position.copy(sp); m.material.color.setHex(i === 0 ? T.sunCol : T.sunGlow); });
    cloudMat.color.setHex(T.cloud[0]); cloudMat.opacity = T.cloud[1];
    hemi.color.setHex(T.hemi[0]); hemi.groundColor.setHex(T.hemi[1]); hemi.intensity = T.hemi[2];
    sun.color.setHex(T.dir[0]); sun.intensity = T.dir[1];
    rain.visible = T.weather === 'rain'; petals.visible = T.weather === 'petals';
  }

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const world = new THREE.Group();
  scene.add(world);
  const player = buildPlayer();
  const playerShadow = blobShadow(1.3 * PLANE_SCALE, 1.5 * PLANE_SCALE);
  scene.add(player, playerShadow);

  //  State exposed to UI 
  const state = {
    row: 0, maxRow: 0, hops: 0, battery: 100, seconds: 0, rows: 0, status: 'idle',
    speed: 0, takeoffSpeed: MAX_SPEED * KMH, maxSpeed: MAX_SPEED * KMH, airborne: false,   // speed values in km/h
    theme: '', weather: 'clear',
  };
  const game = { state, onRowChange: null, onFinish: null };

  let level = null, obstacles = [], laneStates = [], wrapHalf = WRAP_HALF;
  let pos = 0, vel = 0, hold = 0, alt = 0, throttle = false, flight = null;
  let win = null, shake = 0;
  let particles = [], fireball = null;

  //  Static batching: every floor / building box goes into one mesh per colour -
  let batches = new Map();
  function sbox(w, h, d, color, x, y, z, unlit = false) {
    const key = (unlit ? 'b' : 'l') + color;
    if (!batches.has(key)) batches.set(key, { unlit, color, geos: [] });
    batches.get(key).geos.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  }
  function flushBatches() {
    for (const b of batches.values()) world.add(new THREE.Mesh(mergeGeos(b.geos), b.unlit ? bmat(b.color) : mat(b.color)));
    batches = new Map();
  }

  function clearWorld() {
    for (const c of [...world.children]) {
      world.remove(c);
      c.traverse((o) => o.geometry && o.geometry.dispose());
    }
    obstacles = []; laneStates = [];
  }
  function clearEffects() {
    particles.forEach((p) => scene.remove(p.mesh));
    particles = [];
    if (fireball) { scene.remove(fireball.mesh); fireball.mesh.geometry.dispose(); fireball.mesh.material.dispose(); fireball = null; }
  }

  function buildFloor(row, rows, T) {
    const z = -row, afterEnd = row >= rows;
    sbox(APRON * 2, 0.2, 1, T.apron[(row >> 3) & 1], 0, -0.1, z);                              // apron
    sbox(ROAD * 2, 0.02, 1, afterEnd ? 0x2a2e34 : T.road, 0, 0.01, z);                          // runway strip
    [-1, 1].forEach((s) => {
      sbox(0.14, 0.03, 1, LINE, s * (ROAD - 0.1), 0.02, z);                                    // edge lines
      sbox(0.5, 0.03, 1, ((row >> 1) & 1) ? TAXI : 0x20252b, s * (ROAD + 0.3), 0.012, z);     // hazard strip
      sbox(0.22, 0.12, 0.22, row % 2 ? 0xffd36a : 0xfff3c4, s * (ROAD + 0.9), 0.06, z, true); // edge lights
      if (row % 3 === 0) sbox(0.26, 0.12, 0.26, 0x3ec6ff, s * (ROAD + 2), 0.06, z, true);     // blue taxi lights
      sbox(0.1, 0.02, 1, 0xe9edf2, s * 8, 0.012, z);                                           // apron guide lines
      if (row % 3 !== 0) sbox(0.12, 0.02, 1, 0xf2c230, s * 11, 0.012, z);
    });
    if (row % 2 === 0) sbox(0.22, 0.03, 0.9, afterEnd ? LINE : TAXI, 0, 0.02, z);             // centre line
    if (!afterEnd && row > 0 && row % 12 === 6) [-2.6, -1.4, 1.4, 2.6].forEach((x) => sbox(0.7, 0.03, 0.9, LINE, x, 0.02, z));
    if (row === 0) for (let x = -3.5; x <= 3.5; x += 1) sbox(0.4, 0.03, 0.9, LINE, x, 0.02, z);
    if (row === -1) for (let x = -3.5; x <= 3.5; x += 1) sbox(0.25, 0.1, 0.25, 0x39e07a, x, 0.06, z, true);
    if (row === rows - 1) for (let i = 0; i < 8; i++) sbox(1, 0.03, 1, i % 2 ? 0xe63946 : 0xffffff, -3.5 + i, 0.03, z);
    if (row === rows) for (let x = -3.5; x <= 3.5; x += 1) sbox(0.25, 0.1, 0.25, 0xff4040, x, 0.06, z, true);
    if (row % 18 === 4) {                                                                       // painted apron bays
      const c = T.bays[Math.abs(Math.floor(row / 18)) % T.bays.length];
      [-1, 1].forEach((s) => sbox(5, 0.02, 6, c, s * 9.5, 0.012, z - 2.5));
    }
  }

  // Terminals along both sides (3 neutral tones + one accent per airport), contiguous so wrapped vehicles stay hidden.
  function buildSides(rows, T) {
    const SEG = 9;
    sbox(400, 0.2, 400, T.grass, 0, -0.2, -rows / 2);
    let i = 0;
    for (let zc = 14; zc > -(rows + 60); zc -= SEG, i++) {
      [-1, 1].forEach((s, k) => {
        const n = i * 2 + k;
        const h = 4 + ((n * 7) % 4) * 1.3;
        const depth = 24 + (n % 3) * 4;
        const x = s * (APRON + depth / 2);
        sbox(depth, h, SEG, T.body[(n * 3 + k) % T.body.length], x, h / 2, zc);
        const face = s * (APRON - 0.03);
        if (T.windows === 'grid') {                                                             // framed window grid (brick look)
          for (let y = 1.2; y + 1.3 < h; y += 1.9) for (let zz = zc - SEG / 2 + 1.1; zz < zc + SEG / 2 - 0.5; zz += 1.8) {
            sbox(0.05, 1.5, 1.3, 0xe9e9e6, face, y + 0.65, zz);
            sbox(0.05, 1.2, 1.0, T.glass[(n + Math.round(zz)) & 1], face - s * 0.04, y + 0.65, zz, true);
          }
        } else if (T.windows === 'shoji') {                                                     // warm paper-screen bands with wooden dividers
          for (let y = 1.3, j = 0; y + 0.7 < h; y += 1.7, j++) {
            sbox(0.06, 0.8, SEG - 1, T.glass[j & 1], face, y, zc, true);
            for (let zz = zc - SEG / 2 + 1; zz < zc + SEG / 2; zz += 1.5) sbox(0.08, 0.9, 0.1, T.trim, face - s * 0.03, y, zz);
          }
        } else {
          for (let y = 1.3, j = 0; y + 0.7 < h; y += 1.7, j++) sbox(0.06, 0.8, SEG - 1, T.glass[j & 1], face, y, zc, true);
        }
        if (T.style === 'pagoda') {                                                             // tiered, upturned-look eaves
          sbox(depth + 1.4, 0.3, SEG + 0.8, T.roof, x - s * 0.7, h + 0.15, zc);
          sbox(depth * 0.5, 1.8, SEG - 1.5, T.body[(n + 1) % T.body.length], s * (APRON + depth * 0.25 + 1.5), h + 1.2, zc);
          sbox(depth * 0.5 + 1.2, 0.28, SEG - 0.3, T.roof, s * (APRON + depth * 0.25 + 0.9), h + 2.24, zc);
        } else {
          sbox(depth + 0.3, 0.3, SEG + 0.1, T.trim, x, h + 0.15, zc);                          // roof edge
          sbox(1.6, 0.8, 1.6, 0xbfc5cc, s * (APRON + 6), h + 0.7, zc);                          // roof AC unit
        }
        sbox(0.5, h, 0.5, T.accent, s * (APRON - 0.2), h / 2, zc + SEG / 2 - 0.25);             // corner pillar
        sbox(1.2, h * 0.2, SEG, T.trim, s * (APRON + 0.6), h * 0.1, zc);                        // plinth
        if (n % 3 === 0) sbox(0.4, 1.2, SEG - 3, T.sign, s * (APRON + 1.2), h + 1, zc, true);   // roof sign
      });
    }
    // control tower with red/white bands, on the left
    const tz = -rows * 0.55, tx = -(APRON + 4);
    const add = (geo, color, y, unlit) => { const m = new THREE.Mesh(geo, unlit ? bmat(color) : mat(color)); m.position.set(tx, y, tz); world.add(m); };
    add(new THREE.CylinderGeometry(0.9, 1.2, 14, 20), 0xeceff3, 7);
    [2.5, 6.5, 10.5].forEach((y) => add(new THREE.CylinderGeometry(1.0, 1.05, 1.2, 20), 0xd62839, y));
    add(new THREE.CylinderGeometry(2.2, 1.7, 2, 20), 0x7fc0f0, 15, true);
    add(new THREE.CylinderGeometry(2.4, 2.4, 0.4, 20), 0xd62839, 16.2);
    add(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), 0x888888, 17.6);
  }

  // Small garage bay in the terminal wall at every lane: vehicles drive in and out of them.
  function buildGarages(lanes, T) {
    lanes.forEach((lane) => {
      const z = -lane.row;
      [-1, 1].forEach((s) => {
        sbox(0.12, 2.3, 3.2, 0x0b0f14, s * (APRON - 0.08), 1.15, z);                           // dark doorway
        sbox(0.35, 0.4, 4.0, T.trim, s * (APRON - 0.22), 2.5, z);                              // lintel
        [-1, 1].forEach((k) => sbox(0.35, 2.5, 0.4, T.trim, s * (APRON - 0.22), 1.25, z + k * 1.8)); // door posts
        sbox(0.1, 0.12, 3.2, 0xffc04d, s * (APRON - 0.16), 2.25, z, true);                     // amber light strip
        sbox(2.6, 0.03, 3.2, 0x2a2e34, s * (APRON - 1.5), 0.013, z);                           // dark ramp in front
        sbox(0.3, 0.035, 3.2, TAXI, s * (APRON - 2.9), 0.014, z);                              // yellow stop line
      });
    });
  }

  // Trees, lanterns and (Japan) torii gates in the gaps between lanes.
  function buildDecor(lanes, rows, T) {
    const laneRows = lanes.map((l) => l.row);
    const free = (r, d = 3) => laneRows.every((lr) => Math.abs(lr - r) >= d);
    const tree = (x, z, kind) => {
      if (kind === 'sakura') {
        sbox(0.35, 1.5, 0.35, 0x5a3a2a, x, 0.75, z);
        sbox(2.6, 0.5, 2.6, 0xf8c8d4, x, 1.55, z); sbox(2.2, 0.9, 2.2, 0xf6b8c8, x, 2.1, z); sbox(1.6, 0.8, 1.6, 0xf0a0b5, x, 2.9, z);
      } else if (kind === 'oak') {
        sbox(0.4, 1.4, 0.4, 0x5a4636, x, 0.7, z);
        sbox(2.2, 1.2, 2.2, 0x4f7f45, x, 2.0, z); sbox(1.5, 0.9, 1.5, 0x5f9150, x, 3.0, z);
      } else if (kind === 'pine') {
        sbox(0.3, 1.0, 0.3, 0x5a4636, x, 0.5, z);
        sbox(2.4, 0.8, 2.4, 0x2f5d46, x, 1.4, z); sbox(1.7, 0.8, 1.7, 0x356b50, x, 2.2, z); sbox(1.0, 0.8, 1.0, 0x3b7556, x, 3.0, z);
      } else if (kind === 'palm') {
        sbox(0.3, 3.2, 0.3, 0x8a6a45, x, 1.6, z);
        sbox(2.8, 0.12, 0.6, 0x3f8f4a, x, 3.3, z); sbox(0.6, 0.12, 2.8, 0x3f8f4a, x, 3.4, z);
      }
    };
    if (T.trees) for (let r = -8; r < rows + 24; r += 4) if (free(r)) [-1, 1].forEach((s) => tree(s * 11.8, -r, T.trees));
    if (T.lanterns) for (let r = -6; r < rows + 24; r += 4) if (free(r, 2.5)) [-1, 1].forEach((s) => sbox(0.35, 0.6, 0.35, 0xe0443a, s * (APRON - 0.5), 2.6, -r, true));
    if (T.torii) {
      const gates = [START_GAP / 2, ...laneRows.filter((_, i) => i % 3 === 1).map((r) => r + LANE_GAP / 2)];
      gates.forEach((r) => {
        const z = -r, red = 0xd1322b;
        [-1, 1].forEach((s) => { sbox(0.6, 7, 0.6, red, s * 6.3, 3.5, z); sbox(0.8, 0.3, 0.8, 0x222226, s * 6.3, 0.15, z); });
        sbox(9.4, 0.35, 0.45, red, 0, 6.0, z);
        sbox(11.4, 0.4, 0.9, 0x1d1d20, 0, 7.2, z);
        sbox(12.2, 0.2, 1.1, 0x1d1d20, 0, 7.5, z);
      });
    }
  }

  game.load = function (lvl) {
    level = lvl;
    clearWorld();
    clearEffects();
    const T = themeFor(lvl.icao ?? lvl.airport?.icao);
    applyTheme(T);
    state.theme = T.name; state.weather = T.weather;
    // Re-space the server's lanes: long empty runway at the start, big gaps between lanes,
    // and vehicles spread far apart inside every lane.
    const src = [...lvl.lanes].sort((x, y) => x.row - y.row);
    const lanes = src.map((l, i) => {
      const n = l.obstacles.length, x0 = l.obstacles[0]?.x ?? 0;
      return {
        ...l, row: START_GAP + i * LANE_GAP,
        obstacles: l.obstacles.map((o, k) => {
          let x = x0 + k * (2 * WRAP_HALF) / n;
          if (x > WRAP_HALF) x -= 2 * WRAP_HALF;
          return { ...o, x };
        }),
      };
    });
    const rows = (lanes.length ? lanes[lanes.length - 1].row : START_GAP) + END_GAP + 1;
    wrapHalf = WRAP_HALF;
    buildSides(rows, T);
    for (let r = -12; r < rows + 40; r++) buildFloor(r, rows, T);
    buildGarages(lanes, T);
    buildDecor(lanes, rows, T);
    flushBatches();
    let seed = 0;
    for (const lane of lanes) {
      const ls = { row: lane.row, passed: false };
      laneStates.push(ls);
      for (const o of lane.obstacles) {
        const mesh = buildObstacle(lane.type, o.w, seed++);
        mesh.scale.x = lane.dir;
        mesh.add(blobShadow(o.w * 0.55, 0.38));
        mesh.position.set(o.x, 0, -lane.row);
        world.add(mesh);
        obstacles.push({ mesh, ls, row: lane.row, x: o.x, w: o.w, dir: lane.dir, speed: lane.speed });
      }
    }
    Object.assign(state, {
      row: 0, maxRow: 0, hops: 0, battery: 100, seconds: 0, rows, status: 'idle', speed: 0, airborne: false,
    });
    pos = 0; vel = 0; hold = 0; alt = 0; throttle = false; flight = null; win = null; shake = 0;
    camera.fov = 60; camera.updateProjectionMatrix();
    player.visible = true; playerShadow.visible = true;
    player.position.set(0, 0, 0);
    player.userData.parts.rotation.set(0, 0, 0);
  };

  game.start = function () {
    if (!level) return;
    state.status = 'playing';
    state.seconds = 0;
  };

  // Hold to roll forward (and speed up), release to brake. After take-off the throttle no longer matters.
  game.setThrottle = function (on) {
    if (state.status === 'playing' && on && !throttle) state.hops += 1;
    throttle = !!on && state.status === 'playing';
  };

  function explode(x, z) {
    player.visible = false; playerShadow.visible = false;
    for (let i = 0; i < 52; i++) {
      const mesh = new THREE.Mesh(partGeo, fireMats[i % fireMats.length]);
      const s = 0.15 + Math.random() * 0.5;
      mesh.scale.setScalar(s);
      mesh.position.set(x, 0.8, z);
      scene.add(mesh);
      particles.push({
        mesh, s, t: 0, life: 0.9 + Math.random() * 0.9,
        v: new THREE.Vector3((Math.random() - 0.5) * 10, 3 + Math.random() * 8, (Math.random() - 0.5) * 10),
        spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
      });
    }
    const fb = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.9, depthWrite: false })
    );
    fb.position.set(x, 1, z);
    scene.add(fb);
    fireball = { mesh: fb, t: 0 };
    shake = 1;
  }

  function finish(status, reason) {
    if (state.status !== 'playing') return;
    state.status = status;
    throttle = false;
    if (reason === 'crash') { vel = 0; explode(0, -pos); }
    else if (status === 'won') win = { t: 0, z: -pos, v0: Math.max(vel, 2) };
    else vel = 0;
    setTimeout(() => game.onFinish?.({
      status, reason, row: state.row, maxRow: state.maxRow, hops: state.hops,
      seconds: Math.round(state.seconds * 100) / 100, batteryLeft: Math.round(state.battery),
    }), status === 'won' ? 2400 : reason === 'crash' ? 1700 : 800);
  }

  //  Per-frame update 
  function updatePrecip(dt, time) {
    precipRig.position.copy(camera.position);
    if (theme.weather === 'rain') {
      const a = rainGeo.attributes.position.array;
      for (let i = 0; i < N; i++) {
        py[i] -= 26 * dt; px[i] += 2.5 * dt; pz[i] += vel * dt;
        if (pz[i] > 7) pz[i] = rnd(-36, -28);
        if (px[i] > 15) px[i] = -15;
        if (py[i] < -3.4) { py[i] = rnd(9, 12); px[i] = rnd(-15, 15); pz[i] = rnd(-36, 6); }
        const o = i * 6;
        a[o] = px[i]; a[o + 1] = py[i]; a[o + 2] = pz[i];
        a[o + 3] = px[i] - 0.12; a[o + 4] = py[i] - 0.9; a[o + 5] = pz[i] - vel * 0.03 - 0.1;
      }
      rainGeo.attributes.position.needsUpdate = true;
    } else if (theme.weather === 'petals') {
      const a = petalGeo.attributes.position.array;
      for (let i = 0; i < PETALS; i++) {
        py[i] -= 1.4 * dt; px[i] += (Math.sin(time * 1.3 + i) * 0.8 - 0.3) * dt; pz[i] += vel * dt;
        if (pz[i] > 7) pz[i] = rnd(-36, -28);
        if (px[i] < -15) px[i] = 15;
        if (py[i] < -3.4) { py[i] = rnd(7, 10); px[i] = rnd(-15, 15); pz[i] = rnd(-36, 6); }
        a[i * 3] = px[i]; a[i * 3 + 1] = py[i]; a[i * 3 + 2] = pz[i];
      }
      petalGeo.attributes.position.needsUpdate = true;
    }
  }

  function update(dt, time) {
    const lim = wrapHalf;

    for (const ls of laneStates) {
      if (!ls.passed && pos - ls.row > HIT_HALF_LEN + 0.45) ls.passed = true;
    }
    for (const o of obstacles) {
      if (o.ls.passed) o.speed = Math.max(0, o.speed - 8 * dt);
      o.x += o.dir * o.speed * dt;
      if (o.x > lim) o.x -= 2 * lim; else if (o.x < -lim) o.x += 2 * lim;
      o.mesh.position.x = o.x;
    }

    if (state.status === 'playing') {
      state.seconds += dt;
      const power = throttle && state.battery > 0;
      hold = power ? hold + dt : 0;
      let target = 0;
      if (flight) target = MAX_SPEED;                                    // keep speed while airborne
      else if (power) target = Math.min(MAX_SPEED, SPEED_BASE + Math.max(0, hold - HOLD_DELAY) * RAMP);
      const a = (target > vel ? ACCEL : BRAKE) * dt;
      vel += clamp(target - vel, -a, a);

      // full speed (324 km/h) -> short flight, then back down
      if (!flight && power && hold > HOLD_DELAY && vel >= MAX_SPEED - 0.05) flight = { t: 0 };
      if (flight) {
        flight.t += dt;
        alt = FLIGHT_PEAK * Math.sin(Math.PI * Math.min(1, flight.t / FLIGHT_TIME));
        if (flight.t >= FLIGHT_TIME) { flight = null; alt = 0; hold = 0; }
      }

      const d = vel * dt;
      pos = Math.min(pos + d, state.rows - 1);
      state.battery = Math.max(0, state.battery - d * BATTERY_PER_CELL - dt * BATTERY_PER_SEC);

      const row = Math.round(pos);
      if (row !== state.row) {
        state.row = row;
        if (row > state.maxRow) state.maxRow = row;
        game.onRowChange?.(row);
      }

      if (alt < 0.9) {                                                   // low enough to be hit
        for (const o of obstacles) {
          if (o.ls.passed) continue;
          if (Math.abs(o.row - pos) < HIT_HALF_LEN + 0.4 && Math.abs(o.x) < o.w / 2 + HIT_HALF_W) { finish('stranded', 'crash'); break; }
        }
      }
      if (state.status === 'playing') {
        if (pos >= state.rows - 1) finish('won');
        else if (!flight && state.battery <= 0 && vel < 0.02) finish('stranded', 'battery');
      }
    } else if (!win) alt *= Math.exp(-6 * dt);
    else alt *= Math.exp(-4 * dt);
    state.speed = Math.round(vel * KMH);
    state.airborne = !!flight;

    // plane transform: smooth, no vertical jitter while rolling
    let y = alt, z = -pos;
    const parts = player.userData.parts;
    let pitch = flight ? 0.3 * Math.cos(Math.PI * Math.min(1, flight.t / FLIGHT_TIME)) : 0;
    if (win) {
      win.t += dt; win.z -= (win.v0 + win.t * 8) * dt;
      z = win.z; y = alt + Math.pow(Math.max(0, win.t - 1.1), 2) * 5;
      pitch = Math.min(0.5, Math.max(0, win.t - 1.0) * 0.5);
    }
    parts.rotation.x += (pitch - parts.rotation.x) * Math.min(1, dt * 8);
    player.position.set(0, y, z);
    const s = 1 - Math.min(y, 4) * 0.15;
    playerShadow.position.set(0, 0.02, z);
    playerShadow.scale.set(1.3 * PLANE_SCALE * s, 1.5 * PLANE_SCALE * s, 1);

    for (let i = particles.length - 1; i >= 0; i) {
      const p = particles[i];
      p.t += dt;
      p.v.y -= 14 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      if (p.mesh.position.y < 0.1) { p.mesh.position.y = 0.1; p.v.y *= -0.3; p.v.x *= 0.7; p.v.z *= 0.7; }
      p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.scale.setScalar(Math.max(0.001, p.s * (1 - p.t / p.life)));
      if (p.t > p.life) { scene.remove(p.mesh); particles.splice(i, 1); }
    }
    if (fireball) {
      fireball.t += dt;
      fireball.mesh.scale.setScalar(0.6 + fireball.t * 9);
      fireball.mesh.material.opacity = Math.max(0, 0.9 - fireball.t * 1.5);
      fireball.mesh.material.color.setHex(fireball.t > 0.25 ? 0xff5a1a : 0xffd060);
      if (fireball.t > 0.7) { scene.remove(fireball.mesh); fireball.mesh.geometry.dispose(); fireball.mesh.material.dispose(); fireball = null; }
    }

    // camera rigidly attached behind the plane (no lag = no jitter); wider FOV gives the feeling of speed
    shake = Math.max(0, shake - dt * 1.2);
    const sh = shake * 0.5;
    const lift = alt * 0.5 + (win ? Math.min(win.t * 1.0, 2.5) : 0);
    const fov = 60 + 14 * Math.min(1, vel / MAX_SPEED);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix(); }
    camera.position.set((Math.random() - 0.5) * sh, CAM_Y + lift + (Math.random() - 0.5) * sh, z + CAM_Z + vel * 0.1);
    camera.lookAt(0, 0.9 + lift * 0.4, z - 9);
    skyRig.position.copy(camera.position);
    updatePrecip(dt, time);
  }

  applyTheme(THEMES.nordic);

  const clock = new THREE.Clock();
  let raf = 0;
  function tick() {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);
    update(dt, clock.elapsedTime);
    renderer.render(scene, camera);
  }
  tick();

  game.destroy = function () {
    cancelAnimationFrame(raf);
    ro.disconnect();
    clearWorld();
    clearEffects();
    renderer.dispose();
    renderer.domElement.remove();
  };

  return game;
}