// Development aid: look at the world from any spot.  ?sky=day&s=6900&d=30&y=20&ts=6960&td=0&ty=12
import * as THREE from 'three';
import { Sim } from '../src/sim/sim.js';
import { SHIFTS } from '../src/sim/shifts.js';
import { World } from '../src/world/world.js';
const q = new URLSearchParams(location.search), n = (k, d) => +(q.get(k) ?? d);
const w = window.w = new World(document.body, { quality: q.get('q') ?? 'high' });
await w.load(q.get('sky') ?? 'day');
const sim = window.sim = new Sim(w.path, SHIFTS[{ day: 'morning', rain: 'monsoon', night: 'night' }[q.get('sky') ?? 'day']], { seed: 3, incidents: false });
const tr = sim.trains[0]; // park a train where we want to look:  tr=<s>&dir=0  or  at=<station>
if (q.has('tr')) { tr.s = n('tr', 0); tr.dir = n('dir', 0); tr.state = 'run'; tr.v = 15; tr.doors = 0; tr.count = 900; }
if (q.has('at')) { const i = n('at', 0); sim.trains.splice(0, 1, tr); tr.dir = n('dir', 0); tr.next = i; sim.arrive(tr); tr.timer = 12; tr.doors = n('doors', 1); tr.count = 900; sim.plat[i][0].count = sim.plat[i][1].count = n('crowd', 260); }
const p = w.path.at(n('s', 7300)), t = w.path.at(n('ts', n('s', 7300) + 80));
w.camera.fov = n('fov', 45); w.camera.position.set(p.x - p.tz * n('d', -25), n('y', 17), p.z + p.tx * n('d', -25)); w.camera.lookAt(t.x - t.tz * n('td', 0), n('ty', 11), t.z + t.tx * n('td', 0)); w.camera.updateProjectionMatrix();
window.shoot = (frames = 3) => { for (let i = 0; i < frames; i++) w.frame(0.05, n('s', 7300), sim); };
w.camera.updateMatrixWorld(); w.corridor.update(n('s', 7300), w.camera, true); for (let i = 0; i < 6; i++) w.stations.update(n('s', 7300)); shoot(60);
const gl = w.renderer.getContext(), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); sync();
const t0 = performance.now(); for (let i = 0; i < 12; i++) { shoot(1); sync(); } console.log('lab ms/frame', ((performance.now() - t0) / 12).toFixed(1), 'tris', w.stats().tris, 'calls', w.stats().calls, w.gpu);
document.title = 'ready';
