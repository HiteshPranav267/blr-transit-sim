// Alignment of the line as a smooth curve, shared by the simulation and the 3D world.
// World axes: x = east, z = south (so north is -z), y = up. Distances in metres.

const STEP = 5;

/** Replace each corner of a polyline with a circular-ish fillet, then resample evenly. */
export function buildPath(line, { extend = 700 } = {}) {
  let p = line.path.map(([x, y]) => [x, -y]);
  // Drop points so close together that a fillet cannot fit between them.
  p = p.filter((a, i) => i === 0 || i === p.length - 1 || dist(a, p[i - 1]) > 60);
  p = [beyond(p[0], p[1], extend), ...p.slice(1, -1), beyond(p[p.length - 1], p[p.length - 2], extend)];

  const fine = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
    const la = dist(a, b), lc = dist(b, c);
    const cut = Math.min(la * 0.48, lc * 0.48, 260);
    const s = lerp(b, a, cut / la), e = lerp(b, c, cut / lc);
    for (let k = 0; k <= 24; k++) {
      const t = k / 24, u = 1 - t;
      fine.push([u * u * s[0] + 2 * u * t * b[0] + t * t * e[0], u * u * s[1] + 2 * u * t * b[1] + t * t * e[1]]);
    }
  }
  fine.push(p[p.length - 1]);

  const cum = [0];
  for (let i = 1; i < fine.length; i++) cum.push(cum[i - 1] + dist(fine[i], fine[i - 1]));
  const length = cum[cum.length - 1];
  const n = Math.floor(length / STEP) + 1;
  let xs = new Float64Array(n), zs = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * STEP;
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const t = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
    xs[i] = fine[j][0] + t * (fine[j + 1][0] - fine[j][0]);
    zs[i] = fine[j][1] + t * (fine[j + 1][1] - fine[j][1]);
  }
  // Soften the change of curvature at each end of a fillet, as a real transition curve does.
  for (let pass = 0; pass < 3; pass++) { xs = blur(xs, 9); zs = blur(zs, 9); }
  const hs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    hs[i] = Math.atan2(zs[b] - zs[a], xs[b] - xs[a]);
    if (i) { while (hs[i] - hs[i - 1] > Math.PI) hs[i] -= 2 * Math.PI; while (hs[i] - hs[i - 1] < -Math.PI) hs[i] += 2 * Math.PI; }
  }

  const path = {
    length: (n - 1) * STEP,
    /** Position and heading at distance s. (tx,tz) is the tangent; the right-hand side is (-tz, tx). */
    at(s, out = {}) {
      const f = Math.min(Math.max(s / STEP, 0), n - 1.0001), i = Math.floor(f), t = f - i;
      const h = hs[i] + t * (hs[i + 1] - hs[i]);
      out.x = xs[i] + t * (xs[i + 1] - xs[i]);
      out.z = zs[i] + t * (zs[i + 1] - zs[i]);
      out.h = h; out.tx = Math.cos(h); out.tz = Math.sin(h);
      return out;
    },
    /** Signed curvature (1/m), positive when turning right. */
    curvature(s) {
      const i = Math.min(Math.max(Math.round(s / STEP), 4), n - 5);
      return (hs[i + 4] - hs[i - 4]) / (8 * STEP);
    },
    project(x, z) {
      let best = Infinity, bi = 0;
      for (let i = 0; i < n; i++) { const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2; if (d < best) { best = d; bi = i; } }
      return bi * STEP;
    },
  };
  path.stations = line.stations.map((st, i) => ({ ...st, i, s: path.project(st.x, -st.y) }));
  // Nudge a station off a curve so its platforms can be straight.
  for (const st of path.stations) {
    let best = st.s, cost = Infinity;
    for (let o = -350; o <= 350; o += 10) {
      let k = 0;
      for (let q = -90; q <= 90; q += 15) k = Math.max(k, Math.abs(path.curvature(st.s + o + q)));
      const c = k * 8000 + Math.abs(o) * 0.05;
      if (c < cost) { cost = c; best = st.s + o; }
    }
    st.s = best;
  }
  return path;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function beyond(end, inner, by) {
  const d = dist(end, inner);
  return [end[0] + ((end[0] - inner[0]) / d) * by, end[1] + ((end[1] - inner[1]) / d) * by];
}
function blur(a, r) {
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const k = Math.min(r, i, a.length - 1 - i);
    let sum = 0;
    for (let j = i - k; j <= i + k; j++) sum += a[j];
    out[i] = sum / (2 * k + 1);
  }
  return out;
}
