import * as THREE from 'three';
import { signMaterial } from './signs.js';

export const DEEP = 620, BACK_STREETS = [82, 119, 162, 222, 262, 312, 366, 420, 474, 528, 582]; // how far back the city goes, and its side streets

const base = import.meta.env.BASE_URL, tl = new THREE.TextureLoader();
const cache = new Map();
/** Uniforms shared by every weathered surface. */
export const env = {
  uWet: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 },
  uNoise: { value: null }, uInterior: { value: 0.06 },
  uStreet: { value: 0 },   // street lighting after dark
  uStation: { value: 0 },  // tube lights inside stations
};

function tex(file, srgb, size, aniso = 8) {
  const key = file + size;
  if (cache.has(key)) return cache.get(key);
  const src = cache.get(file) ?? tl.load(`${base}tex/${file}.webp`);
  cache.set(file, src);
  // Clones share the image, so one download serves every tiling size.
  const t = src.clone(); t.source = src.source;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / size); t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
  cache.set(key, t); return t;
}
const pending = [];
export async function preloadTextures(names) {
  await Promise.all(names.flatMap((n) => ['diff', 'nor', 'arm'].map(async (k) => {
    const t = await tl.loadAsync(`${base}tex/${n}_${k}.webp`); cache.set(`${n}_${k}`, t);
  })));
  env.uNoise.value = noiseTexture();
}

function noiseTexture() { // tileable value noise, four octaves in four channels
  const N = 256, d = new Uint8Array(N * N * 4); let a = 7;
  const r = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  [8, 16, 32, 128].forEach((g, c) => {
    const v = Float32Array.from({ length: g * g }, r), s = N / g;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = x / s, fy = y / s, ix = fx | 0, iy = fy | 0; let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const q = (i, j) => v[((iy + j) % g) * g + ((ix + i) % g)];
      d[(y * N + x) * 4 + c] = 255 * ((q(0, 0) * (1 - tx) + q(1, 0) * tx) * (1 - ty) + (q(0, 1) * (1 - tx) + q(1, 1) * tx) * ty);
    }
  });
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const WORLD_VARY = `varying vec3 vWPos; varying vec3 vWNor;`;
const WORLD_CALC = `
  { vec4 wp = vec4(transformed, 1.0); vec3 wn = objectNormal;
    #ifdef USE_INSTANCING
      wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
    #endif
    vWPos = (modelMatrix * wp).xyz; vWNor = normalize(mat3(modelMatrix) * wn); }`;

/**
 * Break up tiling with large-scale stains, add rain streaks to walls, and make flat ground wet.
 *  macro: strength of blotches, streak: strength of vertical dirt, puddle: how much water it can hold
 */
export function weather(m, { macro = 0.25, streak = 0, puddle = 0, extra, station = 0 } = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWet: env.uWet, uNoise: env.uNoise, uTime: env.uTime, uNight: env.uNight, uStreet: env.uStreet, uStation: env.uStation });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WORLD_VARY}`).replace('#include <project_vertex>', `#include <project_vertex>\n${WORLD_CALC}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${WORLD_VARY} uniform float uWet, uTime, uNight, uStreet, uStation; uniform sampler2D uNoise; float gWet = 0.0, gPool = 0.42;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 hp = abs(vWNor.y) > 0.6 ? vWPos.xz : vec2(vWPos.x + vWPos.z, vWPos.y);
        float n1 = texture2D(uNoise, hp * 0.0031).r, n2 = texture2D(uNoise, hp * 0.013 + 0.37).g, n3 = texture2D(uNoise, hp * 0.061).b;
        float blot = n1 * 0.45 + n2 * 0.35 + n3 * 0.2;
        diffuseColor.rgb *= 1.0 + ${macro.toFixed(3)} * (blot * 2.0 - 1.0) * 1.6;
        ${streak ? `if (abs(vWNor.y) < 0.6) {
          float col = texture2D(uNoise, vec2((vWPos.x + vWPos.z) * 0.021, vWPos.y * 0.0012)).a * 0.6 + texture2D(uNoise, vec2((vWPos.x + vWPos.z) * 0.006, vWPos.y * 0.002)).b * 0.4;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.40, 0.37), ${streak.toFixed(3)} * smoothstep(0.48, 0.8, col));
        }` : ''}
        ${extra ?? ''}
        ${puddle ? `float up = smoothstep(0.7, 0.95, vWNor.y);
          float pool = smoothstep(0.52, 0.66, n1 * 0.4 + n2 * 0.45 + n3 * 0.15 + uWet * 0.06) * ${puddle.toFixed(2)};
          gWet = uWet * up * mix(0.62, 1.0, pool);
          diffuseColor.rgb *= mix(1.0, 0.36, gWet);` : `gWet = uWet * 0.35; diffuseColor.rgb *= mix(1.0, 0.8, uWet);`}
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.045, ${puddle ? 'gWet * gWet' : 'gWet * 0.5'});`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${puddle ? 'normal = normalize(mix(normal, nonPerturbedNormal, clamp(gWet * 1.02, 0.0, 1.0)));' : ''}`);
    // Lamps are far too many to be real lights, so their glow is worked out from height and position.
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${station ? `totalEmissiveRadiance += diffuseColor.rgb * (1.0 - metalnessFactor * 0.6) * uStation * vec3(0.95, 1.0, 1.0) * (0.65 + 0.35 * vWNor.y)${station === 2 ? ' * (cameraPosition.y > vWPos.y ? 0.1 : 1.0)' : ''};`
        : `totalEmissiveRadiance += diffuseColor.rgb * (1.0 - metalnessFactor * 0.6) * uStreet * vec3(1.0, 0.86, 0.68) * gPool * exp(-max(vWPos.y - 1.0, 0.0) * 0.16) * (0.55 + 0.45 * max(vWNor.y, 0.0));`}`);
  };
  m.customProgramCacheKey = () => `w${macro}|${streak}|${puddle}|${station}|${extra ?? ''}`;
  return m;
}

/** Scanned surface. `size` is how many metres one copy of the texture covers. */
export function scanned(name, size, { tint = 0xffffff, rough = 1, normal = 1, vertexColors = true, wx = {}, ...rest } = {}) {
  const arm = tex(`${name}_arm`, false, size);
  const m = new THREE.MeshStandardMaterial({
    map: tex(`${name}_diff`, true, size), normalMap: tex(`${name}_nor`, false, size), roughnessMap: arm, color: tint, roughness: rough,
    metalness: 0, vertexColors, normalScale: new THREE.Vector2(normal, normal), ...rest,
  });
  return weather(m, wx);
}

/** Windows you can see rooms through. The geometry stores: uv = metres, colour = (random, kind, mirror). */
export function roomGlass() {
  const m = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.06, metalness: 0, vertexColors: true, envMapIntensity: 1.15 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNight: env.uNight, uInterior: env.uInterior });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WORLD_VARY} varying vec2 vRoom; varying float vSeed;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${WORLD_CALC} vRoom = uv;
      #ifdef USE_INSTANCING
        vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
      #else
        vSeed = 0.37;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${WORLD_VARY} varying vec2 vRoom; varying float vSeed; uniform float uNight, uInterior;
      float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `
        float kind = vColor.g, mirror = vColor.b;
        diffuseColor.rgb = mix(vec3(0.012), vec3(0.16, 0.21, 0.24), mirror);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mirror * 0.85;')
      .replace('#include <emissivemap_fragment>', `{
        vec3 N = normalize(vWNor), T = normalize(cross(vec3(0.0, 1.0, 0.0), N)), V = normalize(vWPos - cameraPosition);
        vec3 d = vec3(dot(V, T), V.y, -dot(V, N)); d.z = max(d.z, 0.02);
        vec2 size = kind > 0.6 ? vec2(7.0, 3.3) : vec2(3.6, 3.3);
        vec2 cell = floor(vRoom / size), q = vRoom - cell * size;
        float id = h1(cell + floor(vColor.r * 97.0) + vSeed * 53.0), depth = kind > 0.6 ? 8.0 : 3.8;
        vec3 inv = 1.0 / (abs(d) + 1e-4) * sign(d + 1e-6);
        float tx = ((d.x > 0.0 ? size.x : 0.0) - q.x) * inv.x, ty = ((d.y > 0.0 ? size.y : 0.0) - q.y) * inv.y, tz = depth * inv.z;
        float t = min(tx, min(ty, tz)); vec3 h = vec3(q, 0.0) + d * t;
        vec3 wall = mix(vec3(0.62, 0.58, 0.50), vec3(0.45, 0.55, 0.58), step(0.6, id)) * (0.75 + 0.4 * h1(cell + 3.1));
        vec3 room = wall;
        if (t == ty) room = d.y > 0.0 ? vec3(0.8) : vec3(0.26, 0.2, 0.15);
        else if (t == tz) { room = wall * 0.85; vec2 w = abs(h.xy - vec2(size.x * (0.3 + 0.4 * id), 1.6)); if (w.x < 0.55 && w.y < 0.4) room *= 0.45; if (h.y < 0.9) room *= 0.5; }
        float glow = 1.0 / (1.0 + 0.10 * dot(h - vec3(size.x * 0.5, size.y * 0.92, depth * 0.4), h - vec3(size.x * 0.5, size.y * 0.92, depth * 0.4)));
        bool office = kind > 0.6;
        if (office && t == ty && d.y > 0.0 && abs(fract(h.x / 2.3) - 0.5) < 0.09 && abs(fract(h.z / 2.0) - 0.5) < 0.32) room = vec3(1.0) * mix(1.0, 3.2, uNight);
        float on = step(office ? 0.35 : 0.52, h1(cell + 9.7 + vSeed));
        vec3 lamp = office ? vec3(0.95, 1.0, 1.02) : mix(vec3(1.0, 0.72, 0.42), vec3(0.9, 0.97, 1.0), step(0.55, h1(cell + 5.5)));
        vec3 lit = room * (uInterior * exp(-h.z * 0.35) + uNight * on * glow * lamp * 1.25);
        float cur = h1(cell + 21.0); // curtains and blinds
        if (!office && cur > 0.38) {
          float e = min(q.x, size.x - q.x) / size.x, cover = cur > 0.72 ? 0.5 : 0.24;
          if (e < cover) { float f = 0.75 + 0.25 * sin(q.x * 34.0 + id * 9.0); vec3 cl = mix(vec3(0.55, 0.42, 0.33), vec3(0.5, 0.52, 0.45), h1(cell + 2.0)); lit = cl * f * (uInterior * 1.4 + uNight * on * lamp * 0.42); }
        }
        float fres = pow(1.0 - max(0.0, -dot(V, N)), 4.0);
        totalEmissiveRadiance += lit * (1.0 - fres) * (1.0 - mirror * 0.8);
      }`);
  };
  return m;
}

export const mats = {};
export function makeMaterials() {
  const M = mats;
  M.asphalt = scanned('asphalt', 7, { tint: 0xb4b2ae, wx: { macro: 0.3, puddle: 1, extra: roadWear } });
  M.concrete = scanned('concrete', 4.2, { tint: 0xd2d6e6, normal: 0.8, wx: { macro: 0.2, streak: 0.5 } });
  M.girder = scanned('concrete', 4.2, { tint: 0xd6daea, normal: 0.6, wx: { macro: 0.14, streak: 0.36, extra: segments } });
  M.marking = weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { macro: 0.2, puddle: 1, extra: wornPaint });
  M.stFloor = scanned('granular', 1.2, { tint: 0xffffff, rough: 0.4, normal: 0.12, wx: { macro: 0.1, station: 1, extra: granite } });
  M.stWall = scanned('plaster_painted', 3.4, { normal: 0.4, wx: { macro: 0.06, streak: 0.2, station: 1 } });
  M.stRoof = scanned('shutter', 3.1, { rough: 0.6, metalness: 0.3, side: THREE.DoubleSide, wx: { macro: 0.06, station: 2 } }); // lit from below only
  M.stPaint = weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 }), { macro: 0.05, station: 1 });
  M.stSteel = weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.95 }), { macro: 0.05, station: 1 });
  M.concreteFloor = scanned('granular', 2.5, { tint: 0xe8e4e0, wx: { macro: 0.18, puddle: 0.7 } });
  M.pavers = scanned('pavers', 2.2, { tint: 0xd8cfc4, wx: { macro: 0.3, puddle: 0.8 } });
  M.tiles = scanned('tiles', 1.7, { tint: 0xffffff, rough: 0.55, wx: { macro: 0.1, puddle: 0.5 } });
  M.dirt = scanned('grass', 3.2, { tint: 0xb9a78e, wx: { macro: 0.5, puddle: 0.7, extra: 'gPool = 0.2; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), uNight * 0.55);' } });
  for (const side of ['L', 'R']) M[`plots${side}`] = scanned('grass', 3.2, { tint: 0xb9a78e, wx: { macro: 0.45, puddle: 0.6, extra: plots(side) } });
  M.grass = scanned('grass', 2.4, { tint: 0x9fb87a, wx: { macro: 0.35 } });
  M.wall = scanned('plaster_painted', 3.4, { tint: 0xffffff, normal: 0.7, wx: { macro: 0.16, streak: 0.62 } });
  M.wall2 = scanned('plaster_painted', 3.4, { tint: 0xf4f1ec, normal: 0.8, wx: { macro: 0.25, streak: 0.8 } });
  M.sign = signMaterial();
  M.compound = scanned('plaster_worn', 3, { tint: 0xffffff, wx: { macro: 0.25, streak: 0.5 } });
  M.shutter = scanned('shutter', 2.2, { rough: 0.7, metalness: 0.4, wx: { macro: 0.2, streak: 0.5 } });
  M.roof = scanned('shutter', 3.1, { rough: 0.6, metalness: 0.55, side: THREE.DoubleSide, wx: { macro: 0.12, streak: 0 } });
  const plain = (o, wx) => weather(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), { macro: 0.12, ...wx });
  M.paint = plain({ roughness: 0.5, metalness: 0.1 }, { streak: 0.3 });
  M.metal = plain({ roughness: 0.42, metalness: 0.75 });
  M.rail = plain({ roughness: 0.32, metalness: 1 }, { macro: 0.3 });
  M.rubber = plain({ roughness: 0.85, metalness: 0 });
  M.lamp = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffffff, emissiveIntensity: 1, vertexColors: true, roughness: 0.4 });
  M.lamp.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;'); };
  M.window = roomGlass();
  M.glass = new THREE.MeshStandardMaterial({ color: 0x9fb4b8, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, envMapIntensity: 1.2, side: THREE.DoubleSide, depthWrite: false });
  return M;
}
// Lanes are darker where tyres run and have an oily strip down the middle; patches where it was dug up.
const roadWear = `{
  float lane = vMapUv.y * 7.0; // metres across the road
  float t = abs(fract(lane / 3.5) - 0.5);
  diffuseColor.rgb *= 1.0 - 0.13 * (1.0 - smoothstep(0.0, 0.10, abs(t - 0.24))) - 0.10 * (1.0 - smoothstep(0.0, 0.08, t));
  vec2 pc = floor(vec2(vMapUv.x * 7.0 / 5.3, lane / 1.9)); float ph = fract(sin(dot(pc, vec2(41.3, 289.1))) * 9371.7);
  if (ph > 0.965) diffuseColor.rgb *= 0.72;
  float ls = (fract(vMapUv.x * 7.0 / 30.0) - 0.5) * 30.0; // lamps stand every 30 m
  gPool = 0.22 + 1.25 * exp(-(ls * ls) / 70.0 - pow((lane - 7.5) / 6.0, 2.0));
}`;
// The ground behind the main road seen from above: side streets, paved yards, bare plots and greenery.
const plots = (side) => `{
  float s = vMapUv.x * 3.2, d = ${side === 'R' ? '24.0 + vMapUv.y * 3.2' : `${DEEP}.0 - vMapUv.y * 3.2`};
  float c = mod(s, 120.0), road = min(c, 120.0 - c); ${BACK_STREETS.map((x) => `road = min(road, abs(d - ${x}.0));`).join(' ')}
  vec2 cell = floor(vec2(s / 11.5, d / 15.5)); float h = fract(sin(dot(cell, vec2(41.7, 289.3))) * 9371.7), in0 = smoothstep(34.0, 46.0, d);
  vec3 yard = h < 0.45 ? vec3(0.20, 0.19, 0.175) * (0.8 + h) : h < 0.62 ? diffuseColor.rgb : mix(vec3(0.07, 0.10, 0.035), vec3(0.16, 0.17, 0.07), n3);
  diffuseColor.rgb = mix(diffuseColor.rgb, yard * (0.8 + 0.4 * n2), in0 * 0.85);
  diffuseColor.rgb = mix(vec3(0.115, 0.113, 0.11) * (0.8 + 0.45 * n2), diffuseColor.rgb, smoothstep(3.1, 3.9, road));
  gPool = mix(0.2, 0.12 + 0.75 * exp(-pow(mod(s, 40.0) - 20.0, 2.0) / 60.0), 1.0 - smoothstep(3.5, 6.0, road));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), uNight * 0.55);
}`;
const segments = `{ // precast segments, 3 m long, and drips below each joint
  float e = abs(fract(vMapUv.x * 4.2 / 3.0) - 0.5) * 3.0;
  diffuseColor.rgb *= 1.0 - 0.42 * (1.0 - smoothstep(0.006, 0.022, e)) - 0.10 * (1.0 - smoothstep(0.0, 0.35, e)) * n3;
  if (vWNor.y < -0.5) diffuseColor.rgb *= 0.86;
}`;
const granite = `{ // polished 60 cm slabs with thin dark joints
  vec2 g = vMapUv * 1.2 / 0.6, c = floor(g), f = abs(fract(g) - 0.5);
  float h = fract(sin(dot(c, vec2(12.7, 78.2))) * 4375.5);
  diffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.8)) * (1.45 + 0.28 * h);
  float fw = fwidth(g.x) + fwidth(g.y); diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.488 - fw, 0.497, max(f.x, f.y)) * (1.0 - smoothstep(0.1, 0.5, fw));
}`;
const wornPaint = 'diffuseColor.a *= smoothstep(0.30, 0.52, n3 * 0.7 + texture2D(uNoise, vWPos.xz * 0.9).a * 0.5); if (diffuseColor.a < 0.08) discard;';
