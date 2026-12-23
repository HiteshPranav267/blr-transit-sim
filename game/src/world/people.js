// Crowds. Every person is an instance; the animation is read from a texture in the vertex shader.
import * as THREE from 'three';
import { env } from './materials.js';
import { Instancer } from './instancer.js';

const base = import.meta.env.BASE_URL;
export const CAST = ['Male_Adult_08', 'Female_Adult_08', 'Male_Adult_02', 'Female_Adult_05', 'Male_Adult_15', 'Female_Adult_06', 'Male_Adult_10', 'Male_Adult_14', 'Female_Adult_03'];
export const WALK_SPEED = 1.32; // metres per second at normal playback

const SKIN = `
  attribute vec4 aBone, aWeight; attribute vec4 aAnim; attribute vec4 aTint; // aAnim = first row, rows, rate, phase
  uniform highp sampler2D uAnim; uniform float uTime; varying vec4 vTint;
  mat4 rowBone(int b, int y) { vec4 a = texelFetch(uAnim, ivec2(b * 3, y), 0), c = texelFetch(uAnim, ivec2(b * 3 + 1, y), 0), d = texelFetch(uAnim, ivec2(b * 3 + 2, y), 0); return mat4(a.x, c.x, d.x, 0.0, a.y, c.y, d.y, 0.0, a.z, c.z, d.z, 0.0, a.w, c.w, d.w, 1.0); }
  mat4 pose() {
    float f = mod(uTime * aAnim.z + aAnim.w * aAnim.y, aAnim.y), k = fract(f); int y0 = int(aAnim.x) + int(f), y1 = int(aAnim.x) + int(mod(floor(f) + 1.0, aAnim.y));
    mat4 m = mat4(0.0);
    for (int i = 0; i < 4; i++) { float w = aWeight[i]; if (w > 0.01) { int b = int(aBone[i] + 0.5); m += w * (rowBone(b, y0) * (1.0 - k) + rowBone(b, y1) * k); } }
    return m; }`;

async function loadPerson(name) {
  const [buf, map] = await Promise.all([fetch(`${base}people/${name}.bin`).then((r) => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(`${base}people/${name}.webp`)]);
  const hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), at = 4 + hl;
  const get = (k, T) => new T(buf, at + head.chunks[k][0], head.chunks[k][1]);
  map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 4;
  const src = get('anim', Uint16Array), W = head.bones * 3, anim = new THREE.DataTexture(new Uint16Array(src), W, head.rows, THREE.RGBAFormat, THREE.HalfFloatType); anim.needsUpdate = true;
  const u = { uAnim: { value: anim }, uTime: env.uTime, uStreet: env.uStreet, uStation: env.uStation };
  const inject = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SKIN}`)
      .replace('#include <beginnormal_vertex>', 'mat4 sk = pose(); vTint = aTint; vec3 objectNormal = normalize(mat3(sk) * normal);')
      .replace('#include <begin_vertex>', `${s.vertexShader.includes('beginnormal_vertex') ? '' : 'mat4 sk = pose();'} vec3 transformed = (sk * vec4(position, 1.0)).xyz;`);
  };
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.78, alphaTest: 0.4, envMapIntensity: 0.9 });
  material.onBeforeCompile = (s) => {
    inject(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint; uniform float uStreet, uStation;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        float cloth = smoothstep(0.82, 0.95, diffuseColor.a); diffuseColor.a = 1.0; diffuseColor.rgb *= mix(vec3(1.0), vTint.rgb, cloth);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * mix(uStreet * vec3(1.0, 0.8, 0.55) * 0.6, uStation * vec3(0.95, 1.0, 1.0) * 0.9, vTint.a);');
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SKIN}`).replace('#include <begin_vertex>', 'vec3 transformed = (pose() * vec4(position, 1.0)).xyz; vTint = aTint;');
  };
  const geo = (lod) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(get('position', Float32Array), 3)); g.setAttribute('normal', new THREE.BufferAttribute(get('normal', Int8Array), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(get('uv', Float32Array), 2));
    g.setAttribute('aBone', new THREE.BufferAttribute(get('bone', Uint8Array), 4)); g.setAttribute('aWeight', new THREE.BufferAttribute(get('weight', Uint8Array), 4, true)); g.setIndex(new THREE.BufferAttribute(get(`index${lod}`, Uint16Array), 1)); return g;
  };
  return { name, clips: head.clips, parts: [0, 1].map((l) => [{ geometry: geo(l), material, depth, shadow: true }]) };
}

export class People {
  constructor(scene) { this.inst = new Instancer(scene); this.m = new THREE.Matrix4(); this.near = 26; }
  async load() {
    this.cast = await Promise.all(CAST.map(loadPerson));
    this.cast.forEach((p, i) => { this.inst.add(`p${i}`, p.parts[0], 46, { attrs: { aAnim: 4, aTint: 4 } }); this.inst.add(`p${i}~`, p.parts[1], 130, { attrs: { aAnim: 4, aTint: 4 } }); });
  }
  begin(camera) { this.cam = camera; const e = camera.matrixWorld.elements; this.o = new THREE.Vector3(Math.round(e[12]), 0, Math.round(e[14])); this.c = [e[12], e[13], e[14]]; this.f = [-e[8], -e[9], -e[10]]; this.inst.begin(this.o); }
  /** Draw one person facing `h` (radians, the same convention as path headings). */
  put(who, x, y, z, h, clip, phase, tint, indoors = 0, rate = 1, scale = 1) {
    const dx = x - this.c[0], dy = y - this.c[1], dz = z - this.c[2], d = Math.hypot(dx, dy, dz);
    if (d > 260 || d < 1.15 || (d > 14 && dx * this.f[0] + dy * this.f[1] + dz * this.f[2] < -4)) return;
    const c = Math.cos(h) * scale, s = Math.sin(h) * scale, e = this.m.elements;
    e[0] = c; e[1] = 0; e[2] = s; e[3] = 0; e[4] = 0; e[5] = scale; e[6] = 0; e[7] = 0; e[8] = -s; e[9] = 0; e[10] = c; e[11] = 0; e[12] = x - this.o.x; e[13] = y; e[14] = z - this.o.z; e[15] = 1;
    const k = this.cast[who].clips[clip], A = { aAnim: [k.row, k.n, k.fps * rate, phase], aTint: [tint[0], tint[1], tint[2], indoors] };
    if (d < this.near && this.inst.put(`p${who}`, this.m, null, A) >= 0) return;
    this.inst.put(`p${who}~`, this.m, null, A);
  }
  end() { this.inst.flush(); }
}
const TINTS = [[1, 1, 1], [1.1, 0.72, 0.62], [0.6, 0.78, 1.15], [0.75, 1.05, 0.72], [1.15, 1.0, 0.55], [0.95, 0.6, 0.85], [0.55, 0.57, 0.62], [1.2, 1.15, 1.05], [0.5, 0.75, 0.8], [1.15, 0.5, 0.42]];
/** A stable look for person number n. */
export function look(n) { const h = (k) => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }; return { who: Math.floor(h(1) * CAST.length), tint: TINTS[Math.floor(h(2) * TINTS.length)], phase: h(3), scale: 0.93 + 0.1 * h(4), h: h(5), k: h(6) }; }
