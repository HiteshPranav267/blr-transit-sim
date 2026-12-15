"""Write the data files used by the pages in docs/."""
import base64
import gzip
import json

import numpy as np
from shapely.geometry import LineString
from shapely.ops import linemerge

from .geo import ROOT
from .measure import evaluate
from .network import FEED_SPEED, _named_stops, bmtc, clean
from .scenario import RAIL, load

SHOWN = {"today": "today", "bus": "better_buses", "fix": "buses_and_metro", "clean": "from_zero"}


def tens(p, tolerance):
    """Simplified coordinates in units of 10 m, flattened."""
    return [int(round(c / 10)) for xy in LineString(p).simplify(tolerance).coords for c in xy]


def export_planner():
    """Lines and today's timetable for the trip page."""
    out, seen = [], set()
    status = dict(pink="built", blue="built", OR="planned", RE="planned", MG="planned")
    groups = (("open", load("today").lines), ("later", load("buses_and_metro").lines), ("later", load("official_plan").lines), ("zero", load("from_zero").lines))
    for group, lines in groups:
        for l in lines:
            if l.id in seen or (group == "later" and l.id in ("purple", "green", "yellow")):
                continue
            seen.add(l.id)
            kind = group if group in ("open", "zero") else "links" if l.new else "buses" if l.mode not in RAIL else "pipeline"
            name = l.name if l.mode in RAIL else l.name.split("(")[0].strip()
            out.append(dict(id=l.id, name=name, mode=l.mode, colour=l.colour, speed=l.speed, headway=l.headway, group=kind,
                            status="open" if kind == "open" else status.get(l.id, "planned" if l.mode == "suburban" else "new"),
                            path=tens(l.path, 20),
                            stations=[[n or _near(x, y), round(d), round(x), round(y)] for n, d, x, y in l.stations]))
    (ROOT / "docs" / "lines.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


def export_timetable(bus_speed=15.0):
    """Pack today's buses, already slowed to bus_speed, into one compressed file."""
    b = bmtc()
    slow = np.where(b["trip_airport"], 1.0, FEED_SPEED / bus_speed)
    rides = np.bincount(b["trip"], minlength=len(slow))[b["timed_trip"]]
    begin = np.r_[0, np.cumsum(rides)[:-1]]
    t0, f = b["trip_start"][b["trip"]], slow[b["trip"]]
    dep = (t0 + (b["dep"] - t0) * f).astype(np.int64)
    arr = (t0 + (b["dep"] + b["ride"] - t0) * f).astype(np.int64)
    keep = dep[begin] < 46_800
    rows = np.repeat(keep, rides)
    zero = int(dep[begin][keep].min()) // 2 * 2
    used = b["pattern"][keep]
    kinds, renumbered = np.unique(used, return_inverse=True)
    calls = np.split(b["pattern_stops"], np.cumsum(b["pattern_len"], dtype=np.int64)[:-1])
    first = (dep[begin][keep] - zero) // 2
    ride = (arr - dep)[rows]
    assert first.max() < 65_536 and ride.max() < 65_536
    arrays = dict(patternStops=np.concatenate([calls[k] for k in kinds]), patternLen=b["pattern_len"][kinds], pattern=renumbered,
                  first=first, ride=ride, route=b["trip_route"][b["timed_trip"][keep]])
    head = dict(zero=zero, arrays=[[k, len(v)] for k, v in arrays.items()], routes=b["route_names"].tolist(),
                xy=b["stop_xy"].round().astype(int).ravel().tolist(), names=[clean(n) for n in b["stop_names"]])
    text = json.dumps(head, separators=(",", ":"), ensure_ascii=False).encode()
    raw = len(text).to_bytes(4, "little") + text + b"".join(v.astype("<u2").tobytes() for v in arrays.values())
    packed = base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode()
    (ROOT / "docs" / "timetable.json").write_text(json.dumps(dict(gzip=packed)))


PAGE_ID = {"purple": "PU", "green": "GR", "yellow": "YE", "pink_open": "PKo", "pink": "PKb", "blue": "BL"}


def export_explainer():
    """Lines and scores for docs/index.html. Its trips are planned live in the browser."""
    lines = []

    def add(l, status, name=None, where=None):
        if any(x["i"] == PAGE_ID.get(l.id, l.id) for x in lines):
            return
        path, km = l.path, l.km
        if l.shares:  # draw only the track that isn't already drawn as the shared line
            other = next(x for x in load("buses_and_metro").lines if x.id == l.shares)
            rest = linemerge(LineString(l.path).difference(LineString(other.path).buffer(150)))
            path = np.array((max(rest.geoms, key=lambda g: g.length) if hasattr(rest, "geoms") else rest).coords)
            km = LineString(path).length / 1000
        d = dict(i=PAGE_ID.get(l.id, l.id), n=name or l.name.replace(" Line", ""), c="#b00020" if status == "xs" else l.colour,
                 k=round(km, 1), s=status, p=tens(path, 15))
        if where:
            d["w"] = where
        if l.mode != "local":
            d["t"] = [[n, round(x / 10), round(y / 10)] for n, _, x, y in l.stations if n] if l.mode not in RAIL else [
                [n or _near(x, y), round(x / 10), round(y / 10)] for n, _, x, y in l.stations]
        lines.append(d)

    for l in load("today").lines:
        add(l, "op")
    both = load("buses_and_metro").lines
    for l in both:
        status = {"suburban": "rail", "trunk": "trunk", "express": "trunk", "local": "local"}.get(l.mode)
        crosstown = l.mode == "express" and l.new  # limited-stop buses between suburbs, not the airport express
        if crosstown:
            status = "xs"
        if l.mode == "metro":
            status = "new" if l.new else "plan" if l.id in ("OR", "RE") else "build" if l.id in ("pink", "blue") else "op"
        add(l, status, {"RE": "Red (proposed)"}.get(l.id), ["fix"] if crosstown else None)
    for l in load("from_zero").lines:
        if l.mode == "metro":
            add(l, "cs")
        elif l.mode == "express" and l.new:
            add(l, "xs", where=["clean"])
    scores = {}
    for short, key in SHOWN.items():
        r = evaluate(load(key))
        scores[short] = dict(avg=round(r["home_to_hub"]), u45=round(r["within_45"] * 100), rail=round(r["rail"] * 100),
                             bus=round(r["bus"] * 100), any=round(r["either"] * 100), km=round(r["metro_km"]))
    out = dict(L=lines, ST=scores)
    (ROOT / "docs" / "map-data.js").write_text("const D=" + json.dumps(out, separators=(",", ":"), ensure_ascii=False) + ";\n", encoding="utf-8")


def _near(x, y):
    tree, stops = _named_stops()
    return clean(stops[tree.query([x, y])[1]])


def main():
    export_planner()
    export_timetable()
    export_explainer()
    print("wrote docs/lines.json, docs/timetable.json and docs/map-data.js")
