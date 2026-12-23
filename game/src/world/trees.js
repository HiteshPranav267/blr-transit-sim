// Street trees grown with ez-tree (MIT), in a near and a light version.
import * as THREE from 'three';
import { Tree } from '@dgreenheck/ez-tree';
import { env } from './materials.js';

const time = env.uTime;
function leafMaterial(src, tint) {
  const m = new THREE.MeshStandardMaterial({ map: src.map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, color: tint, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time; s.uniforms.uStreet = env.uStreet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vHigh;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vHigh = position.y;
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;
      #else
        float ph = 0.0;
      #endif
      transformed += 0.035 * vec3(sin(uTime * 1.7 + ph + position.y), sin(uTime * 2.3 + position.x * 2.0), cos(uTime * 1.3 + ph + position.x)) * smoothstep(1.0, 6.0, position.y);`);
    // Leaves let some sun through, so the far side glows instead of going black.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uStreet; varying float vHigh;').replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 px = vMapUv * vec2(textureSize(map, 0)); float mip = max(0.0, 0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px))))); diffuseColor.a *= 1.0 + mip * 0.3; } // keep small leaves from vanishing far away`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float back = max(0.0, dot(-normal, directionalLights[0].direction));
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.1, 0.5) * directionalLights[0].color * back * 0.10;
      #endif
      reflectedLight.indirectDiffuse += diffuseColor.rgb * uStreet * vec3(1.0, 0.8, 0.5) * 0.45;`);
  };
  return m;
}
function grow(preset, seed, height, tweak, tint) {
  const t = new Tree(); t.loadPreset(preset); t.options.seed = seed; tweak?.(t.options); t.generate();
  const bark = t.branchesMesh.material, box = new THREE.Box3().setFromObject(t), k = height / (box.max.y - Math.max(0, box.min.y));
  const bg = t.branchesMesh.geometry.clone().scale(k, k, k), lg = t.leavesMesh.geometry.clone().scale(k, k, k);
  // Point leaf normals outwards from the crown: it then shades like a volume, not like cards.
  const c = new THREE.Vector3(0, height * 0.62, 0), p = lg.attributes.position, n = lg.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(c).normalize(); v.y += 0.35; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  const trunk = new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, roughness: 0.95, color: 0xb8a895 });
  return { parts: [{ geometry: bg, material: trunk, shadow: true }, { geometry: lg, material: leafMaterial(t.leavesMesh.material, tint), shadow: true }], tris: (bg.index.count + lg.index.count) / 3 };
}
const KINDS = [['Oak Medium', 11, 9.5, 0x9fc46a], ['Ash Medium', 23, 11, 0x8db45c], ['Oak Medium', 5, 7.5, 0xb0cc74], ['Ash Medium', 47, 9, 0x9abd66]];
export function makeTrees() {
  const near = (o) => { o.branch.sections = { 0: 7, 1: 5, 2: 3, 3: 2 }; o.branch.segments = { 0: 7, 1: 4, 2: 3, 3: 3 }; o.leaves.count = Math.min(o.leaves.count, 9); o.leaves.size *= 1.45; };
  const far = (o) => { o.branch.levels = Math.min(o.branch.levels, 2); o.branch.sections = { 0: 4, 1: 3, 2: 2, 3: 2 }; o.branch.segments = { 0: 5, 1: 3, 2: 3, 3: 3 }; o.leaves.count = 9; o.leaves.size *= 2.7; };
  const list = KINDS.map(([p, seed, h, tint]) => ({ near: grow(p, seed, h, near, tint), far: grow(p, seed, h, far, tint) }));
  console.log('tree triangles', list.map((t) => `${t.near.tris | 0}/${t.far.tris | 0}`).join(' '));
  return list;
}
