// People on the platforms, inside trains and on the footpaths, driven by the numbers in the simulation.
import { look } from './people.js';
import { PLAT_Y, STAIRS } from './station.js';
import { DOORS, FLOOR, PITCH, COACHES } from './train.js';
import { RAIL } from './corridor.js';

const hash = (n) => { const x = Math.sin(n * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x); };
const MAX = 150; // drawn per platform

export class Crowd {
  constructor(path, people) { this.path = path; this.people = people; this.plats = new Map(); this.walkers = []; this.id = 1; this.q = {}; }
  doorX(k) { const c = Math.floor(k / 4), d = k % 4; return (COACHES / 2 - 0.5 - c) * PITCH + DOORS[d]; }
  update(dt, sim, focus, camera) {
    this.dt = dt;
    for (const st of sim.st) for (const dir of [0, 1]) {
      const key = st.i * 2 + dir;
      if (Math.abs(st.s - focus) > 330) { this.plats.delete(key); continue; }
      const p = sim.plat[st.i][dir]; let P = this.plats.get(key);
      const want = Math.min(MAX, Math.round(p.count * (p.count > 250 ? 0.42 : 0.6)));
      if (!P) { P = { a: [], out: 0 }; this.plats.set(key, P); for (let i = 0; i < want; i++) P.a.push(this.waiter(true)); }
      const tr = sim.trains.find((t) => t.state === 'dwell' && t.next === st.i && t.dir === dir), open = tr && tr.doors > 0.8 && !tr.closing;
      const waiting = P.a.filter((a) => a.mode === 'wait' || a.mode === 'come');
      if (open && !tr.endHere && !tr.outOfService) { // the ones closest to a door go first
        const n = Math.max(0, waiting.length - want); let k = Math.min(n, Math.ceil(dt * 16)); waiting.sort((a, b) => a.rank - b.rank); for (const a of waiting) { if (k-- <= 0) break; a.mode = 'board'; a.tx = this.doorX(a.door) + (hash(a.id) - 0.5) * 0.7; a.td = 2.2; }
      } else if (waiting.length < want && Math.random() < dt * (2 + (want - waiting.length) * 0.4)) P.a.push(this.waiter(false));
      else if (!tr && waiting.length > want + 6) { const a = waiting[Math.floor(Math.random() * waiting.length)]; this.leave(a); }
      if (open && tr.timer < 22 && (tr.endHere || tr.load[st.i] > 2) && P.a.length < MAX + 90) { P.out += dt * Math.min(14, 3 + (tr.endHere ? tr.count : tr.load[st.i]) * 0.05); while (P.out > 1) { P.out--; const a = this.waiter(false); a.x = this.doorX(Math.floor(Math.random() * 24)) + (Math.random() - 0.5) * 0.8; a.d = 2.6; this.leave(a); P.a.push(a); } }
      const g = dir === 0 ? 1 : -1, side = dir === 0 ? -1 : 1;
      for (let i = P.a.length - 1; i >= 0; i--) {
        const a = P.a[i]; let clip = 'idle', h;
        if (a.mode !== 'wait') {
          const dx = a.tx - a.x, dd = a.td - a.d, l = Math.hypot(dx, dd), v = 1.32 * a.speed * dt;
          if (l < v + 0.05) { if (a.mode === 'come') { a.mode = 'wait'; a.x = a.tx; a.d = a.td; } else if (a.mode === 'leave' && a.via) { a.tx = a.via[0]; a.td = a.via[1]; a.via = null; } else { P.a.splice(i, 1); continue; } }
          else { a.x += (dx / l) * v; a.d += (dd / l) * v; } a.face = Math.atan2(dd * side, dx * g); clip = 'walk';
        } else { const f = (a.look.h < 0.75 ? -side * Math.PI / 2 : (a.look.k - 0.5) * 5) + (a.look.k - 0.5) * 0.9; a.face += Math.atan2(Math.sin(f - a.face), Math.cos(f - a.face)) * Math.min(1, dt * 3); clip = a.look.k > 0.62 ? 'phone' : 'idle'; }
        this.path.at(st.s + g * a.x, this.q); const q = this.q, d = side * a.d; h = q.h + a.face;
        const down = a.mode === 'leave' && !a.via ? Math.max(0, 1 - Math.hypot(a.tx - a.x, a.td - a.d) / 8) * 2.7 : a.mode === 'come' && a.up > 0 ? (a.up -= dt * 0.25, Math.max(0, a.up) * 2.5) : 0;
        this.people.put(a.look.who, q.x - q.tz * d, PLAT_Y - down, q.z + q.tx * d, h, clip, a.look.phase, a.look.tint, 1, clip === 'walk' ? a.speed : 1, a.look.scale);
      }
    }
  }
  waiter(placed) {
    const id = this.id++, L = look(id), door = Math.floor(hash(id * 3.3) ** 1 * 24), stair = STAIRS[hash(id) < 0.5 ? 0 : 1], q = Math.floor(hash(id * 5.1) * 7), x = this.doorX(door) + (hash(id * 1.7) - 0.5) * 3.4, d = Math.min(6.2, 4.75 + q * 0.34 + hash(id * 2.9) * 0.3);
    return { id, look: L, door, rank: q + hash(id), mode: placed ? 'wait' : 'come', x: placed ? x : stair * 0.84, d: placed ? d : 7.65, tx: x, td: d, face: 0, speed: 0.85 + 0.4 * L.k, up: 0 };
  }
  leave(a) { const s = a.x < 0 ? -1 : 1; a.mode = 'leave'; a.via = [s * 29.4, 7.6 + (hash(a.id) - 0.5) * 1.2]; a.tx = a.via[0]; a.td = a.via[1]; a.via = [s * 41, 7.6 + (hash(a.id) - 0.5) * 1.2]; }
  /** Passengers seen through the windows of nearby trains. */
  riders(sim, poses, camera) {
    const e = camera.matrixWorld.elements;
    for (const tr of sim.trains) { const P = poses.get(tr.id); if (!P) continue;
      P.forEach((c, i) => {
        const far = Math.hypot(c.x - e[12], c.z - e[14], RAIL - e[13]); if (far > 75) return;
        const cs = Math.cos(c.h), sn = Math.sin(c.h), n = Math.min(far < 40 ? 44 : 26, Math.round((tr.count / COACHES) * (0.75 + 0.5 * hash(tr.id * 9 + i)) * 0.2) + (tr.count > 5 ? 3 : 0));
        for (let k = 0; k < n; k++) {
          const id = tr.id * 1000 + i * 100 + k, L = look(id), sit = k < 24 && k % 2 === 0; let x, z, h, y = RAIL + FLOOR;
          if (sit) { const b = Math.floor(k / 2), q = b % 2 ? 1 : -1; x = [-5.1, 0, 5.1][Math.floor(b / 2) % 3] + (hash(id) - 0.5) * 2.6; z = q * 1.02; h = -q * Math.PI / 2; y += 0.0; } else { x = (hash(id) - 0.5) * 17; z = (hash(id * 1.3) - 0.5) * 1.3; h = hash(id * 2.1) * 6.3; }
          this.people.put(L.who, c.x + cs * x - sn * z, y, c.z + sn * x + cs * z, c.h + h, sit ? 'sit' : L.k > 0.6 ? 'phone' : 'idle', L.phase, L.tint, 1, 1, L.scale);
        }
      });
    }
  }
  /** A few pedestrians on the footpaths. */
  street(dt, focus) {
    if (this.walkers.length < 90) this.walkers.push({ L: look(this.id++), s: focus + (Math.random() - 0.5) * 300, d: 13.9 + Math.random() * 1.9, side: Math.random() < 0.5 ? -1 : 1, g: Math.random() < 0.5 ? -1 : 1, still: Math.random() < 0.3 });
    for (const w of this.walkers) { if (Math.abs(w.s - focus) > 160) { w.s = focus + (Math.random() < 0.5 ? -1 : 1) * (100 + Math.random() * 55); w.side = Math.random() < 0.5 ? -1 : 1; } const v = 0.85 + 0.4 * w.L.k; if (!w.still) w.s += w.g * v * 1.32 * dt; this.path.at(w.s, this.q); const q = this.q, d = w.side * w.d; this.people.put(w.L.who, q.x - q.tz * d, 0.17, q.z + q.tx * d, q.h + (w.still ? w.L.h * 6.3 : w.g < 0 ? Math.PI : 0), w.still ? (w.L.k > 0.5 ? 'phone' : 'idle') : 'walk', w.L.phase, w.L.tint, 0, w.still ? 1 : v, w.L.scale); }
  }
}
