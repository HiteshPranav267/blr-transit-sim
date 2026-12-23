// A small geometry builder. UVs are in metres so every surface gets the same texture density.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _n = new THREE.Vector3();

export class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.m = null; this.col = [1, 1, 1]; }
  get empty() { return this.i.length === 0; }
  /** Following calls are transformed by this matrix (null to stop). */
  at(m) { this.m = m; return this; }
  color(r, g, b) { this.col = r?.isColor ? [r.r, r.g, r.b] : Array.isArray(r) ? r : [r, g ?? r, b ?? r]; return this; }
  vert(x, y, z, nx, ny, nz, u, v, c = this.col) {
    if (this.m) { _v.set(x, y, z).applyMatrix4(this.m); _n.set(nx, ny, nz).transformDirection(this.m); x = _v.x; y = _v.y; z = _v.z; nx = _n.x; ny = _n.y; nz = _n.z; }
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(c[0], c[1], c[2]);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  /** Quad from corner points, anticlockwise seen from outside. uv defaults to metres. */
  quad(a, b, c, d, uv) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    const w = Math.hypot(...e1), h = Math.hypot(...e2);
    const t = uv ?? (Math.abs(n[1]) > 0.7 ? [[a[0], a[2]], [b[0], b[2]], [c[0], c[2]], [d[0], d[2]]]
      : [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => [x + (Math.abs(n[0]) > Math.abs(n[2]) ? a[2] : a[0]), y + Math.min(a[1], d[1])]));
    const k = [a, b, c, d].map((q, j) => this.vert(q[0], q[1], q[2], n[0], n[1], n[2], t[j][0], t[j][1]));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
    return this;
  }
  /** Axis-aligned box. `skip` is a string of faces to leave out: x X y Y z Z (lower case = negative side). */
  box(x0, y0, z0, x1, y1, z1, skip = '') {
    const f = (k, ...q) => { if (!skip.includes(k)) this.quad(...q); };
    f('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    f('z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    f('X', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    f('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    f('Y', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    f('y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    return this;
  }
  cbox(x, y, z, w, h, d, skip) { return this.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skip); }
  /** Cylinder or cone between two points. */
  tube(a, b, r0, r1 = r0, seg = 10, caps = false) {
    const ax = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = ax.length(); ax.normalize();
    const s = Math.abs(ax.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(s, ax).normalize(), w = new THREE.Vector3().crossVectors(ax, u);
    const base = [];
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t);
      const n = [u.x * c + w.x * q, u.y * c + w.y * q, u.z * c + w.z * q];
      base.push(this.vert(a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0, ...n, t * r0, 0), this.vert(b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1, ...n, t * r0, len));
    }
    for (let i = 0; i < seg; i++) { const k = i * 2; this.i.push(base[k], base[k + 2], base[k + 3], base[k], base[k + 3], base[k + 1]); }
    if (caps) for (const [e, q, r, g] of [[a, 0, r0, -1], [b, 1, r1, 1]]) {
      const c = this.vert(e[0], e[1], e[2], ax.x * g, ax.y * g, ax.z * g, 0, 0), ring = [];
      for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI * 2, cc = Math.cos(t) * r, ss = Math.sin(t) * r; ring.push(this.vert(e[0] + u.x * cc + w.x * ss, e[1] + u.y * cc + w.y * ss, e[2] + u.z * cc + w.z * ss, ax.x * g, ax.y * g, ax.z * g, cc, ss)); }
      for (let i = 0; i < seg; i++) q ? this.i.push(c, ring[i], ring[i + 1]) : this.i.push(c, ring[i + 1], ring[i]);
    }
    return this;
  }
  /**
   * Sweep a cross-section along frames. `profile` is [[d, y], ...] going so that the outside is on the
   * left of the direction of travel along the profile; each segment is flat-shaded unless `smooth`.
   */
  sweep(frames, profile, { smooth = false, closed = false, uScale = 1 } = {}) {
    const n = profile.length, segs = closed ? n : n - 1;
    let acc = 0;
    const dist = profile.map((q, i) => { if (i) acc += Math.hypot(q[0] - profile[i - 1][0], q[1] - profile[i - 1][1]); return acc; });
    const nor = (i) => { const a = profile[i % n], b = profile[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
    for (let k = 0; k < segs; k++) {
      const a = profile[k], b = profile[(k + 1) % n], f = nor(k);
      let na = f, nb = f;
      if (smooth) {
        const pv = k > 0 || closed ? nor((k - 1 + n) % n) : f, nx = k < segs - 1 || closed ? nor((k + 1) % n) : f;
        na = [pv[0] + f[0], pv[1] + f[1]]; nb = [nx[0] + f[0], nx[1] + f[1]];
        for (const q of [na, nb]) { const l = Math.hypot(...q) || 1; q[0] /= l; q[1] /= l; }
      }
      const da = dist[k], db = k === n - 1 ? acc + Math.hypot(b[0] - a[0], b[1] - a[1]) : dist[k + 1];
      let pa = -1, pb = -1;
      for (const F of frames) {
        const lift = F.lift ?? 0;
        const va = this.vert(F.x + F.rx * a[0], a[1] + lift, F.z + F.rz * a[0], F.rx * na[0], na[1], F.rz * na[0], F.s * uScale, da);
        const vb = this.vert(F.x + F.rx * b[0], b[1] + lift, F.z + F.rz * b[0], F.rx * nb[0], nb[1], F.rz * nb[0], F.s * uScale, db);
        if (pa >= 0) this.i.push(pa, pb, vb, pa, vb, va);
        pa = va; pb = vb;
      }
    }
    return this;
  }
  build({ colors = true } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Frames along the line, relative to an origin, for Geo.sweep. */
export function frames(path, s0, s1, origin, step = 6) {
  const out = [], n = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, p = path.at(s);
    out.push({ s, x: p.x - origin.x, z: p.z - origin.z, rx: -p.tz, rz: p.tx, h: p.h });
  }
  return out;
}
/** Matrix that puts local x along the line, y up and z to the right-hand side, at offset d. */
export function lineMatrix(path, s, d, y, origin, out = new THREE.Matrix4(), flip = false) {
  const p = path.at(s), h = p.h + (flip ? Math.PI : 0), c = Math.cos(h), n = Math.sin(h);
  return out.set(c, 0, -n, p.x - p.tz * d - origin.x, 0, 1, 0, y, n, 0, c, p.z + p.tx * d - origin.z, 0, 0, 0, 1);
}
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f(); f.pick = (l) => l[Math.floor(f() * l.length)]; f.chance = (p) => f() < p;
  return f;
}

/** Once a mesh is on the graphics card its copy in memory is not needed. Only for geometry that never changes. */
export function release(root) {
  const drop = function () { this.array = null; };
  root.traverse((o) => { const g = o.geometry; if (!g) return; for (const k in g.attributes) g.attributes[k].onUpload(drop); g.index?.onUpload(drop); });
}
