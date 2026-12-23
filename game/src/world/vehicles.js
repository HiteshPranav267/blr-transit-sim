import * as THREE from 'three';
import { env } from './materials.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const base = import.meta.env.BASE_URL;

/** Light output shared by every vehicle: x = headlamps, y = tail lamps. */
export const vehicleLights = { value: new THREE.Vector2(0.2, 0.2) };

// One material does paint, chrome, rubber and lamps, reading them from vertex attributes.
function patch(m) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uLamps = vehicleLights; s.uniforms.uStreet = env.uStreet; s.uniforms.uWet = env.uWet;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 _rm; attribute vec3 aPaint; varying vec4 vRm; varying vec3 vPaint;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRm = _rm; vPaint = aPaint;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec2 uLamps; uniform float uStreet, uWet; varying vec4 vRm; varying vec3 vPaint;`)
      .replace('#include <color_fragment>', `
        float paintMask = vColor.a > 0.75 ? 1.0 : vColor.a > 0.25 ? smoothstep(0.35, 0.6, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) : 0.0;
        diffuseColor.rgb *= mix(vColor.rgb, vPaint, paintMask);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vRm.x, 0.12, uWet * 0.6);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;')
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += diffuseColor.rgb * uStreet * vec3(1.0, 0.8, 0.55) * 0.5;
        float lamp = vRm.z * 255.0 / 60.0;
        if (lamp > 0.5 && lamp < 1.5) totalEmissiveRadiance += vec3(1.0, 0.93, 0.8) * uLamps.x;
        else if (lamp > 1.5 && lamp < 2.5) totalEmissiveRadiance += vec3(1.0, 0.03, 0.02) * uLamps.y;`);
  };
  return m;
}

export async function loadVehicle(name) {
  const gltf = await loader.loadAsync(`${base}models/${name}.glb`);
  const parts = { lod: [[], []] };
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const glass = o.name.startsWith('glass'), lod = +o.name.slice(-1);
    const map = o.material.map; if (map) { map.anisotropy = 8; }
    const mat = glass
      ? patch(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.78, envMapIntensity: 1.3 }))
      : patch(new THREE.MeshStandardMaterial({ map, vertexColors: true }));
    parts.lod[lod].push({ geometry: o.geometry, material: mat, glass });
  });
  // Both detail levels can share one material each.
  parts.preview = (lod, colour) => {
    const g = new THREE.Group();
    for (const p of parts.lod[lod]) {
      const geo = p.geometry.clone(), n = geo.attributes.position.count, c = new THREE.Color(colour);
      geo.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
      g.add(new THREE.Mesh(geo, p.material));
    }
    return g;
  };
  return parts;
}

/** A Bengaluru auto: green body, yellow hood, black seat. Modelled here because no open model fits. */
export function autoRickshaw() {
  const solid = [], glass = [];
  const P = { green: [0.03, 0.17, 0.05, 0.4, 0.1], yellow: [0.75, 0.44, 0.015, 0.6, 0], black: [0.015, 0.015, 0.016, 0.6, 0], steel: [0.55, 0.56, 0.58, 0.25, 0.9], tyre: [0.02, 0.02, 0.02, 0.9, 0], lamp: [0.8, 0.8, 0.75, 0.1, 0.3, 1], tail: [0.35, 0.01, 0.01, 0.2, 0, 2] };
  const mk = (list) => { const v = { p: [], c: [], r: [], i: [] }; list.push(v); return v; };
  const V = mk(solid), Gl = mk(glass);
  // Loft: rings of points along x. Each ring is a rounded rectangle [x, y0, y1, half width, corner].
  const loft = (v, rings, m, { cap = true, n = 20, pow = 4 } = {}) => {
    const base = v.p.length / 3;
    for (const [x, y0, y1, w, k = pow] of rings) for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / k; v.p.push(x, (y0 + y1) / 2 + (Math.sign(s) * Math.abs(s) ** e * (y1 - y0)) / 2, Math.sign(c) * Math.abs(c) ** e * w); }
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const a = base + r * n + i, b = base + r * n + ((i + 1) % n); v.i.push(a, b, b + n, a, b + n, a + n); }
    if (cap) for (const [r, f] of [[0, 1], [rings.length - 1, 0]]) { const s = base + r * n; for (let i = 1; i < n - 1; i++) f ? v.i.push(s, s + i + 1, s + i) : v.i.push(s, s + i, s + i + 1); }
    const cnt = rings.length * n; for (let i = 0; i < cnt; i++) { v.c.push(m[0], m[1], m[2], 0); v.r.push(m[3], m[4], ((m[5] ?? 0) * 60) / 255, 0); }
  };
  const box = (v, x0, y0, z0, x1, y1, z1, m) => { const q = v.p.length / 3; const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]; for (const f of [[1, 0, 3, 2], [4, 5, 6, 7], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]]) { const s = v.p.length / 3; for (const k of f) { v.p.push(...c[k]); v.c.push(m[0], m[1], m[2], 0); v.r.push(m[3], m[4], ((m[5] ?? 0) * 60) / 255, 0); } v.i.push(s, s + 1, s + 2, s, s + 2, s + 3); } void q; };
  const wheel = (x, z, r) => { const v = V, s = 22, prof = [[r * 0.45, -0.05], [r * 0.93, -0.055], [r, -0.03], [r, 0.03], [r * 0.93, 0.055], [r * 0.45, 0.05]]; const b = v.p.length / 3; for (const [q, w] of prof) for (let i = 0; i < s; i++) { const t = (i / s) * Math.PI * 2; v.p.push(x + Math.cos(t) * q, r + Math.sin(t) * q, z + w); const m = P.tyre; v.c.push(m[0], m[1], m[2], 0); v.r.push(m[3], m[4], 0, 0); } for (let k = 0; k < 5; k++) for (let i = 0; i < s; i++) { const a = b + k * s + i, c = b + k * s + ((i + 1) % s); v.i.push(a, c, c + s, a, c + s, a + s); } for (const w of [-0.045, 0.045]) { const c = v.p.length / 3; for (let i = 0; i < s; i++) { const t = (i / s) * Math.PI * 2; v.p.push(x + Math.cos(t) * r * 0.55, r + Math.sin(t) * r * 0.55, z + w); v.c.push(...P.steel.slice(0, 3), 0); v.r.push(0.35, 0.8, 0, 0); } for (let i = 1; i < s - 1; i++) w > 0 ? v.i.push(c, c + i, c + i + 1) : v.i.push(c, c + i + 1, c + i); } };
  const tube = (v, a, b, r, m) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0, 1, 0).cross(d); if (u.length() < 0.1) u.set(1, 0, 0); u.normalize(); const w = new THREE.Vector3().crossVectors(d, u), s = v.p.length / 3, n = 7; for (const e of [a, b]) for (let i = 0; i < n; i++) { const t = (i / n) * 6.2832, c = Math.cos(t) * r, q = Math.sin(t) * r; v.p.push(e[0] + u.x * c + w.x * q, e[1] + u.y * c + w.y * q, e[2] + u.z * c + w.z * q); v.c.push(m[0], m[1], m[2], 0); v.r.push(m[3], m[4], 0, 0); } for (let i = 0; i < n; i++) { const j = (i + 1) % n; v.i.push(s + i, s + j, s + n + j, s + i, s + n + j, s + n + i); } };
  // lower tub: rounded nose, floor, bulging rear
  loft(V, [[-1.3, 0.42, 0.95, 0.5], [-1.24, 0.32, 1.02, 0.6], [-1.0, 0.27, 1.05, 0.65], [-0.45, 0.25, 1.03, 0.66]], P.green, { pow: 5 });
  loft(V, [[-0.45, 0.25, 0.4, 0.66], [0.5, 0.25, 0.4, 0.62], [0.72, 0.26, 0.42, 0.52]], P.green, { pow: 6 });
  loft(V, [[0.55, 0.3, 0.98, 0.56], [0.78, 0.34, 1.02, 0.5], [0.98, 0.42, 1.0, 0.36], [1.08, 0.52, 0.94, 0.2]], P.green, { pow: 3.2 });
  loft(V, [[1.02, 0.42, 0.58, 0.09], [1.2, 0.47, 0.56, 0.1], [1.33, 0.34, 0.44, 0.09]], P.black, { pow: 3 }); // mudguard
  loft(V, [[1.05, 0.66, 0.86, 0.1], [1.13, 0.67, 0.85, 0.095]], P.lamp, { pow: 2 });
  // hood
  loft(V, [[-1.27, 1.0, 1.52, 0.56], [-1.22, 1.0, 1.66, 0.62], [-1.0, 1.0, 1.73, 0.65], [-0.72, 1.02, 1.75, 0.655]], P.yellow, { pow: 5 });
  loft(V, [[-0.72, 1.6, 1.75, 0.655], [0.1, 1.62, 1.77, 0.64], [0.58, 1.6, 1.74, 0.59], [0.7, 1.57, 1.68, 0.55]], P.yellow, { pow: 6 });
  box(V, -1.285, 1.18, -0.3, -1.275, 1.44, 0.3, P.black);
  for (const z of [-1, 1]) { tube(V, [0.72, 0.98, z * 0.53], [0.6, 1.62, z * 0.56], 0.022, P.black); tube(V, [-0.35, 0.95, z * 0.62], [-0.35, 1.64, z * 0.62], 0.02, P.black); box(V, -0.1, 0.4, z > 0 ? 0.56 : -0.6, 0.12, 0.72, z > 0 ? 0.6 : -0.56, P.green); box(V, -1.315, 0.7, z * 0.46 - 0.07, -1.3, 0.8, z * 0.46 + 0.07, P.tail); tube(V, [0.66, 1.25, z * 0.55], [0.72, 1.28, z * 0.74], 0.012, P.black); box(V, 0.7, 1.2, z * 0.76 - 0.06, 0.73, 1.34, z * 0.76 + 0.06, P.steel); }
  box(V, 0.6, 0.97, -0.54, 0.74, 1.02, 0.54, P.black); box(V, -0.95, 0.62, -0.58, -0.48, 0.74, 0.58, P.black); box(V, -1.0, 0.74, -0.58, -0.9, 1.2, 0.58, P.black); box(V, -0.1, 0.58, -0.3, 0.2, 0.68, 0.3, P.black); // seats
  tube(V, [0.62, 0.4, 0], [0.5, 1.02, 0], 0.025, P.black); tube(V, [0.5, 1.02, -0.3], [0.5, 1.02, 0.3], 0.018, P.black);
  box(V, -1.33, 0.4, -0.55, -1.27, 0.48, 0.55, P.black); box(V, -1.315, 0.52, -0.22, -1.305, 0.62, 0.22, [0.75, 0.5, 0.02, 0.5, 0]);
  wheel(1.18, 0, 0.21); wheel(-0.86, -0.56, 0.21); wheel(-0.86, 0.56, 0.21);
  // driver, seen as a dark shape in khaki through the screen
  loft(V, [[-0.06, 0.68, 1.2, 0.2], [0.04, 0.68, 1.24, 0.21], [0.12, 0.7, 1.2, 0.17]], [0.33, 0.24, 0.12, 0.9, 0], { pow: 2.6 }); loft(V, [[-0.05, 1.27, 1.5, 0.07], [0.03, 1.24, 1.53, 0.095], [0.11, 1.27, 1.5, 0.07]], [0.12, 0.06, 0.035, 0.8, 0], { pow: 2 });
  { const v = Gl, s = 0, m = [0.02, 0.025, 0.028]; v.p.push(0.73, 1.0, -0.52, 0.73, 1.0, 0.52, 0.62, 1.6, 0.54, 0.62, 1.6, -0.54); for (let i = 0; i < 4; i++) { v.c.push(...m, 0); v.r.push(0.05, 0, 0, 0); } v.i.push(s, s + 2, s + 1, s, s + 3, s + 2); }
  const build = (v) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(v.c, 4)); g.setAttribute('_rm', new THREE.Float32BufferAttribute(v.r, 4)); g.setIndex(v.i); g.computeVertexNormals(); return g; };
  const sm = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide })), gm = patch(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  const parts = [{ geometry: build(V), material: sm, glass: false }, { geometry: build(Gl), material: gm, glass: true }];
  return { lod: [parts, parts], preview: null };
}
