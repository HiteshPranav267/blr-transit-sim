// Elevated stations: two side platforms under an arched roof, a concourse over the road, stairs to the street.
import * as THREE from 'three';
import { Geo, frames, lineMatrix, release } from './geo.js';
import { mats } from './materials.js';
import { RAIL, STATION_HALF, PLAT_HALF } from './corridor.js';
import { stationBoard, stationSign } from './signs.js';

export const PLAT_Y = RAIL + 1.08, EDGE = 3.62, BACK = 9.4;
export const STAIRS = [-36, 36]; // middle of each stairwell, metres from the platform centre
const T = RAIL - 0.42, CON0 = 6.7, CON1 = 11.4;

export class Stations {
  constructor(scene, path) { this.scene = scene; this.path = path; this.built = new Map(); }
  update(s) {
    for (const st of this.path.stations) { const near = Math.abs(st.s - s) < 1150; if (near && !this.built.has(st.i)) { this.built.set(st.i, this.build(st)); return; } if (!near && this.built.has(st.i) && Math.abs(st.s - s) > 1300) { const g = this.built.get(st.i); this.scene.remove(g); g.traverse((o) => { o.geometry?.dispose(); if (o.userData.own) { o.material.map?.dispose(); o.material.dispose(); } }); this.built.delete(st.i); } }
  }
  build(st) {
    const path = this.path, o = path.at(st.s), group = new THREE.Group(); group.position.set(o.x, 0, o.z); this.scene.add(group);
    const G = {}, g = (n) => (G[n] ??= new Geo()), F = (a, b, step = 6) => frames(path, st.s + a, st.s + b, o, step), M = (x, d, y, flip) => lineMatrix(path, st.s + x, d, y, o, new THREE.Matrix4(), flip);
    const H = STATION_HALF, L = PLAT_HALF, all = F(-H, H), plat = F(-L, L), W = [1, 1, 1];
    // ---- structure ----
    g('concrete').color(W).sweep(all, [[-9.9, T - 0.5], [-9.9, T], [9.9, T], [9.9, T - 0.5], [4.5, T - 1.0], [-4.5, T - 1.0]], { closed: true });
    for (let x = -H + 6; x <= H; x += 17) {
      const c = g('concrete').at(M(x, 0, 0)); c.tube([0, 0.2, 0], [0, T - 2, 0], 1.0, 1.0, 26); c.box(-0.9, T - 2.1, -9.6, 0.9, T - 0.9, 9.6);
      if (Math.abs(x) < 50) for (const z of [-14.6, 14.6]) { c.box(-0.45, 0, z - 0.45, 0.45, CON0, z + 0.45, 'y'); } c.at(null);
      const p = g('paint').at(M(x, 0, 0)); for (let i = 0; i < 6; i++) { p.color(i % 2 ? [0.03, 0.03, 0.03] : [0.8, 0.55, 0.02]); p.tube([0, 0.24 + i * 0.25, 0], [0, 0.49 + i * 0.25, 0], 1.012, 1.012, 26); } p.at(null);
    }
    for (const q of [-1, 1]) {
      const span = (a, b) => (q > 0 ? [a, b] : [-b, -a]), top = (n, a, b, f, y = PLAT_Y) => { const [l, h] = span(a, b); g(n).sweep(f, [[l, y], [h, y]]); };
      // ---- platform, with holes for the stairs ----
      const cuts = STAIRS.map((c) => [c - 6, c + 6]);
      g('stFloor').color(0.96, 0.95, 0.93); top('stFloor', EDGE + 0.16, 4.3, plat); top('stFloor', 4.62, 6.4, plat); top('stFloor', 8.9, BACK, plat);
      let at = -L; for (const [a, b] of [...cuts, [L, L]]) { if (a > at) top('stFloor', 6.4, 8.9, F(at, a)); at = b; }
      g('stPaint').color(0.86, 0.86, 0.84); top('stPaint', EDGE, EDGE + 0.16, plat); g('stPaint').color(0.86, 0.55, 0.02); top('stPaint', 4.3, 4.62, plat, PLAT_Y + 0.004);
      for (let x = -L; x < L; x += 0.32) { const m = g('stPaint').at(M(x + 0.16, q * 4.46, PLAT_Y)); m.color(0.75, 0.46, 0.015).box(-0.11, 0, -0.12, 0.11, 0.012, 0.12, 'y'); m.at(null); } // tactile tiles
      g('concrete').color(0.9).sweep(plat, q > 0 ? [[EDGE + 0.5, T], [EDGE + 0.5, PLAT_Y - 0.28], [EDGE, PLAT_Y - 0.28], [EDGE, PLAT_Y]] : [[-EDGE, PLAT_Y], [-EDGE, PLAT_Y - 0.28], [-EDGE - 0.5, PLAT_Y - 0.28], [-EDGE - 0.5, T]]);
      for (const x of [-L, L]) { const m = g('stWall').at(M(x, 0, 0)); m.color(0.9); const [a, b] = span(EDGE, BACK); x > 0 ? m.quad([0, T, b], [0, T, a], [0, PLAT_Y, a], [0, PLAT_Y, b]) : m.quad([0, T, a], [0, T, b], [0, PLAT_Y, b], [0, PLAT_Y, a]); m.at(null); }
      // back wall: low solid part, louvres above
      const [w0, w1] = span(BACK, BACK + 0.22); g('stWall').color(0.93, 0.92, 0.9).sweep(plat, [[w0, T - 0.5], [w0, PLAT_Y + 1.15], [w1, PLAT_Y + 1.15], [w1, T - 0.5]]);
      g('stPaint').color(0.78, 0.5, 0.02).sweep(plat, q > 0 ? [[w1 + 0.012, PLAT_Y + 0.75], [w1 + 0.01, PLAT_Y + 0.35]] : [[w0 - 0.01, PLAT_Y + 0.35], [w0 - 0.012, PLAT_Y + 0.75]]);
      for (let y = PLAT_Y + 1.35; y < PLAT_Y + 3; y += 0.24) { const d = q * (BACK + 0.11); g('metal').color(0.6, 0.61, 0.62).sweep(F(-L, L, 10), q > 0 ? [[d - 0.06, y + 0.07], [d + 0.06, y]] : [[d - 0.06, y], [d + 0.06, y + 0.07]]).sweep(F(-L, L, 10), q > 0 ? [[d + 0.06, y - 0.005], [d - 0.06, y + 0.065]] : [[d + 0.06, y + 0.065], [d - 0.06, y - 0.005]]); }
      // ---- roof frames ----
      for (let x = -L; x <= L + 0.1; x += 10) {
        const m = g('stPaint').at(M(x, 0, 0)); m.color(0.82, 0.83, 0.84); m.tube([0, PLAT_Y, q * 9.1], [0, RAIL + 5.0, q * 9.1], 0.14, 0.14, 14); let prev = null;
        for (let i = 0; i <= 8; i++) { const d = 10.4 * (1 - i / 8), v = [0, roofY(d) - 0.22, q * d]; if (prev) m.tube(prev, v, 0.1, 0.1, 10); prev = v; }
        m.tube([0, RAIL + 5.0, q * 9.1], [0, roofY(6.2) - 0.22, q * 6.2], 0.07, 0.07, 8); m.at(null);
      }
      for (const d of [2.4, 5.2, 8, 10.2]) { const y = roofY(d) - 0.1; g('stPaint').color(0.7).sweep(plat, [[q * d - 0.05, y - 0.08], [q * d - 0.05, y + 0.05], [q * d + 0.05, y + 0.05], [q * d + 0.05, y - 0.08]], { closed: true }); }
      // ---- fittings ----
      for (let x = -L + 5; x < L; x += 5) { const m = g('trainLamp').at(M(x, q * 6.3, RAIL + 4.75)); m.box(-1.5, 0, -0.05, 1.5, 0.06, 0.05); m.at(null); const h = g('stPaint').at(M(x, q * 6.3, RAIL + 4.8)); h.color(0.85).box(-1.55, 0, -0.11, 1.55, 0.09, 0.11); h.color(0.5); for (const a of [-1.2, 1.2]) h.tube([a, 0.05, 0], [a, roofY(6.3) - RAIL - 4.9, 0], 0.012, 0.012, 5); h.at(null); }
      for (const x of [-58, -22, -8, 8, 22, 58]) { const m = g('stSteel').at(M(x, q * 8.75, PLAT_Y, q > 0)); m.color(0.7); for (const a of [-0.8, 0.8]) m.box(a - 0.03, 0, -0.2, a + 0.03, 0.42, 0.2, 'y'); for (let i = 0; i < 5; i++) m.box(-1, 0.42, -0.24 + i * 0.1, 1, 0.45, -0.17 + i * 0.1); for (let i = 0; i < 3; i++) m.box(-1, 0.55 + i * 0.12, -0.3, 1, 0.63 + i * 0.12, -0.27); m.at(null); } // benches
      for (const c of STAIRS) { // stairwell: glass sides, steel rail, steps going down
        const dir = Math.sign(c), m = M(c, q * 7.65, PLAT_Y), gl = g('glass').at(m), r = g('stSteel').at(m), f = g('stFloor').at(m), w = g('stWall').at(m);
        for (const z of [-1.27, 1.27]) { gl.color(1).quad([-6, 0.05, z], [6, 0.05, z], [6, 1.08, z], [-6, 1.08, z]); r.color(0.7).tube([-6, 1.12, z], [6, 1.12, z], 0.028, 0.028, 8); for (let x = -6; x <= 6; x += 1.5) r.box(x - 0.02, 0, z - 0.02, x + 0.02, 1.1, z + 0.02, 'yY'); w.color(0.8).quad(...(z > 0 ? [[6, -5, z], [-6, -5, z], [-6, 0, z], [6, 0, z]] : [[-6, -5, z], [6, -5, z], [6, 0, z], [-6, 0, z]])); }
        const e = dir * 6; gl.quad([e, 0.05, -1.27], [e, 0.05, 1.27], [e, 1.08, 1.27], [e, 1.08, -1.27]); r.tube([e, 1.12, -1.27], [e, 1.12, 1.27], 0.028, 0.028, 8);
        for (let i = 0; i < 24; i++) { const x = -dir * 6 + dir * i * 0.5, y = -0.17 * (i + 1); f.color(0.7).box(Math.min(x, x + dir * 0.5), y - 0.3, -1.25, Math.max(x, x + dir * 0.5), y, 1.25, 'yzZ'); r.color(0.8, 0.6, 0.1).box(x - 0.02, y, -1.25, x + 0.02, y + 0.004, 1.25, 'yxXzZ'); }
        for (const k of [gl, r, f, w]) k.at(null);
      }
      // ---- stairs to the street ----
      for (const c of [-1, 1]) {
        const m = M(c * 34, q * 18.4, 0), w = g('wall').at(m), r = g('metal').at(m), gl = g('glass').at(m), f = g('concreteFloor').at(m);
        for (let i = 0; i < 36; i++) { const x = c * (9 - i * 0.45), y = 0.186 * (i + 1); f.color(0.8).box(Math.min(x, x - c * 0.45), Math.max(0, y - 0.6), -1.5, Math.max(x, x - c * 0.45), y, 1.5, 'yzZ'); }
        for (const z of [-1.6, 1.6]) { const a = [c * 9, 0, z], b = [c * -7.2, CON0, z]; w.color(0.93, 0.92, 0.9); const base = [[c * 9, 0, z], [c * -7.2, 0, z], [c * -7.2, CON0 + 1, z], [c * 9, 1, z]]; ((c > 0) === (z > 0)) ? w.quad(base[1], base[0], base[3], base[2]) : w.quad(...base); const back = z - Math.sign(z) * 0.04, bb = base.map(([x, y]) => [x, y, back]); ((c > 0) === (z > 0)) ? w.quad(...bb) : w.quad(bb[1], bb[0], bb[3], bb[2]); void a; void b;
          r.color(0.55); for (let i = 0; i <= 6; i++) { const x = c * (9 - i * 2.7), y = 1 + (i / 6) * CON0; r.tube([x, y - 0.1, z], [x, y + 2.3, z], 0.05, 0.05, 8); } r.tube([c * 9, 3.3, z], [c * -7.2, CON0 + 3.3, z], 0.06, 0.06, 8); gl.quad([c * 9, 1, z], [c * -7.2, CON0 + 1, z], [c * -7.2, CON0 + 3.2, z], [c * 9, 3.2, z]); }
        const rf = g('roof').at(m); rf.color(0.8, 0.82, 0.84); const p = [[c * 9.8, 3.35, -2], [c * -7.4, CON0 + 3.5, -2], [c * -7.4, CON0 + 3.5, 2], [c * 9.8, 3.35, 2]]; c > 0 ? rf.quad(p[1], p[0], p[3], p[2]) : rf.quad(...p); rf.at(null);
        r.color(0.86, 0.55, 0.02).box(c * 9.4 - 0.08, 2.9, -1.9, c * 9.4 + 0.08, 3.5, 1.9);
        for (const k of [w, r, gl, f]) k.at(null);
        const br = g('wall').at(M(c * 24.6, 0, 0)); br.color(0.93, 0.92, 0.9); const [d0, d1] = span(11.5, 20); br.box(-2.2, CON0 - 0.3, d0, 2.2, CON0 + 3.4, d1, 'z'.repeat(q > 0 ? 1 : 0) + 'Z'.repeat(q > 0 ? 0 : 1)); br.at(null);
      }
    }
    // ---- arched roof, with a translucent strip along the ridge ----
    const arc = [...Array(23)].map((_, i) => { const d = -10.9 + (21.8 * i) / 22; return [d, roofY(d)]; });
    g('stRoof').color(0.93, 0.95, 0.97).sweep(F(-L - 1.5, L + 1.5), arc, { smooth: true });
    g('metal').color(0.75).sweep(F(-L - 1.5, L + 1.5), [[-1.1, roofY(1.1) + 0.02], [-0.9, roofY(0) + 0.55], [0.9, roofY(0) + 0.55], [1.1, roofY(1.1) + 0.02]]);
    // ---- concourse over the road ----
    const C = F(-47, 47), cw = 12;
    g('stWall').color(0.9).sweep(C, [[-cw, CON0 - 0.5], [-cw, CON0 + 0.9]]).sweep(C, [[cw, CON0 + 0.9], [cw, CON0 - 0.5]]); g('concrete').color(0.95).sweep(C, [[cw, CON0 - 0.5], [-cw, CON0 - 0.5]]); g('concrete').sweep(C, [[-cw, CON1 + 0.4], [cw, CON1 + 0.4]]);
    g('wall').color(0.92, 0.92, 0.9).sweep(C, [[-cw, CON1 - 0.7], [-cw, CON1 + 0.4]]).sweep(C, [[cw, CON1 + 0.4], [cw, CON1 - 0.7]]);
    for (const q of [-1, 1]) for (let x = -47; x < 46; x += 2) {
      const m = M(x + 1, q * cw, 0, q < 0), wd = g('window').at(m); m.elements; wd.color((x * 0.137 + 9) % 1, 1, 0.12); wd.quad([-1, CON0 + 0.9, 0], [1, CON0 + 0.9, 0], [1, CON1 - 0.7, 0], [-1, CON1 - 0.7, 0], [[x, 0], [x + 2, 0], [x + 2, 3.1], [x, 3.1]]); wd.at(null);
      const f = g('metal').at(m); f.color(0.5, 0.51, 0.52).box(-1.04, CON0 + 0.9, -0.02, -0.96, CON1 - 0.7, 0.14); if (x % 4 === 1) { f.color(0.82, 0.52, 0.02).box(-0.96, CON0 + 0.9, 0.05, -0.7, CON1 - 0.7, 0.4); } f.at(null);
    }
    for (const c of [-1, 1]) { const m = M(c * 47, 0, 0), w = g('wall').at(m); w.color(0.92, 0.92, 0.9); const q = [[0, CON0 - 0.5, -cw], [0, CON0 - 0.5, cw], [0, CON1 + 0.4, cw], [0, CON1 + 0.4, -cw]]; c > 0 ? w.quad(q[1], q[0], q[3], q[2]) : w.quad(...q); w.at(null); }
    // ---- signs ----
    const board = new THREE.MeshStandardMaterial({ map: stationBoard(st), roughness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.12 }); board.emissiveMap = board.map; const sign = new THREE.MeshStandardMaterial({ map: stationSign(st), roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.9 }); sign.emissiveMap = sign.map;
    board.onBeforeRender = () => {}; const uv = [[0, 0], [1, 0], [1, 1], [0, 1]], bd = new Geo(), sg = new Geo();
    for (const c of [-1, 1]) { bd.at(M(c * 47.15, 0, 0)); const q = [[0, CON0 + 1.1, -8.5], [0, CON0 + 1.1, 8.5], [0, CON0 + 3.2, 8.5], [0, CON0 + 3.2, -8.5]]; c > 0 ? bd.quad(q[1], q[0], q[3], q[2], uv) : bd.quad(...q, uv); }
    for (const q of [-1, 1]) {
      bd.at(M(0, q * (cw + 0.45), 0, q < 0)).quad([-9, CON1 - 0.75, 0], [9, CON1 - 0.75, 0], [9, CON1 + 1.5, 0], [-9, CON1 + 1.5, 0], uv);
      for (const x of [-46, -16, 16, 46]) { bd.at(M(x, q * (BACK - 0.03), PLAT_Y, q > 0)).quad([-2.2, 1.35, 0], [2.2, 1.35, 0], [2.2, 1.9, 0], [-2.2, 1.9, 0], uv); }
      for (const x of [-52, -25, 0, 25, 52]) for (const f of [0, 1]) { const m = M(x, q * 6.3, PLAT_Y); if (f) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI)); sg.at(m).quad([0.05, 2.55, 1.25], [0.05, 2.55, -1.25], [0.05, 3.02, -1.25], [0.05, 3.02, 1.25], uv); }
      for (const x of [-52, -25, 0, 25, 52]) { const m = g('stPaint').at(M(x, q * 6.3, PLAT_Y)); m.color(0.05).box(-0.045, 2.52, -1.28, 0.045, 3.05, 1.28); m.color(0.5); for (const z of [-1, 1]) m.tube([0, 3.05, z], [0, 4.2, z], 0.012, 0.012, 5); m.at(null); }
    }
    for (const [q, m] of [[bd, board], [sg, sign]]) { const x = new THREE.Mesh(q.build(), m); x.userData.own = true; x.receiveShadow = true; group.add(x); }
    const no = new Set(['glass', 'trainLamp', 'window', 'stSteel']);
    for (const n in G) { if (G[n].empty) continue; const m = new THREE.Mesh(G[n].build(), mats[n]); m.castShadow = !no.has(n); m.receiveShadow = n !== 'glass'; if (n === 'glass') m.renderOrder = 5; group.add(m); }
    group.updateMatrixWorld(true); group.traverse((q) => { q.matrixAutoUpdate = false; }); release(group);
    return group;
  }
}
export const roofY = (d) => RAIL + 5.1 + 3.3 * (1 - (d / 10.9) ** 2);
