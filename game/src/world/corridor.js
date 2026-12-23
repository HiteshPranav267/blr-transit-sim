// Everything that follows the line: viaduct, tracks, road, footpaths, and what stands beside them.
// Built in 120 m chunks around the camera; repeated objects go through one Instancer.
import * as THREE from 'three';
import { Geo, frames, lineMatrix, rng, release } from './geo.js';
import { mats, DEEP, BACK_STREETS } from './materials.js';
import { Instancer } from './instancer.js';
import { buildingTypes, PAINTS } from './buildings.js';

export const RAIL = 13;          // rail top above the road
export const TRACK = 2.1;        // each track's distance from the centre line
export const LANES = [4.35, 7.85, 11.35]; // lane centres, metres from the middle
export const KERB = 13.1;
export const CHUNK = 120, PLAT_HALF = 70, STATION_HALF = 74;
const PIER = 28;

export class Corridor {
  constructor(scene, path, trees) {
    this.scene = scene; this.path = path; this.chunks = new Map(); this.radius = 9;
    this.inst = new Instancer(scene);
    this.types = buildingTypes();
    // near and far versions of everything big; `reach` is how far out the near one is used
    this.lod = new Map();
    for (const [k, list] of Object.entries(this.types)) list.forEach((b, i) => { this.inst.add(`${k}${i}`, b.parts, 40); this.lod.set(`${k}${i}`, { reach: 135, r: Math.hypot(b.w, b.h, b.d) }); });
    for (const [k, list] of Object.entries(buildingTypes(true))) list.forEach((b, i) => this.inst.add(`${k}${i}~`, b.parts, 90, { shadow: false }));
    this.inst.add('lamp', lampPost(), 220); this.inst.add('epole', electricPole(), 120); this.inst.add('railing', medianRail(), 700);
    this.inst.add('box', junctionBox(), 80);
    trees.forEach((t, i) => { this.inst.add(`tree${i}`, t.near.parts, 70); this.inst.add(`tree${i}~`, t.far.parts, 420, { shadow: false }); this.lod.set(`tree${i}`, { reach: 85, r: 12 }); });
    for (const [k, max] of [['lamp', 420], ['epole', 260], ['railing', 170]]) this.lod.set(k, { max, r: 9 }); this.trees = trees;
    this.queue = [];
  }
  addProp(name, parts, max) { this.inst.add(name, parts, max); }
  zone(s) { // what the neighbourhood is like here
    const S = this.path.stations; let i = 0; while (i < S.length - 1 && s > (S[i].s + S[i + 1].s) / 2) i++;
    return i;
  }
  nearStation(s) { return this.path.stations.find((t) => Math.abs(t.s - s) < STATION_HALF + 30); }

  /** Build missing chunks near s (one per call unless `all`) and drop far ones. */
  update(s, camera, all = false) {
    const c = Math.floor(s / CHUNK), max = Math.floor(this.path.length / CHUNK) - 1; let changed = all;
    const want = []; for (let d = 0; d <= this.radius; d++) for (const k of d ? [c + d, c - d] : [c]) if (k >= 0 && k <= max && !this.chunks.has(k)) want.push(k);
    for (const k of all ? want : want.slice(0, 1)) { this.chunks.set(k, this.build(k)); changed = true; }
    if (all || !want.length) for (const ch of this.chunks.values()) if (ch.later) { ch.later(); ch.later = null; if (!all) break; } // back streets come a frame later
    for (const [k, ch] of this.chunks) if (Math.abs(k - c) > this.radius + 1) { this.scene.remove(ch.group); ch.group.traverse((o) => o.geometry?.dispose()); this.chunks.delete(k); changed = true; }
    this.cull(camera, changed);
  }
  /** Choose what to draw, and how detailed. Runs when the view has moved enough to matter. */
  cull(camera, force) {
    const e = camera.matrixWorld.elements, q = this.last ??= new Float32Array(6), now = [e[12], e[13], e[14], e[8] * 60, e[9] * 60, e[10] * 60];
    if (!force && Math.hypot(...now.map((v, i) => v - q[i])) < 2.5) return;
    q.set(now);
    const cx = e[12], cy = e[13], cz = e[14], I = this.inst, m = new THREE.Matrix4(), origin = new THREE.Vector3(Math.round(cx), 0, Math.round(cz)), ball = this.ball ??= new THREE.Sphere();
    const wide = this.wide ??= new THREE.PerspectiveCamera(); wide.copy(camera); wide.fov = Math.min(150, camera.fov * 1.25); wide.updateProjectionMatrix(); wide.updateMatrixWorld();
    const fr = (this.fr ??= new THREE.Frustum()).setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse));
    I.begin(origin);
    const seen = [];
    for (const ch of this.chunks.values()) for (const p of ch.props) {
      const x = p.m.elements[12] + ch.ox, z = p.m.elements[14] + ch.oz, L = this.lod.get(p.t), d = Math.hypot(x - cx, z - cz, cy * 0.7);
      if (L?.max && d > L.max) continue;
      ball.center.set(x, 6, z); ball.radius = (L?.r ?? 4) + 6;
      const inView = fr.intersectsSphere(ball); if (!inView && d > 120 + ball.radius) continue; // still needed close by: it may cast a shadow into view
      seen.push([d, p, x, z, L, inView]);
    }
    seen.sort((a, b) => a[0] - b[0]);
    for (const [d, p, x, z, L, inView] of seen) {
      m.copy(p.m); m.elements[12] = x - origin.x; m.elements[14] = z - origin.z;
      if (!L?.reach || d - (L.r > 12 ? L.r * 0.5 : 0) < L.reach) { if (I.put(p.t, m, p.c) >= 0) continue; }
      if (L?.reach && inView) I.put(`${p.t}~`, m, p.c);
    }
    I.flush();
  }

  build(k) {
    const path = this.path, s0 = k * CHUNK, s1 = s0 + CHUNK, mid = s0 + CHUNK / 2, o = path.at(mid), r = rng(k * 7 + 13);
    const group = new THREE.Group(); group.position.set(o.x, 0, o.z); this.scene.add(group);
    const G = {}; const g = (n) => (G[n] ??= new Geo());
    const fr = frames(path, s0, s1, o, 6);
    const props = [], tmp = () => new THREE.Matrix4();
    const put = (t, s, d, y = 0, { flip = false, c, sc = 1, yaw = 0, sy } = {}) => {
      const m = lineMatrix(path, s, d, y, o, tmp(), flip); if (yaw) m.multiply(new THREE.Matrix4().makeRotationY(yaw)); if (sc !== 1 || sy) m.scale(new THREE.Vector3(sc, sy ?? sc, sc)); props.push({ t, m, c });
    };

    // ---- road ----
    const W = [1, 1, 1];
    for (const q of [-1, 1]) {
      const span = (a, b) => (q > 0 ? [a, b] : [-b, -a]);
      let [a, b] = span(2.6, KERB); g('asphalt').color(W).sweep(fr, [[a, 0], [b, 0]]);
      // kerbs, painted black and white the way BBMP does
      for (let s = s0; s < s1 - 0.01; s += 1.5) {
        const f2 = frames(path, s, s + 1.5, o, 1.5), dark = Math.round(s / 1.5) % 2;
        g('paint').color(dark ? [0.05, 0.05, 0.05] : [0.72, 0.71, 0.67]);
        const [e, f] = [q * KERB, q * (KERB + 0.22)]; const [x, y] = q > 0 ? [e, f] : [f, e];
        g('paint').sweep(f2, q > 0 ? [[x, 0], [x, 0.17], [y, 0.17]] : [[x, 0.17], [y, 0.17], [y, 0]]);
        const mk = q * 2.6, mi = q * 2.35; const p2 = q > 0 ? [[mi, 0.27], [mk, 0.27], [mk, 0]] : [[mk, 0], [mk, 0.27], [mi, 0.27]]; g('paint').sweep(f2, p2);
      }
      [a, b] = span(KERB + 0.22, 16.4); g('pavers').color(W).sweep(fr, [[a, 0.165], [b, 0.165]]);
      [a, b] = span(16.4, 24); g('dirt').color(W).sweep(fr, q > 0 ? [[a, 0.13], [b, 0.02]] : [[a, 0.02], [b, 0.13]]);
      [a, b] = span(24, DEEP); g(q > 0 ? 'plotsR' : 'plotsL').color(1, 1, 1).sweep(fr, [[a, 0.0], [b, 0.0]]);
      // lane lines
      g('marking').color(0.8, 0.79, 0.75);
      for (const d of [6.1, 9.6]) for (let s = Math.ceil(s0 / 9) * 9; s < s1; s += 9) g('marking').sweep(frames(path, s, s + 3, o, 3), [[q * d - 0.06, 0.012], [q * d + 0.06, 0.012]]);
      g('marking').sweep(fr, [[q * 12.8 - 0.06, 0.012], [q * 12.8 + 0.06, 0.012]]); g('marking').color(0.78, 0.55, 0.08).sweep(fr, [[q * 2.95 - 0.06, 0.012], [q * 2.95 + 0.06, 0.012]]);
    }
    g('grass').color(0.75, 0.8, 0.7).sweep(fr, [[-2.35, 0.24], [2.35, 0.24]]);

    // ---- viaduct, leaving out the parts inside stations ----
    let parts = [[s0, s1]];
    for (const st of path.stations) parts = parts.flatMap(([a, b]) => { const x = st.s - STATION_HALF, y = st.s + STATION_HALF; return b <= x || a >= y ? [[a, b]] : [[a, x], [y, b]].filter(([p, q]) => q - p > 0.5); });
    const T = RAIL - 0.42;
    for (const [a, b] of parts) {
      const f = frames(path, a, b, o, 6);
      g('girder').color(W).sweep(f, [[-4.75, T - 0.35], [-4.75, T + 1.25], [-4.55, T + 1.25], [-4.55, T], [4.55, T], [4.55, T + 1.25], [4.75, T + 1.25], [4.75, T - 0.35], [2.7, T - 0.62], [1.95, T - 2.3], [-1.95, T - 2.3], [-2.7, T - 0.62]], { closed: true });
      g('metal').color(0.55, 0.56, 0.57); // handrail on the parapet
      for (const q of [-4.65, 4.65]) { g('metal').sweep(f, [[q - 0.03, T + 1.62], [q - 0.03, T + 1.67], [q + 0.03, T + 1.67], [q + 0.03, T + 1.62]], { closed: true }); for (let s = Math.ceil(a / 3) * 3; s < b; s += 3) { const m = lineMatrix(path, s, q, T + 1.25, o); g('metal').at(m).box(-0.03, 0, -0.03, 0.03, 0.4, 0.03, 'yY').at(null); } }
      for (let s = Math.ceil(a / PIER) * PIER; s < b; s += PIER) this.pier(g, path, s, o, T - 2.3);
    }
    // ---- track: plinths, rails, fastenings, third rail ----
    for (const t of [-TRACK, TRACK]) {
      const q = Math.sign(t);
      for (const e of [-0.7535, 0.7535]) {
        const d = t + e; g('concreteFloor').color(0.82).sweep(fr, [[d - 0.32, T], [d - 0.3, T + 0.24], [d + 0.3, T + 0.24], [d + 0.32, T]]);
        g('rail').color(0.23, 0.15, 0.1).sweep(fr, [[d - 0.07, T + 0.25], [d - 0.015, T + 0.28], [d - 0.012, RAIL - 0.04], [d - 0.036, RAIL - 0.03]]).sweep(fr, [[d + 0.036, RAIL - 0.03], [d + 0.012, RAIL - 0.04], [d + 0.015, T + 0.28], [d + 0.07, T + 0.25]]);
        g('rail').color(0.75, 0.76, 0.78).sweep(fr, [[d - 0.036, RAIL - 0.03], [d - 0.034, RAIL], [d + 0.034, RAIL], [d + 0.036, RAIL - 0.03]]);
        g('paint').color(0.1, 0.09, 0.085); for (let s = s0 + 0.35; s < s1; s += 0.7) g('paint').at(lineMatrix(path, s, d, T + 0.24, o)).box(-0.09, 0, -0.16, 0.09, 0.07, 0.16, 'y').at(null);
      }
      const c = t + q * 1.62; // 750 V third rail with its cover, on the parapet side
      g('rail').color(0.35, 0.3, 0.27).sweep(fr, [[c - 0.05, T + 0.42], [c - 0.05, T + 0.55], [c + 0.05, T + 0.55], [c + 0.05, T + 0.42]], { closed: true });
      g('paint').color(0.75, 0.62, 0.12).sweep(fr, [[c - 0.12, T + 0.5], [c - 0.12, T + 0.64], [c + 0.12, T + 0.64], [c + 0.12, T + 0.5]]);
      g('paint').color(0.3); for (let s = s0 + 1.5; s < s1; s += 3) g('paint').at(lineMatrix(path, s, c, T, o)).box(-0.05, 0, -0.08, 0.05, 0.45, 0.08, 'yY').at(null);
    }
    g('concreteFloor').color(0.7).sweep(fr, [[-0.42, T], [-0.42, T + 0.3], [0.42, T + 0.3], [0.42, T]]); // cable trough

    // ---- things that stand along the street ----
    const zone = this.zone(mid), st = (s) => path.stations.some((t) => Math.abs(t.s - s) < 82);
    for (let s = Math.ceil(s0 / 30) * 30; s < s1; s += 30) for (const q of [-1, 1]) if (!st(s)) put('lamp', s, q * 13.75, 0.16, { flip: q > 0 });
    for (let s = Math.ceil(s0 / 2) * 2; s < s1; s += 2) for (const q of [-1, 1]) put('railing', s + 1, q * 2.2, 0.24);
    const taken = []; // plots already used, so small houses only fill what is left
    const D = zone <= 4 ? 'city' : zone <= 10 ? 'mixed' : zone <= 12 ? 'tech' : 'industry';
    for (const q of [-1, 1]) {
      // electricity poles and their sagging cables along one side
      if (q > 0) for (let s = Math.ceil(s0 / 40) * 40; s < s1; s += 40) if (!st(s) && !st(s + 40)) {
        put('epole', s, 16.7, 0.1);
        const A = path.at(s), B = path.at(s + 40), ends = [A, B].map((p) => [p.x - p.tz * 16.7 - o.x, p.z + p.tx * 16.7 - o.z, p]);
        g('paint').color(0.03); for (const [off, y, sag] of [[-0.8, 8.1, 0.9], [0, 8.25, 0.8], [0.8, 8.1, 1], [0.1, 6.2, 1.3], [0.16, 5.9, 1.6]]) {
          let prev = null; for (let i = 0; i <= 8; i++) { const t = i / 8, p = [0, 1].map((j) => [ends[j][0] - ends[j][2].tz * off, ends[j][1] + ends[j][2].tx * off]); const v = [p[0][0] + (p[1][0] - p[0][0]) * t, y - sag * 4 * t * (1 - t), p[0][1] + (p[1][1] - p[0][1]) * t]; if (prev) g('paint').tube(prev, v, y < 7 ? 0.03 : 0.014, undefined, 4); prev = v; }
        }
      }
      // street trees
      for (let s = s0 + r.range(2, 10); s < s1; s += r.range(9, D === 'tech' ? 13 : 24)) if (!st(s)) put(`tree${Math.floor(r() * this.trees.length)}`, s, q * r.range(15.6, 17.2), 0.05, { yaw: r() * 6.3, sc: r.range(0.75, 1.2) });
      // front row of buildings, in steps along the road
      const set = { city: ['shop', 'shop', 'shop', 'flats', 'shop', 'office'], mixed: ['shop', 'shop', 'house', 'flats', 'shop', 'factory'], tech: ['office', 'office', 'office', 'flats'], industry: ['factory', 'shop', 'factory', 'house', 'shop', 'office'] }[D];
      let s = s0 + r.range(0, 4);
      while (s < s1 - 6) {
        const kind = r.pick(set), i = Math.floor(r() * this.types[kind].length), b = this.types[kind][i], back = kind === 'shop' ? r.range(19, 21.5) : kind === 'office' ? r.range(36, 48) : kind === 'factory' ? r.range(30, 40) : r.range(24, 30);
        const c = s + b.w / 2, near = st(c - b.w / 2) || st(c + b.w / 2);
        if (r.chance(0.09)) { s += r.range(8, 16); continue; } // empty plot
        put(`${kind}${i}`, c, q * (near ? Math.max(back, 27) : back), 0, { flip: q > 0, c: kind === 'office' || kind === 'factory' ? r.pick([PAINTS[14], PAINTS[2], PAINTS[5]]) : r.pick(PAINTS), sy: 1 });
        if (kind !== 'shop' && !near) { // compound wall and gate
          const a = c - b.w / 2, e = c + b.w / 2, gate = a + b.w * 0.35;
          for (const [x, y] of [[a, gate], [gate + 6, e]]) if (y - x > 1) { const f = frames(path, x, y, o, 6), d0 = q * 18.2, d1 = q * 18.42; const [l, h] = q > 0 ? [d0, d1] : [d1, d0]; g('compound').color(0.95, 0.93, 0.9).sweep(f, [[l, 0], [l, 1.9], [h, 1.9], [h, 0]]); }
          for (let t = a + 3; t < e; t += r.range(6, 11)) put(`tree${Math.floor(r() * this.trees.length)}`, t, q * r.range(20.5, 23), 0, { yaw: r() * 6.3, sc: r.range(0.6, 1.05) });
        }
        s += b.w + (kind === 'shop' ? r.range(0.3, 2.5) : r.range(4, 12));
      }
      // rows behind, thinning out into haze
      for (const [d, step, p] of [[62, 24, 0.85], [96, 30, 0.8], [140, 36, 0.75], [200, 44, 0.7], [285, 56, 0.6]]) for (let t = s0 + r.range(0, 10); t < s1; t += step * r.range(0.8, 1.2)) {
        if (!r.chance(p)) { put(`tree${Math.floor(r() * this.trees.length)}`, t, q * (d + r.range(-8, 8)), 0, { yaw: r() * 6, sc: r.range(0.9, 1.4) }); continue; }
        const kind = r.pick(D === 'tech' ? ['office', 'flats', 'flats'] : D === 'industry' ? ['factory', 'house', 'flats', 'shop'] : ['house', 'house', 'flats', 'shop', 'flats']), i = Math.floor(r() * this.types[kind].length);
        const b = this.types[kind][i], yaw = r.pick([0, 0, Math.PI / 2, -Math.PI / 2]), dd = d + r.range(-6, 6); put(`${kind}${i}`, t, q * dd, 0, { flip: r.chance(0.5), yaw, c: r.pick(PAINTS) });
        const big = Math.max(b.w, b.d) / 2; taken.push([q, t, dd, yaw ? big : b.w / 2, yaw ? b.w / 2 : big]);
        if (r.chance(0.7)) put(`tree${Math.floor(r() * this.trees.length)}`, t + step / 2, q * (d + r.range(-14, 4)), 0, { yaw: r() * 6, sc: r.range(0.8, 1.3) });
      }
    }
    const later = () => this.hinterland(path, s0, s1, o, r, taken, D, group);
    const casts = new Set(['girder', 'concrete', 'metal', 'compound', 'paint']);
    for (const n in G) { if (G[n].empty) continue; const m = new THREE.Mesh(G[n].build(), mats[n]); m.castShadow = casts.has(n); m.receiveShadow = true; if (n === 'marking') m.renderOrder = 1; group.add(m); }
    group.updateMatrixWorld(true); group.traverse((q) => { q.matrixAutoUpdate = false; }); release(group);
    return { k, group, props, mid, ox: o.x, oz: o.z, later };
  }
  /** Streets of small houses behind the main road, merged into one mesh per material. */
  hinterland(path, s0, s1, o, r, taken, D, group) {
    const wall = new Geo(), win = new Geo(), roof = new Geo(), tank = new Geo();
    for (const q of [-1, 1]) for (let k = 0; k <= BACK_STREETS.length; k++) {
      const from = (BACK_STREETS[k - 1] ?? 46) + 5, to = (BACK_STREETS[k] ?? DEEP) - 5, rows = Math.max(1, Math.round((to - from) / 17)), depth = (to - from) / rows;
      for (let j = 0; j < rows; j++) for (let s = s0 + 5 + r() * 3; s < s1 - 12;) {
        const w = r.range(7, D === 'industry' ? 20 : 13), dp = depth * r.range(0.62, 0.9), c = s + w / 2, d = from + depth * (j + 0.5); s += w + r.range(0.6, 3.5);
        if (r.chance(0.13) || taken.some(([a, t, e, hw, hd]) => a === q && Math.abs(t - c) < hw + w / 2 + 0.5 && Math.abs(e - d) < hd + dp / 2 + 0.5)) continue;
        const n = 1 + Math.floor(r() * r() * 5), H = n * 3.15 + 0.9, x = w / 2, z = dp / 2, m = lineMatrix(path, c, q * d, 0, o), p = r.pick(PAINTS), f = r.range(0.72, 1);
        wall.at(m).color(p.r * f, p.g * f, p.b * f).box(-x, 0, -z, x, H, z, 'yY'); roof.at(m).color(r.range(0.6, 0.95)).quad([-x, H - 0.8, z], [x, H - 0.8, z], [x, H - 0.8, -z], [-x, H - 0.8, -z]);
        wall.box(-x + 0.5, H - 0.8, -z + 0.5, -x + 3.2, H + 1.8, -z + 3.6, 'y'); if (r.chance(0.6)) tank.at(m).color(0.03).tube([x - 1.4, H - 0.6, z - 1.5], [x - 1.4, H + 0.9, z - 1.5], 0.62, 0.62, 8, true).at(null);
        win.at(m); for (let l = 0; l < n; l++) { const y = 1.0 + l * 3.15; for (let u = -x + 1.2; u < x - 1.6; u += 2.9) for (const e of [-1, 1]) { const g0 = r(), uv = [[u, y], [u + 1.3, y], [u + 1.3, y + 1.25], [u, y + 1.25]]; win.color(g0, 0, 0); e > 0 ? win.quad([u, y, z + 0.03], [u + 1.3, y, z + 0.03], [u + 1.3, y + 1.25, z + 0.03], [u, y + 1.25, z + 0.03], uv) : win.quad([u + 1.3, y, -z - 0.03], [u, y, -z - 0.03], [u, y + 1.25, -z - 0.03], [u + 1.3, y + 1.25, -z - 0.03], uv); } }
        wall.at(null); roof.at(null); win.at(null);
      }
    }
    for (const [g, m] of [[wall, mats.wall], [roof, mats.concrete], [win, mats.window], [tank, mats.paint]]) { if (g.empty) continue; const x = new THREE.Mesh(g.build(), m); x.castShadow = m === mats.wall; x.receiveShadow = m !== mats.window; x.updateMatrixWorld(); group.add(x); x.matrixWorld.copy(group.matrixWorld); x.matrixAutoUpdate = false; release(x); }
  }
  pier(g, path, s, o, top) {
    const m = lineMatrix(path, s, 0, 0, o), c = g('concrete').at(m).color(1, 1, 1), h = top - 2.05;
    c.tube([0, 0.2, 0], [0, h, 0], 0.98, 0.98, 28);
    // flared cap: rings blend from the round column to a wide beam
    const ring = (y, t) => [...Array(29)].map((_, i) => { const a = (i / 28) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), k = 1 / Math.max(Math.abs(ca), Math.abs(sa)); const x = ca * (1 + (k - 1) * t), z = sa * (1 + (k - 1) * t); return [x * (0.98 + 0.12 * t), y, z * (0.98 + 1.75 * t)]; });
    const R = [0, 0.12, 0.32, 0.6, 0.85, 1].map((t) => ring(h + 1.25 * t, t * t * (3 - 2 * t))); R.push(R[R.length - 1].map(([x, , z]) => [x, h + 1.75, z]));
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < 28; i++) c.quad(R[j][i + 1], R[j][i], R[j + 1][i], R[j + 1][i + 1]);
    c.quad(...[[-1.1, h + 1.75, 2.73], [1.1, h + 1.75, 2.73], [1.1, h + 1.75, -2.73], [-1.1, h + 1.75, -2.73]]);
    for (const x of [-0.6, 0.6]) for (const z of [-1.5, 1.5]) c.box(x - 0.35, h + 1.75, z - 0.35, x + 0.35, top + 0.02, z + 0.35, 'yY');
    c.at(null);
    const p = g('paint').at(m); // hazard stripes and a number plate
    for (let i = 0; i < 6; i++) { p.color(i % 2 ? [0.03, 0.03, 0.03] : [0.8, 0.55, 0.02]); p.tube([0, 0.24 + i * 0.25, 0], [0, 0.49 + i * 0.25, 0], 0.992, 0.992, 28); }
    p.color(0.55, 0.55, 0.53).tube([0.75, 1.8, 0.75], [0.75, top - 0.4, 0.75], 0.07, 0.07, 8); // drain pipe
    p.at(null);
  }
}

function lampPost() {
  const m = new Geo(), l = new Geo(); m.color(0.42, 0.44, 0.45);
  m.tube([0, 0, 0], [0, 0.5, 0], 0.12, 0.11, 12).tube([0, 0.5, 0], [0, 8.6, 0], 0.09, 0.055, 10).tube([0, 8.55, 0], [0, 9, 2.2], 0.04, 0.035, 8);
  m.box(-0.17, 8.94, 1.9, 0.17, 9.04, 2.75); l.color(1, 0.86, 0.66).quad([-0.13, 8.935, 1.98], [0.13, 8.935, 1.98], [0.13, 8.935, 2.7], [-0.13, 8.935, 2.7]);
  return [{ geometry: m.build(), material: mats.paint, shadow: true }, { geometry: l.build(), material: mats.lamp }];
}
function electricPole() {
  const c = new Geo(), m = new Geo();
  c.color(0.8).tube([0, 0, 0], [0, 8.7, 0], 0.16, 0.1, 8); m.color(0.35, 0.34, 0.32).box(-0.05, 7.9, -1.05, 0.05, 8, 1.05);
  for (const z of [-0.8, 0, 0.8]) m.color(0.35, 0.12, 0.06).tube([0, 8, z], [0, 8.18, z], 0.05, 0.035, 8, true);
  m.color(0.5).box(-0.18, 1.2, 0.12, 0.18, 1.75, 0.32);
  return [{ geometry: c.build(), material: mats.concrete, shadow: true }, { geometry: m.build(), material: mats.paint, shadow: true }];
}
function medianRail() {
  const m = new Geo(); m.color(0.62, 0.5, 0.06); for (const y of [0.35, 0.85]) m.box(-1, y, -0.02, 1, y + 0.045, 0.02); m.box(-1.03, 0, -0.03, -0.97, 0.95, 0.03, 'y'); m.color(0.1, 0.1, 0.1).box(-1.035, 0.95, -0.035, -0.965, 1, 0.035);
  for (let x = -0.85; x < 0.95; x += 0.17) m.color(0.62, 0.5, 0.06).box(x, 0.35, -0.01, x + 0.02, 0.85, 0.01, 'yY');
  return [{ geometry: m.build(), material: mats.paint, shadow: true }];
}
function junctionBox() { const m = new Geo(); m.color(0.45, 0.47, 0.42).box(-0.6, 0.15, -0.25, 0.6, 1.5, 0.25); return [{ geometry: m.build(), material: mats.paint, shadow: true }]; }
