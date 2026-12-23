// Falling rain: streaks in a box that travels with the camera, kept out from under station roofs.
import * as THREE from 'three';
import { RAIL, PLAT_HALF } from './corridor.js';

const N = 7000, BOX = 34, H = 26;
export class Rain {
  constructor(scene, path) {
    this.path = path;
    const p = new Float32Array(N * 6), e = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('end', new THREE.BufferAttribute(e, 1));
    this.u = { uTime: { value: 0 }, cam: { value: new THREE.Vector3() }, st: { value: new THREE.Vector4(0, 0, 1, 0) }, light: { value: 0.5 } };
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: `attribute float end; uniform float uTime; uniform vec3 cam; uniform vec4 st; varying float a;
        void main() {
          float speed = 8.5 + 2.5 * fract(position.x * 71.3);
          vec3 wind = vec3(0.9, 0.0, 0.5);
          vec3 b = vec3(${BOX}.0, ${H}.0, ${BOX}.0);
          vec3 q = position * b - vec3(0.0, uTime * speed, 0.0) + wind * uTime;
          vec3 w = mod(q - cam + b * 0.5, b) + cam - b * 0.5;
          w += (vec3(0.0, -speed, 0.0) + wind) * end * 0.034;
          vec2 r = w.xz - st.xy; float x = dot(r, st.zw), d = dot(r, vec2(-st.w, st.z));
          bool dry = abs(x) < ${(PLAT_HALF + 1.5).toFixed(1)} && abs(d) < 10.9 && w.y < ${(RAIL + 8.2).toFixed(1)} && w.y > 0.0;
          dry = dry || (abs(d) < 4.6 && w.y < ${(RAIL - 0.4).toFixed(1)} && abs(x) < 400.0); // under the viaduct
          float far = distance(w, cam);
          a = (dry || w.y < 0.0) ? 0.0 : (0.15 + 0.30 * fract(position.z * 37.7)) * smoothstep(0.6, 2.5, far) * (1.0 - smoothstep(10.0, 17.0, far)) * (0.35 + 0.65 * end);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: 'uniform float light; varying float a; void main() { if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.72, 0.79, 0.86) * light, a); }',
    });
    this.mesh = new THREE.LineSegments(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 9; scene.add(this.mesh);
  }
  update(time, camera, s, on) {
    this.mesh.visible = on; if (!on) return;
    this.u.uTime.value = time % 1000; this.u.cam.value.copy(camera.position);
    let best = this.path.stations[0]; for (const t of this.path.stations) if (Math.abs(t.s - s) < Math.abs(best.s - s)) best = t;
    const q = this.path.at(best.s); this.u.st.value.set(q.x, q.z, q.tx, q.tz);
  }
}
