// Things that go wrong. Each one gives the controller a choice, and a deadline to make it.
import { label } from './sim.js';

const pick = (sim, a) => a[Math.floor(sim.rand() * a.length)];

const KINDS = [
  { w: 3, make(sim) { // doors
    const tr = pick(sim, sim.trains.filter((t) => t.state === 'dwell' && t.doors >= 1 && !t.fault && !t.outOfService && !t.endHere));
    if (!tr) return null;
    tr.fault = 600;
    return { kind: 'door', title: 'Door will not close', where: tr.next, train: tr, limit: 45,
      text: `${label(tr)} is stuck at ${sim.name(tr.next)} with ${Math.round(tr.count)} people on board.`,
      options: [
        { text: 'Lock that door and go', note: '30 s, slower boarding for the rest of the trip', run() { tr.fault = 30; tr.boardFactor = 0.8; } },
        { text: 'Reset the door', note: '15 s, but it fails again one time in three', run() {
          if (sim.rand() < 0.34) { tr.fault = 90; sim.say(`${label(tr)}: the reset failed, technician called`, 'bad'); } else tr.fault = 15; } },
        { text: 'Empty the train', note: 'Everyone gets off, train runs to the depot', run() { tr.fault = 5; tr.outOfService = true; sim.rate1(20, tr.count); } },
      ], fallback: { note: 'nobody answered, a technician walked over', run() { tr.fault = 75; tr.boardFactor = 0.8; } } };
  } },
  { w: 2.5, make(sim) { // signalling
    const i = 1 + Math.floor(sim.rand() * (sim.n - 3)), a = sim.st[i].s + 90, b = sim.st[i + 1].s - 90;
    if (sim.zones.some((z) => z.a < b && z.b > a)) return null;
    const z = { a, b, v: 25 / 3.6, until: sim.t + 540, name: 'signal fault' }; sim.zones.push(z);
    return { kind: 'signal', title: 'Signalling fault', where: i, zone: z, limit: 60,
      text: `Trains lose contact between ${sim.name(i)} and ${sim.name(i + 1)}. They are limited to 25 km/h there.`,
      options: [
        { text: 'Keep running slowly', note: 'About 9 minutes at 25 km/h', run() {} },
        { text: 'Stop trains and fix it now', note: 'Section shut for 2 minutes, then back to normal', run() { z.blocked = true; z.until = sim.t + 120; } },
      ], fallback: { note: 'trains kept running slowly', run() {} } };
  } },
  { w: 2, make(sim) { // medical
    const tr = pick(sim, sim.trains.filter((t) => t.state === 'run' && t.count > 250 && !t.outOfService && Math.abs(sim.st[t.next].s - t.s) > 250));
    if (!tr) return null;
    const next = tr.next;
    return { kind: 'medical', title: 'Passenger taken ill', where: next, train: tr, limit: 35,
      text: `Someone has collapsed on ${label(tr)}, on the way to ${sim.name(next)}.`,
      options: [
        { text: `Ambulance to ${sim.name(next)}`, note: 'Train waits there about 80 s', run() { tr.skip.delete(next); tr.needsStop = 80; } },
        { text: 'Station staff carry them off', note: '35 s, needs a crowd team free', needs: () => sim.teams > 0, run() { tr.skip.delete(next); tr.needsStop = 35; } },
        { text: 'Carry on', note: 'No delay, but passengers will not forgive it', run() { sim.mood = Math.max(0, sim.mood - 9); } },
      ], fallback: { note: 'passengers pulled the alarm', run() { tr.stopFor = 40; tr.needsStop = 80; sim.mood = Math.max(0, sim.mood - 4); } } };
  } },
  { w: 2, make(sim) { // something on the track
    const i = Math.floor(sim.rand() * (sim.n - 1)), dir = sim.rand() < 0.5 ? 0 : 1;
    const mid = sim.st[i].s + (sim.st[i + 1].s - sim.st[i].s) * (0.35 + 0.3 * sim.rand());
    const what = pick(sim, ['A flex banner has blown onto the track', 'A kite string is tangled in the third rail', 'A tree branch is lying on the track', 'Someone has dropped a bag onto the track']);
    const z = { a: mid - 60, b: mid + 60, v: 15 / 3.6, dir, blocked: true, until: sim.t + 900, name: 'object on track' };
    if (sim.trains.some((t) => t.dir === dir && Math.abs(t.s - mid) < 160)) return null;
    sim.zones.push(z);
    return { kind: 'object', title: 'Object on the track', where: i, zone: z, limit: 40,
      text: `${what} between ${sim.name(i)} and ${sim.name(i + 1)}, towards ${sim.name(sim.terminus(dir))}.`,
      options: [
        { text: 'Cut the power, send staff', note: 'Section shut for 2.5 minutes', run() { z.until = sim.t + 150; } },
        { text: 'Creep past at 15 km/h', note: 'No stop, but one time in four it goes wrong', run() {
          if (sim.rand() < 0.26) { z.until = sim.t + 300; sim.say('It caught under a train. The section is shut for 5 minutes', 'bad'); sim.mood = Math.max(0, sim.mood - 4); }
          else { z.blocked = false; z.until = sim.t + 240; } } },
      ], fallback: { note: 'the section stayed shut until staff arrived', run() { z.until = sim.t + 220; } } };
  } },
  { w: 3, make(sim) { // crowd surge
    const evening = sim.shift.key !== 'morning';
    const [i, why] = pick(sim, evening
      ? [[11, 'Two tech parks have finished at the same time'], [12, 'Company buses are stuck in the rain, so everyone is taking the metro'], [4, 'Buses are stuck at the junction and people are switching to the metro'], [15, 'A factory shift has just ended']]
      : [[0, 'Two Green Line trains have arrived at the interchange together'], [4, 'Buses are stuck at the junction and people are switching to the metro'], [3, 'An exam centre nearby opens at nine'], [2, 'A Pink Line train has just emptied out at the interchange']]);
    const dir = evening ? 1 : 0;
    const p = sim.plat[i][i === 0 ? 0 : i === sim.n - 1 ? 1 : dir];
    if (p.surge > 1) return null;
    p.surge = 2.7; const until = sim.t + 330;
    return { kind: 'crowd', title: 'Crowd surge', where: i, plat: p, until, limit: 60,
      text: `${sim.name(i)}: ${why}. The platform has ${Math.round(p.count)} people and is filling fast.`,
      options: [
        { text: 'Send a crowd team', note: 'Faster boarding, safer platform', needs: () => sim.teams > 0 && !p.team, run() { sim.toggleTeam(i); } },
        { text: 'Slow the gates', note: 'People queue outside instead', needs: () => !p.limited, run() { sim.toggleLimit(i); } },
        { text: 'Leave it open', note: 'Fine if a train is close', run() {} },
      ], fallback: { note: 'the gates stayed open', run() {} }, onEnd() { p.surge = 1; } };
  } },
  { w: 1.3, make(sim) { // power
    const i = 2 + Math.floor(sim.rand() * (sim.n - 6)), z = { a: sim.st[i].s - 200, b: sim.st[i + 3].s + 200, v: 45 / 3.6, until: sim.t + 420, name: 'low voltage' };
    if (sim.zones.some((q) => q.a < z.b && q.b > z.a)) return null;
    sim.zones.push(z);
    return { kind: 'power', title: 'Low voltage in the third rail', where: i, zone: z, limit: 60,
      text: `A substation has tripped. Trains from ${sim.name(i)} to ${sim.name(i + 3)} cannot go faster than 45 km/h.`,
      options: [
        { text: 'Turn train AC down', note: 'Full speed again, but packed trains feel worse for 7 minutes', run() { z.v = 99; for (const t of sim.trains) t.comfort = 1.6; } },
        { text: 'Keep the AC on', note: 'Slower trains for 7 minutes', run() {} },
      ], fallback: { note: 'trains kept running slowly', run() {} }, onEnd() { for (const t of sim.trains) t.comfort = 1; } };
  } },
];

export function makeIncident(sim, only) {
  const pool = only ? KINDS.filter((_, i) => i === only.index) : KINDS;
  const total = pool.reduce((a, k) => a + k.w, 0);
  for (let tries = 0; tries < 8; tries++) {
    let r = sim.rand() * total;
    const k = pool.find((x) => (r -= x.w) <= 0) ?? pool[0];
    const inc = k.make(sim);
    if (inc) { inc.id = sim.nextId * 1000 + Math.floor(sim.t); inc.deadline = sim.t + inc.limit; inc.openedAt = sim.t; sim.say(`${inc.title}, ${inc.zone && inc.kind !== 'power' ? 'near ' : ''}${sim.name(inc.where)}`, 'warn'); return inc; }
  }
  return null;
}
export function resolveIncident(sim, inc, option) {
  if (inc.resolved) return;
  if (option.needs && !option.needs()) return;
  inc.resolved = true; inc.chosen = option.text;
  sim.say(`${inc.title}: ${option.text.toLowerCase()}`);
  option.run();
}
export function stepIncidents(sim) {
  for (const inc of sim.incidents) if (!inc.resolved && sim.t > inc.deadline) {
    inc.resolved = true; sim.mood = Math.max(0, sim.mood - 2);
    sim.say(`${inc.title}: ${inc.fallback.note}`, 'bad'); inc.fallback.run();
  }
  for (const tr of sim.trains) if (tr.needsStop && tr.state === 'dwell') { tr.fault = Math.max(tr.fault, tr.needsStop); tr.needsStop = 0; }
  sim.zones = sim.zones.filter((z) => { if (sim.t < z.until) return true; sim.say(`Cleared: ${z.name}`, 'good'); return false; });
  sim.incidents = sim.incidents.filter((inc) => {
    if (!inc.resolved) return true;
    const live = inc.until ? sim.t < inc.until : inc.zone ? sim.zones.includes(inc.zone) : inc.train ? inc.train.fault > 0 || inc.train.needsStop : false;
    if (!live) inc.onEnd?.();
    return live;
  });
}
