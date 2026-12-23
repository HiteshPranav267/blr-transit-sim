// Cameras. Everything is worked out in line coordinates (distance along, metres to the side, height),
// so the view follows the curves of the viaduct and stays out of the buildings.
import * as THREE from 'three';
import { RAIL, TRACK } from '../world/corridor.js';
import { PLAT_Y } from '../world/station.js';
import { Trains } from '../world/train.js';

export const VIEWS = [
  { key: 'chase', name: 'Follow' }, { key: 'cab', name: 'Cab' }, { key: 'platform', name: 'Platform' },
  { key: 'street', name: 'Street' }, { key: 'aerial', name: 'Aerial' },
];
const ORBIT = { chase: { yaw: 2.86, pitch: 0.13, dist: 104, fov: 42 }, aerial: { yaw: 2.84, pitch: 0.42, dist: 230, fov: 42 } };
const HALF = 65.5;
const clamp = THREE.MathUtils.clamp;

export class Director {
  constructor(world, el, fade) {
    this.w = world; this.el = el; this.fade = fade; this.view = 'chase'; this.target = { kind: 'station', i: 5, dir: 0 };
    this.o = { yaw: 0, pitch: 0, dist: 1 }; this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.blend = 1; this.from = null; this.s = 0; this.spot = null;
    this.reset(); this.onPick = () => {};
    let down = null;
    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: 0 }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; down.x = e.clientX; down.y = e.clientY; down.moved += Math.abs(dx) + Math.abs(dy); if (down.moved < 5) return; const k = this.isOrbit ? 0.005 : 0.0032; this.o.yaw += dx * k; this.o.pitch += dy * k * (this.isOrbit ? 1 : 1); this.limit(); });
    el.addEventListener('pointerup', (e) => { if (down && down.moved < 5) this.onPick(e.clientX, e.clientY); down = null; });
    el.addEventListener('pointercancel', () => { down = null; });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.o.dist = clamp(this.o.dist * Math.exp(e.deltaY * 0.0011), this.isOrbit ? 0.22 : 0.45, this.isOrbit ? 3 : 1.35); }, { passive: false });
  }
  get isOrbit() { return this.view === 'chase' || this.view === 'aerial'; }
  limit() { const b = ORBIT[this.view]; this.o.pitch = b ? clamp(this.o.pitch, -0.10 - b.pitch, 1.35 - b.pitch) : clamp(this.o.pitch, -0.9, 0.9); }
  reset() { this.o.yaw = 0; this.o.pitch = 0; this.o.dist = 1; this.spot = null; }
  /** Point the camera at something else, or change the kind of view. Long jumps are hidden by a cut. */
  go(view, target, sim, { cut = false } = {}) {
    if (view === 'cab' && target.kind !== 'train') view = 'platform';
    const same = view === this.view && target.kind === this.target.kind && target.i === this.target.i && target.id === this.target.id && target.dir === this.target.dir;
    if (same && !cut) return;
    const old = { pos: this.pos.clone(), look: this.look.clone(), fov: this.w.camera.fov, s: this.s };
    if (view !== this.view || target.kind !== this.target.kind) { this.reset(); }
    this.spot = null; this.view = view; this.target = { ...target }; this.solve(sim, 0);
    if (cut || Math.abs(this.s - old.s) > 260 || this.pos.distanceTo(old.pos) > 420) {
      this.cutting = true; this.blend = 1; this.from = null;
      const at = { pos: old.pos, look: old.look, fov: old.fov, s: old.s }; this.frozen = at;
      this.fade(() => { this.frozen = null; this.solve(this.simRef ?? sim, 0); this.apply(); this.w.prepare(this.s); if (this.view === 'street') { this.spot = null; this.solve(this.simRef ?? sim, 0); this.apply(); } this.cutting = false; });
    } else { this.from = old; this.blend = 0; }
  }
  place(s, d, y, out) { const q = this.w.path.at(s, this.q ??= {}); return out.set(q.x - q.tz * d, y, q.z + q.tx * d); }
  /** Nearest spot on the footpath to s without a tree or a lamp post in the camera's face. */
  clear(s, d) {
    const near = []; const q = {}, all = this.w.corridor.chunks; for (const c of all.values()) if (Math.abs(c.k * 120 + 60 - s) < 200) for (const p of c.props) if (p.t.startsWith('tree') || p.t === 'lamp' || p.t === 'epole') near.push([p.m.elements[12] + c.ox, p.m.elements[14] + c.oz, p.t.startsWith('tree') ? 7.5 : 3.5]);
    let best = s, score = Infinity; for (let k = 0; k < 25; k++) { const o = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 4, t = clamp(s + o, 60, this.w.path.length - 60); this.w.path.at(t, q); const x = q.x - q.tz * d, z = q.z + q.tx * d; let c = Math.abs(o) * 0.02; for (const [a, b, r] of near) c += Math.max(0, r - Math.hypot(a - x, b - z)); if (c < score) { score = c; best = t; } }
    return best;
  }
  solve(sim, dt) {
    const T = this.target, S = this.w.path.stations; let tr = null, s, g = 1, dir = T.dir ?? 0, d = 0;
    if (T.kind === 'train') { tr = sim?.trains.find((t) => t.id === T.id); if (!tr) { this.lost = true; if (this.lastTrain) s = this.lastTrain.s; else s = S[5].s; } else { s = tr.viewS ?? tr.s; dir = tr.dir; this.lastTrain = { s }; } } else s = S[T.i].s;
    g = dir === 0 ? 1 : -1; d = tr ? Trains.lateral(tr, sim, s) : 0;
    const v = this.view, o = this.o; let fov = 50;
    if (v === 'chase' || v === 'aerial') {
      const b = ORBIT[v], st = T.kind === 'station', yaw = b.yaw + (st ? -0.25 : 0) + o.yaw, dist = b.dist * o.dist * (st && v === 'chase' ? 1.45 : 1), p = b.pitch + (st && v === 'chase' ? 0.06 : 0) + o.pitch;
      const side = g; // mirror for trains going the other way so the same button gives the same picture
      const y = Math.max(1.8, RAIL + 2.2 + dist * Math.sin(p)); let ds = dist * Math.cos(p) * Math.cos(yaw) * g, dd = -dist * Math.cos(p) * Math.sin(yaw) * side + d; const lim = 14.5 + Math.max(0, y - 30) * (v === 'aerial' ? 1 : 3); dd = clamp(dd, -lim, lim);
      if (y > 9.2 && y < RAIL + 3 && Math.abs(dd) < 6.2) dd = 6.2 * (dd < 0 ? -1 : 1);
      this.s = clamp(s + ds, 40, this.w.path.length - 40); this.place(this.s, dd, y, this.pos);
      const ahead = tr && v === 'chase' ? g * 6 : 0; this.place(s + ahead, d * 0.8, RAIL + (st ? 1.5 : 1.6), this.look); fov = b.fov;
    } else if (v === 'cab') {
      const h = s + g * (HALF + 0.9), dl = tr ? Trains.lateral(tr, sim, h) : d; this.s = h; this.place(h, dl, RAIL + 2.55, this.pos); const l2 = tr ? Trains.lateral(tr, sim, h + g * 55) : d; this.place(h + g * 55, l2, RAIL + 1.3, this.look); fov = 58;
    } else if (v === 'platform') {
      let i = T.i; if (tr) i = tr.state === 'run' ? tr.next : tr.tailFrom != null && tr.state !== 'dwell' ? tr.tailFrom : tr.next; const at = S[i].s, side = dir === 0 ? -1 : 1; if (tr && this.platI !== i) { this.platI = i; if (Math.abs(at - this.s) > 260 && !this.cutting) { queueMicrotask(() => { if (this.view === 'platform' && this.target === T && !this.cutting) this.go('platform', T, sim, { cut: true }); }); } }
      this.s = at + g * 19; this.place(this.s, side * 8.3, PLAT_Y + 1.78, this.pos); this.place(at - g * 24, side * 4.3, PLAT_Y + 0.95, this.look); fov = 58;
    } else { // street: stand by the road and watch the train go over
      if (!this.spot || (tr && ((s - this.spot.s) * g > 190 || (s - this.spot.s) * g < -520))) { if (this.spot && !this.cutting) queueMicrotask(() => { if (this.view !== 'street' || this.target !== T || this.cutting) return; this.spot = null; this.go('street', T, sim, { cut: true }); }); const q = tr ? s + g * (tr.v > 2 ? 150 : 96) : s - 118; const d1 = (tr ? -g : -1) * 13.5; this.spot = { s: this.clear(clamp(q, 60, this.w.path.length - 60), d1), d: d1 }; }
      this.s = this.spot.s; this.place(this.s, this.spot.d, 1.86, this.pos); this.place(tr ? s : s - 20, d * 0.6, tr ? RAIL + 1.5 : 10, this.look); fov = 52;
      const dl = this.look.distanceTo(this.pos); if (dl < 26) this.look.lerpVectors(this.pos, this.look, 26 / Math.max(dl, 1));
    }
    if (!this.isOrbit) { // look around freely
      const dir3 = (this.t1 ??= new THREE.Vector3()).subVectors(this.look, this.pos), len = dir3.length(), yaw = Math.atan2(dir3.z, dir3.x) + o.yaw * -1, pit = clamp(Math.asin(dir3.y / len) + o.pitch, -1.3, 1.3); this.look.set(this.pos.x + Math.cos(yaw) * Math.cos(pit) * len, this.pos.y + Math.sin(pit) * len, this.pos.z + Math.sin(yaw) * Math.cos(pit) * len); fov *= o.dist;
    }
    this.fov = fov;
  }
  update(sim, dt) {
    this.simRef = sim;
    if (this.frozen) { const f = this.frozen; this.pos.copy(f.pos); this.look.copy(f.look); this.fov = f.fov; this.s = f.s; this.apply(); return; }
    this.solve(sim, dt);
    if (this.frozen) { const f = this.frozen; this.pos.copy(f.pos); this.look.copy(f.look); this.fov = f.fov; this.s = f.s; this.apply(); return; }
    if (this.blend < 1 && this.from) { this.blend = Math.min(1, this.blend + dt / 1.1); const k = this.blend * this.blend * (3 - 2 * this.blend), f = this.from; this.pos.lerpVectors(f.pos, this.pos, k); this.look.lerpVectors(f.look, this.look, k); this.fov = f.fov + (this.fov - f.fov) * k; }
    this.apply();
  }
  apply() { this.w.wide(this.view === 'aerial' && !this.frozen ? this.look : null); const c = this.w.camera; c.position.copy(this.pos); c.lookAt(this.look); if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); } }
  /** The train nearest to a point on the screen, if any is close enough to be what was clicked. */
  pick(x, y) {
    let best = null, bd = 70; const v = new THREE.Vector3();
    for (const [id, P] of this.w.trains.poses) for (const c of P) { v.set(c.x, RAIL + 2, c.z).project(this.w.camera); if (v.z > 1 || v.z < -1) continue; const d = Math.hypot((v.x * 0.5 + 0.5) * innerWidth - x, (0.5 - v.y * 0.5) * innerHeight - y); if (d < bd) { bd = d; best = id; } }
    return best;
  }
}
void TRACK;
