// The control desk drawn over the 3D view: status bar, incident cards, the selected train or station, and the line map.
import { COMFORT, CRUSH, PLATFORM_SAFE, DEPOT, label, sum } from '../sim/sim.js';
import { VIEWS } from './director.js';

const $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
const svg = (n, a = {}, parent) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); parent?.append(e); return e; };
const mmss = (t) => { t = Math.max(0, Math.round(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const clock = (t, sec = true) => { const h = Math.floor(t / 3600) % 24, m = Math.floor(t / 60) % 60, s = Math.floor(t % 60), p = (x) => String(x).padStart(2, '0'); return `${p(h)}:${p(m)}${sec ? `:${p(s)}` : ''}`; };
const num = (n) => Math.round(n).toLocaleString('en-IN');
const loadColor = (n) => (n < 700 ? '#cfd6d2' : n < COMFORT ? '#f7c600' : n < 1550 ? '#ff9a2e' : '#ff5b45');
const crowdColor = (n, safe) => (n < safe * 0.45 ? '#9aa3a6' : n < safe * 0.8 ? '#f7c600' : n < safe ? '#ff9a2e' : '#ff5b45');
const set = (el, html) => {
  if (!el || el._h === html) return; const f = el.contains(document.activeElement) ? document.activeElement.dataset : null; el._h = html; el.innerHTML = html;
  if (f?.a) (el.querySelector(`[data-a="${f.a}"][data-v="${f.v}"]`) ?? el.querySelector(`[data-a="${f.a}"]`))?.focus({ preventScroll: true }); // keep the keyboard's place
};

export class UI {
  constructor(game) {
    this.g = game; this.sel = null; this.tips = localStorage.getItem('tips') !== 'done'; this.warned = new Map();
    $('ui').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { game.sound.click(); this.act(b.dataset.a, b.dataset.v); } });
    $('right').addEventListener('change', (e) => { if (e.target.dataset.a === 'turn') { const tr = this.train(); if (tr) game.sim.setTurn(tr, e.target.value === '' ? null : +e.target.value); e.target.blur(); this.draw(true); } });
    $('ui').addEventListener('pointerdown', () => { this.pressed = true; }); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { this.pressed = false; });
    addEventListener('resize', () => { if (this.path) this.buildStrip(); });
  }
  start() { this.path = this.g.world.path; this.warned.clear(); this.sel = null; this.buildTop(); this.buildStrip(); $('ui').hidden = false; this.draw(true); }
  stop() { $('ui').hidden = true; }
  train() { return this.sel?.kind === 'train' ? this.g.sim.trains.find((t) => t.id === this.sel.id) : null; }

  act(a, v) {
    const g = this.g, sim = g.sim, tr = this.train(), i = this.sel?.i;
    if (a === 'speed') g.setSpeed(+v);
    else if (a === 'view') g.setView(v);
    else if (a === 'sound') g.sound.toggle();
    else if (a === 'help') g.help();
    else if (a === 'menu') g.quit();
    else if (a === 'close') this.select(null);
    else if (a === 'train') this.select({ kind: 'train', id: +v });
    else if (a === 'station') { const [s, d] = v.split(','); this.select({ kind: 'station', i: +s, dir: +(d ?? 0) }); }
    else if (a === 'hold') sim.toggleHold(tr);
    else if (a === 'mode') sim.setMode(tr, v);
    else if (a === 'skip') sim.toggleSkip(tr);
    else if (a === 'depot') sim.toggleWithdraw(tr);
    else if (a === 'limit') sim.toggleLimit(+(v ?? i));
    else if (a === 'team') sim.toggleTeam(+(v ?? i));
    else if (a === 'insert') { const t = sim.insert(+v); if (t) this.select({ kind: 'train', id: t.id }); }
    else if (a === 'opt') { const [id, k] = v.split(','), inc = sim.incidents.find((x) => x.id === +id); if (inc) { sim.choose(inc, inc.options[+k]); g.answered(); } }
    else if (a === 'see') { const inc = sim.incidents.find((x) => x.id === +v); if (inc) this.select(inc.train && sim.trains.includes(inc.train) ? { kind: 'train', id: inc.train.id } : { kind: 'station', i: inc.where, dir: inc.zone?.dir ?? inc.plat?.dir ?? 0 }); }
    else if (a === 'tips') { this.tips = false; localStorage.setItem('tips', 'done'); }
    this.draw(true);
  }
  select(sel, fly = true) { this.sel = sel; if (sel && fly) this.g.lookAt(sel); this.draw(true); }
  step(by) { const l = [...this.g.sim.trains].sort((a, b) => a.id - b.id); if (!l.length) return; const k = l.findIndex((t) => t.id === this.sel?.id); this.select({ kind: 'train', id: l[(k + by + l.length) % l.length].id }); }

  // ---------- status bar ----------
  buildTop() {
    set($('top'), `<span class="clock" data-k="clock"></span><span class="stat"><b data-k="left"></b> left</span>
      <span class="stat" data-c="mood"><b data-k="mood"></b> passenger mood</span><span class="stat" data-c="even"><b data-k="even"></b> even spacing</span>
      <span class="stat" data-c="shut"><b data-k="shut"></b> platforms shut</span><span class="grow"></span>
      <span class="seg" data-g="view">${VIEWS.map((v, i) => `<button data-a="view" data-v="${v.key}" title="${v.name} view (${i + 1})">${v.name}</button>`).join('')}</span>
      <span class="seg" data-g="speed">${[[0, 'Pause'], [1, '1×'], [2, '2×'], [5, '5×'], [10, '10×']].map(([v, t]) => `<button data-a="speed" data-v="${v}">${t}</button>`).join('')}</span>
      <span class="seg"><button data-a="sound" data-k="sound" title="Sound (M)"></button><button data-a="help" title="How to play (H)">Help</button><button data-a="menu" title="Leave this shift">Quit</button></span>`);
    this.top = Object.fromEntries([...$('top').querySelectorAll('[data-k]')].map((e) => [e.dataset.k, e]));
  }
  drawTop() {
    const s = this.g.sim, k = this.top, put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
    put(k.clock, clock(s.shift.clock + s.t)); put(k.left, mmss(s.shift.minutes * 60 - s.t)); put(k.mood, `${Math.round(s.mood)}%`); const ev = s.evenness(); this.even = this.even == null ? ev : this.even + (ev - this.even) * 0.15; put(k.even, `${Math.round(this.even * 100)}%`); put(k.shut, `${s.closures} of 4`); put(k.sound, this.g.sound.on ? 'Sound on' : 'Sound off');
    const cls = (n, bad, warn) => { const e = $('top').querySelector(`[data-c="${n}"]`); e.className = `stat ${bad ? 'bad' : warn ? 'warn' : ''}`; }; cls('mood', s.mood < 45, s.mood < 62); cls('even', this.even < 0.45, this.even < 0.6); cls('shut', s.closures >= 3, s.closures >= 1);
    for (const b of $('top').querySelectorAll('[data-g="speed"] button')) b.classList.toggle('on', +b.dataset.v === this.g.speed);
    for (const b of $('top').querySelectorAll('[data-g="view"] button')) b.classList.toggle('on', b.dataset.v === this.g.director.view);
  }

  // ---------- what needs attention ----------
  drawCards() {
    const s = this.g.sim, out = [];
    for (const c of s.incidents) {
      if (c.resolved) { out.push(`<div class="card done"><h3>${c.title}</h3><p>${c.chosen ?? 'Nobody answered in time'}. ${c.zone ? `Clears in ${mmss(c.zone.until - s.t)}.` : ''}</p></div>`); continue; }
      const left = c.deadline - s.t; out.push(`<div class="card bad"><h3>${c.title}<i>${Math.ceil(left)} s</i></h3><div class="bar"><span style="width:${Math.max(0, (left / c.limit) * 100).toFixed(0)}%"></span></div><p>${c.text} <button class="link" data-a="see" data-v="${c.id}">Show me</button></p>${c.options.map((o, k) => `<button class="opt" data-a="opt" data-v="${c.id},${k}" ${o.needs && !o.needs() ? 'disabled' : ''}>${o.text}<small>${o.note}</small></button>`).join('')}</div>`);
    }
    for (const p of s.plat.flat()) { // platforms close to being shut
      if (p.dangerFor > 8 && p.closedUntil < s.t && out.length < 4) out.push(`<div class="card bad"><h3>${s.name(p.i)} is overfull<i>${Math.ceil(100 - p.dangerFor)} s</i></h3><p>${num(p.count)} people on the platform towards ${s.name(s.terminus(p.dir))}. It will have to be shut. <button class="link" data-a="station" data-v="${p.i},${p.dir}">Show me</button></p><div class="row">${p.limited ? '' : `<button data-a="limit" data-v="${p.i}">Slow the gates</button>`}${p.team ? '' : `<button data-a="team" data-v="${p.i}" ${s.teams < 1 ? 'disabled' : ''}>Send a crowd team</button>`}</div></div>`);
    }
    if (this.tips && !out.length) {
      const bad = s.trains.filter((t) => s.status(t) === 'bunched' && !t.hold && t.state !== 'tailWait').sort((a, b) => s.gapAhead(a) - s.gapAhead(b))[0];
      out.push(`<div class="card tip"><h3>${bad ? `${label(bad)} is too close to the train ahead` : 'Watch the gaps'}</h3><p>${bad ? 'Red track on the map marks a small gap. Hold this train at its next platform until the gap opens up, then release it.' : 'Trains should be spread evenly. Red track means two are too close, and amber means a long gap, where the next train will be packed.'}</p><div class="row">${bad ? `<button data-a="train" data-v="${bad.id}">Show ${label(bad)}</button>` : ''}<button data-a="tips">Stop the tips</button></div></div>`);
    }
    // Rebuilding under the pointer would swallow a click, so wait until it is released.
    if (!this.pressed) set($('cards'), out.join(''));
    set($('log'), s.log.slice(innerHeight < 760 ? -4 : -6).map((l) => `<li class="${l.kind}"><time>${clock(s.shift.clock + l.t, false)}</time>${l.text}</li>`).join(''));
  }

  // ---------- selected train or station ----------
  where(tr) {
    const s = this.g.sim, n = s.name(tr.next);
    if (tr.state === 'dwell') return tr.closing > 0 ? `Leaving ${n}` : `At ${n}`;
    if (tr.state === 'tailWait') return `Changing ends beyond ${s.name(tr.tailFrom)}`; if (tr.state === 'tailOut') return `Turning back beyond ${s.name(tr.tailFrom)}`; if (tr.state === 'tailIn') return `Returning to ${s.name(tr.tailFrom)}`;
    return tr.v < 0.3 ? `Stopped before ${n}` : `Next stop ${n}, ${Math.round(tr.v * 3.6)} km/h`;
  }
  behind(tr) { const s = this.g.sim, a = s.st[0].s, b = s.st[s.n - 1].s, L = b - a, u = (t) => Math.min(2 * L, Math.max(0, t.dir === 0 ? t.s - a : L + (b - t.s))); let best = null, bd = Infinity; for (const o of s.trains) { if (o === tr) continue; let d = u(tr) - u(o); if (d < 0) d += 2 * L; if (d < bd) { bd = d; best = o; } } return best ? s.gapAhead(best) : 0; }
  drawRight() {
    const s = this.g.sim, R = $('right'); if (this.pressed || R.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
    const tr = this.train();
    if (this.sel?.kind === 'train' && !tr) this.sel = null;
    if (tr) {
      const up = s.upcoming(tr), t = s.targetHeadway(), ga = s.gapAhead(tr), gb = this.behind(tr), g = (x) => `<dd class="${x < t * 0.5 ? 'bad' : x > t * 1.6 ? 'warn' : 'good'}">${mmss(x)}</dd>`, skip = tr.skip.has(up), turns = s.turnOptions(tr), end = tr.turnAt ?? s.terminus(tr.dir);
      const why = tr.fault > 0 ? `Fault: ${tr.fault > 500 ? 'waiting for your decision' : mmss(tr.fault)}` : tr.hold && tr.state === 'dwell' && tr.why === 'held' ? 'Held by you' : tr.hold ? 'Will hold at the next platform' : tr.why && tr.why !== 'boarding' ? tr.why[0].toUpperCase() + tr.why.slice(1) : '';
      set(R, `<h2><span>${label(tr)} <span class="kn">${tr.outOfService ? 'Out of service, to the depot' : `to ${s.name(end)}`}</span></span><button class="x" data-a="close" title="Close (Esc)">✕</button></h2>
        <p>${this.where(tr)}</p><p class="why">${why}</p>
        <div class="load"><span style="width:${Math.min(100, (tr.count / CRUSH) * 100).toFixed(0)}%;background:${loadColor(tr.count)}"></span><u style="left:${((COMFORT / CRUSH) * 100).toFixed(1)}%"></u></div><div class="cap"><b>${num(tr.count)} on board</b><span>${tr.count > 1550 ? 'crush load' : tr.count > COMFORT ? 'packed' : tr.count > 700 ? 'busy' : 'comfortable'}</span></div>
        <dl><dt>Gap to the train ahead</dt>${g(ga)}<dt>Gap to the train behind</dt>${g(gb)}<dt>Even spacing would be</dt><dd>${mmss(t)}</dd></dl>
        <button class="wide ${tr.hold ? 'on' : ''}" data-a="hold" style="margin-top:14px">${tr.hold ? 'Release the train' : 'Hold at the platform'}</button>
        <h4>Speed between stations</h4><div class="seg">${[['slow', 'Easy'], ['normal', 'Normal'], ['fast', 'Fast']].map(([k, n]) => `<button data-a="mode" data-v="${k}" class="${tr.mode === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        <button class="wide ${skip ? 'on' : ''}" data-a="skip" ${skip || s.canSkip(tr) ? '' : 'disabled'}>${skip ? `Running through ${s.name(up)}` : `Run through ${s.name(up)}`}</button>
        <select data-a="turn" aria-label="Turn back early" ${turns.length ? '' : 'disabled'}><option value="">${tr.turnAt == null ? 'Turn back early…' : `Run to ${s.name(s.terminus(tr.dir))} after all`}</option>${turns.map((i) => `<option value="${i}" ${tr.turnAt === i ? 'selected' : ''}>Turn back at ${s.name(i)}</option>`).join('')}</select>
        <button class="wide ${tr.withdraw ? 'on' : ''}" data-a="depot">${tr.withdraw ? 'Going to the depot' : `Send to the depot (${s.name(DEPOT)})`}</button>`);
    } else if (this.sel?.kind === 'station') {
      const i = this.sel.i, st = s.st[i], P = s.plat[i];
      const row = (d) => { if (i === s.terminus(d)) return ''; const p = P[d], safe = PLATFORM_SAFE * (p.team ? 1.35 : 1), near = s.trains.filter((t) => t.dir === d && !t.outOfService && (t.next === i && t.state === 'dwell' || (st.s - t.s) * (d ? -1 : 1) > 0)).sort((a, b) => Math.abs(a.s - st.s) - Math.abs(b.s - st.s))[0];
        return `<div class="platrow"><b>Towards ${s.name(s.terminus(d))}</b><div class="load"><span style="width:${Math.min(100, (p.count / (safe * 1.25)) * 100).toFixed(0)}%;background:${crowdColor(p.count, safe)}"></span><u style="left:80%"></u></div><div class="cap"><b>${p.closedUntil > s.t ? `Shut for ${mmss(p.closedUntil - s.t)}` : `${num(p.count)} waiting`}</b><span>${p.outside > 5 ? `${num(p.outside)} outside` : `limit ${num(safe)}`}</span></div>
          <dl><dt>Next train</dt><dd>${near ? (near.state === 'dwell' && near.next === i ? `${label(near)} is here` : `<button class="link" data-a="train" data-v="${near.id}">${label(near)}</button>, ${(Math.abs(near.s - st.s) / 1000).toFixed(1)} km away`) : 'none on this track yet'}</dd><dt>Last train left</dt><dd>${p.lastDep == null ? 'before your shift' : `${mmss(s.t - p.lastDep)} ago`}</dd></dl></div>`; };
      set(R, `<h2><span>${st.name}<span class="kn" lang="kn">${st.kn}</span></span><button class="x" data-a="close" title="Close (Esc)">✕</button></h2>${row(0)}${row(1)}
        <div class="split" style="margin-top:14px"><button data-a="limit" class="${P[0].limited ? 'on' : ''}">${P[0].limited ? 'Gates slowed' : 'Slow the gates'}</button><button data-a="team" class="${P[0].team ? 'on' : ''}" ${!P[0].team && s.teams < 1 ? 'disabled' : ''}>${P[0].team ? 'Crowd team here' : 'Send crowd team'}</button></div><p style="color:var(--dim);font-size:13px">${s.teams} of 3 crowd teams free. Slowed gates keep people safe outside, but they still count the wait.</p>`);
    } else {
      const n = s.trains.length, c = s.trains.reduce((a, t) => a + t.count, 0), w = s.plat.flat().reduce((a, p) => a + p.count + p.outside, 0);
      const btn = (d) => `<button class="wide" data-a="insert" data-v="${d}" ${s.canInsert(d) ? '' : 'disabled'}>Send towards ${s.name(s.terminus(d))}</button>`;
      set(R, `<h2><span>Yellow Line<span class="kn">${s.shift.title}</span></span></h2><dl><dt>Trains running</dt><dd>${n}</dd><dt>One train every</dt><dd>${mmss(s.targetHeadway())}</dd><dt>People on trains</dt><dd>${num(c)}</dd><dt>People waiting</dt><dd>${num(w)}</dd></dl>
        <h4>Spare trains at ${s.name(DEPOT)}: ${s.reserve}</h4>${btn(0)}${btn(1)}<p style="color:var(--dim);font-size:13px;margin-top:10px">${s.reserve && !(s.canInsert(0) && s.canInsert(1)) ? 'A track is taken by a passing train. Wait for it to clear. ' : ''}Click a train or a station on the map below.</p>`);
    }
  }

  // ---------- line map ----------
  buildStrip() {
    const el = $('strip'); el.replaceChildren(); const W = this.W = el.clientWidth || innerWidth, root = this.svg = svg('svg', { viewBox: `0 0 ${W} 177`, role: 'group', 'aria-label': 'Line map' }, el), S = this.path.stations, a = S[0].s, b = S[S.length - 1].s, pad = 64;
    this.x = (s) => pad + ((s - a) / (b - a)) * (W - 2 * pad); this.Y = [66, 90];
    this.gStations = svg('g', {}, root); this.gGap = svg('g', {}, root); this.gZone = svg('g', {}, root); this.gTrains = svg('g', {}, root); this.nodes = []; this.trainEls = new Map(); this.gapEls = new Map();
    svg('pattern', { id: 'hatch', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('defs', {}, root)).innerHTML = '<rect width="3.2" height="7" fill="#ff5b45"/>';
    for (const st of S) {
      const x = this.x(st.s), g = svg('g', { class: 'st', 'data-a': 'station', 'data-v': `${st.i},0`, tabindex: -1 }, this.gStations), half = Math.min(46, (W - 2 * pad) / 32 + 6);
      svg('rect', { class: 'hit', x: x - half, y: 0, width: half * 2, height: 177 }, g); svg('line', { x1: x, x2: x, y1: this.Y[0] - 7, y2: this.Y[1] + 7, stroke: '#7c848a', 'stroke-width': 2 }, g);
      const up = svg('rect', { x: x - 9, width: 18, y: 0, height: 0 }, g), dn = svg('rect', { x: x - 9, width: 18, y: this.Y[1] + 14, height: 0 }, g), nu = svg('text', { class: 'num', x, y: 0 }, g), nd = svg('text', { class: 'num', x, y: 0 }, g), bad = svg('text', { class: 'num', x: x + 15, y: 0 }, g);
      const words = st.name.split(' '), cutAt = words.length > 1 ? Math.ceil(words.length / 2) : 1; [words.slice(0, cutAt).join(' '), words.slice(cutAt).join(' ')].forEach((t, k) => { svg('text', { x, y: 152 + k * 14 }, g).textContent = t; });
      this.nodes.push({ g, up, dn, nu, nd, bad, x });
    }
    for (const y of this.Y) svg('line', { x1: 14, x2: W - 14, y1: y, y2: y, stroke: '#59616a', 'stroke-width': 2 }, this.gStations);
    svg('text', { class: 'end', x: 14, y: 12 }, root).textContent = `To ${S[S.length - 1].name} →`; const e = svg('text', { class: 'end', x: W - 14, y: 12, 'text-anchor': 'end' }, root); e.textContent = `← To ${S[0].name} (lower track)`;
  }
  drawStrip() {
    const s = this.g.sim, X = this.x, at = (e, a) => { for (const k in a) if (e['_' + k] !== a[k]) { e['_' + k] = a[k]; e.setAttribute(k, a[k]); } };
    this.nodes.forEach((n, i) => {
      for (const d of [0, 1]) { const p = s.plat[i][d], safe = PLATFORM_SAFE * (p.team ? 1.35 : 1), h = Math.min(26, (p.count / safe) * 22), shut = p.closedUntil > s.t, bar = d ? n.dn : n.up, t = d ? n.nd : n.nu, y = d ? this.Y[1] + 14 : this.Y[0] - 14 - h; at(bar, { y: y.toFixed(1), height: h.toFixed(1), fill: shut ? 'url(#hatch)' : crowdColor(p.count, safe) }); at(t, { y: d ? y + h + 12 : y - 3 }); const txt = shut ? 'shut' : p.count > 60 ? String(Math.round(p.count / 10) * 10) : ''; if (t.textContent !== txt) t.textContent = txt; }
      at(n.g, { class: `st${this.sel?.kind === 'station' && this.sel.i === i ? ' sel' : ''}` });
    });
    // spacing: colour the track between each train and the one ahead of it
    const seen = new Set(), tgt = s.targetHeadway();
    for (const tr of s.trains) {
      const st = tr.outOfService ? 'ok' : s.status(tr), ahead = s.ahead(tr), y = this.Y[tr.dir], g = tr.dir ? -1 : 1, x0 = X(tr.s), x1 = ahead.train ? X(ahead.train.s) : X(s.st[s.terminus(tr.dir)].s); let e = this.gapEls.get(tr.id); if (!e) { e = svg('line', { 'stroke-width': 5 }, this.gGap); this.gapEls.set(tr.id, e); }
      at(e, { x1: x0.toFixed(1), x2: x1.toFixed(1), y1: y, y2: y, stroke: st === 'bunched' ? '#ff5b45' : st === 'gap' ? '#ffa62b' : '#3c8f5c', opacity: st === 'ok' ? 0.75 : 1 });
      let T = this.trainEls.get(tr.id); if (!T) { const G = svg('g', { class: 'tr', 'data-a': 'train', 'data-v': tr.id }, this.gTrains); T = { G, ring: svg('path', { fill: 'none', stroke: '#fff', 'stroke-width': 2 }, G), body: svg('path', { stroke: '#0e1012', 'stroke-width': 1.5 }, G), text: svg('text', { y: 4 }, G), mark: svg('text', { class: 'num', y: 4 }, G) }; T.text.textContent = tr.id; svg('rect', { x: -20, y: -13, width: 40, height: 26, fill: 'transparent' }, G); this.trainEls.set(tr.id, T); }
      const tail = tr.state.startsWith('tail'), yy = tail ? (tr.state === 'tailWait' ? (this.Y[0] + this.Y[1]) / 2 : y) : y, xx = Math.min(this.W - 18, Math.max(18, X(tr.s)));
      at(T.G, { transform: `translate(${xx.toFixed(1)} ${yy})` }); const p = g > 0 ? 'M-15-9H8L16 0L8 9H-15Z' : 'M15-9H-8L-16 0L-8 9H15Z', r = g > 0 ? 'M-19-13H10L21 0L10 13H-19Z' : 'M19-13H-10L-21 0L-10 13H19Z';
      at(T.body, { d: p, fill: tr.outOfService ? '#7c848a' : loadColor(tr.count) }); at(T.ring, { d: r, opacity: this.sel?.id === tr.id && this.sel.kind === 'train' ? 1 : 0 }); at(T.text, { x: -g * 2 });
      const m = tr.fault > 0 ? 'fault' : tr.hold ? 'hold' : ''; if (T.mark.textContent !== m) T.mark.textContent = m; at(T.mark, { y: tr.dir ? 22 : -13, x: 0, style: `fill:${m === 'fault' ? '#ff5b45' : '#fff'};font-size:11px` }); seen.add(tr.id);
    }
    void tgt;
    for (const [id, T] of this.trainEls) if (!seen.has(id)) { T.G.remove(); this.trainEls.delete(id); this.gapEls.get(id)?.remove(); this.gapEls.delete(id); }
    const zk = s.zones.map((z) => `${z.a}|${z.b}|${z.dir}|${z.blocked}`).join(); if (zk !== this.zk) { this.zk = zk; this.gZone.replaceChildren(); for (const z of s.zones) { const y0 = z.dir === 1 ? this.Y[1] - 6 : this.Y[0] - 6, y1 = z.dir === 0 ? this.Y[0] + 6 : this.Y[1] + 6, x0 = X(Math.max(s.st[0].s, z.a)), w = Math.max(9, X(z.b) - X(z.a)); svg('rect', { x: x0, y: y0, width: w, height: y1 - y0, fill: 'url(#hatch)', opacity: z.blocked ? 0.95 : 0.5 }, this.gZone); } }
  }
  draw(now) { this.tick = (this.tick ?? 0) + 1; this.drawStrip(); if (now || this.tick % 8 === 0) { this.drawTop(); this.drawCards(); this.drawRight(); } }
}
void sum;
