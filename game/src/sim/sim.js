// The line: trains, passengers, incidents and what the controller can do about them.
// No graphics in here, so it also runs in Node for the tests.
import { demandMatrix } from './shifts.js';
import { makeIncident, stepIncidents, resolveIncident } from './incidents.js';

export const TRAIN_LEN = 130;
export const COMFORT = 1100;      // people on a six-coach train before it feels packed
export const CRUSH = 1950;        // nobody else fits
export const PLATFORM_SAFE = 750; // people waiting on one platform before it is dangerous
export const TAIL = 190;          // a train turns back this far past the platform
const MARGIN = 45;                // stopping distance kept behind the train ahead
const ACC = 0.95, BRK = 0.85;
const MIN_DWELL = 25, MAX_DWELL = 75;
export const CROSSOVERS = [2, 4, 8, 11]; // where a train can turn early (game assumption)
export const DEPOT = 14;          // Hebbagodi
export const CROWD_TEAMS = 3;

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Sim {
  constructor(path, shift, { seed = 1, incidents = true, warmup = 25 * 60 } = {}) {
    this.path = path; this.shift = shift; this.rand = mulberry(seed);
    this.st = path.stations; this.n = this.st.length;
    this.rate = demandMatrix(this.st, shift);
    this.t = 0; this.log = []; this.incidents = []; this.zones = []; this.nextId = 1;
    this.incidentsOn = false; this.over = false; this.closures = 0;
    this.teams = CROWD_TEAMS; this.reserve = shift.reserve;
    // platforms[station][dir]: waiting[j] = people bound for station j
    this.plat = this.st.map((_, i) => [0, 1].map((dir) => ({
      i, dir, waiting: new Float64Array(this.n), waitSum: 0, count: 0, lastArr: null, lastDep: null, headways: [],
      limited: false, outside: 0, team: false, closedUntil: 0, dangerFor: 0, surge: 1, leftBehind: 0,
    })));
    this.trains = [];
    this.stats = { boarded: 0, arrived: 0, waitTime: 0, leftBehind: 0, packedPaxSec: 0, paxSec: 0, rating: 0, ratingN: 0, skippedPax: 0, stuckSec: 0 };
    this.mood = 82;
    this.placeTrains(shift.trains);
    for (let i = 0; i < warmup; i++) this.step(1);
    // Start the shift with a clean scorecard but a line that is already running.
    this.t = 0; this.log = []; this.closures = 0; this.mood = 82;
    for (const k in this.stats) this.stats[k] = 0;
    for (const p of this.plat.flat()) { p.headways = []; p.leftBehind = 0; p.dangerFor = 0; p.closedUntil = 0;
      if (p.lastArr != null) p.lastArr -= warmup; if (p.lastDep != null) p.lastDep -= warmup; }
    for (const tr of this.trains) tr.arrivedAt -= warmup;
    this.incidentsOn = incidents;
    this.nextIncident = 100 + this.rand() * 60;
  }

  // ---------- setup ----------
  placeTrains(count) {
    const a = this.st[0].s, b = this.st[this.n - 1].s, loop = 2 * (b - a);
    for (let k = 0; k < count; k++) {
      const u = ((k + 0.35) / count) * loop;
      const dir = u < b - a ? 0 : 1;
      this.addTrain(dir, dir === 0 ? a + u : b - (u - (b - a)));
    }
  }
  addTrain(dir, s) {
    const tr = {
      id: this.nextId++, dir, s, v: 0, state: 'run', next: 0, load: new Float64Array(this.n), count: 0,
      timer: 0, dwell: 0, doors: 0, hold: false, skip: new Set(), mode: 'normal', turnAt: null, withdraw: false,
      fault: 0, boardFactor: 1, creep: null, stopFor: 0, arrivedAt: this.t, tail: 0, odo: 0, acc: 0, comfort: 1, outOfService: false,
      why: '',
    };
    tr.next = this.nextStation(dir, s);
    this.trains.push(tr);
    return tr;
  }
  nextStation(dir, s) {
    if (dir === 0) { for (let i = 0; i < this.n; i++) if (this.st[i].s > s + 1) return i; return this.n - 1; }
    for (let i = this.n - 1; i >= 0; i--) if (this.st[i].s < s - 1) return i;
    return 0;
  }
  sgn(dir) { return dir === 0 ? 1 : -1; }
  terminus(dir) { return dir === 0 ? this.n - 1 : 0; }
  name(i) { return this.st[i].name; }
  say(text, kind = 'info') { this.log.push({ t: this.t, text, kind }); if (this.log.length > 200) this.log.shift(); }

  // ---------- queries used by the console ----------
  /** Distance to the train ahead on the same track, or Infinity. */
  ahead(tr) {
    let best = Infinity, who = null; const g = this.sgn(tr.dir);
    for (const o of this.trains) {
      if (o === tr || o.dir !== tr.dir) continue;
      const d = (o.s - tr.s) * g;
      if (d > 0 && d < best) { best = d; who = o; }
    }
    return { d: best, train: who };
  }
  /** Seconds between trains if they were spread evenly. */
  targetHeadway() {
    const L = this.st[this.n - 1].s - this.st[0].s;
    const lap = 2 * (L / (0.47 * this.shift.speed / 3.6) + 70);
    return lap / Math.max(1, this.trains.length);
  }
  /** Predicted gap to the train ahead in seconds, counted round the turnback. */
  gapAhead(tr) {
    const a = this.st[0].s, b = this.st[this.n - 1].s, L = b - a, loop = 2 * L;
    const u = (t) => clamp(t.dir === 0 ? t.s - a : L + (b - t.s), 0, loop);
    let best = loop;
    for (const o of this.trains) { if (o === tr) continue; let d = u(o) - u(tr); if (d < 0) d += loop; if (d < best) best = d; }
    return best / loop * this.targetHeadway() * this.trains.length;
  }
  status(tr) {
    const r = this.gapAhead(tr) / this.targetHeadway();
    return r < 0.5 ? 'bunched' : r > 1.6 ? 'gap' : 'ok';
  }
  evenness() {
    if (this.trains.length < 2) return 1;
    const g = this.trains.map((t) => this.gapAhead(t)), m = g.reduce((a, b) => a + b) / g.length;
    return clamp(1 - Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length) / m, 0, 1);
  }

  // ---------- controller actions ----------
  toggleHold(tr) { tr.hold = !tr.hold; this.say(`${label(tr)} ${tr.hold ? 'will hold' : 'released'}`); return tr.hold; }
  setMode(tr, mode) { tr.mode = mode; this.say(`${label(tr)}: ${mode === 'fast' ? 'recovery speed' : mode === 'slow' ? 'easy speed' : 'normal speed'}`); }
  canSkip(tr, i = this.upcoming(tr)) {
    return i !== this.terminus(tr.dir) && i !== tr.turnAt && !tr.outOfService && (tr.state === 'run' || i !== tr.next);
  }
  upcoming(tr) { return tr.state === 'run' ? tr.next : clamp(tr.next + this.sgn(tr.dir), 0, this.n - 1); }
  toggleSkip(tr, i = this.upcoming(tr)) {
    if (tr.skip.has(i)) { tr.skip.delete(i); this.say(`${label(tr)} will stop at ${this.name(i)}`); return false; }
    // Too late to announce if the train is already braking for the platform.
    if (!this.canSkip(tr, i) || (tr.state === 'run' && i === tr.next && Math.abs(this.st[i].s - tr.s) < 260)) return null;
    tr.skip.add(i); this.say(`${label(tr)} will run through ${this.name(i)}`); return true;
  }
  /** Crossover options still ahead of the train. */
  turnOptions(tr) {
    if (tr.outOfService) return [];
    const from = tr.state === 'run' ? tr.next : this.upcoming(tr);
    return CROSSOVERS.filter((i) => (tr.dir === 0 ? i >= from && i < this.n - 1 : i <= from && i > 0));
  }
  setTurn(tr, i) {
    tr.turnAt = i;
    if (i != null) { tr.skip.delete(i); this.say(`${label(tr)} will turn back at ${this.name(i)}`); }
  }
  toggleWithdraw(tr) { tr.withdraw = !tr.withdraw; this.say(tr.withdraw ? `${label(tr)} goes to the depot at ${this.name(DEPOT)}` : `${label(tr)} stays in service`); }
  canInsert(dir) {
    if (this.reserve < 1) return false;
    const s = this.st[DEPOT].s;
    return this.trains.every((t) => t.dir !== dir || Math.abs(t.s - s) > 480);
  }
  insert(dir) {
    if (!this.canInsert(dir)) return null;
    this.reserve--;
    const tr = this.addTrain(dir, this.st[DEPOT].s);
    tr.next = DEPOT; this.arrive(tr);
    this.say(`${label(tr)} enters service at ${this.name(DEPOT)} towards ${this.name(this.terminus(dir))}`, 'good');
    return tr;
  }
  toggleLimit(i) {
    const on = !this.plat[i][0].limited;
    for (const p of this.plat[i]) p.limited = on;
    this.say(`${this.name(i)}: ${on ? 'gates slowed to limit entry' : 'gates fully open'}`);
    return on;
  }
  toggleTeam(i) {
    const on = !this.plat[i][0].team;
    if (on && this.teams < 1) return null;
    this.teams += on ? -1 : 1;
    for (const p of this.plat[i]) p.team = on;
    this.say(on ? `Crowd team sent to ${this.name(i)}` : `Crowd team leaves ${this.name(i)}`);
    return on;
  }
  choose(incident, option) { resolveIncident(this, incident, option); }

  // ---------- passengers ----------
  stepPassengers(dt) {
    const ramp = 0.9 + 0.2 * Math.sin((this.t / (this.shift.minutes * 60)) * Math.PI);
    for (let i = 0; i < this.n; i++) for (const p of this.plat[i]) {
      const closed = p.closedUntil > this.t;
      const lo = p.dir === 0 ? i + 1 : 0, hi = p.dir === 0 ? this.n : i;
      let total = 0; for (let j = lo; j < hi; j++) total += this.rate[i][j];
      if (total <= 0) { p.count = 0; continue; }
      const noise = 0.7 + 0.6 * this.rand();
      let come = total * dt * ramp * p.surge * noise;
      // Slowed gates let through at most 1.1 people a second; the rest queue outside.
      if (closed) { p.outside += come * 0.4; come = 0; }
      else if (p.limited) { const q = p.outside + come; const pass = Math.min(q, 1.1 * dt); p.outside = q - pass; come = pass; }
      else if (p.outside > 0) { const pass = Math.min(p.outside, 5 * dt); p.outside -= pass; come += pass; }
      for (let j = lo; j < hi; j++) p.waiting[j] += come * this.rate[i][j] / total;
      p.count = sum(p.waiting);
      p.waitSum += (p.count + p.outside * 0.8) * dt;
      this.stats.waitTime += (p.count + p.outside * 0.8) * dt;
      // A platform that stays overfull has to be shut and cleared.
      const safe = PLATFORM_SAFE * (p.team ? 1.35 : 1);
      p.dangerFor = p.count > safe ? p.dangerFor + dt : Math.max(0, p.dangerFor - 2 * dt);
      if (p.dangerFor > 100 && !closed && this.incidentsOn) {
        p.closedUntil = this.t + 180; p.dangerFor = 0; this.closures++; this.mood = Math.max(0, this.mood - 7);
        const gone = 0.45; for (let j = 0; j < this.n; j++) p.waiting[j] *= 1 - gone;
        this.say(`${this.name(i)}: dangerous crowding. Platform shut for 3 minutes`, 'bad');
      }
    }
  }
  rate1(score, people) {
    if (people <= 0) return;
    this.stats.rating += score * people; this.stats.ratingN += people;
    // Mood follows recent passengers: about 6,000 of them turn it over once.
    this.mood += (clamp(score, 0, 100) - this.mood) * (1 - Math.exp(-people / 6000));
  }

  // ---------- trains ----------
  arrive(tr) {
    const i = tr.next, p = this.plat[i][tr.dir];
    tr.state = 'dwell'; tr.v = 0; tr.acc = 0; tr.s = this.st[i].s; tr.timer = 0; tr.doors = 0; tr.arrivedAt = this.t;
    if (p.lastArr != null) { p.headways.push(this.t - p.lastArr); if (p.headways.length > 8) p.headways.shift(); }
    p.lastArr = this.t;
    tr.endHere = i === this.terminus(tr.dir) || tr.turnAt === i || (tr.withdraw && i === DEPOT);
    tr.dwell = MIN_DWELL + 14 * this.rand() ** 2; tr.closing = 0; tr.boardedHere = 0;
  }
  stepDwell(tr, dt) {
    const i = tr.next, p = this.plat[i][tr.dir];
    tr.timer += dt;
    if (tr.closing > 0) {
      tr.closing -= dt; tr.doors = clamp(tr.closing / 3 - 0.33, 0, 1);
      if (tr.closing <= 0) this.depart(tr);
      return;
    }
    tr.doors = clamp((tr.timer - 1) / 2.5, 0, 1);
    let flow = 0;
    if (tr.doors >= 1) {
      // 24 doors, but people crowd the ones by the stairs, so about 60% of them work hard.
      let cap = 24 * 0.62 * 1.15 * tr.boardFactor * dt * (p.team ? 1.45 : 1);
      if (p.count > 350) cap *= 1 - 0.35 * clamp((p.count - 350) / 500, 0, 1);
      const off = tr.endHere || tr.outOfService ? tr.count : tr.load[i];
      if (off > 0.01) {
        const x = Math.min(off, cap), f = x / off;
        if (tr.endHere || tr.outOfService) {
          for (let j = 0; j < this.n; j++) if (tr.load[j] > 0) {
            const y = tr.load[j] * f; tr.load[j] -= y;
            if (j === i) this.finish(tr, y);
            // Turned out early: back to the platform to wait again, and not pleased.
            else { const q = this.plat[i][j > i ? 0 : 1]; q.waiting[j] += y; this.rate1(25, y); }
          }
        } else { tr.load[i] -= x; this.finish(tr, x); }
        cap -= x; flow += x;
      }
      if (cap > 0 && !tr.endHere && !tr.outOfService && p.count > 0.01) {
        const room = CRUSH - sum(tr.load);
        const squeeze = 1 - 0.75 * clamp((sum(tr.load) - COMFORT) / (CRUSH - COMFORT), 0, 1);
        const x = Math.min(p.count, Math.max(0, room), cap * squeeze);
        if (x > 0) {
          const f = x / p.count, w = p.waitSum / Math.max(1, p.count);
          for (let j = 0; j < this.n; j++) { const y = p.waiting[j] * f; p.waiting[j] -= y; tr.load[j] += y; }
          p.waitSum *= 1 - f; p.count -= x;
          this.stats.boarded += x; tr.boardedHere += x; flow += x;
          const packed = clamp((tr.count - COMFORT) / (CRUSH - COMFORT), 0, 1);
          this.rate1(100 - 13 * Math.max(0, w / 60 - 1.5 * this.shift.patience) - 60 * packed * tr.comfort, x);
        }
      }
      tr.count = sum(tr.load);
    }
    tr.flow = flow / dt;
    if (tr.fault > 0) { tr.fault -= dt; tr.why = 'fault'; return; }
    const waitingToAlight = tr.endHere || tr.outOfService ? tr.count : tr.load[i];
    const full = tr.count >= CRUSH - 8;
    const quiet = waitingToAlight < 1 && (p.count < 4 || full || tr.endHere || tr.outOfService);
    const done = tr.timer >= tr.dwell && (quiet || (tr.timer >= MAX_DWELL && waitingToAlight < 1));
    if (!done) { tr.why = 'boarding'; return; }
    if (tr.hold) { tr.why = 'held'; return; }
    if (tr.endHere && !(tr.withdraw && i === DEPOT) && !this.tailClear(tr)) { tr.why = 'waiting for the turnback'; return; }
    if (!tr.endHere && this.blockedAhead(tr) < 30) { tr.why = 'blocked ahead'; return; }
    if (p.count > 20 && full) { p.leftBehind += p.count; this.stats.leftBehind += p.count; this.rate1(38, p.count * 0.5); }
    tr.closing = 4;
  }
  finish(tr, people) { this.stats.arrived += people; }
  depart(tr) {
    const i = tr.next, p = this.plat[i][tr.dir];
    p.lastDep = this.t; tr.doors = 0; tr.closing = 0; tr.why = '';
    if (tr.endHere && tr.withdraw && i === DEPOT) {
      this.trains.splice(this.trains.indexOf(tr), 1); this.reserve++;
      this.say(`${label(tr)} is back in the depot`); return;
    }
    if (tr.endHere) { tr.state = 'tailOut'; tr.tailFrom = i; return; }
    if (tr.outOfService && i === DEPOT) { this.trains.splice(this.trains.indexOf(tr), 1); this.say(`${label(tr)} is back in the depot for repairs`); return; }
    tr.next = i + this.sgn(tr.dir); tr.state = 'run';
  }
  /** Is the turnback beyond this station free, and nobody just about to use the track there? */
  tailClear(tr) {
    const at = this.st[tr.next].s, g = this.sgn(tr.dir);
    return this.trains.every((o) => o === tr || !(
      ((o.state === 'tailOut' || o.state === 'tailWait' || o.state === 'tailIn') && o.tailFrom === tr.next) ||
      (o.dir === tr.dir && (o.s - at) * g > 0 && (o.s - at) * g < TAIL + TRAIN_LEN + 60)));
  }
  zoneLimit(tr) {
    let lim = Infinity; const g = this.sgn(tr.dir);
    for (const z of this.zones) {
      const head = tr.s + g * TRAIN_LEN / 2, back = tr.s - g * TRAIN_LEN / 2;
      const inside = Math.max(head, back) > z.a && Math.min(head, back) < z.b;
      if (z.dir != null && z.dir !== tr.dir) continue;
      if (z.blocked) continue;
      if (inside) lim = Math.min(lim, z.v);
      else { // brake in time for the zone
        const d = ((g > 0 ? z.a : z.b) - head) * g;
        if (d > 0) lim = Math.min(lim, Math.sqrt(z.v * z.v + 2 * BRK * 0.8 * d));
      }
    }
    return lim;
  }
  /** Metres this train may still travel before a blocked section or the train ahead. */
  blockedAhead(tr) {
    const g = this.sgn(tr.dir), a = this.ahead(tr);
    let d = a.d - TRAIN_LEN - MARGIN;
    const head = tr.s + g * TRAIN_LEN / 2;
    for (const z of this.zones) if (z.blocked && (z.dir == null || z.dir === tr.dir)) {
      const e = ((g > 0 ? z.a : z.b) - head) * g;
      const inside = head > z.a && head < z.b;
      if (inside) d = Math.min(d, 0); else if (e > 0) d = Math.min(d, e - 15);
    }
    // A train coming out of a turnback onto this track.
    for (const o of this.trains) if (o !== tr && o.state === 'tailIn' && o.dir === tr.dir) {
      const e = (this.st[o.tailFrom].s - g * (TRAIN_LEN + MARGIN) - tr.s) * g;
      if (e > -30) d = Math.min(d, e);
    }
    return d;
  }
  lineSpeed(tr) {
    let v = this.shift.speed / 3.6;
    if (tr.mode === 'fast') v *= 1.1; else if (tr.mode === 'slow') v *= 0.68;
    // Curves: about 0.9 m/s² sideways.
    for (const o of [0, 40, 90, 150]) {
      const k = Math.abs(this.path.curvature(tr.s + this.sgn(tr.dir) * o));
      if (k > 1e-4) v = Math.min(v, Math.sqrt(0.95 / k + 2 * BRK * 0.6 * o));
    }
    return v;
  }
  drive(tr, target, dt) {
    const g = this.sgn(tr.dir);
    const dStop = Math.max(0, (target - tr.s) * g), dBlock = Math.max(0, this.blockedAhead(tr));
    const lim = Math.min(this.lineSpeed(tr), this.zoneLimit(tr), Math.sqrt(2 * BRK * Math.min(dStop, dBlock)));
    const v0 = tr.v;
    const acc = ACC * (tr.v > 11 ? 11 / tr.v : 1) * (tr.mode === 'fast' ? 1.1 : 1);
    tr.v = tr.v < lim ? Math.min(lim, tr.v + acc * dt) : Math.max(lim, tr.v - 1.25 * dt);
    if (tr.stopFor > 0) { tr.stopFor -= dt; tr.v = Math.max(0, v0 - 1.1 * dt); }
    const go = Math.min(tr.v * dt, dStop);
    tr.s += g * go; tr.odo += go; tr.acc = (tr.v - v0) / dt;
    if (tr.v < 0.3 && dStop > 3 && tr.count > 0) this.stats.stuckSec += dt;
    tr.why = tr.v < 0.3 && dStop > 3 ? (tr.stopFor > 0 ? 'stopped' : 'waiting for the track ahead') : '';
    return dStop - go;
  }
  stepTrain(tr, dt) {
    if (tr.state === 'dwell') return this.stepDwell(tr, dt);
    if (tr.state === 'run') {
      const stop = this.st[tr.next].s;
      if (tr.skip.has(tr.next)) {
        const g = this.sgn(tr.dir), beyond = this.st[tr.next + g].s;
        this.drive(tr, beyond, dt);
        const slow = 40 / 3.6; // platforms are passed slowly
        if (Math.abs(tr.s - stop) < 120 && tr.v > slow) tr.v = Math.max(slow, tr.v - 1.2 * dt);
        if ((tr.s - stop) * g > 0) this.passed(tr);
        return;
      }
      if (this.drive(tr, stop, dt) < 0.6) this.arrive(tr);
      return;
    }
    // Turning back: out to the tail track, change ends, back in on the other platform.
    const at = this.st[tr.tailFrom].s;
    if (tr.state === 'tailOut') {
      if (this.drive(tr, at + this.sgn(tr.dir) * TAIL, dt) < 0.6) { tr.state = 'tailWait'; tr.timer = 0; tr.v = 0; }
    } else if (tr.state === 'tailWait') {
      tr.timer += dt;
      const nd = 1 - tr.dir, g = this.sgn(nd);
      const clear = this.trains.every((o) => {
        if (o === tr || o.dir !== nd) return true;
        const d = (o.s - tr.s) * g; // + means already past us, heading away
        return d > TAIL + TRAIN_LEN + MARGIN || d < -(TRAIN_LEN + 330);
      });
      if (tr.timer > 22 && clear) {
        tr.dir = nd; tr.state = 'tailIn'; tr.next = tr.tailFrom; tr.turnAt = null; tr.skip.clear();
      }
    } else if (this.drive(tr, at, dt) < 0.6) this.arrive(tr);
  }
  passed(tr) {
    const i = tr.next, p = this.plat[i][tr.dir];
    tr.skip.delete(i);
    // People who wanted this stop get off at the next one and double back.
    const lost = tr.load[i]; tr.load[i] = 0;
    tr.next = i + this.sgn(tr.dir);
    tr.load[tr.next] += lost;
    this.stats.skippedPax += lost + p.count * 0.5;
    this.rate1(20, lost); this.rate1(45, p.count * 0.4);
  }
  step(dt) {
    if (this.over) return;
    this.t += dt;
    this.stepPassengers(dt);
    for (const tr of [...this.trains]) {
      this.stepTrain(tr, dt);
      this.stats.paxSec += tr.count * dt;
      this.stats.packedPaxSec += Math.max(0, tr.count - COMFORT) * dt;
      if (tr.v < 0.3 && tr.state === 'run' && tr.count > 0) this.mood = Math.max(0, this.mood - tr.count * dt * 2.2e-6 * 100 / 60);
    }
    if (this.incidentsOn) {
      if (this.t > this.nextIncident && this.incidents.length < 3) {
        const inc = makeIncident(this);
        if (inc) this.incidents.push(inc);
        this.nextIncident = this.t + (130 + this.rand() * 170) / this.shift.events;
      }
      stepIncidents(this, dt);
      if (this.t >= this.shift.minutes * 60 || this.closures >= 4) { this.over = true; }
    }
  }
  report() {
    const s = this.stats, avgWait = s.waitTime / Math.max(1, s.boarded) / 60;
    const raw = s.rating / Math.max(1, s.ratingN) * 0.6 + this.mood * 0.4 - this.closures * 5, [idle, good] = this.shift.par;
    // Doing nothing scores about 50 and a well-played shift about 85, whichever shift it is.
    const score = Math.round(clamp(50 + 35 * (raw - idle) / (good - idle), 0, 100));
    return {
      score, avgWait, carried: Math.round(s.arrived), leftBehind: Math.round(s.leftBehind), closures: this.closures,
      packed: s.packedPaxSec / Math.max(1, s.paxSec), evenness: this.evenness(), mood: Math.round(this.mood),
      grade: score >= 85 ? 'A' : score >= 75 ? 'B' : score >= 62 ? 'C' : score >= 48 ? 'D' : 'E',
      failed: this.closures >= 4,
    };
  }
}
export const label = (tr) => `Y${String(tr.id).padStart(2, '0')}`;
export const sum = (a) => { let t = 0; for (let i = 0; i < a.length; i++) t += a[i]; return t; };
