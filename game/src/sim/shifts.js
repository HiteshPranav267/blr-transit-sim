// The three shifts, and who travels where.
//
// `home` starts from the census catchment in line.json. The census wards stop at the old city
// limit, so the stations from Hosa Road outwards are set by hand here. `work` is a judgement
// (offices at Electronic City and Bommasandra, interchanges at RV Road, Jayadeva and Silk Board),
// not measured data.
const HOME_OVERRIDE = { 10: 42000, 11: 38000, 12: 34000, 13: 40000, 14: 52000, 15: 48000 };
const WORK = [34, 6, 15, 12, 30, 9, 5, 7, 4, 3, 5, 38, 30, 6, 7, 22];
// RV Road is where Green Line riders change, so it feeds in more people than live nearby.
const TRANSFER_IN = { 0: 1.5, 2: 1.15, 4: 1.5 };

// par = raw score from leaving the line alone, and from playing it well (averages over 20 test shifts).
export const SHIFTS = {
  morning: {
    key: 'morning', title: 'Morning peak', clock: 8 * 3600, minutes: 45, sky: 'day',
    blurb: 'Clear sky. Everyone is heading out to Electronic City. Trains fill by BTM Layout and stay full.',
    patience: 1, demand: 33000, toWork: 0.86, trains: 12, reserve: 2, par: [76, 87], speed: 80, events: 0.75, traffic: 1.0,
  },
  monsoon: {
    key: 'monsoon', title: 'Monsoon evening', clock: 17 * 3600 + 45 * 60, minutes: 45, sky: 'rain',
    blurb: 'Heavy rain, lower speeds and more faults. The tech parks empty out in waves towards the city.',
    patience: 1.1, demand: 29000, toWork: 0.16, trains: 12, reserve: 2, par: [76, 90], speed: 65, events: 1.15, traffic: 1.15, rain: true,
  },
  night: {
    key: 'night', title: 'Night service', clock: 20 * 3600 + 30 * 60, minutes: 45, sky: 'night',
    blurb: 'Fewer trains and long gaps. One late train hurts more, and there is only one spare in the depot.',
    patience: 1.6, demand: 17500, toWork: 0.3, trains: 7, reserve: 1, par: [69, 82], speed: 80, events: 0.8, traffic: 0.6,
  },
};

/** Passengers per second from each station to each other station. */
export function demandMatrix(stations, shift) {
  const n = stations.length;
  const home = stations.map((s, i) => (HOME_OVERRIDE[i] ?? s.residents) * (TRANSFER_IN[i] ?? 1));
  const m = stations.map(() => new Float64Array(n));
  let total = 0;
  const gravity = (from, to) => {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const hop = Math.abs(i - j);
      to.w[i][j] += from[i] * to.a[j] * (hop < 2 ? 0.25 : 1) ;
    }
  };
  const a = stations.map(() => new Float64Array(n)), b = stations.map(() => new Float64Array(n));
  gravity(home, { w: a, a: WORK });
  gravity(WORK, { w: b, a: home });
  const sum = (w) => w.reduce((t, r) => t + r.reduce((x, y) => x + y, 0), 0);
  const sa = sum(a), sb = sum(b);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    m[i][j] = ((a[i][j] / sa) * shift.toWork + (b[i][j] / sb) * (1 - shift.toWork)) * shift.demand / 3600;
    total += m[i][j];
  }
  return m;
}
