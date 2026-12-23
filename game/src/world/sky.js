// Sky backdrop, sun, haze and image-based lighting for each shift.
import * as THREE from 'three';
import { env } from './materials.js';
import { vehicleLights } from './vehicles.js';

const base = import.meta.env.BASE_URL;
// el/az = sun position in the photo. tint/gain grade the photo: night uses an overcast sky, darkened
// and warmed, which is how cloud looks above a bright city.
export const LOOK = {
  day: { file: 'day', el: 47.9, az: 214.2, sun: 0xfff0dc, sunI: 4.6, gain: 1, tint: [1, 1, 1], ambient: 1.05, fog: [0.60, 0.655, 0.72], density: 0.00068, exposure: 1.06, wet: 0, night: 0, interior: 0.13, street: 0, station: 0.16, lamps: [0.15, 0.25] },
  rain: { file: 'rain', el: 50, az: 168, sun: 0xdfe6ee, sunI: 0.55, gain: 0.5, tint: [0.92, 0.98, 1.06], ambient: 0.62, fog: [0.335, 0.36, 0.385], density: 0.0019, exposure: 1.12, wet: 1, night: 0.55, interior: 0.05, street: 0.10, station: 0.42, lamps: [5, 2.4] },
  night: { file: 'night', el: 50, az: 209, sun: 0x9db4dd, sunI: 0.16, gain: 0.03, tint: [1.12, 0.98, 0.92], ambient: 0.085, fog: [0.026, 0.0245, 0.0265], density: 0.0011, exposure: 1.35, wet: 0.12, night: 1, interior: 0.0, street: 0.42, station: 0.55, lamps: [9, 3.4] },
};

export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene; this.pmrem = new THREE.PMREMGenerator(renderer);
    this.sun = new THREE.DirectionalLight(); this.sun.castShadow = true;
    const sh = this.sun.shadow; sh.mapSize.set(4096, 4096); sh.bias = -0.00025; sh.normalBias = 0.06; sh.radius = 2.2;
    sh.camera.near = 10; sh.camera.far = 900; this.setShadowSize(150);
    scene.add(this.sun, this.sun.target);
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      uniforms: { map: { value: null }, gain: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, rot: { value: 0 }, haze: { value: new THREE.Vector3() }, hazeH: { value: 0.12 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform sampler2D map; uniform float gain, rot, hazeH; uniform vec3 tint, haze; varying vec3 d;
        void main(){ vec3 n = normalize(d); float y = max(n.y, 0.004);
          vec2 uv = vec2(fract(atan(n.z, n.x) / 6.2831853 + 0.5 + rot), asin(y) / 3.14159265 + 0.5);
          vec3 c = textureLod(map, uv, 0.0).rgb; c = c * c * 6.0 * gain * tint;
          float k = exp(-max(n.y, 0.0) / hazeH); gl_FragColor = vec4(mix(c, haze, k * 0.96), 1.0); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.add(this.dome);
    this.dir = new THREE.Vector3(0, 1, 0);
  }
  setShadowSize(r) { const c = this.sun.shadow.camera; if (this.sr === r) return; this.sr = r; c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); }
  async load(key, sunAz = -0.9) {
    const L = LOOK[key]; this.look = L; this.key = key;
    const [img, bin] = await Promise.all([new THREE.TextureLoader().loadAsync(`${base}sky/${L.file}.jpg`), fetch(`${base}sky/${L.file}.bin`).then((r) => r.arrayBuffer())]);
    img.colorSpace = THREE.NoColorSpace; img.wrapS = THREE.RepeatWrapping; img.minFilter = THREE.LinearFilter; img.generateMipmaps = false;
    const u = this.mat.uniforms; u.map.value = img; u.gain.value = L.gain; u.tint.value.set(...L.tint); u.haze.value.set(...L.fog); u.hazeH.value = L.wet > 0.5 ? 0.3 : L.night ? 0.2 : 0.085;
    // Turn the photo so its sun sits at sunAz in the world (sunAz in turns of the xz circle, radians).
    const az = (L.az / 360 - 0.5) * Math.PI * 2; u.rot.value = (az - sunAz) / (Math.PI * 2);
    const el = THREE.MathUtils.degToRad(L.el); this.dir.set(Math.cos(el) * Math.cos(sunAz), Math.sin(el), Math.cos(el) * Math.sin(sunAz));
    this.sun.color.set(L.sun); this.sun.intensity = L.sunI;
    this.scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(...L.fog, THREE.LinearSRGBColorSpace), L.density);
    env.uWet.value = L.wet; env.uNight.value = L.night; env.uInterior.value = L.interior; env.uStreet.value = L.street; env.uStation.value = L.station; vehicleLights.value.set(...L.lamps);
    // Lighting: the sky above, and what the ground bounces back below. The sun itself is left out,
    // because the directional light already provides it.
    const f = new Float32Array(bin), W = 256, H = 128, d = new Float32Array(W * H * 4), shift = Math.round(-u.rot.value * W);
    let avg = [0, 0, 0], n = 0;
    for (let y = 0; y < 60; y++) for (let x = 0; x < W; x += 4) { for (let c = 0; c < 3; c++) avg[c] += Math.min(f[(y * W + x) * 3 + c], 4); n++; }
    avg = avg.map((v, c) => (v / n) * L.gain * L.tint[c]);
    const sunY = L.sunI * Math.sin(el) / Math.PI, sc = new THREE.Color(L.sun), alb = [0.20, 0.185, 0.165];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, sx = (((x - shift) % W) + W) % W;
      for (let c = 0; c < 3; c++) {
        d[o + c] = y < H / 2 ? Math.min(f[(y * W + sx) * 3 + c], L.wet > 0.5 || L.night ? 9 : 5) * L.gain * L.tint[c] : alb[c] * (avg[c] + sunY * [sc.r, sc.g, sc.b][c]) * (L.night === 1 ? 4 : 1);
      }
      d[o + 3] = 1;
    }
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.flipY = false; t.magFilter = t.minFilter = THREE.LinearFilter;
    // DataTexture rows start at the bottom of the sphere, so flip them.
    for (let y = 0; y < H / 2; y++) for (let x = 0; x < W * 4; x++) { const a = y * W * 4 + x, b = (H - 1 - y) * W * 4 + x, q = d[a]; d[a] = d[b]; d[b] = q; }
    t.needsUpdate = true;
    this.envMap?.dispose(); this.envMap = this.pmrem.fromEquirectangular(t).texture; t.dispose();
    this.scene.environment = this.envMap; this.scene.environmentIntensity = 1;
    this.renderer.toneMappingExposure = L.exposure;
  }
  /** Keep the shadow map centred on what the camera is looking at, moving in whole texels. */
  follow(center) {
    const s = (2 * this.sr) / 4096, m = this.sun.shadow.camera;
    this.sun.position.copy(center).addScaledVector(this.dir, 420); this.sun.target.position.copy(center); this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld();
    m.position.copy(this.sun.position); m.lookAt(this.sun.target.position); m.updateMatrixWorld();
    const r = new THREE.Vector3().setFromMatrixColumn(m.matrixWorld, 0), upv = new THREE.Vector3().setFromMatrixColumn(m.matrixWorld, 1);
    // project the centre on the light's axes in absolute terms and snap that
    const ax = center.dot(r), ay = center.dot(upv);
    const off = r.multiplyScalar(Math.round(ax / s) * s - ax).add(upv.multiplyScalar(Math.round(ay / s) * s - ay));
    this.sun.position.add(off); this.sun.target.position.add(off);
  }
}
