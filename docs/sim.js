// The blrsim trip planner in JavaScript, so the trip page runs in a browser with no server.
// Same rules as src/blrsim/network.py and router.py; tests/test_js.py checks they agree.
(function (root) {
  const OPEN = 25200, CLOSE = 46800, NEVER = 2e9, WALK = 1000, CHANGE = 380;
  const walk = d => Math.floor(60 + d); // seconds: 1 m/s in a straight line, plus a minute

  function crc32(s) {
    let c = ~0;
    for (const b of new TextEncoder().encode(s)) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  }

  // A line that ends where it starts.
  function isLoop(l) {
    const a = l.stations[0], b = l.stations[l.stations.length - 1];
    return l.stations.length > 3 && Math.abs(a[2] - b[2]) < 1 && Math.abs(a[3] - b[3]) < 1;
  }

  function sorted(c) {
    const n = c.dep.length, key = new Float64Array(n);
    for (let i = 0; i < n; i++) key[i] = ((c.dep[i] - OPEN) * 65536 + Math.min(65535, c.arr[i] - c.dep[i])) * 2097152 + i;
    key.sort();
    const out = {};
    for (const f of ["dep", "arr", "frm", "to", "trip"]) {
      const a = new Int32Array(n), b = c[f];
      for (let i = 0; i < n; i++) a[i] = b[key[i] % 2097152];
      out[f] = a;
    }
    return out;
  }

  // Today's BMTC timetable, as written by blrsim/web.py.
  function unpack(buffer) {
    const size = new DataView(buffer).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
    const all = new Uint16Array(buffer.slice(4 + size)), a = {};
    let at = 0;
    for (const [k, n] of h.arrays) { a[k] = all.subarray(at, at + n); at += n; }
    const start = [0];
    for (const n of a.patternLen) start.push(start[start.length - 1] + n);
    const dep = [], arr = [], frm = [], to = [], trip = [];
    let r = 0;
    for (let t = 0; t < a.pattern.length; t++) {
      const p = a.pattern[t], s = start[p];
      let clock = a.first[t] * 2 + h.zero;
      for (let k = 0; k < a.patternLen[p] - 1; k++) {
        const end = clock + a.ride[r++];
        if (clock >= OPEN && clock < CLOSE) { dep.push(clock); arr.push(end); frm.push(a.patternStops[s + k]); to.push(a.patternStops[s + k + 1]); trip.push(t); }
        clock = end;
      }
    }
    return { conn: sorted({ dep, arr, frm, to, trip }), trips: a.pattern.length, routes: h.routes, route: a.route,
      xy: h.xy.map((v, i) => i % 2 ? null : [v, h.xy[i + 1]]).filter(Boolean), names: h.names };
  }

  // lines: {id, mode, speed, headway, stations: [[name, metres along, x, y], ...]}; bus: unpack() result or null
  function build(lines, bus) {
    const xy = bus ? [...bus.xy] : [], names = bus ? [...bus.names] : [], label = [];
    const c = { dep: [], arr: [], frm: [], to: [], trip: [] };
    let trips = bus ? bus.trips : 0;
    const first = trips;
    for (const l of lines) {
      const loop = isLoop(l), size = l.stations[l.stations.length - 1][1] - l.stations[0][1];
      const s = loop ? l.stations.slice(0, -1) : l.stations; // on a loop the last station is the first again
      const n = s.length, base = xy.length, gap = Math.round(l.headway * 60), v = l.speed / 3.6;
      for (const p of s) { xy.push([p[2], p[3]]); names.push(p[0]); }
      if (loop) { // trains keep circling, spread evenly in both directions
        const lap = size / v, trains = Math.ceil(lap / gap), begin = 25200 - lap + crc32(l.id) % gap;
        for (const way of [1, -1]) for (let k = 0; k < trains; k++, trips++) {
          label.push(l);
          const t = begin + k * lap / trains, at = i => ((way * i) % n + n) % n, far = i => Math.floor(i / n) * size + (way > 0 ? s[at(i)][1] - s[0][1] : (size - s[at(i)][1] + s[0][1]) % size);
          for (let i = 0; ; i++) {
            const d = Math.floor(t + far(i) / v);
            if (d >= CLOSE) break;
            if (d < OPEN) continue;
            c.dep.push(d); c.arr.push(Math.floor(t + far(i + 1) / v)); c.frm.push(base + at(i)); c.to.push(base + at(i + 1)); c.trip.push(trips);
          }
        }
        continue;
      }
      for (const back of [false, true]) {
        const at = k => back ? n - 1 - k : k, run = k => Math.abs(s[at(k)][1] - s[at(0)][1]) / v;
        for (let t = 25200 + crc32(l.id) % gap; t < CLOSE; t += gap, trips++) {
          label.push(l);
          for (let k = 0; k < n - 1; k++) {
            const d = Math.floor(t + run(k));
            if (d >= CLOSE) break;
            c.dep.push(d); c.arr.push(Math.floor(t + run(k + 1))); c.frm.push(base + at(k)); c.to.push(base + at(k + 1)); c.trip.push(trips);
          }
        }
      }
    }
    let conn = sorted(c);
    if (bus) { // both lists are in order already, so merge them
      const a = bus.conn, b = conn, n = a.dep.length + b.dep.length, m = {};
      for (const f in a) m[f] = new Int32Array(n);
      for (let i = 0, j = 0, k = 0; k < n; k++) {
        const left = j >= b.dep.length || (i < a.dep.length && a.dep[i] <= b.dep[j]), s = left ? a : b, q = left ? i++ : j++;
        for (const f in a) m[f][k] = s[f][q];
      }
      conn = m;
    }
    // Walks between nearby stops, found with a grid so we don't compare every pair.
    const grid = new Map(), key = (x, y) => Math.floor(x / CHANGE) * 100003 + Math.floor(y / CHANGE), foot = Array.from(xy, () => []);
    xy.forEach((p, i) => { const k = key(...p); grid.has(k) ? grid.get(k).push(i) : grid.set(k, [i]); });
    xy.forEach((p, i) => {
      for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++)
        for (const j of grid.get(key(p[0] + dx * CHANGE, p[1] + dy * CHANGE)) || []) {
          const d = Math.hypot(p[0] - xy[j][0], p[1] - xy[j][1]);
          if (i !== j && d <= CHANGE) foot[i].push(j, walk(d));
        }
    });
    return { ...conn, xy, names, trips, foot, nameOf: t => t < first ? { bmtc: bus.routes[bus.route[t]] } : { line: label[t - first] } };
  }

  // Stops you can walk to. Far from any stop, allow the nearest three within 3 km.
  function reach(net, p) {
    const all = net.xy.map((q, i) => [i, Math.hypot(q[0] - p[0], q[1] - p[1])]);
    const close = all.filter(a => a[1] <= WALK);
    return (close.length ? close : all.filter(a => a[1] <= 3000).sort((a, b) => a[1] - b[1]).slice(0, 3)).map(a => [a[0], walk(a[1])]);
  }

  // One trip from a to b, leaving at `start`. `hassle` is extra seconds charged per change, so the
  // planner doesn't suggest an extra change to save a few seconds. It never counts towards the time shown.
  function plan(net, a, b, start, hassle = 0, ends = [reach(net, a), reach(net, b)]) {
    const { dep, arr, frm, to, trip, foot } = net, n = net.xy.length;
    const best = new Float64Array(n).fill(NEVER), ridden = new Float64Array(n).fill(NEVER);
    const on = new Int32Array(net.trips).fill(-1), inn = new Int32Array(n).fill(-1), out = new Int32Array(n).fill(-1);
    const egress = new Map(ends[1]);
    const crow = Math.hypot(a[0] - b[0], a[1] - b[1]);
    let done = walk(crow) <= 1500 ? start + walk(crow) : NEVER, last = null;
    for (const [s, w] of ends[0]) best[s] = Math.min(best[s], start + w);
    let lo = 0, hi = dep.length;
    while (lo < hi) { const m = (lo + hi) >> 1; dep[m] < start ? lo = m + 1 : hi = m; }
    for (let i = lo; i < dep.length && dep[i] < done; i++) {
      const t = trip[i];
      if (on[t] < 0 && best[frm[i]] <= dep[i]) on[t] = i;
      if (on[t] < 0) continue;
      const s = to[i], now = arr[i];
      if (egress.has(s) && now + egress.get(s) < done) { done = now + egress.get(s); last = [on[t], i]; }
      if (now < ridden[s]) {
        ridden[s] = now;
        if (now + 45 + hassle < best[s]) { best[s] = now + 45 + hassle; inn[s] = on[t]; out[s] = i; }
        const w = foot[s];
        for (let k = 0; k < w.length; k += 2) if (now + w[k + 1] + hassle < best[w[k]]) { best[w[k]] = now + w[k + 1] + hassle; inn[w[k]] = on[t]; out[w[k]] = i; }
      }
    }
    if (done >= NEVER) return null;
    const legs = [];
    if (last) {
      legs.unshift(last);
      for (let s = frm[last[0]]; inn[s] >= 0 && legs.length < 12; s = frm[legs[0][0]]) legs.unshift([inn[s], out[s]]);
    }
    // If the next vehicle also calls where this leg began, wait there for it instead.
    for (let k = 0; k < legs.length - 1;) {
      const [x] = legs[k], [c, d] = legs[k + 1];
      let hit = -1;
      for (let i = x; i < c; i++) if (trip[i] === trip[c] && frm[i] === frm[x]) hit = i;
      if (hit >= 0) { legs.splice(k, 2, [hit, d]); k = Math.max(k - 1, 0); } else k++;
    }
    return { start, seconds: done - start, legs: legs.map(([x, y]) => {
      const stops = [frm[x]], times = [dep[x]];
      for (let i = x; i <= y; i++) if (trip[i] === trip[x]) { stops.push(to[i]); times.push(arr[i]); }
      return { ...net.nameOf(trip[x]), stops, times };
    }) };
  }

  // Leave at seven moments across an hour and return the middle trip.
  function typical(net, a, b, start, hassle = 120) {
    const ends = [reach(net, a), reach(net, b)], all = [];
    for (let k = 0; k < 7; k++) { const p = plan(net, a, b, start + k * 600, hassle, ends); if (p) all.push(p); }
    return all.length < 4 ? null : all.sort((p, q) => p.seconds - q.seconds)[3];
  }

  // The points a ride passes through. Today's buses and local routes go stop to stop; other lines
  // follow their drawn path, the right way round if the line is a loop.
  function track(net, leg) {
    const stops = leg.stops.map(i => net.xy[i]), l = leg.line, end = stops[stops.length - 1];
    if (!l || l.mode === "local") return stops;
    const p = [];
    for (let i = 0; i < l.path.length; i += 2) p.push([l.path[i] * 10, l.path[i + 1] * 10]);
    // The drawn path is simplified, so a station on a straight stretch may have no vertex of its own.
    // Snapping to the nearest vertex then sends the ride off to a neighbour and back. Add each station
    // as a vertex, in order along the path, before matching.
    const adds = (l.stations || []).map(s => {
      let best = Infinity, seg = 0, t = 0;
      for (let i = 0; i + 1 < p.length; i++) {
        const dx = p[i + 1][0] - p[i][0], dy = p[i + 1][1] - p[i][1], L = dx * dx + dy * dy;
        const u = L ? Math.max(0, Math.min(1, ((s[2] - p[i][0]) * dx + (s[3] - p[i][1]) * dy) / L)) : 0;
        const d = Math.hypot(p[i][0] + u * dx - s[2], p[i][1] + u * dy - s[3]);
        if (d < best) { best = d; seg = i; t = u; }
      }
      return { seg, t, pt: [s[2], s[3]], d: best };
    }).filter(a => a.d < 400).sort((a, b) => b.seg - a.seg || b.t - a.t);
    for (const a of adds) p.splice(a.seg + 1, 0, a.pt);
    const near = q => {
      let best = Infinity, k = 0;
      p.forEach((v, i) => { const d = Math.hypot(v[0] - q[0], v[1] - q[1]); if (d < best) { best = d; k = i; } });
      return k;
    };
    const a = near(stops[0]), b = near(end);
    if (!isLoop(l)) return [stops[0], ...(a <= b ? p.slice(a, b + 1) : p.slice(b, a + 1).reverse()).slice(1, -1), end];
    const ring = l.stations.slice(0, -1), n = ring.length, m = p.length - 1;
    const at = q => ring.findIndex(v => v[2] === q[0] && v[3] === q[1]);
    const way = (at(stops[1]) - at(stops[0]) + n) % n === 1 ? 1 : -1, out = [stops[0]];
    for (let i = a % m, c = 0; c < m && i !== b % m; c++) { i = (i + way + m) % m; if (i !== b % m) out.push(p[i]); }
    return [...out, end];
  }

  const api = { track, unpack, build, plan, typical, isLoop, crc32 };
  if (typeof module !== "undefined") module.exports = api; else root.BLRSIM = api;
})(globalThis);
