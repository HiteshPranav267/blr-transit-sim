import * as THREE from 'three';

/** Draws many copies of a few models. Fill the lists, then call flush() to upload them. */
export class Instancer {
  constructor(parent) { this.root = new THREE.Group(); parent.add(this.root); this.types = new Map(); this.origin = new THREE.Vector3(); }
  /** parts: [{geometry, material, shadow, tint}]. Copies are capped at `max`. */
  add(name, parts, max, { attrs = {}, shadow = true } = {}) {
    const matrices = new Float32Array(max * 16), colors = new Float32Array(max * 3).fill(1), meshes = [];
    const im = new THREE.InstancedBufferAttribute(matrices, 16), ic = new THREE.InstancedBufferAttribute(colors, 3);
    im.setUsage(THREE.DynamicDrawUsage); ic.setUsage(THREE.DynamicDrawUsage);
    const extra = Object.fromEntries(Object.entries(attrs).map(([k, size]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); return [k, a]; }));
    for (const p of parts) {
      const geo = Object.keys(extra).length ? p.geometry.clone() : p.geometry; for (const k in extra) geo.setAttribute(k, extra[k]);
      const m = new THREE.InstancedMesh(geo, p.material, 0); m.instanceMatrix = im; if (p.tint) m.instanceColor = ic; m.count = 0;
      m.castShadow = shadow && !!p.shadow; m.receiveShadow = p.receive !== false; m.frustumCulled = false; if (p.depth) m.customDepthMaterial = p.depth;
      this.root.add(m); meshes.push(m);
    }
    this.types.set(name, { meshes, im, ic, extra, max, n: 0 });
  }
  begin(origin) { this.origin.copy(origin); this.root.position.copy(origin); this.root.updateMatrixWorld(); for (const t of this.types.values()) t.n = 0; }
  /** m is relative to the origin given to begin(). Returns the slot, or -1 when full. */
  put(name, m, color, attrs) {
    const t = this.types.get(name); if (!t || t.n >= t.max) return -1;
    const i = t.n++; t.im.array.set(m.elements, i * 16);
    if (color) { t.ic.array[i * 3] = color.r; t.ic.array[i * 3 + 1] = color.g; t.ic.array[i * 3 + 2] = color.b; }
    if (attrs) for (const k in attrs) t.extra[k].array.set(attrs[k], i * t.extra[k].itemSize);
    return i;
  }
  flush() { for (const t of this.types.values()) { for (const m of t.meshes) { m.count = t.n; m.visible = t.n > 0; } if (t.n) { t.im.needsUpdate = true; t.ic.needsUpdate = true; for (const k in t.extra) t.extra[k].needsUpdate = true; } } }
}
