// The six-coach train: stainless body with real window openings, yellow livery and a modelled interior.
// Coach axes: x forward, y up from the rail top, z to the right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Geo } from './geo.js';
import { env, mats, weather } from './materials.js';
import { Instancer } from './instancer.js';
import { RAIL, TRACK } from './corridor.js';
import { ledText } from './signs.js';

export const PITCH = 21.7, COACHES = 6, FLOOR = 1.1;
export const DOORS = [-7.65, -2.55, 2.55, 7.65];
const HALF = 10.5, W = 1.44, SIDE0 = 0.95, SIDE1 = 3.12, DW = 0.72, DH0 = FLOOR, DH1 = 3.02;
const YELLOW = [0.88, 0.52, 0.01], BLACK = [0.012, 0.012, 0.014];
const WIN = [[-5.1, 2.7], [0, 2.7], [5.1, 2.7]];

const rr = (S, x, y, w, h, r) => { S.moveTo(x + r, y); S.lineTo(x + w - r, y); S.quadraticCurveTo(x + w, y, x + w, y + r); S.lineTo(x + w, y + h - r); S.quadraticCurveTo(x + w, y + h, x + w - r, y + h); S.lineTo(x + r, y + h); S.quadraticCurveTo(x, y + h, x, y + h - r); S.lineTo(x, y + r); S.quadraticCurveTo(x, y, x + r, y); };
const rect = (x0, y0, x1, y1) => new THREE.Shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new THREE.Vector2(x, y)));
const hole = (x, y, w, h, r) => { const p = new THREE.Path(); rr(p, x, y, w, h, r); return p; };
/** Flat panel with holes, made for the right side; `both` adds the same panel on the left. */
function panel(shape, z, depth, color, both = true) {
  let g = depth ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 }) : new THREE.ShapeGeometry(shape, 6);
  g = g.index ? g.toNonIndexed() : g; g.translate(0, 0, z);
  const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i++) c[i] = color[i % 3]; g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.clearGroups();
  return both ? mergeGeometries([g, g.clone().rotateY(Math.PI)]) : g;
}
const plain = (geo) => { const g = geo.build(); return g.toNonIndexed(); };

function coach(cab) {
  const x0 = -HALF, x1 = cab ? 8.55 : HALF, steel = [], paint = [], inner = [], glass = [];
  const S = rect(x0, SIDE0, x1, SIDE1), B = [];
  const wins = [...WIN, [-9.45, 0.75], ...(cab ? [] : [[9.45, 0.75]])];
  for (const d of DOORS) S.holes.push(hole(d - DW, DH0, DW * 2, DH1 - DH0, 0.09));
  for (const [c, w] of wins) S.holes.push(hole(c - w / 2, 1.86, w, 0.98, 0.12));
  steel.push(panel(S, W - 0.045, 0.045, [0.74, 0.75, 0.76]));
  // black band around the windows, and the yellow stripes, between the doors
  const edges = [x0, ...DOORS.flatMap((d) => [d - DW - 0.06, d + DW + 0.06]), x1];
  for (let i = 0; i < edges.length; i += 2) {
    const [a, b] = [edges[i] + (i ? 0 : 0.02), edges[i + 1] - 0.02], band = new THREE.Shape(); rr(band, a, 1.7, b - a, 1.3, 0.06);
    for (const [c, w] of wins) if (c > a && c < b) band.holes.push(hole(c - w / 2, 1.86, w, 0.98, 0.12));
    paint.push(panel(band, W, 0.006, BLACK), panel(rect(a, 1.36, b, 1.64), W, 0.005, YELLOW));
  }
  paint.push(panel(rect(x0, 3.045, x1, 3.1), W, 0.004, YELLOW), panel(rect(x0, 0.98, x1, 1.03), W, 0.004, BLACK));
  for (const [c, w] of wins) { const g = new THREE.Shape(); rr(g, c - w / 2 - 0.02, 1.84, w + 0.04, 1.02, 0.12); glass.push(panel(g, W - 0.03, 0, [1, 1, 1])); }
  // roof, skirt and underframe
  const line = [{ s: x0, x: x0, z: 0, rx: 0, rz: 1 }, { s: x1, x: x1, z: 0, rx: 0, rz: 1 }], g = new Geo(), p = new Geo(), n = new Geo();
  const arc = [...Array(17)].map((_, i) => { const t = -1 + i / 8, a = Math.abs(t); return [W * t, SIDE1 + 0.62 * Math.pow(1 - Math.pow(a, 3.2), 0.62)]; });
  g.color(0.62, 0.63, 0.64).sweep(line, arc, { smooth: true });
  g.color(0.6, 0.61, 0.62).sweep(line, [[-1.28, 0.62], [-W, SIDE0]]).sweep(line, [[W, SIDE0], [1.28, 0.62]]);
  if (!cab) g.quad([x1, SIDE0, W], [x1, SIDE0, -W], [x1, SIDE1, -W], [x1, SIDE1, W]); g.quad([x0, SIDE0, -W], [x0, SIDE0, W], [x0, SIDE1, W], [x0, SIDE1, -W]);
  // ribs along the lower body, as on real stainless coaches
  g.color(0.66, 0.67, 0.68); for (const y of [1.1, 1.17, 1.24]) for (let i = 0; i < edges.length; i += 2) for (const q of [-1, 1]) { const z = q * W; const [a, b] = [edges[i] + 0.05, edges[i + 1] - 0.05]; q > 0 ? g.box(a, y, z, b, y + 0.022, z + 0.012, 'z') : g.box(a, y, z - 0.012, b, y + 0.022, z, 'Z'); }
  p.color(0.03).box(x0, 0.55, -1.2, x1, 0.92, 1.2);
  for (const [a, w, h] of [[-4.6, 2.4, 0.42], [-1.4, 1.8, 0.35], [1.2, 2.8, 0.45], [4.6, 1.2, 0.38]]) { p.color(0.09, 0.09, 0.095).box(a - w / 2, 0.95 - 0.4 - h, -1.18, a + w / 2, 0.56, 1.18); p.color(0.045); for (let x = a - w / 2 + 0.1; x < a + w / 2 - 0.1; x += 0.12) for (const z of [1.181, -1.181]) z > 0 ? p.box(x, 0.2, z, x + 0.05, 0.5, z + 0.01, 'z') : p.box(x, 0.2, z - 0.01, x + 0.05, 0.5, z, 'Z'); }
  for (const c of [-7.2, 7.2]) { // bogie
    p.color(0.06, 0.06, 0.065); for (const z of [-1.02, 1.02]) { p.box(c - 1.75, 0.42, z - 0.1, c + 1.75, 0.66, z + 0.1); p.box(c - 0.5, 0.28, z - 0.11, c + 0.5, 0.45, z + 0.11); for (const w of [-1.1, 1.1]) { p.box(c + w - 0.17, 0.28, z - 0.12, c + w + 0.17, 0.6, z + 0.14); p.color(0.5, 0.38, 0.05).tube([c + w - 0.32, 0.5, z], [c + w - 0.32, 0.74, z], 0.07, 0.07, 10).color(0.06, 0.06, 0.065); } }
    for (const w of [-1.1, 1.1]) { for (const z of [-0.75, 0.75]) { p.color(0.13, 0.11, 0.1).tube([c + w, 0.43, z - 0.065], [c + w, 0.43, z + 0.065], 0.43, 0.43, 28, true); } p.color(0.1).tube([c + w, 0.43, -0.7], [c + w, 0.43, 0.7], 0.08, 0.08, 10); }
    p.color(0.02); for (const z of [-1.5, 1.5]) p.box(c - 0.3, 0.06, z - 0.16, c + 0.3, 0.13, z + 0.16); // current collector
  }
  if (!cab) for (let i = 0; i < 5; i++) p.color(i % 2 ? 0.03 : 0.055).box(x1 + i * 0.045, 0.98, -1.05 - (i % 2) * 0.04, x1 + 0.045 + i * 0.045, 3.2 + (i % 2) * 0.04, 1.05 + (i % 2) * 0.04); // gangway bellows
  for (let i = 0; i < 5; i++) p.color(i % 2 ? 0.03 : 0.055).box(x0 - 0.045 - i * 0.045, 0.98, -1.05 - (i % 2) * 0.04, x0 - i * 0.045, 3.2 + (i % 2) * 0.04, 1.05 + (i % 2) * 0.04);
  for (const c of [-5.2, 4.4]) { // roof air-conditioning
    g.color(0.55, 0.56, 0.57).box(c - 1.9, 3.68, -0.92, c + 1.9, 3.98, 0.92, 'y'); p.color(0.05); for (const f of [-0.85, 0.85]) p.tube([c + f, 3.98, 0], [c + f, 4.0, 0], 0.46, 0.46, 20, true); p.color(0.2); for (let x = c - 1.8; x < c + 1.8; x += 0.15) for (const z of [0.921, -0.921]) z > 0 ? p.box(x, 3.76, z, x + 0.08, 3.92, z + 0.006, 'z') : p.box(x, 3.76, z - 0.006, x + 0.08, 3.92, z, 'Z');
  }
  steel.push(plain(g)); paint.push(plain(p));
  // interior
  const Lr = rect(x0 + 0.03, FLOOR, x1 - 0.03, 3.1); for (const d of DOORS) Lr.holes.push(hole(d - DW, FLOOR + 0.001, DW * 2, DH1 - FLOOR - 0.01, 0.06)); for (const [c, w] of wins) Lr.holes.push(hole(c - w / 2, 1.88, w, 0.94, 0.1));
  const wall = panel(Lr, 0, 0, [0.78, 0.78, 0.75], false); wall.scale(1, 1, -1); { const a = wall.attributes.position, nn = wall.attributes.normal; for (let i = 0; i < a.count; i += 3) { for (const at of [a, nn, wall.attributes.uv]) { const s = at.itemSize; for (let k = 0; k < s; k++) { const t = at.array[(i + 1) * s + k]; at.array[(i + 1) * s + k] = at.array[(i + 2) * s + k]; at.array[(i + 2) * s + k] = t; } } } for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 0, -1); }
  wall.translate(0, 0, W - 0.1); inner.push(wall, wall.clone().rotateY(Math.PI));
  n.color(0.24, 0.27, 0.31).box(x0 + 0.03, FLOOR - 0.03, -W + 0.06, x1 - 0.03, FLOOR, W - 0.06, 'xXzZy'); n.color(0.85).quad([x0, 3.1, -W + 0.1], [x1, 3.1, -W + 0.1], [x1, 3.1, W - 0.1], [x0, 3.1, W - 0.1]);
  if (cab) n.color(0.5).quad([x1 - 0.05, FLOOR, -W + 0.1], [x1 - 0.05, FLOOR, W - 0.1], [x1 - 0.05, 3.1, W - 0.1], [x1 - 0.05, 3.1, -W + 0.1]);
  for (const c of [-5.1, 0, 5.1]) for (const q of [-1, 1]) { const a = q * (W - 0.12), b = q * (W - 0.6), [l, h] = a < b ? [a, b] : [b, a]; n.color(0.72, 0.46, 0.03).box(c - 1.72, FLOOR + 0.38, l, c + 1.72, FLOOR + 0.45, h); const bk = q * (W - 0.18), [m, k] = a < bk ? [a, bk] : [bk, a]; n.box(c - 1.72, FLOOR + 0.5, m, c + 1.72, FLOOR + 0.86, k); n.color(0.4).box(c - 1.72, FLOOR + 0.1, l, c + 1.72, FLOOR + 0.38, h, 'y'); }
  const st = new Geo(); st.color(0.72, 0.73, 0.74);
  for (const c of DOORS) { for (const z of [-0.78, 0.78]) for (const e of [-0.85, 0.85]) st.tube([c + e, FLOOR, z], [c + e, 3.1, z], 0.018, 0.018, 8); st.tube([c, FLOOR, 0], [c, 3.1, 0], 0.02, 0.02, 8); }
  for (const z of [-0.62, 0.62]) { st.tube([x0 + 0.4, 2.92, z], [x1 - 0.4, 2.92, z], 0.017, 0.017, 8); n.color(0.75, 0.5, 0.04); for (let x = x0 + 0.8; x < x1 - 0.8; x += 0.42) { n.box(x - 0.015, 2.72, z - 0.004, x + 0.015, 2.92, z + 0.004, 'yY'); n.box(x - 0.07, 2.66, z - 0.012, x + 0.07, 2.72, z + 0.012); } }
  const lamp = new Geo(); lamp.color(0.95, 1, 1); for (const z of [-0.42, 0.42]) lamp.quad([x0 + 0.5, 3.095, z - 0.07], [x1 - 0.5, 3.095, z - 0.07], [x1 - 0.5, 3.095, z + 0.07], [x0 + 0.5, 3.095, z + 0.07]);
  inner.push(plain(n));
  const list = [
    { geometry: mergeGeometries(steel), material: mats.train, shadow: true }, { geometry: mergeGeometries(paint), material: mats.trainPaint, shadow: true },
    { geometry: mergeGeometries(inner), material: mats.stPaint }, { geometry: plain(st), material: mats.stSteel }, { geometry: plain(lamp), material: mats.trainLamp }, { geometry: mergeGeometries(glass), material: mats.trainGlass },
  ];
  if (cab) list.push({ geometry: nose(x1), material: null, shadow: true });
  return list;
}

/** Cab end: the body section is drawn in, raked back and closed with a shallow dome. */
function nose(x1) {
  const sec = []; // outline of the body, anticlockwise from bottom right seen from the front
  sec.push([1.15, 0.5], [1.32, 0.66], [W, SIDE0]); for (let i = 1; i <= 7; i++) sec.push([W, SIDE0 + ((SIDE1 - SIDE0) * i) / 7]);
  for (let i = 1; i < 16; i++) { const t = 1 - i / 8, a = Math.abs(t); sec.push([W * t, SIDE1 + 0.62 * Math.pow(1 - Math.pow(a, 3.2), 0.62)]); }
  for (let i = 7; i >= 0; i--) sec.push([-W, SIDE0 + ((SIDE1 - SIDE0) * i) / 7]); sec.push([-1.32, 0.66], [-1.15, 0.5]);
  const rake = (y) => 1.05 * Math.pow(Math.max(0, (y - 1.35) / 2.45), 1.45) + 0.25 * Math.pow(Math.max(0, (1.1 - y) / 0.6), 2);
  const rings = [], K = 12, C = 9;
  for (let k = 0; k <= K; k++) { // pull the section in as it goes forward
    const t = k / K, sz = 1 - 0.2 * Math.pow(t, 2.6), drop = 0.34 * Math.pow(t, 2.4);
    rings.push(sec.map(([z, y]) => { const yy = y - drop * Math.max(0, (y - 1.4) / 2.4); return [x1 + 1.62 * Math.sin((t * Math.PI) / 2) - rake(yy) * t * t * (3 - 2 * t), yy, z * sz]; }));
  }
  const last = rings[K], cy = 1.9;
  for (let k = 1; k <= C; k++) { const r = 1 - k / C; rings.push(last.map(([, y, z]) => { const yy = cy + (y - cy) * r, zz = z * r; return [x1 + 1.62 - rake(yy) + 0.30 * (1 - Math.pow(r, 2.6)) , yy, zz]; })); }
  const p = [], uv = [], idx = [], n = sec.length;
  for (const R of rings) for (const [x, y, z] of R) { p.push(x, y, z); uv.push(0.5 - z / 3.0, (y - 0.4) / 3.5); }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = k * n + i, b = k * n + j, c = a + n, d = b + n; idx.push(a, d, c, a, b, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // make sure the surface faces outwards
  const q = g.attributes.normal; let s = 0; for (let i = 0; i < q.count; i++) s += q.getX(i); if (s < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}
function noseMaterial(front, dest) {
  const Wd = 1024, H = 1195, mk = () => { const c = document.createElement('canvas'); c.width = Wd; c.height = H; return [c, c.getContext('2d')]; };
  const X = (z) => (0.5 + z / 3) * Wd, Y = (y) => H - ((y - 0.4) / 3.5) * H;
  const [c, g] = mk(), [e, h] = mk(), [r, q] = mk();
  g.fillStyle = '#e9a800'; g.fillRect(0, 0, Wd, H); g.fillStyle = '#b9bcbf'; g.fillRect(0, 0, X(-1.12), H); g.fillRect(X(1.12), 0, Wd, H); g.fillStyle = '#1b1c1e'; g.fillRect(0, Y(0.92), Wd, H);
  q.fillStyle = 'rgb(0,80,0)'; q.fillRect(0, 0, Wd, H); q.fillStyle = 'rgb(0,150,0)'; q.fillRect(0, Y(0.92), Wd, H); h.fillStyle = '#000'; h.fillRect(0, 0, Wd, H);
  const mask = (k, col) => { k.fillStyle = col; k.beginPath(); k.moveTo(X(-1.02), Y(1.5)); k.quadraticCurveTo(X(0), Y(1.36), X(1.02), Y(1.5)); k.lineTo(X(0.98), Y(3.0)); k.quadraticCurveTo(X(0.9), Y(3.42), X(0.6), Y(3.46)); k.lineTo(X(-0.6), Y(3.46)); k.quadraticCurveTo(X(-0.9), Y(3.42), X(-0.98), Y(3.0)); k.closePath(); k.fill(); };
  mask(g, '#08090a'); mask(q, 'rgb(0,14,0)');
  const gl = g.createLinearGradient(0, Y(3.0), 0, Y(1.7)); gl.addColorStop(0, '#10151a'); gl.addColorStop(1, '#1b2329'); g.fillStyle = gl; g.beginPath(); g.roundRect(X(-0.9), Y(2.98), X(0.9) - X(-0.9), Y(1.72) - Y(2.98), 40); g.fill();
  g.strokeStyle = '#000'; g.lineWidth = 6; g.beginPath(); g.moveTo(X(0), Y(2.98)); g.lineTo(X(0), Y(1.72)); g.stroke(); g.lineWidth = 9; g.beginPath(); g.moveTo(X(-0.5), Y(1.74)); g.lineTo(X(-0.12), Y(2.5)); g.moveTo(X(0.5), Y(1.74)); g.lineTo(X(0.12), Y(2.5)); g.stroke();
  for (const s of [-1, 1]) { // lamp clusters
    g.fillStyle = '#0a0a0b'; g.beginPath(); g.roundRect(X(s * 0.8) - 90, Y(1.34), 180, 74, 30); g.fill();
    for (let i = 0; i < 4; i++) { const cx = X(s * 0.8) - 60 + i * 40, cy = Y(1.34) + 37; g.fillStyle = front ? '#e8edf2' : '#a11'; g.beginPath(); g.arc(cx, cy, 15, 0, 7); g.fill(); h.fillStyle = front ? '#fff6e6' : '#ff1508'; h.beginPath(); h.arc(cx, cy, 15, 0, 7); h.fill(); }
  }
  const led = ledText(dest).image; for (const k of [g, h]) k.drawImage(led, X(-0.55), Y(3.36), X(0.55) - X(-0.55), Y(3.08) - Y(3.36));
  g.fillStyle = '#111'; g.font = '700 54px "Segoe UI",Arial'; g.textAlign = 'center'; g.fillText('NAMMA METRO', X(0), Y(1.08));
  const T = (k, srgb) => { const t = new THREE.CanvasTexture(k); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const rm = T(r, false);
  const m = new THREE.MeshStandardMaterial({ map: T(c, true), roughnessMap: rm, roughness: 1, metalness: 0.05, emissiveMap: T(e, true), emissive: 0xffffff, emissiveIntensity: 1, envMapIntensity: 1.15 });
  m.userData.front = front; return m;
}

export class Trains {
  constructor(scene, names) {
    const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.92, envMapIntensity: 1.1 }); mats.train = weather(steel, { macro: 0.07, extra: 'diffuseColor.rgb *= 0.97 + 0.06 * texture2D(uNoise, vec2(vWPos.y * 9.0, 0.3)).a;' });
    mats.trainPaint = weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.05 }), { macro: 0.06 });
    mats.trainLamp = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xf4fbff, emissiveIntensity: 2.2 });
    mats.trainGlass = new THREE.MeshStandardMaterial({ color: 0x0c1012, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.42, envMapIntensity: 1.3, depthWrite: false });
    this.inst = new Instancer(scene); const mid = coach(false), cab = coach(true);
    this.inst.add('mid', mid, 40);
    this.noses = [];
    for (const f of [0, 1]) for (const d of [0, 1]) { const m = noseMaterial(!!f, names[d]); this.noses.push(m); this.inst.add(`cab${f}${d}`, cab.map((p) => (p.material ? p : { ...p, material: m })), 14); }
    // one door leaf; hinge side is at x = 0 and it closes towards -x
    const L = new THREE.Shape(); rr(L, -DW, 0.005, DW - 0.006, DH1 - DH0 - 0.01, 0.03); L.holes.push(hole(-DW + 0.14, 0.78, DW - 0.28, 0.98, 0.08));
    const G = new THREE.Shape(); rr(G, -DW + 0.13, 0.77, DW - 0.26, 1.0, 0.08);
    const leaf = [{ geometry: mergeGeometries([panel(L, -0.03, 0.03, [0.7, 0.71, 0.72], false), panel(rect(-0.05, 0.02, -0.008, DH1 - DH0 - 0.02), 0.001, 0.003, YELLOW, false), panel(rect(-DW + 0.02, 0.28, -0.06, 0.54), 0.001, 0.003, YELLOW, false)]), material: mats.train, shadow: false }, { geometry: panel(G, -0.015, 0, [1, 1, 1], false), material: mats.trainGlass }];
    const flip = leaf.map((p) => { const g = p.geometry.clone(); g.scale(-1, 1, 1); for (const k in g.attributes) { const a = g.attributes[k], s = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < s; c++) { const t = a.array[(i + 1) * s + c]; a.array[(i + 1) * s + c] = a.array[(i + 2) * s + c]; a.array[(i + 2) * s + c] = t; } } return { ...p, geometry: g }; });
    this.inst.add('leafA', leaf, 900); this.inst.add('leafB', flip, 900);
    this.m = new THREE.Matrix4(); this.k = new THREE.Matrix4(); this.poses = new Map();
  }
  static lateral(tr, sim, s) { // which track this point of the train is on
    const side = tr.dir === 0 ? -TRACK : TRACK;
    if (tr.state === 'tailIn' || (tr.state === 'dwell' && tr.fromTail)) { const at = sim.st[tr.tailFrom].s, x = THREE.MathUtils.smoothstep(Math.abs(s - at), 76, 122); return side * (1 - 2 * x); }
    return side;
  }
  /** Where each coach is: centre, heading of travel. */
  pose(tr, sim, s = tr.s) {
    const P = sim.path, g = tr.dir === 0 ? 1 : -1, out = [], a = {}, b = {};
    for (let i = 0; i < COACHES; i++) { // i = 0 leads
      const c = s + g * (COACHES / 2 - 0.5 - i) * PITCH, sa = c + g * 7.2, sb = c - g * 7.2; P.at(sa, a); P.at(sb, b); const da = Trains.lateral(tr, sim, sa), db = Trains.lateral(tr, sim, sb);
      const ax = a.x - a.tz * da, az = a.z + a.tx * da, bx = b.x - b.tz * db, bz = b.z + b.tx * db;
      out.push({ x: (ax + bx) / 2, z: (az + bz) / 2, h: Math.atan2(az - bz, ax - bx), s: c });
    }
    return out;
  }
  update(sim, camera) {
    const e = camera.matrixWorld.elements, o = new THREE.Vector3(Math.round(e[12]), 0, Math.round(e[14])), I = this.inst; I.begin(o); this.poses.clear();
    for (const m of this.noses) m.emissiveIntensity = m.userData.front ? 2.5 + env.uNight.value * 5 : 1.6 + env.uNight.value * 1.4;
    for (const tr of sim.trains) {
      if (tr.state === 'tailIn') tr.fromTail = true; else if (tr.state !== 'dwell') tr.fromTail = false;
      const P = this.pose(tr, sim, tr.viewS ?? tr.s); this.poses.set(tr.id, P);
      P.forEach((c, i) => {
        const d = Math.hypot(c.x - e[12], c.z - e[14]); if (d > 1500) return;
        const rear = i === COACHES - 1, h = c.h + (rear ? Math.PI : 0), cs = Math.cos(h), sn = Math.sin(h), M = this.m;
        M.set(cs, 0, -sn, c.x - o.x, 0, 1, 0, RAIL, sn, 0, cs, c.z - o.z, 0, 0, 0, 1);
        I.put(i === 0 ? `cab1${tr.dir}` : rear ? `cab0${tr.dir}` : 'mid', M);
        // platforms are on the outer side: dir 0 runs on the left track with its platform on the left
        if (d < 420) for (const q of [-1, 1]) {
          const open = tr.doors > 0 && (rear ? q === 1 : q === -1) ? tr.doors * (DW - 0.05) : 0;
          for (const x of DOORS) for (const [n, g] of [['leafA', -1], ['leafB', 1]]) {
            const K = this.k, lx = x + g * open * 1; // leafA spans [-DW,0], leafB [0,DW]
            if (q > 0) K.set(1, 0, 0, lx, 0, 1, 0, DH0, 0, 0, 1, W - 0.05, 0, 0, 0, 1);
            else K.set(-1, 0, 0, x - g * open, 0, 1, 0, DH0, 0, 0, -1, -W + 0.05, 0, 0, 0, 1);
            K.premultiply(M); I.put(n, K);
          }
        }
      });
    }
    I.flush();
  }
}
