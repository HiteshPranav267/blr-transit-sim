import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildPath } from '../src/sim/path.js';
import { Sim, sum, CRUSH, TRAIN_LEN } from '../src/sim/sim.js';
import { SHIFTS } from '../src/sim/shifts.js';

const path = buildPath(JSON.parse(fs.readFileSync(new URL('../public/line.json', import.meta.url), 'utf8')));

/** A controller who only holds trains that are too close to the one ahead. */
export function holdPolicy(sim) {
  for (const tr of sim.trains) {
    const want = sim.gapAhead(tr) < 0.72 * sim.targetHeadway() && tr.state === 'dwell' && this_hold(tr, sim) < 70;
    if (want !== tr.hold) tr.hold = want;
  }
  for (const inc of sim.incidents) if (!inc.resolved) {
    const o = inc.options.find((x) => !x.needs || x.needs()); sim.choose(inc, o);
  }
}
const this_hold = (tr, sim) => sim.t - tr.arrivedAt;
function play(shift, seed, policy, opts = {}) {
  const sim = new Sim(path, SHIFTS[shift], { seed, ...opts });
  let even = 0, n = 0;
  while (!sim.over && sim.t < SHIFTS[shift].minutes * 60) {
    policy?.(sim); sim.step(1);
    if (sim.t > 600) { even += sim.evenness(); n++; }
  }
  return { sim, even: even / n, report: sim.report() };
}

for (const shift of Object.keys(SHIFTS)) test(`${shift}: trains never overlap and nobody vanishes`, () => {
  for (const seed of [1, 2, 3]) {
    const sim = new Sim(path, SHIFTS[shift], { seed });
    const dt = seed === 3 ? 0.25 : 1; // the game itself uses quarter-second steps
    while (!sim.over) {
      sim.step(dt);
      for (const a of sim.trains) {
        assert.ok(a.count <= CRUSH + 1, `overfull ${a.count}`);
        assert.ok(Number.isFinite(a.s) && a.count >= -1e-6);
        const { d, train } = sim.ahead(a);
        assert.ok(d > TRAIN_LEN - 5, `trains ${a.id}(${a.state}) and ${train?.id}(${train?.state}) ${d.toFixed(0)} m apart at t=${sim.t}, seed ${seed}`);
      }
      for (const p of sim.plat.flat()) assert.ok(sum(p.waiting) >= -1e-6);
    }
    assert.ok(sim.stats.arrived > 2000, 'trains should be carrying people');
  }
});

test('left alone, trains bunch; holding keeps them even and passengers happier', () => {
  for (const shift of Object.keys(SHIFTS)) {
    const avg = (pol) => [1, 2, 3, 4].map((s) => play(shift, s, pol)).reduce((a, r) => ({ even: a.even + r.even / 4, score: a.score + r.report.score / 4, wait: a.wait + r.report.avgWait / 4 }), { even: 0, score: 0, wait: 0 });
    const idle = avg(null), held = avg(holdPolicy);
    console.log(shift, 'idle', idle, 'held', held);
    assert.ok(held.even > idle.even, `${shift}: holding should even out the gaps`);
    assert.ok(held.score > idle.score + 3, `${shift}: playing should beat not playing`);
  }
});

test('the controls do what they say', () => {
  const sim = new Sim(path, SHIFTS.morning, { seed: 4, incidents: false });
  const run = (sec, until) => { for (let k = 0; k < sec; k++) { sim.step(1); if (until?.()) return true; } return false; };
  const held = sim.trains.find((t) => t.state === 'run' && t.next > 2 && t.next < 12); sim.toggleHold(held);
  assert.ok(run(300, () => held.why === 'held')); const at = held.next; run(60); assert.equal(held.next, at); assert.equal(held.state, 'dwell');
  sim.toggleHold(held); assert.ok(run(60, () => held.state === 'run'));

  const skip = sim.trains.find((t) => t.state === 'run' && t !== held && sim.canSkip(t) && Math.abs(sim.st[t.next].s - t.s) > 400), over = skip.next;
  assert.equal(sim.toggleSkip(skip), true); assert.ok(run(300, () => skip.state === 'dwell')); assert.notEqual(skip.next, over);

  const turn = sim.trains.find((t) => t.dir === 0 && t.state === 'run' && sim.turnOptions(t).length), stop = sim.turnOptions(turn)[0]; sim.setTurn(turn, stop);
  assert.ok(run(1200, () => turn.dir === 1)); assert.equal(turn.tailFrom, stop);

  const n = sim.trains.length, spare = sim.reserve; assert.ok(run(600, () => sim.canInsert(0))); const extra = sim.insert(0); assert.equal(sim.trains.length, n + 1); assert.equal(sim.reserve, spare - 1);
  extra.withdraw = true; assert.ok(run(3000, () => !sim.trains.includes(extra))); assert.equal(sim.reserve, spare);
});

for (const shift of Object.keys(SHIFTS)) test(`${shift}: every alarm can be answered every way`, () => {
  const seen = new Set();
  for (let seed = 10; seed < 34; seed++) {
    const sim = new Sim(path, SHIFTS[shift], { seed });
    while (!sim.over) {
      sim.step(1); for (const tr of sim.trains) assert.ok(sim.ahead(tr).d > TRAIN_LEN - 5, `overlap, seed ${seed}, t ${sim.t}`);
      for (const inc of sim.incidents) if (!inc.resolved && sim.t - inc.openedAt > 5) { const k = (seed + inc.id) % (inc.options.length + 1); if (inc.options[k]) { sim.choose(inc, inc.options[k]); seen.add(`${inc.kind}${k}`); } }
    }
    assert.ok(sim.trains.every((t) => t.fault < 600 || sim.incidents.some((i) => i.train === t && !i.resolved)), 'no train is stuck for good');
  }
  for (const kind of ['door', 'signal', 'medical', 'object', 'crowd', 'power']) assert.ok([...seen].some((x) => x.startsWith(kind)), `${kind} never came up`);
});
