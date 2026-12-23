import * as THREE from 'three';
import { buildPath } from '../sim/path.js';
import { Sky } from './sky.js';
import { env, preloadTextures, makeMaterials } from './materials.js';
import { Corridor } from './corridor.js';
import { makeTrees } from './trees.js';
import { makePost } from './post.js';
import { Trains } from './train.js';
import { Stations } from './station.js';
import { People } from './people.js';
import { Crowd } from './crowd.js';
import { Traffic } from './traffic.js';
import { Rain } from './rain.js';

const TEX = ['asphalt', 'concrete', 'granular', 'pavers', 'tiles', 'grass', 'plaster_painted', 'plaster_worn', 'shutter'];

export class World {
  constructor(el, { quality = 'high' } = {}) {
    this.quality = quality;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    r.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 1.5 : 1)); r.setSize(innerWidth, innerHeight); el.prepend(r.domElement);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    const x = r.getContext(), dbg = x.getExtension('WEBGL_debug_renderer_info'); this.gpu = dbg ? x.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.3, 4000);
    this.sky = new Sky(r, this.scene); this.time = 0; this.focus = new THREE.Vector3();
    addEventListener('resize', () => this.resize());
  }
  async load(skyKey, onStep = () => {}) {
    onStep('Reading the line');
    this.path = buildPath(await (await fetch(`${import.meta.env.BASE_URL}line.json`)).json());
    onStep('Loading surfaces and sky');
    await Promise.all([preloadTextures(TEX), this.sky.load(skyKey)]);
    makeMaterials();
    onStep('Planting trees'); this.trees = makeTrees();
    onStep('Building the viaduct and the street'); this.corridor = new Corridor(this.scene, this.path, this.trees);
    const S = this.path.stations;
    this.trains = new Trains(this.scene, [S[S.length - 1].name, S[0].name]); this.stations = new Stations(this.scene, this.path);
    onStep('Bringing in people and traffic');
    this.people = new People(this.scene); this.traffic = new Traffic(this.scene, this.path, this.people); this.crowd = new Crowd(this.path, this.people);
    await Promise.all([this.people.load(), this.traffic.load()]);
    this.rain = new Rain(this.scene, this.path); this.baseRatio = this.renderer.getPixelRatio();
    this.post = makePost(this.renderer, this.scene, this.camera, this.quality);
  }
  resize() { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.renderer.setSize(innerWidth, innerHeight); this.post?.composer.setSize(innerWidth, innerHeight); }
  /** Change the weather and time of day without rebuilding the city. */
  async setSky(key) { if (this.sky.key !== key) await this.sky.load(key); }
  /** Render at a fraction of full resolution to keep the frame rate up. */
  setScale(k) { this.scale = k; this.renderer.setPixelRatio(this.baseRatio * k); this.post.composer.setSize(innerWidth, innerHeight); }
  /** Build everything near s straight away, for a cut to a new place. */
  prepare(s) { this.camera.updateMatrixWorld(); this.corridor.update(s, this.camera, true); for (let i = 0; i < 6; i++) this.stations.update(s); this.traffic.cars.length = 0; }
  /** From the air, shadows have to reach much further. */
  wide(at) { const on = !!at; this.wideAt = at; if (on === this.isWide) return; this.isWide = on; this.sky.setShadowSize(on ? 300 : 150); for (const [k, t] of this.corridor.inst.types) if (k.endsWith('~')) for (const m of t.meshes) m.castShadow = on; }
  stats() { return { tris: this.renderer.info.render.triangles, calls: this.renderer.info.render.calls }; }
  /** Draw one frame. `s` = where along the line the camera is; `sim` may be null. */
  frame(dt, s, sim, level = 1, simDt = dt) {
    this.time += dt; env.uTime.value = this.time; this.renderer.info.reset();
    this.camera.updateMatrixWorld(); this.corridor.update(s, this.camera); this.stations.update(s);
    this.people.begin(this.camera);
    if (sim) { this.trains.update(sim, this.camera); this.crowd.update(simDt, sim, s, this.camera); this.crowd.riders(sim, this.trains.poses, this.camera); }
    this.traffic.update(dt, s, level, env.uWet.value > 0.5); this.traffic.draw(this.camera, env.uNight.value, env.uWet.value); this.crowd.street(dt, s);
    this.people.end(); this.rain.update(this.time, this.camera, s, env.uWet.value > 0.5);
    const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
    this.focus.copy(this.camera.position).addScaledVector(dir, this.sky.sr * 0.72); if (this.wideAt) this.focus.copy(this.wideAt); this.focus.y = 6; this.sky.follow(this.focus);
    this.post.composer.render(dt);
  }
}
