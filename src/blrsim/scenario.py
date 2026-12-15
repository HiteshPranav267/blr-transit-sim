"""Read scenario files and turn them into lines with stations."""
import json
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

import numpy as np
import yaml
from shapely.geometry import LineString, Point
from shapely.ops import substring

from .geo import DATA, SCENARIOS, to_xy
from .roads import build

# speed km/h including stops, default headway in minutes, station spacing in metres
MODES = {
    "metro": dict(speed=34, headway=4, spacing=1250),
    "suburban": dict(speed=45, headway=10, spacing=3200),
    "trunk": dict(speed=18, headway=4, spacing=550),
    "express": dict(speed=30, headway=10, spacing=2500),
    "local": dict(speed=15, headway=10, spacing=500),
}
RAIL = ("metro", "suburban")
LINE_KEYS = {"id", "name", "mode", "colour", "via", "headway", "speed", "spacing", "new", "shares"}


@dataclass
class Line:
    id: str
    name: str
    mode: str
    colour: str
    speed: float
    headway: float
    path: np.ndarray
    stations: list  # [name, metres along the line, x, y]
    new: bool = False
    shares: str = ""  # id of a line whose track this one runs over, so the shared km count once

    @property
    def km(self):
        """Length by road. Local routes store only stops, so use their recorded distance."""
        if self.mode == "local":
            return (self.stations[-1][1] - self.stations[0][1]) / 1000
        return float(LineString(self.path).length / 1000)

    @property
    def loop(self):
        """True when the line ends where it starts, so trains keep going round."""
        a, b = self.stations[0], self.stations[-1]
        return len(self.stations) > 3 and abs(a[2] - b[2]) < 1 and abs(a[3] - b[3]) < 1

    def ride_path(self, start, end, seconds):
        """The stretch of track used by a ride. On a loop, the ride time shows which way it went."""
        path = LineString(self.path)
        a, b = path.project(Point(start)), path.project(Point(end))
        if not self.loop:
            cut = substring(path, a, b)
            return list(cut.coords) if cut.length else [tuple(start), tuple(end)]
        size, rode = path.length, seconds * self.speed / 3.6
        ahead, back = (b - a) % size, (a - b) % size
        twice = LineString([*path.coords, *list(path.coords)[1:]])  # two laps, so a ride can pass the join
        if abs(ahead - rode) <= abs(back - rode):
            return list(substring(twice, a, a + ahead).coords)
        return list(substring(twice, b, b + back).coords)[::-1]

    @property
    def buses(self):
        """Buses in service, with 15% for turning round. Zero for rail."""
        if self.mode in RAIL:
            return 0.0
        return 2 * self.km / self.speed / self.headway * 60 * 1.15


@dataclass
class Scenario:
    key: str
    title: str
    lines: list = field(default_factory=list)
    bmtc: bool = False

    def without(self, *ids):
        gone = set(ids)
        missing = gone - {l.id for l in self.lines}
        if missing:
            raise KeyError(f"no such line: {', '.join(sorted(missing))}")
        return Scenario(self.key, self.title, [l for l in self.lines if l.id not in gone], self.bmtc)


@lru_cache(maxsize=1)
def places():
    return yaml.safe_load((DATA / "places.yaml").read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _fixed():
    return json.loads((DATA / "existing_metro.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _locals():
    return json.loads((DATA / "local_routes.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=None)
def _built(via, spacing, mode):
    nodes = places()["nodes"]
    drawn = [not isinstance(v, str) for v in via]  # a [lon, lat] pair, for places with no name
    names = ["" if d else v.lstrip("~") for v, d in zip(via, drawn)]
    unknown = [n for n in names if n and n not in nodes]
    if unknown:
        raise ValueError(f"unknown place {unknown[0]!r}. Add it to data/places.yaml as [lon, lat].")
    straight = [d or v.startswith("~") or mode == "suburban" for v, d in zip(via, drawn)]
    detour = 1.45 if mode in RAIL else 2.2
    return build([to_xy([v if d else nodes[n]])[0] for v, d, n in zip(via, drawn, names)], straight, spacing, names, max_detour=detour)


def make_line(spec):
    if "use" in spec:  # an existing metro line, with surveyed geometry
        f = _fixed().get(spec["use"])
        if f is None:
            raise ValueError(f"unknown existing line {spec['use']!r}; choose from {', '.join(_fixed())}")
        return Line(spec["use"], f["name"], "metro", f["colour"], spec.get("speed", 34),
                    spec.get("headway", 4), np.array(f["path"], float), f["stations"])
    bad = set(spec) - LINE_KEYS
    if bad:
        raise ValueError(f"line {spec.get('id')}: unknown setting {', '.join(sorted(bad))}")
    if spec.get("mode") not in MODES:
        raise ValueError(f"line {spec.get('id')}: mode must be one of {', '.join(MODES)}")
    if len(spec.get("via", [])) < 2:
        raise ValueError(f"line {spec.get('id')}: needs at least two places in 'via'")
    m = MODES[spec["mode"]]
    path, stations = _built(tuple(v if isinstance(v, str) else tuple(v) for v in spec["via"]), spec.get("spacing", m["spacing"]), spec["mode"])
    return Line(str(spec["id"]), spec["name"], spec["mode"], spec.get("colour", "#d7141a"),
                spec.get("speed", m["speed"]), spec.get("headway", m["headway"]),
                path, stations, bool(spec.get("new", False)), str(spec.get("shares", "")))


def local_lines():
    m = MODES["local"]
    return [Line(r["id"], r["name"], "local", "#d7141a", m["speed"], m["headway"],
                 np.array([s[2:] for s in r["stations"]], float), r["stations"]) for r in _locals()]


def load(key):
    """Load scenarios/<key>.yaml, or any path to a scenario file."""
    path = Path(key) if str(key).endswith((".yaml", ".yml")) else SCENARIOS / f"{key}.yaml"
    if not path.exists():
        known = ", ".join(sorted(p.stem for p in SCENARIOS.glob("*.yaml")))
        raise FileNotFoundError(f"no scenario {key!r}. Available: {known}")
    doc = yaml.safe_load(path.read_text(encoding="utf-8"))
    base = load(doc["extends"]) if "extends" in doc else Scenario("", "")
    out = Scenario(path.stem, doc["title"], list(base.lines), doc.get("bmtc_today", base.bmtc))
    if doc.get("remove"):
        out = out.without(*map(str, doc["remove"]))
    for spec in doc.get("lines", []):
        line = make_line(spec)
        if any(l.id == line.id for l in out.lines):
            raise ValueError(f"line id {line.id!r} is used twice in {path.name}")
        out.lines.append(line)
    if doc.get("local_routes"):
        have = {l.id for l in out.lines}
        out.lines += [l for l in local_lines() if l.id not in have]
    return out
