// Building types seen along Hosur Road: shop-houses, flats, glass offices, factories and houses.
// Local axes: front wall on z = 0 facing +z, x along the road, the body goes back to -z.
import * as THREE from 'three';
import { Geo, rng } from './geo.js';
import { mats } from './materials.js';
import { signUv } from './signs.js';

const WHITE = [1, 1, 1], GREY = [0.42, 0.42, 0.43], DARK = [0.06, 0.06, 0.065], STEEL = [0.55, 0.56, 0.58];

// Swallows geometry: used for small parts in the far version, so both versions stay the same building.
class NoGeo { constructor() { this.empty = true; } color() { return this; } quad() { return this; } box() { return this; } tube() { return this; } }
let LITE = false;
class Kit {
  constructor(seed) { this.r = rng(seed); this.lite = LITE; this.wall = new Geo(); this.trim = new Geo(); this.glass = new Geo(); this.metal = new Geo(); this.sign = new Geo(); this.shut = new Geo(); if (LITE) this.metal = new NoGeo(); }
  parts() {
    return [[this.wall, mats.wall, true], [this.trim, mats.wall2, true], [this.glass, mats.window, false], [this.metal, mats.paint, true], [this.sign, mats.sign, false], [this.shut, mats.shutter, false]]
      .filter(([g]) => !g.empty).map(([g, material, shadow]) => ({ geometry: g.build(), material, shadow, tint: material === mats.wall }));
  }
}
/** A wall plane: origin, unit direction along it, outward normal. */
class Face {
  constructor(k, o, u, n) { Object.assign(this, { k, o, u, n }); }
  pt(a, y, z = 0) { const { o, u, n } = this; return [o[0] + u[0] * a + n[0] * z, y, o[2] + u[2] * a + n[2] * z]; }
  rect(g, a0, y0, a1, y1, z = 0, uv) { g.quad(this.pt(a0, y0, z), this.pt(a1, y0, z), this.pt(a1, y1, z), this.pt(a0, y1, z), uv); }
  slab(g, a0, y0, a1, y1, z0, z1) { // box standing out of the wall from z0 to z1
    const p = (a, y, z) => this.pt(a, y, z);
    g.quad(p(a0, y0, z1), p(a1, y0, z1), p(a1, y1, z1), p(a0, y1, z1));
    g.quad(p(a0, y1, z1), p(a1, y1, z1), p(a1, y1, z0), p(a0, y1, z0)); g.quad(p(a0, y0, z0), p(a1, y0, z0), p(a1, y0, z1), p(a0, y0, z1));
    g.quad(p(a0, y0, z0), p(a0, y0, z1), p(a0, y1, z1), p(a0, y1, z0)); g.quad(p(a1, y0, z1), p(a1, y0, z0), p(a1, y1, z0), p(a1, y1, z1));
  }
  /** Wall area with one recessed window. */
  window(a0, y0, a1, y1, w0, h0, w1, h1, { kind = 0.2, deep = 0.16, bars = false, shade = true, panes = 2, mirror = 0 } = {}) {
    const { wall, trim, glass, metal, r } = this.k;
    if (h0 > y0) this.rect(wall, a0, y0, a1, h0); if (h1 < y1) this.rect(wall, a0, h1, a1, y1);
    if (w0 > a0) this.rect(wall, a0, h0, w0, h1); if (w1 < a1) this.rect(wall, w1, h0, a1, h1);
    const p = (a, y, z) => this.pt(a, y, z), lite = this.k.lite;
    if (!lite) { wall.quad(p(w0, h0, 0), p(w1, h0, 0), p(w1, h0, -deep), p(w0, h0, -deep)); wall.quad(p(w0, h1, -deep), p(w1, h1, -deep), p(w1, h1, 0), p(w0, h1, 0));
    wall.quad(p(w0, h0, 0), p(w0, h0, -deep), p(w0, h1, -deep), p(w0, h1, 0)); wall.quad(p(w1, h0, -deep), p(w1, h0, 0), p(w1, h1, 0), p(w1, h1, -deep)); }
    glass.color(r(), kind, mirror); this.rect(glass, w0, h0, w1, h1, lite ? 0 : -deep + 0.01, [[w0, h0], [w1, h0], [w1, h1], [w0, h1]]);
    const f = 0.045; metal.color(kind > 0.6 ? DARK : r.chance(0.6) ? [0.75, 0.75, 0.74] : [0.24, 0.15, 0.09]);
    this.slab(metal, w0, h0, w1, h0 + f, -deep, -deep + 0.05); this.slab(metal, w0, h1 - f, w1, h1, -deep, -deep + 0.05);
    for (let i = 0; i <= panes; i++) { const a = w0 + ((w1 - w0 - f) * i) / panes; this.slab(metal, a, h0, a + f, h1, -deep, -deep + 0.05); }
    if (bars) { metal.color(DARK); for (let a = w0 + 0.12; a < w1; a += 0.14) this.rect(metal, a, h0, a + 0.018, h1, -0.03); for (let y = h0 + 0.3; y < h1; y += 0.42) this.rect(metal, w0, y, w1, y + 0.02, -0.028); }
    if (shade && !lite) { trim.color(0.8, 0.79, 0.77); this.slab(trim, w0 - 0.18, h1 + 0.06, w1 + 0.18, h1 + 0.14, 0, 0.5); }
  }
}
const faces = (k, w, d) => ({
  front: new Face(k, [-w / 2, 0, 0], [1, 0, 0], [0, 0, 1]), back: new Face(k, [w / 2, 0, -d], [-1, 0, 0], [0, 0, -1]),
  left: new Face(k, [-w / 2, 0, -d], [0, 0, 1], [-1, 0, 0]), right: new Face(k, [w / 2, 0, 0], [0, 0, -1], [1, 0, 0]),
});
function roof(k, w, d, h, { tanks = 1, stair = true, dish = true } = {}) {
  const { wall, trim, metal, r } = k;
  trim.color(0.55, 0.53, 0.5).quad([-w / 2, h, 0], [w / 2, h, 0], [w / 2, h, -d], [-w / 2, h, -d]);
  const t = 0.18, p = 1.0; wall.color(WHITE); // parapet
  wall.box(-w / 2, h, -t, w / 2, h + p, 0, 'y'); wall.box(-w / 2, h, -d, w / 2, h + p, -d + t, 'y'); wall.box(-w / 2, h, -d, -w / 2 + t, h + p, 0, 'y'); wall.box(w / 2 - t, h, -d, w / 2, h + p, 0, 'y');
  if (stair) { const x = r.range(-w / 2 + 2.4, w / 2 - 2.4); wall.box(x - 1.6, h, -d + 0.8, x + 1.6, h + 2.7, -d + 4.4, 'y'); trim.color(0.7).box(x - 1.9, h + 2.7, -d + 0.5, x + 1.9, h + 2.85, -d + 4.9); }
  for (let i = 0; i < tanks; i++) { // black plastic water tank on a stand
    const x = r.range(-w / 2 + 1.5, w / 2 - 1.5), z = -r.range(1.6, d - 1.8), y = h + 0.9;
    metal.color(0.03).tube([x, y, z], [x, y + 1.25, z], 0.62, 0.62, 16); metal.tube([x, y + 1.25, z], [x, y + 1.5, z], 0.62, 0.22, 16, true);
    trim.color(0.6).box(x - 0.7, h, z - 0.7, x + 0.7, y, z + 0.7);
  }
  if (dish) { const x = r.range(-w / 2 + 1, w / 2 - 1), z = -r.range(0.8, 2); metal.color(0.5).tube([x, h, z], [x, h + 1.6, z], 0.03, 0.03, 6); metal.color(0.75).tube([x, h + 1.5, z], [x + 0.1, h + 1.62, z + 0.14], 0.02, 0.42, 16); }
}
function ac(k, f, a, y) { // outdoor unit on a wall bracket
  const { metal } = k; metal.color(0.78, 0.78, 0.75); f.slab(metal, a, y, a + 0.82, y + 0.58, 0.12, 0.42);
  metal.color(0.12); const c = f.pt(a + 0.34, y + 0.29, 0.425), e = f.pt(a + 0.34, y + 0.29, 0.43); metal.tube(c, e, 0.22, 0.22, 14, true); metal.color(0.7); f.slab(metal, a + 0.2, y - 0.06, a + 0.24, y, 0, 0.42); f.slab(metal, a + 0.6, y - 0.06, a + 0.64, y, 0, 0.42);
}
function shopfront(k, f, w, h, { rowBase = 0, bays } = {}) {
  const { wall, trim, glass, metal, sign, shut, r } = k, n = bays ?? Math.max(2, Math.round(w / 3.6)), b = w / n;
  for (let i = 0; i < n; i++) {
    const a0 = i * b, a1 = a0 + b, p = 0.22, top = h - 1.0, type = r();
    f.rect(wall, a0, 0, a0 + p, h); f.rect(wall, a1 - p, 0, a1, h);
    const q = (a, y, z) => f.pt(a, y, z), deep = 0.5;
    wall.quad(q(a0 + p, 0, 0), q(a0 + p, 0, -deep), q(a0 + p, top, -deep), q(a0 + p, top, 0)); wall.quad(q(a1 - p, 0, -deep), q(a1 - p, 0, 0), q(a1 - p, top, 0), q(a1 - p, top, -deep));
    trim.color(0.7); f.slab(trim, a0 + p, 0, a1 - p, 0.32, -deep, 0.25);
    if (type < 0.34) f.rect(shut, a0 + p, 0.32, a1 - p, top, -deep + 0.02);
    else {
      glass.color(r(), type < 0.7 ? 1 : 0.8, 0); f.rect(glass, a0 + p, 0.32, a1 - p, top, -deep + 0.02, [[a0, 0], [a1, 0], [a1, top], [a0, top]]);
      metal.color(STEEL); for (const a of [a0 + p, (a0 + a1) / 2, a1 - p - 0.05]) f.slab(metal, a, 0.32, a + 0.05, top, -deep, -deep + 0.07);
      metal.color(0.4); f.slab(metal, a0 + p, 0.32, a1 - p, 0.42, -deep, -deep + 0.07);
    }
    const row = rowBase + Math.floor(r() * 16);
    f.slab(metal.color(0.1), a0 + 0.06, top - 0.02, a1 - 0.06, h - 0.02, 0.0, 0.2); f.rect(sign, a0 + 0.1, top + 0.03, a1 - 0.1, h - 0.07, 0.206, signUv(row % 16, 0, Math.min(1, b / 5.6)));
    f.rect(wall, a0 + p, top, a1 - p, h);
  }
  trim.color(0.72); f.slab(trim, -0.1, h, w + 0.1, h + 0.12, 0, 0.9);
}
function sideWalls(k, F, d, h0, floors, fh) {
  for (const f of [F.left, F.right]) {
    if (h0 > 0) f.rect(k.wall, 0, 0, d, h0);
    const n = Math.max(1, Math.round(d / 4.2)), b = d / n;
    for (let j = 0; j < floors; j++) for (let i = 0; i < n; i++) { const y = h0 + j * fh, a = i * b; if (k.r.chance(0.72)) { f.window(a, y, a + b, y + fh, a + b / 2 - 0.6, y + 0.95, a + b / 2 + 0.6, y + 2.25, { bars: k.r.chance(0.5) }); if (k.r.chance(0.3)) ac(k, f, a + b / 2 + 0.7, y + 0.3); } else f.rect(k.wall, a, y, a + b, y + fh); }
  }
  F.back.rect(k.wall, 0, 0, F.w, h0 + floors * fh);
  // drain pipes
  k.metal.color(0.6, 0.59, 0.56); for (const f of [F.left, F.right]) { const a = f.pt(0.5, 0, 0.08), b = f.pt(0.5, h0 + floors * fh, 0.08); k.metal.tube(a, b, 0.05, 0.05, 6); }
}

function shopHouse(seed, w, d, floors) {
  const k = new Kit(seed), F = faces(k, w, d), { r } = k, g = 3.7, fh = 3.15; F.w = w;
  shopfront(k, F.front, w, g);
  const style = Math.floor(r() * 3), n = Math.max(2, Math.round(w / 3.3)), b = w / n;
  for (let j = 0; j < floors; j++) {
    const y = g + j * fh;
    for (let i = 0; i < n; i++) {
      const a = i * b, balcony = style === 0 ? i % 2 === 0 : style === 1 ? true : j % 2 === i % 2, f = F.front;
      if (balcony) {
        f.window(a, y, a + b, y + fh, a + 0.35, y + 0.08, a + b - 0.5, y + 2.25, { shade: false, panes: 3 });
        k.trim.color(0.78); f.slab(k.trim, a + 0.05, y - 0.02, a + b - 0.05, y + 0.12, 0, 1.15);
        if (r.chance(0.55)) { k.metal.color(r.chance(0.5) ? DARK : STEEL); if (!k.lite) for (let q = a + 0.1; q < a + b - 0.1; q += 0.13) f.rect(k.metal, q, y + 0.12, q + 0.02, y + 1.05, 1.1); f.slab(k.metal, a + 0.05, y + 1.03, a + b - 0.05, y + 1.09, 1.07, 1.13); }
        else { k.wall.color(WHITE); f.slab(k.wall, a + 0.05, y + 0.12, a + b - 0.05, y + 0.98, 1.05, 1.15); }
        if (r.chance(0.4)) { // washing on the balcony line
          for (let q = a + 0.5; q < a + b - 0.8; q += 0.55) { k.metal.color(r.range(0.2, 0.9), r.range(0.15, 0.8), r.range(0.15, 0.8)); f.rect(k.metal, q, y + 1.25, q + 0.42, y + 1.95, 0.9); }
        }
      } else f.window(a, y, a + b, y + fh, a + b / 2 - 0.8, y + 0.95, a + b / 2 + 0.8, y + 2.3, { bars: r.chance(0.6) });
      if (r.chance(0.3)) ac(k, f, a + b - 0.95, y + 2.35);
    }
  }
  sideWalls(k, F, d, g, floors, fh); const h = g + floors * fh; roof(k, w, d, h, { tanks: 1 + Math.floor(r() * 2) });
  if (r.chance(0.55)) { // hoarding on the roof
    const s = Math.min(w - 1, 8); k.metal.color(0.3); for (let x = -s / 2; x <= s / 2; x += s / 4) { k.metal.tube([x, h, -0.6], [x, h + 4.1, -0.6], 0.05, 0.05, 6); k.metal.tube([x, h, -2.4], [x, h + 3, -0.6], 0.035, 0.035, 5); }
    F.front.rect(k.sign, w / 2 - s / 2, h + 1.3, w / 2 + s / 2, h + 1.3 + s / 3.2, -0.5, signUv(24 + Math.floor(r() * 8)));
  }
  return { parts: k.parts(), w, d, h };
}
function apartment(seed, w, d, floors) {
  const k = new Kit(seed), F = faces(k, w, d), { r } = k, g = 3.4, fh = 3.05; F.w = w;
  k.trim.color(0.5); for (let a = 0; a <= w - 0.6; a += (w - 0.6) / 5) F.front.slab(k.trim, a, 0, a + 0.6, g, -0.6, 0); // stilt parking
  k.trim.color(0.3).quad([-w / 2, 0.02, 0], [w / 2, 0.02, 0], [w / 2, 0.02, -d], [-w / 2, 0.02, -d]); k.trim.color(0.35).quad([-w / 2, 0, -5], [w / 2, 0, -5], [w / 2, g, -5], [-w / 2, g, -5]);
  k.trim.color(0.5).quad([-w / 2, g, -5], [w / 2, g, -5], [w / 2, g, 0], [-w / 2, g, 0]);
  const n = Math.max(3, Math.round(w / 3.6)), b = w / n;
  for (const f of [F.front, F.back]) for (let j = 0; j < floors; j++) for (let i = 0; i < n; i++) {
    const y = g + j * fh, a = i * b;
    if (i % 3 !== 1) {
      f.window(a, y, a + b, y + fh, a + 0.4, y + 0.08, a + b - 0.4, y + 2.3, { shade: false, panes: 3 });
      k.trim.color(0.82); f.slab(k.trim, a + 0.1, y - 0.03, a + b - 0.1, y + 0.13, 0, 1.4); k.glass.color(r(), 0.2, 0.55); k.metal.color(STEEL); f.slab(k.metal, a + 0.1, y + 1.08, a + b - 0.1, y + 1.13, 1.32, 1.38);
      if (seed % 2) f.rect(k.glass, a + 0.12, y + 0.14, a + b - 0.12, y + 1.08, 1.35); else for (let q = a + 0.12; q < a + b - 0.12; q += 0.13) f.rect(k.metal, q, y + 0.13, q + 0.02, y + 1.08, 1.35);
      k.wall.color(WHITE); f.slab(k.wall, a + 0.02, y, a + 0.14, y + fh, 0, 1.4);
    } else { f.window(a, y, a + b, y + fh, a + b / 2 - 0.75, y + 0.95, a + b / 2 + 0.75, y + 2.3, {}); if (r.chance(0.5)) ac(k, f, a + b / 2 - 0.4, y + 0.2); }
  }
  for (const f of [F.left, F.right]) { const m = Math.round(d / 4), c = d / m; for (let j = 0; j < floors; j++) for (let i = 0; i < m; i++) f.window(i * c, g + j * fh, (i + 1) * c, g + (j + 1) * fh, i * c + c / 2 - 0.6, g + j * fh + 1, i * c + c / 2 + 0.6, g + j * fh + 2.3, {}); }
  roof(k, w, d, g + floors * fh, { tanks: 3 });
  return { parts: k.parts(), w, d, h: g + floors * fh };
}
function glassOffice(seed, w, d, floors) {
  const k = new Kit(seed), F = faces(k, w, d), { r } = k, fh = 3.9, h = floors * fh, tint = r.range(0.45, 0.9), pw = 1.5;
  const bands = r.chance(0.5);
  for (const f of [F.front, F.back, F.left, F.right]) {
    const L = f === F.front || f === F.back ? w : d, n = Math.round(L / pw), p = L / n;
    for (let j = 0; j < floors; j++) {
      const y = j * fh, sp = bands ? 1.25 : 0.55;
      if (bands) { k.wall.color(WHITE); f.rect(k.wall, 0, y, L, y + sp, 0.08); k.trim.color(0.7); f.slab(k.trim, 0, y + sp - 0.06, L, y + sp, 0, 0.14); f.slab(k.trim, 0, y, L, y + 0.05, 0, 0.14); }
      else { k.glass.color(0.5, 1, 0.98); f.rect(k.glass, 0, y, L, y + sp, 0, [[0, y], [L, y], [L, y + sp], [0, y + sp]]); }
      // a few panels at a slightly different angle to the sky make the reflections break up
      for (let i = 0; i < n; i += 2) { k.glass.color(r(), 1, tint + r.range(-0.06, 0.06)); const z = r.range(-0.012, 0.012); f.k.glass.quad(f.pt(i * p, y + sp, z), f.pt(Math.min(n, i + 2) * p, y + sp, -z), f.pt(Math.min(n, i + 2) * p, y + fh, r.range(-0.012, 0.012)), f.pt(i * p, y + fh, 0), [[i * p, y + sp], [(i + 2) * p, y + sp], [(i + 2) * p, y + fh], [i * p, y + fh]]); }
      k.metal.color(0.2, 0.21, 0.22); f.slab(k.metal, 0, y + sp - 0.03, L, y + sp + 0.03, 0, 0.07);
    }
    k.metal.color(0.28, 0.29, 0.3); for (let i = 0; i <= n; i++) f.slab(k.metal, i * p - 0.03, 0, i * p + 0.03, h, 0, i % 4 === 0 ? 0.2 : 0.08);
  }
  k.trim.color(0.8); k.trim.box(-3.4, 3.4, 0, 3.4, 3.7, 3.6); k.metal.color(STEEL); for (const x of [-3, 3]) k.metal.tube([x, 0, 3.2], [x, 3.4, 3.2], 0.12, 0.12, 12);
  roof(k, w, d, h, { tanks: 0, stair: true, dish: false });
  k.metal.color(0.6); for (let i = 0; i < 5; i++) { const x = r.range(-w / 2 + 2, w / 2 - 4), z = -r.range(3, d - 3); k.metal.box(x, h, z - 1.4, x + 2.6, h + 1.9, z + 1.4, 'y'); k.metal.color(0.1).tube([x + 1.3, h + 1.9, z], [x + 1.3, h + 1.95, z], 0.8, 0.8, 16, true); k.metal.color(0.6); }
  const s = Math.min(10, w * 0.5); F.front.rect(k.sign, w / 2 - s / 2, h + 0.1, w / 2 + s / 2, h + 0.1 + s / 9, 0.12, signUv(16 + Math.floor(r() * 8)));
  return { parts: k.parts(), w, d, h };
}
function factory(seed, w, d) {
  const k = new Kit(seed), F = faces(k, w, d), { r } = k, h = 8; F.w = w;
  for (const f of [F.front, F.back, F.left, F.right]) {
    const L = f === F.front || f === F.back ? w : d, n = Math.round(L / 5), b = L / n;
    for (let i = 0; i < n; i++) { if (f === F.front && i === 1) { f.rect(k.shut, i * b, 0, (i + 1) * b, 4.6, 0.02); f.rect(k.wall, i * b, 4.6, (i + 1) * b, h); } else f.window(i * b, 0, (i + 1) * b, h, i * b + 0.8, 4.4, (i + 1) * b - 0.8, 6, { kind: 0.9, shade: false, panes: 4 }); k.trim.color(0.7); f.slab(k.trim, i * b - 0.2, 0, i * b + 0.2, h, 0, 0.25); }
  }
  // saw-tooth sheet roof
  const t = Math.round(d / 7), c = d / t; for (let i = 0; i < t; i++) { const z0 = -i * c, z1 = z0 - c; k.shut.quad([-w / 2, h, z0], [w / 2, h, z0], [w / 2, h + 2.4, z1], [-w / 2, h + 2.4, z1]); k.wall.color(0.8).quad([w / 2, h, z1], [-w / 2, h, z1], [-w / 2, h + 2.4, z1], [w / 2, h + 2.4, z1]); for (const [x, q] of [[-w / 2, 1], [w / 2, 0]]) { const a = [x, h, z0], b2 = [x, h, z1], e = [x, h + 2.4, z1]; q ? k.wall.quad(b2, a, a, e) : k.wall.quad(a, b2, e, a); } }
  k.metal.color(0.5); const x = r.range(-w / 3, w / 3); k.metal.tube([x, h, -d + 2], [x, h + 9, -d + 2], 0.4, 0.32, 14);
  F.front.rect(k.sign, w * 0.3, 6.6, w * 0.7, 6.6 + w * 0.4 / 8, 0.3, signUv(16 + Math.floor(r() * 8)));
  return { parts: k.parts(), w, d, h: h + 2.4 };
}
function house(seed, w, d, floors) {
  const k = new Kit(seed), F = faces(k, w, d), { r } = k, fh = 3.1; F.w = w; const n = Math.max(2, Math.round(w / 3.8)), b = w / n;
  for (let j = 0; j < floors; j++) for (let i = 0; i < n; i++) {
    const y = j * fh, a = i * b, f = F.front;
    if (i === j % n) { f.window(a, y, a + b, y + fh, a + 0.5, y + 0.08, a + b - 0.5, y + 2.25, { shade: j === 0, panes: 3 }); if (j) { k.trim.color(0.8); f.slab(k.trim, a - 0.2, y - 0.05, a + b + 0.2, y + 0.12, 0, 1.6); k.wall.color(WHITE); f.slab(k.wall, a - 0.2, y + 0.12, a + b + 0.2, y + 0.95, 1.48, 1.6); } }
    else f.window(a, y, a + b, y + fh, a + b / 2 - 0.75, y + 0.95, a + b / 2 + 0.75, y + 2.3, { bars: true });
  }
  sideWalls(k, F, d, 0, floors, fh); roof(k, w, d, floors * fh, {});
  return { parts: k.parts(), w, d, h: floors * fh };
}
/** Each building in full, or as the light version used further away. */
export function buildingTypes(lite = false) {
  LITE = lite;
  return {
    shop: [shopHouse(1, 11, 13, 2), shopHouse(2, 9, 12, 3), shopHouse(3, 14, 14, 3), shopHouse(4, 8, 11, 2), shopHouse(5, 16, 15, 4), shopHouse(6, 12, 13, 1)],
    flats: [apartment(11, 22, 14, 5), apartment(12, 26, 15, 9), apartment(13, 18, 14, 12)],
    office: [glassOffice(21, 32, 22, 6), glassOffice(22, 40, 24, 9), glassOffice(23, 26, 20, 5), glassOffice(24, 30, 26, 13)],
    factory: [factory(31, 34, 28), factory(32, 46, 35)],
    house: [house(41, 9, 11, 2), house(42, 11, 12, 3), house(43, 8, 10, 1)],
  };
}
// Paint colours seen on local buildings; most are pale, a few are loud.
export const PAINTS = ['#e9e4d6', '#e8d9b4', '#f0ece2', '#d9c7a3', '#e4bfa0', '#cfd8d3', '#f3e3a6', '#dfa98a', '#c9d6c0', '#e7cfc7', '#bfcad6', '#f1efe9', '#d6a35c', '#b9d0c9', '#e6e6e4', '#c98f6c'].map((c) => new THREE.Color(c));
