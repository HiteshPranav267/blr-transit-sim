import { Sim } from './sim/sim.js';
import { SHIFTS } from './sim/shifts.js';
import { World } from './world/world.js';
import { Director, VIEWS } from './game/director.js';
import { Sound } from './game/sound.js';
import { UI, clock } from './game/ui.js';

const $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search);
const STEP = 0.25; // seconds of line time per simulation step
const QUALITY = q.get('q') ?? localStorage.getItem('quality') ?? 'high';

class Game {
  constructor() {
    this.speed = 0; this.mode = 'load'; this.acc = 0; this.sound = new Sound(); this.trace = [];
    this.world = new World($('world'), { quality: QUALITY });
  }
  async boot() {
    const s = $('screen'); s.className = 'solid'; s.innerHTML = '<div class="box"><h1>Yellow Line Control</h1><p class="lead" id="step" role="status">Starting</p></div>';
    await this.world.load('day', async (t) => { $('step').textContent = t; });
    $('step').textContent = 'Warming up the graphics';
    this.director = new Director(this.world, this.world.renderer.domElement, (mid) => this.cut(mid)); this.ui = new UI(this);
    this.director.onPick = (x, y) => { if (this.mode !== 'play') return; const id = this.director.pick(x, y); if (id != null) this.ui.select({ kind: 'train', id }); };
    this.keys(); await new Promise((r) => setTimeout(r, 30)); this.demo(); this.menu(); this.last = performance.now(); requestAnimationFrame((t) => this.loop(t));
  }
  cut(mid) { const c = $('cut'); c.classList.add('on'); setTimeout(() => { mid(); this.last = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => c.classList.remove('on'))); }, 240); }

  // ---------- screens ----------
  demo() { // a quiet line behind the menu
    this.sim = new Sim(this.world.path, SHIFTS.morning, { seed: 5, incidents: false }); this.sim.shift = { ...SHIFTS.morning, minutes: 1e6 }; this.speed = 1; this.snap();
    const S = this.world.path.stations[5].s; const near = [...this.sim.trains].sort((a, b) => Math.abs(a.s - S) - Math.abs(b.s - S))[0];
    this.director.go('chase', { kind: 'train', id: near.id }, this.sim); this.director.solve(this.sim, 0); this.director.apply(); this.world.prepare(this.director.s);
  }
  slowGpu() { return /Windows/.test(navigator.userAgent) && /Radeon\(TM\) Graphics|Intel.*(UHD|HD Graphics|Iris)/i.test(this.world.gpu); }
  best(k) { try { return JSON.parse(localStorage.getItem('best') ?? '{}')[k]; } catch { return null; } }
  menu() {
    this.mode = 'menu'; this.ui.stop(); const s = $('screen'); s.className = '';
    s.innerHTML = `<div class="box"><h1>Yellow Line Control</h1><p class="lead">You have the controls of Bengaluru's driverless line from RV Road to Bommasandra. Keep the trains evenly spaced, the platforms safe and the passengers on your side for one 45-minute shift.</p>
      ${Object.values(SHIFTS).map((x) => { const b = this.best(x.key); return `<button class="shift" data-shift="${x.key}"><time>${clock(x.clock, false)}</time><strong>${x.title}</strong><em>${b ? `Best ${b.grade}, ${b.score}` : ''}</em><span>${x.blurb}</span></button>`; }).join('')}
      <div class="under"><button class="link" data-how>How to play</button><label>Graphics <select id="quality">${[['high', 'High'], ['medium', 'Medium'], ['low', 'Low']].map(([v, t]) => `<option value="${v}" ${v === QUALITY ? 'selected' : ''}>${t}</option>`).join('')}</select></label><a href="${import.meta.env.BASE_URL}credits.html">Credits</a></div>${this.slowGpu() ? '<p class="note">Your browser is using the integrated graphics chip. If this PC has a separate graphics card, open Windows Settings, System, Display, Graphics, and set your browser to High performance for a sharper picture.</p>' : ''}</div>`;
    for (const b of s.querySelectorAll('[data-shift]')) b.onclick = () => this.play(b.dataset.shift);
    s.querySelector('[data-how]').onclick = () => this.help(); $('quality').onchange = (e) => { localStorage.setItem('quality', e.target.value); location.href = location.pathname; };
  }
  help() {
    if (this.mode === 'help') return; const was = this.mode, sp = this.speed; this.mode = 'help'; if (was === 'play') this.speed = 0; $('ui').hidden = true; const s = $('screen'); s.className = '';
    s.innerHTML = `<div class="box"><h1>How to play</h1><ol class="how">
      <li><b>Keep the gaps even</b>A late train finds more people waiting, so it stops longer and gets later still, while the train behind catches up. Click a train on the line map and hold it at a platform, or change its speed, to pull the gaps apart. Red track is too close. Amber is too long a gap.</li>
      <li><b>Keep the platforms safe</b>The bars on the map show how many people are waiting. A platform that stays over its limit is shut for three minutes, and four shutdowns end the shift. Slow the gates, send a crowd team, or get a train there sooner.</li>
      <li><b>Answer the alarms</b>When something breaks you get a choice and a countdown. The clock drops to normal speed so you have time to read it.</li>
      <li><b>Use your spares</b>Trains can turn back early at four stations, run through a stop, or come out of the depot at Hebbagodi. Each one fixes a gap and annoys somebody.</li></ol>
      <p class="lead" style="font-size:15px">Drag to look around, scroll to zoom, click a train to select it. <kbd>1</kbd> to <kbd>5</kbd> change the view, <kbd>Space</kbd> pauses, <kbd>+</kbd> and <kbd>−</kbd> change speed, <kbd>←</kbd> <kbd>→</kbd> step through trains, <kbd>F</kbd> hides the desk, <kbd>M</kbd> mutes.</p><button class="go">${was === 'play' ? 'Back to the shift' : 'Got it'}</button></div>`;
    const back = this.closeHelp = () => { this.closeHelp = null; if (was === 'play') { this.mode = 'play'; $('ui').hidden = false; s.innerHTML = ''; this.speed = sp; this.ui.draw(true); } else this.menu(); }; s.querySelector('.go').onclick = back; s.querySelector('.go').focus();
  }
  async play(key) {
    this.sound.start(); const s = $('screen'); s.className = 'solid'; s.innerHTML = `<div class="box"><h1>${SHIFTS[key].title}</h1><p class="lead" role="status">Taking over the desk</p></div>`; this.mode = 'load';
    await this.world.setSky(key === 'monsoon' ? 'rain' : key === 'night' ? 'night' : 'day'); await new Promise((r) => setTimeout(r, 30));
    this.sim = new Sim(this.world.path, SHIFTS[key], { seed: q.has('seed') ? +q.get('seed') : (Math.random() * 1e9) | 0 }); this.snap(); this.trace = [{ t: 0, mood: this.sim.mood, even: this.sim.evenness() }]; this.acc = 0; this.known = new Set(); this.resume = null;
    const S = this.world.path.stations[4].s, open = this.sim.trains.filter((t) => t.state === 'run' && Math.abs(this.sim.st[t.next].s - t.s) > 480), near = (open.length ? open : [...this.sim.trains]).sort((a, b) => Math.abs(a.s - S) - Math.abs(b.s - S))[0] ?? this.sim.trains[0];
    this.director.go('chase', { kind: 'train', id: near.id }, this.sim); this.director.solve(this.sim, 0); this.director.apply(); this.world.prepare(this.director.s); this.director.blend = 1; this.director.frozen = null;
    s.innerHTML = ''; this.mode = 'play'; this.ui.start(); this.ui.select({ kind: 'train', id: near.id }, false); this.setSpeed(1); this.last = performance.now();
  }
  quit() {
    const sp = this.speed; this.mode = 'help'; this.speed = 0; $('ui').hidden = true; const s = $('screen'); s.className = '';
    s.innerHTML = '<div class="box"><h1>Leave this shift?</h1><p class="lead">You will lose the score for it.</p><div class="under" style="margin:0"><button class="go">Keep going</button><button data-leave>Leave</button></div></div>';
    const back = this.closeHelp = () => { this.closeHelp = null; s.innerHTML = ''; $('ui').hidden = false; this.mode = 'play'; this.speed = sp; this.ui.draw(true); }; s.querySelector('.go').onclick = back; s.querySelector('.go').focus(); s.querySelector('[data-leave]').onclick = async () => { this.closeHelp = null; this.ui.stop(); await this.world.setSky('day'); this.demo(); this.menu(); };
  }
  finish() {
    this.mode = 'end'; this.speed = 0; this.ui.stop(); const sim = this.sim, r = sim.report(), k = sim.shift.key; let old = this.best(k); const record = !r.failed && (!old || r.score > old.score);
    if (record) { let all = {}; try { all = JSON.parse(localStorage.getItem('best') ?? '{}'); } catch { /* start again */ } all[k] = { score: r.score, grade: r.grade }; localStorage.setItem('best', JSON.stringify(all)); }
    const T = this.trace, W = 640, H = 92, end = T[T.length - 1].t || 1, line = (f) => T.map((p, i) => `${i ? 'L' : 'M'}${((p.t / end) * W).toFixed(1)} ${(H - 4 - f(p) * (H - 12)).toFixed(1)}`).join('');
    const even = T.reduce((a, p) => a + p.even, 0) / T.length;
    const say = r.failed ? 'Four platforms had to be shut, so the line was handed to the relief controller.' : r.grade === 'A' ? 'A smooth shift. Most people never knew anyone was at the desk.' : r.grade === 'B' ? 'A good shift with a few rough patches.' : r.grade === 'C' ? 'The line kept moving, but plenty of people had a slow trip.' : 'A hard shift. Too many people waited too long or could not get on.';
    const tip = even < 0.6 ? 'The gaps were uneven for much of the shift. Hold a train as soon as the track ahead of it turns red.' : r.closures ? 'Watch the platform bars earlier. Slowing the gates buys a couple of minutes.' : r.packed > 0.12 ? 'Trains ran very full. Bring out a spare before the peak builds up.' : r.leftBehind > 1500 ? 'Many people could not board the first train. Turning a train back early puts it where the crowd is.' : 'Try the shift again with faster answers to the alarms.';
    const s = $('screen'); s.className = ''; s.innerHTML = `<div class="box"><div class="grade"><b>${r.failed ? 'F' : r.grade}</b><p>${say}${record ? ' That is your best score on this shift.' : ''}</p></div>
      <table class="rep"><tr><td>Score</td><td>${r.score}</td></tr><tr><td>Passengers carried</td><td>${r.carried.toLocaleString('en-IN')}</td></tr><tr><td>Average wait</td><td>${r.avgWait.toFixed(1)} min</td></tr><tr><td>Even spacing<small>average over the shift</small></td><td>${Math.round(even * 100)}%</td></tr><tr><td>Left on the platform by a full train</td><td>${r.leftBehind.toLocaleString('en-IN')}</td></tr><tr><td>Platforms shut</td><td>${r.closures}</td></tr><tr><td>Passenger mood at the end</td><td>${r.mood}%</td></tr></table>
      <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Passenger mood and even spacing through the shift"><path d="M0 ${H - 4}H${W}" stroke="#3a4147"/><path d="${line((p) => p.even)}" fill="none" stroke="#6cc48a" stroke-width="2" vector-effect="non-scaling-stroke"/><path d="${line((p) => p.mood / 100)}" fill="none" stroke="#f7c600" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
      <p style="margin:-14px 0 18px;color:#979c9f"><span style="color:#f7c600">Passenger mood</span> and <span style="color:#6cc48a">even spacing</span> through the shift</p><p class="lead" style="font-size:16px">${tip}</p><div class="under" style="margin:0"><button class="go">Play it again</button><button data-menu>Choose a shift</button></div></div>`;
    s.querySelector('.go').onclick = () => this.play(k); s.querySelector('[data-menu]').onclick = async () => { await this.world.setSky('day'); this.demo(); this.menu(); };
  }

  // ---------- controls ----------
  setSpeed(v) { if (v) this.lastSpeed = v; this.resume = null; this.speed = v; this.ui.draw(true); }
  setView(v) { this.director.go(v, this.director.target, this.sim); this.ui.draw(true); }
  lookAt(sel) { this.director.go(this.director.view, sel, this.sim); }
  /** An alarm drops the clock to normal speed; answering it puts the old speed back. */
  alarm() { this.sound.alert(); if (this.speed > 1) { this.resume = this.speed; this.speed = 1; } }
  answered() { if (this.resume && this.sim.incidents.every((i) => i.resolved)) { this.speed = this.resume; this.resume = null; } }
  keys() {
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.closeHelp) return this.closeHelp(); if (this.mode !== 'play' || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'SELECT') return; const k = e.key.toLowerCase(), L = [1, 2, 5, 10];
      if (k === ' ') { e.preventDefault(); if (e.repeat) return; document.activeElement?.blur(); this.setSpeed(this.speed ? 0 : this.lastSpeed ?? 1); } else if (k >= '1' && k <= '5') this.setView(VIEWS[+k - 1].key);
      else if (k === '+' || k === '=') this.setSpeed(L[Math.min(3, L.indexOf(this.speed) + 1)]); else if (k === '-') this.setSpeed(L[Math.max(0, L.indexOf(this.speed) - 1)]);
      else if (k === 'arrowright' || k === 'arrowleft') { e.preventDefault(); this.ui.step(k === 'arrowright' ? 1 : -1); } else if (k === 'escape') this.ui.select(null); else if (k === 'h' || k === '?') this.help(); else if (k === 'm') { this.sound.toggle(); this.ui.draw(true); } else if (k === 'f') $('ui').hidden = !$('ui').hidden;
    });
  }

  // ---------- time ----------
  snap() { for (const t of this.sim.trains) { t.prevS = t.s; t.viewS = t.s; t.prevDoors = t.doors; } }
  advance(dt) {
    const sim = this.sim; this.acc += dt * this.speed; let n = 0;
    while (this.acc >= STEP && n++ < 40) {
      this.acc -= STEP; for (const t of sim.trains) t.prevS = t.s; sim.step(STEP); if (this.mode !== 'play') continue;
      if (sim.t - this.trace[this.trace.length - 1].t >= 15) this.trace.push({ t: sim.t, mood: sim.mood, even: sim.evenness() });
      for (const i of sim.incidents) if (!this.known.has(i)) { this.known.add(i); this.alarm(); }
      if (this.resume) this.answered(); if (sim.over) { this.finish(); break; }
    }
    if (n >= 40) this.acc = 0; const k = this.acc / STEP; for (const t of sim.trains) t.viewS = t.prevS == null ? t.s : t.prevS + (t.s - t.prevS) * k;
  }
  loop(now) {
    requestAnimationFrame((t) => this.loop(t)); const raw = (now - this.last) / 1000; this.last = now; if (raw <= 0) return; const dt = Math.min(raw, 0.1);
    this.frameDt(dt, raw);
  }
  frameDt(dt, raw = dt) {
    if (this.mode !== 'load') this.advance(dt); const sp = this.speed, d = this.director; d.update(this.sim, dt);
    if (this.mode === 'load') return;
    if (this.mode === 'menu') d.o.yaw += dt * 0.012;
    if (!d.frozen) this.world.frame(dt * Math.min(sp || 0.0001, 3), d.s, this.sim, this.sim.shift.traffic, dt * sp); if (this.mode === 'play') this.ui.draw();
    this.tune(raw); this.hear();
  }
  /** Lower the resolution when frames are slow, and raise it again when there is room. */
  tune(raw) {
    if (raw > 0.4 || document.hidden) return; this.ms = this.ms == null ? raw * 1000 : this.ms * 0.96 + raw * 40; this.frames = (this.frames ?? 0) + 1; if (this.frames < 90) return; const w = this.world, k = w.scale ?? 1;
    if (this.ms > 37 && k > 0.62) { w.setScale(Math.max(0.6, k - 0.1)); this.frames = 0; this.ms = null; this.cap = k; } else if (this.ms < 19 && k < 0.95 && k + 0.1 < (this.cap ?? 2)) { w.setScale(Math.min(1, k + 0.1)); this.frames = 0; this.ms = null; }
  }
  hear() {
    if (!this.sound.ctx) return; const cam = this.world.camera.position; let near = 0, v = 0, door = false; for (const [id, P] of this.world.trains.poses) { const t = this.sim.trains.find((x) => x.id === id); if (!t) continue; let d = Infinity; for (const c of P) d = Math.min(d, Math.hypot(c.x - cam.x, c.z - cam.z, 14 - cam.y)); const k = Math.exp(-d / 38); if (k > near) { near = k; v = t.v; } if (d < 60 && t.closing > 0 && t.doors > 0.5 && !t.rang) { t.rang = true; door = true; } if (t.state === 'run') t.rang = false; }
    if (door) this.sound.chime(); let people = 0; for (const st of this.sim.st) if (Math.abs(st.s - this.director.s) < 110) people = this.sim.plat[st.i][0].count + this.sim.plat[st.i][1].count;
    this.sound.update({ height: cam.y, trainSpeed: v, trainNear: near, people: people * Math.exp(-Math.abs(cam.y - 16) / 9), rain: this.sim.shift.rain ? 1 : 0, paused: !this.speed });
  }
}
const game = window.game = new Game();
game.boot().catch((e) => { console.error(e); $('screen').className = 'solid'; $('screen').innerHTML = `<div class="box"><h1>It did not start</h1><p class="lead">${/webgl/i.test(e.message) ? 'This browser could not start 3D graphics. Turn on hardware acceleration in its settings and reload.' : `Something went wrong while loading: ${e.message}`}</p><button class="go" onclick="location.reload()">Try again</button></div>`; });
