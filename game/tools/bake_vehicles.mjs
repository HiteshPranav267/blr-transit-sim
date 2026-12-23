// Turn the downloaded vehicle models into small instancing-friendly GLBs.
//   node tools/bake_vehicles.mjs <folder with source .glb files> [name ...]
// Each output has meshes  solid0/glass0 (close) and solid1/glass1 (far). Material values are baked
// into vertex attributes: COLOR_0 = colour + paint mask, _RM = roughness, metalness, light type.
// Axes: x forward, y up, wheels on y=0, metres.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const [src, ...only] = process.argv.slice(2);
const out = new URL('../public/models/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

const HEAD = 1, TAIL = 2, BLINK = 3;
const std = [
  [/HEADLIGHT_BLACKPLASTIC/, { rgb: [0.02, 0.02, 0.02], r: 0.7, m: 0 }], // the Swift's tyres use this too
  [/glass|kaca|steklo/i, { glass: true, rgb: [0.02, 0.025, 0.028], r: 0.05, m: 0 }],
  [/WHEEL_CHROME/, { r: 0.85, m: 0 }],
  [/WHEEL_BLACK_MAT/, { r: 0.35, m: 0.9 }],
  [/rubber|rezina|shina|WHEEL_BLACKPLASTIC/i, { rgb: [0.018, 0.018, 0.018], r: 0.85, m: 0 }],
  [/brakelights|rearlights_red|taillight|tail/i, { rgb: [0.35, 0.01, 0.01], r: 0.15, m: 0, e: TAIL }],
  [/front_lamps|headlight|lamp|bulb|^light$/i, { rgb: [0.8, 0.8, 0.78], r: 0.12, m: 0.4, e: HEAD }],
  [/blink|orrange/i, { rgb: [0.7, 0.2, 0.02], r: 0.2, m: 0, e: BLINK }],
  [/chrome|mirror/i, { r: 0.12, m: 1 }],
  [/plastic|gapfill/i, { r: 0.55, m: 0 }],
];
const V = {
  swift: { len: 3.86, yaw: 0, paint: /Pearl_Ablaze/, drop: /Interior|BREAKS|Philippine|DEFOGER/, tris: 26000 },
  duster: { len: 4.36, yaw: 0, paint: /varnish/, tris: 20000 },
  tucson: { len: 4.48, yaw: 0, paint: /varnish/, tris: 20000 },
  logan: { len: 4.25, yaw: 0, paintTex: /Kuzov/, tris: 18000 },
  van: { len: 4.7, yaw: 0, paint: /^Body$/, tris: 14000 },
  townbus: { len: 11.8, yaw: 0, tris: 24000 },
  coach: { len: 12, yaw: 0, paint: /putih|bodi3/, drop: /^inter$/, tris: 22000 },
  tata: { len: 8.2, yaw: 0, tris: 15000 },
  scooter1: { len: 1.8, yaw: 0, drop: /Socle/, tris: 3600 },
  scooter2: { len: 1.8, yaw: 0, paint: /^material$/, tris: 12000 },
  ...Object.fromEntries([...Array(9)].map((_, i) => [`pack${i}`, { file: 'pack', cluster: i, len: 4, yaw: 0, tris: 9000, paintTex: /^Body/ }])),
};
try { Object.entries(JSON.parse(fs.readFileSync(new URL('./vehicles.json', import.meta.url)))).forEach(([k, o]) => Object.assign(V[k] ?? {}, o)); } catch {}

const mul = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const rot = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

async function bake(name, cfg) {
  const doc = await io.read(path.join(src, `${cfg.file ?? name}.glb`));
  let nodes = [];
  doc.getRoot().listScenes()[0].traverse((n) => { if (n.getMesh()) nodes.push(n); });
  if (cfg.cluster != null) { // the pack stands in a ring: split it by angle
    const c = nodes.map((n) => {
      let a = [0, 0, 0], k = 0; const m = n.getWorldMatrix();
      for (const p of n.getMesh().listPrimitives()) { const q = p.getAttribute('POSITION'); for (let i = 0; i < q.getCount(); i += 9) { const v = mul(m, q.getElement(i, [])); a = a.map((x, j) => x + v[j]); k++; } }
      return a.map((x) => x / k);
    });
    const groups = [];
    c.forEach((p, i) => { let g = groups.find((g) => Math.hypot(g.c[0] - p[0], g.c[2] - p[2]) < (cfg.join ?? 2.75)); if (!g) groups.push(g = { c: p, n: [] }); g.n.push(nodes[i]); });
    const real = groups.filter((g) => g.n.length > 3).sort((a, b) => Math.atan2(a.c[2], a.c[0]) - Math.atan2(b.c[2], b.c[0]));
    if (!real[cfg.cluster]) return null;
    nodes = real[cfg.cluster].n; cfg.yaw += Math.atan2(real[cfg.cluster].c[2], real[cfg.cluster].c[0]);
  }
  // Gather triangles per material, in world space.
  const mats = new Map();
  for (const n of nodes) {
    const m = n.getWorldMatrix();
    for (const p of n.getMesh().listPrimitives()) {
      const mat = p.getMaterial(), mn = mat?.getName() ?? '';
      if (cfg.drop?.test(mn)) continue;
      if (!mats.has(mat)) mats.set(mat, { mat, pos: [], nor: [], uv: [], idx: [] });
      const g = mats.get(mat), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), base = g.pos.length / 3;
      for (let i = 0; i < P.getCount(); i++) {
        g.pos.push(...mul(m, P.getElement(i, []))); g.nor.push(...(N ? norm(rot(m, N.getElement(i, []))) : [0, 1, 0]));
        g.uv.push(...(U ? U.getElement(i, []) : [0, 0]));
      }
      const I = p.getIndices(), det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
      const count = I ? I.getCount() : P.getCount();
      for (let i = 0; i < count; i += 3) { const t = [0, 1, 2].map((k) => base + (I ? I.getScalar(i + k) : i + k)); if (det < 0) t.reverse(); g.idx.push(...t); }
    }
  }
  if (cfg.pca) { // parked at an angle: line its long axis up with x first
    let n = 0, mx = 0, mz = 0, xx = 0, zz = 0, xz = 0;
    for (const g of mats.values()) for (let i = 0; i < g.pos.length; i += 3) { n++; mx += g.pos[i]; mz += g.pos[i + 2]; }
    mx /= n; mz /= n;
    for (const g of mats.values()) for (let i = 0; i < g.pos.length; i += 3) { const x = g.pos[i] - mx, z = g.pos[i + 2] - mz; xx += x * x; zz += z * z; xz += x * z; }
    cfg.yaw += 0.5 * Math.atan2(2 * xz, xx - zz);
  }
  // Fit: turn, scale to length, drop to the ground, centre.
  const cy = Math.cos(cfg.yaw), sy = Math.sin(cfg.yaw);
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const g of mats.values()) for (let i = 0; i < g.pos.length; i += 3) {
    for (const a of [g.pos, g.nor]) { const x = a[i], z = a[i + 2]; a[i] = cy * x + sy * z; a[i + 2] = -sy * x + cy * z; }
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g.pos[i + k]); hi[k] = Math.max(hi[k], g.pos[i + k]); }
  }
  const s = cfg.len / (hi[0] - lo[0]);
  for (const g of mats.values()) for (let i = 0; i < g.pos.length; i += 3) {
    g.pos[i] = (g.pos[i] - (lo[0] + hi[0]) / 2) * s; g.pos[i + 1] = (g.pos[i + 1] - lo[1]) * s; g.pos[i + 2] = (g.pos[i + 2] - (lo[2] + hi[2]) / 2) * s;
  }
  if (process.env.INFO) for (const [m, g] of mats) { let a = [9, 9, 9], b = [-9, -9, -9]; g.pos.forEach((v, i) => { a[i % 3] = Math.min(a[i % 3], v); b[i % 3] = Math.max(b[i % 3], v); }); console.log(m?.getName(), g.idx.length / 3, a.map((v, i) => `${v.toFixed(2)}..${b[i].toFixed(2)}`).join(' ')); }
  // Texture atlas: one cell per texture, plus a white one for plain materials.
  const texs = [...new Set([...mats.keys()].map((m) => m?.getBaseColorTexture()).filter(Boolean))];
  const grid = Math.ceil(Math.sqrt(texs.length + 1)), cell = texs.length > 3 ? 682 : 1024, size = grid * cell;
  let atlas = null;
  if (texs.length) {
    const parts = await Promise.all(texs.map(async (t, i) => {
      const { data } = await sharp(Buffer.from(t.getImage())).resize(cell, cell, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const isPaint = cfg.paintTex && [...mats.keys()].some((m) => m?.getBaseColorTexture() === t && cfg.paintTex.test(m.getName()));
      // How bright is this body's own paint? Used to take the colour out but keep dirt and shading.
      const hist = new Uint32Array(256); let sat = 0;
      if (isPaint) for (let q = 0; q < data.length; q += 3) { const mx = Math.max(data[q], data[q + 1], data[q + 2]); if (mx - Math.min(data[q], data[q + 1], data[q + 2]) > 30) { hist[mx]++; sat++; } }
      let ref = 255; for (let k = sat; ref > 40 && k > sat * 0.85; ref--) k -= hist[ref];
      for (let q = 0; q < data.length; q += 3) {
        let [r, g, b] = [data[q], data[q + 1], data[q + 2]];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if (isPaint && mx - mn > mx * 0.22 && mx > 24) { const l = Math.min(255, (mx / ref) * 240); r = g = b = l; } // painted panel: keep the shading only
        else if (cfg.hue === 'blue' && mx - mn > 60 && r === mx) { const l = g / 255; r = 20 + 60 * l; b = mx * 0.72; g = 60 + 80 * l; }
        data[q] = r; data[q + 1] = g; data[q + 2] = b;
      }
      return { input: data, raw: { width: cell, height: cell, channels: 3 }, left: (i % grid) * cell, top: Math.floor(i / grid) * cell };
    }));
    atlas = await sharp({ create: { width: size, height: size, channels: 3, background: '#fff' } }).composite(parts).jpeg({ quality: 88 }).toBuffer();
  }
  const total = [...mats.values()].reduce((a, g) => a + g.idx.length / 3, 0);
  const res = new Document(), buf = res.createBuffer(), scene = res.createScene();
  const matl = res.createMaterial('v');
  if (atlas) matl.setBaseColorTexture(res.createTexture('atlas').setImage(new Uint8Array(atlas)).setMimeType('image/jpeg'));
  const report = [];
  for (const [lod, want] of [[0, cfg.tris], [1, Math.min(2600, cfg.tris / 4)]]) {
    const acc = { solid: { p: [], n: [], u: [], c: [], r: [], i: [] }, glass: { p: [], n: [], u: [], c: [], r: [], i: [] } };
    for (const [mat, g] of mats) {
      const mn = mat?.getName() ?? '';
      const rule = std.find(([re]) => re.test(mn))?.[1] ?? {};
      const f = mat?.getBaseColorFactor() ?? [0.5, 0.5, 0.5, 1];
      const tex = rule.glass ? null : mat?.getBaseColorTexture(), ti = tex ? texs.indexOf(tex) : texs.length;
      const paint = cfg.paint?.test(mn), pt = cfg.paintTex?.test(mn);
      const isGlass = rule.glass || (mat?.getAlphaMode() === 'BLEND' && !tex);
      const rgb = paint ? [1, 1, 1] : cfg.recolor?.[mn] ?? (tex ? f.slice(0, 3) : rule.rgb ?? f.slice(0, 3));
      const r = paint || pt ? 0.28 : rule.r ?? Math.max(0.25, mat?.getRoughnessFactor() ?? 0.6), me = paint || pt ? 0.15 : rule.m ?? Math.min(0.9, (mat?.getMetallicFactor() ?? 0) * (tex ? 0 : 1));
      const target = Math.max(12, Math.floor((g.idx.length / 3) * Math.min(1, want / total)) * 3);
      let idx = new Uint32Array(g.idx);
      const pos = new Float32Array(g.pos), nor = new Float32Array(g.nor);
      if (idx.length > target) {
        // meshopt joins vertices that share a position, so split normals do not stop it
        const err = lod ? 0.08 : 0.012;
        [idx] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, nor, 3, [0.3, 0.3, 0.3], null, target, err, []);
        if (lod && idx.length > target * 1.6) [idx] = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target, 0.15);
      }
      const a = isGlass ? acc.glass : acc.solid, map = new Map();
      for (const v of idx) {
        if (!map.has(v)) {
          map.set(v, a.p.length / 3);
          a.p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); a.n.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]);
          const fr = (x) => { const y = x - Math.floor(x); return x === 1 ? 1 : y; };
          const u = tex ? [0.002 + 0.996 * fr(g.uv[v * 2]), 0.002 + 0.996 * fr(g.uv[v * 2 + 1])] : [0.5, 0.5];
          a.u.push(((ti % grid) + u[0]) / grid, (Math.floor(ti / grid) + u[1]) / grid);
          a.c.push(...rgb.map((x) => Math.round(Math.min(1, x) * 255)), paint ? 255 : pt ? 128 : 0);
          a.r.push(Math.round(r * 255), Math.round(me * 255), (rule.e ?? 0) * 60, 0);
        }
        a.i.push(map.get(v));
      }
    }
    for (const k of ['solid', 'glass']) {
      const a = acc[k]; if (!a.i.length) continue;
      const A = (arr, type, n = false) => res.createAccessor().setArray(arr).setType(type).setNormalized(n).setBuffer(buf);
      const prim = res.createPrimitive().setMaterial(matl).setIndices(A(new Uint32Array(a.i), 'SCALAR'))
        .setAttribute('POSITION', A(new Float32Array(a.p), 'VEC3')).setAttribute('NORMAL', A(new Float32Array(a.n), 'VEC3'))
        .setAttribute('TEXCOORD_0', A(new Float32Array(a.u), 'VEC2')).setAttribute('COLOR_0', A(new Uint8Array(a.c), 'VEC4', true)).setAttribute('_RM', A(new Uint8Array(a.r), 'VEC4', true));
      scene.addChild(res.createNode(k + lod).setMesh(res.createMesh(k + lod).addPrimitive(prim)));
      report.push(`${k}${lod} ${(a.i.length / 3) | 0}`);
    }
  }
  const glb = await io.writeBinary(res); fs.writeFileSync(new URL(`${name}.glb`, out), glb);
  return `${name}: ${report.join(', ')} tris, ${(glb.length / 1024) | 0} KB, ${[0, 1, 2].map((k) => ((hi[k] - lo[k]) * s).toFixed(2)).join(' x ')} m`;
}
const names = only.length ? only : Object.keys(V);
for (const r of await Promise.all(names.map((n) => bake(n, V[n]).catch((e) => `${n} FAILED ${e.stack}`)))) console.log(r);
