// Road traffic: cars, two-wheelers, autos, buses and lorries that follow each other lane by lane.
import * as THREE from 'three';
import { Geo } from './geo.js';
import { Instancer } from './instancer.js';
import { LANES } from './corridor.js';
import { loadVehicle, autoRickshaw } from './vehicles.js';

const C = (...h) => h.map((x) => new THREE.Color(x));
const CAR = C('#f4f5f5', '#f4f5f5', '#f1f1ef', '#c4c8cb', '#c4c8cb', '#7d8287', '#3b3e42', '#16181a', '#8e1218', '#b3202a', '#1d3f73', '#6a4a35', '#c9b48a');
// share of traffic, length, top speed (m/s), colours, rider seat height
const KIND = {
  swift: [15, 3.86, 15, CAR], duster: [7, 4.36, 15, CAR], tucson: [8, 4.48, 15, CAR], logan: [8, 4.25, 14, CAR], pack0: [5, 4.45, 13, C('#f4f5f5', '#c4c8cb', '#16181a')], pack1: [9, 4.05, 15, CAR], pack8: [8, 4.4, 14, CAR],
  van: [3, 4.7, 12, C('#f4f5f5', '#f1f1ef', '#c4c8cb')], auto: [16, 2.65, 10, C('#ffffff')], scooter1: [12, 1.8, 13, C('#ffffff'), 0.66], scooter2: [16, 1.8, 13, C('#f4f5f5', '#16181a', '#8e1218', '#1d3f73', '#7d8287', '#d0a020'), 0.62],
  townbus: [5, 11.8, 10, C('#ffffff')], coach: [2.5, 12, 11, C('#f4f5f5', '#e9e4d6')], tata: [3, 8.6, 9.5, C('#ffffff')],
};
const TWO = new Set(['scooter1', 'scooter2']);
const R = () => Math.random();

export class Traffic {
  constructor(scene, path, people) { this.inst = new Instancer(scene); this.path = path; this.people = people; this.cars = []; this.span = 520; this.n = 0; this.m = new THREE.Matrix4(); }
  async load() {
    await Promise.all(Object.keys(KIND).map(async (k) => {
      const v = k === 'auto' ? autoRickshaw() : await loadVehicle(k), max = k === 'townbus' || k === 'coach' || k === 'tata' ? 16 : 46;
      const parts = (l) => v.lod[l].map((p) => ({ geometry: p.geometry, material: p.material, shadow: !p.glass }));
      this.inst.add(k, parts(0), max >> 1, { attrs: { aPaint: 3 } }); this.inst.add(`${k}~`, parts(1), max * 2, { attrs: { aPaint: 3 } });
    }));
    const g = new Geo(); // headlight pool on the road
    g.quad([-1, 0.03, -2.2], [-1, 0.03, 2.2], [13, 0.03, 4], [13, 0.03, -4].map((x) => x), [[0, 0], [0, 1], [1, 1], [1, 0]]);
    this.beam = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float k; varying vec2 v; void main(){ float x = v.x, y = abs(v.y - 0.5) * 2.0; float a = smoothstep(0.0, 0.18, x) * pow(max(0.0, 1.0 - x), 1.7) * (1.0 - smoothstep(0.1, 1.0, y)); gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * a * k, 1.0); }' });
    this.inst.add('beam', [{ geometry: g.build({ colors: false }), material: this.beam, receive: false }], 260); this.glints();
  }
  /** On a wet road each lamp leaves a long smear pointing at the viewer. */
  glints() {
    const g = new Geo(); g.quad([0, 0, -0.5], [0, 0, 0.5], [1, 0, 0.5], [1, 0, -0.5], [[0, 0], [0, 1], [1, 1], [1, 0]]);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, vertexShader: 'attribute vec3 aTone; varying vec3 c; varying vec2 v; varying vec3 w; void main(){ c = aTone; v = uv; vec4 p = instanceMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * modelViewMatrix * p; }', fragmentShader: 'varying vec3 c; varying vec2 v; varying vec3 w; void main(){ float y = abs(v.y - 0.5) * 2.0, x = abs(v.x - 0.5) * 2.0; float r = 0.8 + 0.2 * sin(w.x * 7.0 + sin(w.z * 5.0) * 2.0); gl_FragColor = vec4(c * r * pow(max(0.0, 1.0 - y * y), 2.0) * pow(max(0.0, 1.0 - x * x), 1.6), 1.0); }' });
    this.inst.add('glint', [{ geometry: g.build({ colors: false }), material: m, receive: false }], 700, { attrs: { aTone: 3 } });
  }
  glint(c, x, z, h, e, o) {
    const cs = Math.cos(h), sn = Math.sin(h), vx = e[12] - x, vz = e[14] - z, D = Math.hypot(vx, vz), front = vx * cs + vz * sn > 0, H = e[13]; if (D < 4 || D > 190 || H > 30) return;
    const k = front ? c.len / 2 : -c.len / 2, y = front ? 0.68 : 0.8, T = c.two ? [0] : [-0.62, 0.62], lum = front ? [0.95, 0.86, 0.66] : c.brake > 0.5 ? [0.75, 0.03, 0.02] : [0.26, 0.012, 0.008];
    for (const t of T) {
      const lx = x + cs * k - sn * t, lz = z + sn * k + cs * t, dx = e[12] - lx, dz = e[14] - lz, d = Math.hypot(dx, dz), at = (y / (y + H)) * d, L = Math.min(34, 1.2 + at * 1.9), W = 0.3 + d * 0.0045, ux = dx / d, uz = dz / d, s0 = Math.max(0.1, at - L * 0.42), a = Math.min(1, d / 14) * 0.5;
      this.g ??= new THREE.Matrix4(); this.g.set(ux * L, 0, -uz * W, lx + ux * s0 - o.x, 0, 1, 0, 0.02, uz * L, 0, ux * W, lz + uz * s0 - o.z, 0, 0, 0, 1); this.inst.put('glint', this.g, null, { aTone: lum.map((q) => q * a) });
    }
  }
  pick() { let r = R() * Object.values(KIND).reduce((a, k) => a + k[0], 0); for (const k in KIND) if ((r -= KIND[k][0]) <= 0) return k; return 'swift'; }
  spawn(side, lane, s) {
    let k = this.pick(); if (lane === 0 && ['townbus', 'tata', 'auto'].includes(k) && R() < 0.7) k = 'swift'; if (lane === 2 && R() < 0.12) k = 'townbus';
    const K = KIND[k]; this.cars.push({ id: this.n++, k, side, lane, s, len: K[1], v: K[2] * 0.7, top: K[2] * (0.75 + 0.45 * R()) * (1.12 - lane * 0.1), off: (R() - 0.5) * (TWO.has(k) ? 2 : 0.7), c: K[3][Math.floor(R() * K[3].length)], seat: K[4], brake: 0, two: TWO.has(k) });
    return this.cars[this.cars.length - 1];
  }
  /** How busy the road is here: worst around Silk Board, of course. */
  busy(s) { const S = this.path.stations; const f = (i, w, a) => a * Math.exp(-(((s - S[i].s) / w) ** 2)); return 0.55 + f(4, 700, 0.95) + f(2, 450, 0.45) + f(3, 400, 0.3) + f(11, 600, 0.4) + f(10, 350, 0.3); }
  update(dt, focus, level, wet) {
    const P = this.path, near = this.span;
    dt = Math.min(dt, 0.1);
    // keep each lane filled around the camera
    this.cars = this.cars.filter((c) => Math.abs(c.s - focus) < near + 60);
    for (const side of [-1, 1]) for (let lane = 0; lane < 3; lane++) {
      const L = this.cars.filter((c) => c.side === side && c.lane === lane).sort((a, b) => a.s - b.s), gap = 21 / (this.busy(focus) * level);
      if (!L.length) { let end = focus - near; while (end < focus + near) { const c = this.spawn(side, lane, 0); c.s = end + c.len / 2; end = c.s + c.len / 2 + 2.5 + (gap - 4) * 1.6 * R(); } continue; }
      // traffic drives on the left: side -1 goes forwards along the line, side +1 comes back
      const lo = L[0], hi = L[L.length - 1], room = 14 + gap * 0.5; // enough for a bus behind whatever is there
      if (lo.s > focus - near + room && R() < (side < 0 ? 0.2 : 0.6)) this.spawn(side, lane, lo.s - room - R() * 6);
      if (hi.s < focus + near - room && R() < (side > 0 ? 0.2 : 0.6)) this.spawn(side, lane, hi.s + room + R() * 6);
      L.length = 0; L.push(...this.cars.filter((c) => c.side === side && c.lane === lane).sort((a, b) => a.s - b.s));
      if (side < 0) L.reverse(); // leader first
      let ahead = null;
      for (const c of L) {
        const jam = Math.max(0, this.busy(c.s) - 0.9), wave = 0.5 + 0.5 * Math.sin(c.s * 0.017 * -side + performance.now() * 0.00022 * side + lane * 1.3);
        let want = c.top * (wet ? 0.75 : 1) * (1 - 0.8 * Math.min(1, jam * (0.5 + 0.8 * wave)));
        if (ahead) { const d = Math.abs(ahead.s - c.s) - (ahead.len + c.len) / 2 - (c.two ? 0.9 : 1.8); want = Math.min(want, d < 0 ? 0 : ahead.v + (d - ahead.v * 0.9) * 0.6); }
        const a = THREE.MathUtils.clamp((Math.max(0, want) - c.v) * 1.4, -5, 1.7); c.v = Math.max(0, c.v + a * dt); c.brake += ((a < -0.5 || c.v < 0.4 ? 1 : 0) - c.brake) * Math.min(1, dt * 6); c.s += -side * c.v * dt; ahead = c;
      }
    }
  }
  draw(camera, night, wet = 0) {
    const e = camera.matrixWorld.elements, o = new THREE.Vector3(Math.round(e[12]), 0, Math.round(e[14])), I = this.inst, M = this.m, q = {}, f = [-e[8], -e[10]]; I.begin(o); this.beam.uniforms.k.value = 0.55 * night;
    for (const c of this.cars) {
      this.path.at(c.s, q); const d = c.side * (LANES[c.lane] + c.off * (c.side)) + Math.sin(c.s * 0.02 + c.id) * 0.12, x = q.x - q.tz * d, z = q.z + q.tx * d, h = q.h + (c.side > 0 ? Math.PI : 0), dist = Math.hypot(x - e[12], z - e[14], e[13]);
      if (dist > 90 && (x - e[12]) * f[0] + (z - e[14]) * f[1] < -20) continue;
      const cs = Math.cos(h), sn = Math.sin(h); M.set(cs, 0, -sn, x - o.x, 0, 1, 0, 0.005, sn, 0, cs, z - o.z, 0, 0, 0, 1);
      const A = { aPaint: [c.c.r, c.c.g, c.c.b] }; if (dist > 48 || I.put(c.k, M, null, A) < 0) I.put(`${c.k}~`, M, null, A);
      if (wet > 0.5) this.glint(c, x, z, h, e, o);
      if (night > 0.3 && dist < 260) I.put('beam', this.shift(M, c.len / 2));
      if (c.two && dist < 200) { const t = c.id * 7.7; const w = c.id % 9; this.people.put(w, x + cs * -0.16, c.seat - 0.44, z + sn * -0.16, h, 'ride', 0, [0.5 + 0.7 * ((t * 0.37) % 1), 0.5 + 0.6 * ((t * 0.73) % 1), 0.5 + 0.7 * ((t * 0.51) % 1)]); }
    }
    I.flush();
  }
  shift(M, by) { const m = (this.b ??= new THREE.Matrix4()).copy(M), e = m.elements; e[12] += e[0] * by; e[14] += e[2] * by; return m; }
}
