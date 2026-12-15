"""The browser trip planner has to give the same answers as the Python one."""
import json
import shutil
import subprocess

import numpy as np
import pytest

from blrsim.geo import ROOT
from blrsim.measure import homes
from blrsim.network import build
from blrsim.scenario import Scenario, load

CODE = """
const S = require('./docs/sim.js'), fs = require('fs'), read = f => JSON.parse(fs.readFileSync('./docs/' + f, 'utf8'));
const { ids, bus, pairs, start } = JSON.parse(process.argv[1]), zipped = Buffer.from(read('timetable.json').gzip, 'base64');
const raw = require('zlib').gunzipSync(zipped), all = read('lines.json');
const net = S.build(ids.map(i => all.find(l => l.id === i)), bus ? S.unpack(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)) : null);
console.log(JSON.stringify(pairs.map(([a, b]) => { const p = S.plan(net, a, b, start); return p ? p.seconds : -1; })));
"""


@pytest.mark.skipif(not shutil.which("node"), reason="needs node")
@pytest.mark.parametrize("key, bus", [("today", True), ("better_buses", False)])  # better_buses includes a loop
def test_browser_and_python_agree(key, bus):
    pts = homes(120, seed=7).round()
    start, half = 31_800, len(pts) // 2
    s = load(key)
    net = build(Scenario(key, "", s.lines, bus), pts)
    job = dict(ids=[l.id for l in s.lines], bus=bus, start=start, pairs=[[pts[i].tolist(), pts[i + half].tolist()] for i in range(half)])
    run = subprocess.run(["node", "-e", CODE, json.dumps(job)], cwd=ROOT, capture_output=True, text=True, check=True)
    js = np.array(json.loads(run.stdout)) / 60
    near_stop = [bool(np.diff(net.foot[0])[i]) for i in range(len(pts))]
    ok = [i for i in range(half) if near_stop[i] and near_stop[i + half] and net.journey(i, i + half, start)[0]]
    crow = np.linalg.norm(pts[:half] - pts[half:], axis=1)
    ok = [i for i in ok if crow[i] > 1500]
    py = np.array([net.journey(i, i + half, start)[0] for i in ok]) / 60
    assert len(ok) > 45
    assert np.percentile(np.abs(js[ok] - py), 95) < 1
    assert abs(np.mean(js[ok] - py)) < 0.3
