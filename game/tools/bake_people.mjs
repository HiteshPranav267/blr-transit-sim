// Rocketbox avatars -> skinned meshes ready for GPU instancing.
//   node tools/bake_people.mjs <folder holding Male_Adult_08/, ..., anim/>
// Each person becomes one .bin (two detail levels + a table of bone matrices for every animation
// frame) and one .webp. In the texture, alpha marks clothes (1) and skin (0.7), or cuts out hair.
import fs from 'node:fs';
import sharp from 'sharp';
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
globalThis.window = globalThis;
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }) };
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
await MeshoptSimplifier.ready;

const D = process.argv[2], out = new URL('../public/people/', import.meta.url), L = new FBXLoader();
fs.mkdirSync(out, { recursive: true });
const load = (f) => { const b = fs.readFileSync(`${D}/${f}`); return L.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const clip = Object.fromEntries(['f_idle_neutral_02', 'f_walk_neutral', 'm_cell_phone_textmessage', 'm_idle_neutral_01', 'm_sit_chair_breathe_01', 'm_walk_neutral'].map((n) => [n, load(`anim/${n}.max.fbx`).animations[0]]));
const PEOPLE = { Male_Adult_08: 0.74, Female_Adult_08: 0.78, Male_Adult_02: 0.7, Female_Adult_05: 0.8, Male_Adult_15: 0.86, Female_Adult_06: 0.8, Male_Adult_10: 0.72, Male_Adult_14: 0.7, Female_Adult_03: 0.76 };

// Fingers and face follow the hand and head: far fewer bones, no visible difference at this distance.
const keepBone = (n) => /^Bip01(_(Pelvis|Spine\d?|Neck|Head|[LR]_(Clavicle|UpperArm|Forearm|Hand|Thigh|Calf|Foot|Toe0)))?$/.test(n);

async function person(name, skin) {
  const obj = load(`${name}/${name}.fbx`), mesh = obj.getObjectByProperty('type', 'SkinnedMesh'), g = mesh.geometry, male = name.startsWith('M');
  const bones = mesh.skeleton.bones, owner = bones.map((b) => { let q = b; while (q && !keepBone(q.name)) q = q.parent; return bones.indexOf(q ?? bones[0]); });
  const used = [...new Set(owner)].sort((a, b) => a - b), slot = new Map(used.map((b, i) => [b, i]));
  // ---- geometry: weld, move texture coordinates into the atlas ----
  const mats = [].concat(mesh.material).map((m) => m.name), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const rect = (n) => (/head/.test(n) ? [1024, 0, 512] : /opacity/.test(n) ? [1024, 512, 512] : [0, 0, 1024]);
  const v = { p: [], n: [], u: [], b: [], w: [] }, idx = [], map = new Map();
  for (const gr of g.groups) for (let i = gr.start; i < gr.start + gr.count; i++) {
    const [x0, y0, s] = rect(mats[gr.materialIndex]), fr = (t) => Math.min(0.999, Math.max(0.001, t - Math.floor(t)));
    const u = [(x0 + fr(U.getX(i)) * s) / 1536, (y0 + (1 - fr(U.getY(i))) * s) / 1024];
    const key = [P.getX(i).toFixed(2), P.getY(i).toFixed(2), P.getZ(i).toFixed(2), N.getX(i).toFixed(1), N.getY(i).toFixed(1), N.getZ(i).toFixed(1), u[0].toFixed(4), u[1].toFixed(4)].join();
    if (!map.has(key)) {
      map.set(key, v.p.length / 3); v.p.push(P.getX(i), P.getY(i), P.getZ(i)); v.n.push(N.getX(i), N.getY(i), N.getZ(i)); v.u.push(...u);
      const acc = new Map(); for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > 0) { const s2 = slot.get(owner[SI.getComponent(i, k)]); acc.set(s2, (acc.get(s2) ?? 0) + w); } }
      const top = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4), t = top.reduce((a, q) => a + q[1], 0) || 1; while (top.length < 4) top.push([0, 0]);
      v.b.push(...top.map((q) => q[0])); v.w.push(...top.map((q) => Math.round((q[1] / t) * 255)));
    }
    idx.push(map.get(key));
  }
  const pos = new Float32Array(v.p), I0 = new Uint32Array(idx), attr = new Float32Array((v.p.length / 3) * 5);
  for (let i = 0; i < v.p.length / 3; i++) attr.set([v.n[i * 3], v.n[i * 3 + 1], v.n[i * 3 + 2], v.u[i * 2] * 2, v.u[i * 2 + 1] * 2], i * 5);
  const simp = (n, e) => MeshoptSimplifier.simplifyWithAttributes(I0, pos, 3, attr, 5, [0.4, 0.4, 0.4, 1, 1], null, n * 3, e, [])[0];
  const lods = [simp(4200, 0.03), simp(900, 0.25)];
  // ---- animation: bone matrices for each sampled frame ----
  const mixer = new THREE.AnimationMixer(obj), rows = [], clips = {};
  const turn = new THREE.Matrix4().set(0, 0, 0.01, 0, 0, 0.01, 0, 0, -0.01, 0, 0, 0, 0, 0, 0, 1); // face +x, metres
  const sample = (label, c, t0, t1, fps, { still = false, pose } = {}) => {
    mixer.stopAllAction(); const a = mixer.clipAction(c); a.play(); const n = Math.max(1, Math.round((t1 - t0) * fps)); clips[label] = { row: rows.length, n, fps };
    for (let k = 0; k < n; k++) {
      mixer.setTime(t0 + k / fps); obj.updateMatrixWorld(true); pose?.(); obj.updateMatrixWorld(true);
      const pel = bones.find((b) => b.name === 'Bip01_Pelvis') ?? bones[0], o = new THREE.Vector3().setFromMatrixPosition(pel.matrixWorld), drift = new THREE.Matrix4().makeTranslation(-o.x, 0, -o.z);
      if (!still) rows.push(used.flatMap((b) => { const m = new THREE.Matrix4().multiplyMatrices(turn, drift).multiply(bones[b].matrixWorld).multiply(mesh.skeleton.boneInverses[b]).multiply(mesh.bindMatrix).elements; return [m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]]; }));
    }
  };
  const aim = (from, to, dir) => { // rotate a limb so it points along dir (figure faces +z here)
    const A = obj.getObjectByName(from), B = obj.getObjectByName(to); const a = new THREE.Vector3().setFromMatrixPosition(A.matrixWorld), b = new THREE.Vector3().setFromMatrixPosition(B.matrixWorld);
    const q = new THREE.Quaternion().setFromUnitVectors(b.sub(a).normalize(), new THREE.Vector3(...dir).normalize()), w = A.getWorldQuaternion(new THREE.Quaternion()).premultiply(q), pq = A.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    A.quaternion.copy(pq.multiply(w)); obj.updateMatrixWorld(true);
  };
  const W = clip[male ? 'm_walk_neutral' : 'f_walk_neutral'], Id = clip[male ? 'm_idle_neutral_01' : 'f_idle_neutral_02'], Ph = clip.m_cell_phone_textmessage, Si = clip.m_sit_chair_breathe_01;
  sample('walk', W, 0, W.duration, 30); sample('idle', Id, 0, 10, 6); sample('phone', Ph, 6, 16, 6); sample('sit', Si, 1, 1.1, 10);
  sample('ride', Si, 1, 1.1, 10, { pose: () => { for (const [s, x] of [['L', 1], ['R', -1]]) { aim(`Bip01_${s}_UpperArm`, `Bip01_${s}_Forearm`, [0.28 * x, -0.72, 0.62]); aim(`Bip01_${s}_Forearm`, `Bip01_${s}_Hand`, [0.02 * x, 0.02, 1]); aim(`Bip01_${s}_Thigh`, `Bip01_${s}_Calf`, [0.16 * x, -0.12, 1]); aim(`Bip01_${s}_Calf`, `Bip01_${s}_Foot`, [0, -1, 0.12]); } } });
  // ---- texture atlas ----
  const files = fs.readdirSync(`${D}/${name}`), f = (k) => { const n = files.find((x) => x.endsWith(`_${k}_color.png`)); return n && `${D}/${name}/${n}`; };
  const cell = async (k, s) => {
    if (!f(k)) return null; const px = await sharp(f(k)).resize(s, s).ensureAlpha().raw().toBuffer();
    if (k !== 'opacity') for (let i = 0; i < px.length; i += 4) {
      const [r, gg, b] = [px[i], px[i + 1], px[i + 2]], cb = 128 - 0.169 * r - 0.331 * gg + 0.5 * b, cr = 128 + 0.5 * r - 0.419 * gg - 0.081 * b;
      const isSkin = r > 60 && cr > 137 && cr < 178 && cb > 85 && cb < 124 && r > gg && gg > b * 0.9;
      // The set is mostly light-skinned; bring it to the range you would see on a platform in Bengaluru.
      if (isSkin) { px[i] = r * skin; px[i + 1] = gg * skin * 0.9; px[i + 2] = b * skin * 0.8; }
      px[i + 3] = isSkin || k === 'head' ? 178 : 255;
    } else for (let i = 0; i < px.length; i += 4) { px[i] *= 0.7; px[i + 1] *= 0.68; px[i + 2] *= 0.66; px[i + 3] = px[i + 3] > 110 ? 178 : 0; }
    return { input: px, raw: { width: s, height: s, channels: 4 } };
  };
  const parts = [[await cell('body', 1024), 0, 0], [await cell('head', 512), 1024, 0], [await cell('opacity', 512), 1024, 512]].filter((q) => q[0]).map(([c, left, top]) => ({ ...c, left, top }));
  // `source` keeps the exact pixels: no blending with the empty background.
  const all = Buffer.alloc(1536 * 1024 * 4); for (const c of parts) for (let y = 0; y < c.raw.height; y++) c.input.copy(all, ((c.top + y) * 1536 + c.left) * 4, y * c.raw.width * 4, (y + 1) * c.raw.width * 4);
  await sharp(all, { raw: { width: 1536, height: 1024, channels: 4 } }).webp({ quality: 82, alphaQuality: 90 }).toFile(new URL(`${name}.webp`, out).pathname.slice(1));
  // ---- write ----
  const half = THREE.DataUtils.toHalfFloat, nor8 = new Int8Array((v.p.length / 3) * 4); v.n.forEach((x, i) => { nor8[Math.floor(i / 3) * 4 + (i % 3)] = Math.round(x * 127); });
  const chunks = { position: pos, normal: nor8, uv: new Float32Array(v.u), bone: new Uint8Array(v.b), weight: new Uint8Array(v.w), index0: new Uint16Array(lods[0]), index1: new Uint16Array(lods[1]), anim: new Uint16Array(rows.flat().map(half)) };
  if (v.p.length / 3 > 65535) throw new Error('too many vertices');
  const head = { bones: used.length, rows: rows.length, clips, chunks: {} }; let at = 0; const bufs = [];
  for (const [k, a] of Object.entries(chunks)) { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length % 4)) % 4; head.chunks[k] = [at, a.length]; bufs.push(b, Buffer.alloc(pad)); at += b.length + pad; }
  let h = Buffer.from(JSON.stringify(head)); h = Buffer.concat([h, Buffer.alloc((4 - (h.length % 4)) % 4, 32)]); const len = Buffer.alloc(4); len.writeUInt32LE(h.length);
  const file = Buffer.concat([len, h, ...bufs]); fs.writeFileSync(new URL(`${name}.bin`, out), file);
  return `${name}: ${used.length} bones, ${v.p.length / 3} vertices, ${lods.map((l) => l.length / 3).join('/')} tris, ${rows.length} frames, ${file.length >> 10} KB`;
}
for (const [n, s] of Object.entries(PEOPLE)) console.log(await person(n, s));
