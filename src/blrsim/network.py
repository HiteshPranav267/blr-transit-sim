"""Turn a scenario into a timetable the router can scan."""
import re
import zlib
from dataclasses import dataclass
from functools import lru_cache

import numpy as np
from scipy.spatial import cKDTree

from .geo import DATA
from .router import scan, sweep

WALK_TO_STOP = 1000  # metres
WALK_BETWEEN = 380
OPEN, CLOSE = 8 * 3600 + 1800, 13 * 3600  # connections outside this window are dropped
STARTS = np.arange(8 * 3600 + 1800, 9 * 3600 + 1801, 600)  # leave 8:30 to 9:30, every 10 min
FEED_SPEED = 23.2  # km/h implied by the published BMTC timetable


def walk_seconds(metres):
    """1 m/s as the crow flies (about 4.5 km/h on real streets) plus a minute of slack."""
    return 60 + np.asarray(metres)


@lru_cache(maxsize=1)
def bmtc():
    z = np.load(DATA / "bmtc_weekday.npz", allow_pickle=False)
    d = {k: z[k] for k in z.files}
    ends = np.cumsum(d["pattern_len"], dtype=np.int64)
    calls = np.split(d["pattern_stops"].astype(np.int64), ends[:-1])
    rides = d["pattern_len"][d["pattern"]].astype(np.int64) - 1  # movements in each trip
    begin = np.r_[0, np.cumsum(rides)[:-1]]
    ride = d["ride"].astype(np.int64)
    before = np.cumsum(ride) - ride  # riding time before each movement, over all trips
    d["ride"] = ride
    d["dep"] = np.repeat(d["first_dep"] - before[begin], rides) + before
    d["frm"] = np.concatenate([calls[p][:-1] for p in d["pattern"]])
    d["to"] = np.concatenate([calls[p][1:] for p in d["pattern"]])
    d["trip"] = np.repeat(d["timed_trip"].astype(np.int64), rides)
    return d


@dataclass
class Network:
    xy: np.ndarray
    names: list
    n_points: int  # the first n_points nodes are origins and destinations, not stops
    conn: tuple
    trip_label: list
    foot: tuple

    def times(self, origins, targets, starts=STARTS):
        """Median door-to-door minutes over the start times. inf where there's no route."""
        o, t = np.asarray(origins, np.int64), np.asarray(targets, np.int64)
        s = sweep(*self.conn, len(self.trip_label), *self.foot, len(self.xy), o, t,
                  np.asarray(starts, np.int64))
        m = np.median(s, axis=1) / 60
        m[m > 1e6] = np.inf
        walk = walk_seconds(np.linalg.norm(self.xy[o][:, None] - self.xy[t][None], axis=2)) / 60
        return np.where(walk <= 25, np.minimum(m, walk), m)

    def journey(self, origin, target, start):
        """The legs of one trip: (label, from node, to node, departs, arrives)."""
        dep, arr, frm, to, trip = self.conn
        best, i, o = scan(*self.conn, len(self.trip_label), *self.foot, len(self.xy), origin, start, True)
        if best[target] >= 2_000_000_000:
            return None, []
        legs, s = [], target
        while i[s] >= 0 and len(legs) < 12:
            a, b = i[s], o[s]
            legs.append((int(a), int(b)))
            s = frm[a]
        legs = self._tidy(legs[::-1])
        return int(best[target] - start), [
            (self.trip_label[trip[a]], int(frm[a]), int(to[b]), int(dep[a]), int(arr[b])) for a, b in legs]

    def _tidy(self, legs):
        """The scan takes the first vehicle it can, even a pointless hop. If the next vehicle also
        calls at the stop where this leg started, wait there for it instead."""
        dep, _, frm, _, trip = self.conn
        k = 0
        while k < len(legs) - 1:
            (a, _), (c, d) = legs[k], legs[k + 1]
            here = np.arange(a, c)
            here = here[(trip[a:c] == trip[c]) & (frm[a:c] == frm[a])]
            if len(here):
                legs[k:k + 2] = [(int(here[-1]), d)]
                k = max(k - 1, 0)
            else:
                k += 1
        return legs


def build(scenario, points, bus_speed=15.0):
    """points: coordinates people travel between. bus_speed: km/h for buses in mixed traffic."""
    points = np.asarray(points, float)
    xy, names = [points], [""] * len(points)
    n, cols, labels = len(points), [], []
    if scenario.bmtc:
        b = bmtc()
        slow = np.where(b["trip_airport"], 1.0, FEED_SPEED / bus_speed)[b["trip"]]
        t0 = b["trip_start"][b["trip"]]
        dep = (t0 + (b["dep"] - t0) * slow).astype(np.int64)
        arr = (t0 + (b["dep"] + b["ride"] - t0) * slow).astype(np.int64)
        cols.append(np.c_[dep, np.maximum(arr, dep), b["frm"] + n, b["to"] + n, b["trip"]])
        labels = [("bmtc", str(r)) for r in b["route_names"][b["trip_route"]]]
        xy.append(b["stop_xy"].astype(float))
        names += [str(s) for s in b["stop_names"]]
        n += len(b["stop_xy"])
    for line in scenario.lines:
        speed = line.speed * bus_speed / 15 if line.mode == "local" else line.speed
        s = np.array([[p[1], p[2], p[3]] for p in line.stations], float)
        size = s[-1, 0] - s[0, 0]
        if line.loop:
            s = s[:-1]  # the last station is the first one again
        xy.append(s[:, 1:])
        names += [p[0] for p in line.stations[: len(s)]]
        ids = np.arange(n, n + len(s))
        n += len(s)
        gap = round(line.headway * 60)
        first = 7 * 3600 + zlib.crc32(line.id.encode()) % gap  # fixed per line, so runs compare cleanly
        if line.loop:
            for stops, along in _laps(s[:, 0] - s[0, 0], size, speed):
                lap = size / (speed / 3.6)
                trains = int(np.ceil(lap / gap))  # spread evenly, so every station sees the same gap
                starts = 7 * 3600 - lap + first % gap + np.arange(trains) * lap / trains
                k = len(labels) + np.arange(trains)
                labels += [("line", line.id)] * trains
                run, node, m = along / (speed / 3.6), ids[stops], len(stops) - 1
                cols.append(np.c_[(starts[:, None] + run[:-1]).ravel(), (starts[:, None] + run[1:]).ravel(),
                                  np.tile(node[:-1], trains), np.tile(node[1:], trains), np.repeat(k, m)])
            continue
        for order in (slice(None), slice(None, None, -1)):
            node, along = ids[order], s[order, 0]
            run = np.abs(along - along[0]) / (speed / 3.6)
            starts = np.arange(first, CLOSE, gap)
            k = len(labels) + np.arange(len(starts))
            labels += [("line", line.id)] * len(starts)
            m = len(node) - 1
            cols.append(np.c_[(starts[:, None] + run[:-1]).ravel(), (starts[:, None] + run[1:]).ravel(),
                              np.tile(node[:-1], len(starts)), np.tile(node[1:], len(starts)), np.repeat(k, m)])
    c = np.concatenate(cols).astype(np.int64)
    c = c[(c[:, 0] >= OPEN) & (c[:, 0] < CLOSE)]
    c = c[np.lexsort((c[:, 1], c[:, 0]))]
    xy = np.concatenate(xy)
    return Network(xy, names, len(points), tuple(np.ascontiguousarray(c[:, i]) for i in range(5)),
                   labels, _footpaths(xy, len(points)))


def _laps(along, size, speed):
    """Station order and distance for trains circling a loop all morning, one list per direction."""
    laps = int(np.ceil((CLOSE - 7 * 3600) / (size / (speed / 3.6)))) + 2
    n = len(along)
    for way in (1, -1):
        one = np.arange(n) if way == 1 else (-np.arange(n)) % n
        dist = along if way == 1 else (size - along[one]) % size
        yield np.tile(one, laps), np.concatenate([dist + k * size for k in range(laps)])


@lru_cache(maxsize=1)
def _named_stops():
    b = bmtc()
    return cKDTree(b["stop_xy"].astype(float)), b["stop_names"]


def stop_name(net, node):
    """Stations between named places have no name of their own, so use the nearest bus stop's."""
    if net.names[node]:
        return net.names[node]
    tree, names = _named_stops()
    return clean(names[tree.query(net.xy[node])[1]])


def clean(name):
    return re.sub(r"\(.*?\)|^CS-| - Platform.*", "", str(name)).strip()


def _footpaths(xy, n_points):
    stops = cKDTree(xy[n_points:])
    a, b = [], []
    for i, near in enumerate(stops.query_ball_point(xy[:n_points], WALK_TO_STOP)):
        j = np.array(near, int) + n_points
        a += [np.full(len(j), i), j]
        b += [j, np.full(len(j), i)]
    p = stops.query_pairs(WALK_BETWEEN, output_type="ndarray") + n_points
    a += [p[:, 0], p[:, 1]]
    b += [p[:, 1], p[:, 0]]
    a, b = np.concatenate(a).astype(np.int64), np.concatenate(b).astype(np.int64)
    s = walk_seconds(np.linalg.norm(xy[a] - xy[b], axis=1)).astype(np.int64)
    o = np.argsort(a, kind="stable")
    ptr = np.zeros(len(xy) + 1, np.int64)
    np.add.at(ptr, a + 1, 1)
    return np.cumsum(ptr), b[o], s[o]
