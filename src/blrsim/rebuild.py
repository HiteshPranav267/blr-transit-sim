"""Rebuild everything in data/ from the original sources. Needs git and about 1 GB of disk.

You only need this to move to a newer BMTC feed. A normal clone already has the results.
"""
import io
import json
import re
import urllib.request
import zipfile

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, shape
from shapely.ops import linemerge, substring, unary_union
from shapely.prepared import prep

from .geo import DATA, ROOT, to_xy

RAW = ROOT / "raw"
SOURCES = {
    "bmtc.zip": "https://raw.githubusercontent.com/Vonter/bmtc-gtfs/9932a4feec2df3d6586e16501cafb132e5d62fc8/gtfs/bmtc.zip",
    "metro.geojson": "https://raw.githubusercontent.com/geohacker/namma-metro/48e9c9059d361830751085c78ad8ab9368396f0c/metro-lines-stations.geojson",
    "wards.geojson": "https://raw.githubusercontent.com/suvajit/opendata/086ab445688431a3bfa68c3e914bb222394600f0/BBMP/data/JSON/BBMPwards.geojson",
}


def fetch():
    RAW.mkdir(exist_ok=True)
    for name, url in SOURCES.items():
        if not (RAW / name).exists():
            print("downloading", name)
            part = RAW / (name + ".part")
            with urllib.request.urlopen(url) as r, open(part, "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            part.rename(RAW / name)


def residents():
    """Spread each ward's 2011 population evenly over a 150 m grid."""
    xy, pop = [], []
    for f in json.loads((RAW / "wards.geojson").read_text(encoding="utf-8"))["features"]:
        g = shape(f["geometry"])
        x0, y0, x1, y1 = g.bounds
        inside = prep(g)
        pts = [(x, y) for x in np.arange(x0, x1, 150 / 108_500) for y in np.arange(y0, y1, 150 / 110_600)
               if inside.contains(Point(x, y))]
        xy += pts
        pop += [f["properties"]["POP_TOTAL"] / len(pts)] * len(pts)
    xy, pop = to_xy(xy), np.array(pop)
    np.savez_compressed(DATA / "residents.npz", xy=xy.astype(np.int32), pop=pop.astype(np.float32))
    print(f"residents: {pop.sum():,.0f} people at {len(xy):,} points")
    return xy, pop


def read_feed():
    z = zipfile.ZipFile(RAW / "bmtc.zip")

    def table(name, **kw):
        return pd.read_csv(io.BytesIO(z.read(name)), **kw)

    cal = table("calendar.txt")
    runs = set(cal[cal.tuesday == 1].service_id)
    trips = table("trips.txt", dtype=str)
    trips = trips[trips.service_id.isin(runs)].merge(
        table("routes.txt", dtype=str)[["route_id", "route_short_name"]], on="route_id")
    stops = table("stops.txt", dtype=str)
    stops[["x", "y"]] = to_xy(stops[["stop_lon", "stop_lat"]].astype(float).values)
    st = table("stop_times.txt", dtype={"trip_id": str, "stop_id": str, "arrival_time": str},
               usecols=["trip_id", "arrival_time", "stop_id", "stop_sequence", "shape_dist_traveled"])
    st = st[st.trip_id.isin(set(trips.trip_id))]
    h = st.arrival_time.str.split(":", expand=True).astype(int)
    st["t"] = h[0] * 3600 + h[1] * 60 + h[2]
    st = st.merge(stops[["stop_id", "stop_name", "x", "y"]], on="stop_id").sort_values(["trip_id", "stop_sequence"])
    ends = st.groupby("trip_id").agg(t0=("t", "first"), metres=("shape_dist_traveled", "max"))
    trips = trips.merge(ends, left_on="trip_id", right_index=True)
    trips["base"] = trips.route_short_name.str.extract(r"^([A-Z]*-?\d+)")[0].fillna(trips.route_short_name)
    shapes = table("shapes.txt", dtype={"shape_id": str}, usecols=[0, 1, 2, 3])
    shapes = shapes[shapes.shape_id.isin(set(trips.shape_id))].sort_values(["shape_id", "shape_pt_sequence"])
    return trips, stops, st, shapes


def facts(trips, stops, st, xy, pop):
    """The headline facts about today's network."""
    day = trips[(trips.t0 >= 7 * 3600) & (trips.t0 < 21 * 3600)]
    per = day.groupby(["route_id", "direction_id"]).size().groupby("route_id").max()
    allday = trips.groupby(["route_id", "direction_id"]).size().groupby("route_id").max()
    used = stops[stops.stop_id.isin(st.stop_id.unique())]
    hub_xy = to_xy([[77.5725, 12.9775], [77.5760, 12.9625], [77.6045, 12.9850]])
    by_hub = set(used[cKDTree(hub_xy).query(used[["x", "y"]].values)[0] < 700].stop_id)
    near = cKDTree(used[["x", "y"]].values).query(xy)[0] <= 500
    out = dict(
        trips_per_weekday=len(trips), route_variants=int(trips.route_id.nunique()), stops=len(used),
        variants_every_10_min=int((840 / per <= 10).sum()),
        share_of_variants_4_or_fewer_trips=round(float((allday <= 4).mean()), 3),
        share_of_trips_via_three_hubs=round(st[st.stop_id.isin(by_hub)].trip_id.nunique() / len(trips), 3),
        residents_within_500m_of_a_stop=round(float(pop[near].sum() / pop.sum()), 3))
    (ROOT / "results" / "today_facts.json").write_text(json.dumps(out, indent=2) + "\n")
    print(out)


def roads(trips, shapes):
    """Merge every bus path into one road graph, snapped to a 45 m grid."""
    p = to_xy(shapes[["shape_pt_lon", "shape_pt_lat"]].values)
    cell = np.round(p / 45).astype(np.int64) + 100_000
    _, inv = np.unique(cell[:, 0] * 1_000_000 + cell[:, 1], return_inverse=True)
    n = np.bincount(inv)
    xy = np.c_[np.bincount(inv, p[:, 0]) / n, np.bincount(inv, p[:, 1]) / n]
    sid = shapes.shape_id.values
    ok = (sid[1:] == sid[:-1]) & (inv[1:] != inv[:-1])
    a, b = inv[:-1][ok], inv[1:][ok]
    e = pd.DataFrame(dict(a=np.minimum(a, b), b=np.maximum(a, b))).groupby(["a", "b"]).size().reset_index(name="n")
    e["d"] = np.hypot(*(xy[e.a] - xy[e.b]).T)
    e = e[e.d < 900]
    side = cKDTree(xy).query_pairs(70, output_type="ndarray")  # joins the two sides of a dual carriageway
    g = pd.DataFrame(dict(
        a=np.r_[e.a, side[:, 0]], b=np.r_[e.b, side[:, 1]],
        d=np.r_[e.d * (1 + 0.35 * np.exp(-e.n / 30)), np.hypot(*(xy[side[:, 0]] - xy[side[:, 1]]).T) * 1.6 + 5]))
    g = g.groupby(["a", "b"]).d.min().reset_index()
    np.savez_compressed(DATA / "roads.npz", xy=xy.astype(np.float32), a=g.a.values.astype(np.int32),
                        b=g.b.values.astype(np.int32), d=g.d.values.astype(np.float32))
    print(f"roads: {len(xy):,} nodes, {len(g):,} links")


def basemap(trips, shapes):
    """Background for the web pages: bus roads in four bands of trips per day, and the city outline."""
    p = to_xy(shapes[["shape_pt_lon", "shape_pt_lat"]].values)
    cell = np.round(p / 45).astype(np.int64) + 100_000
    _, inv = np.unique(cell[:, 0] * 1_000_000 + cell[:, 1], return_inverse=True)
    n = np.bincount(inv)
    xy = np.c_[np.bincount(inv, p[:, 0]) / n, np.bincount(inv, p[:, 1]) / n]
    sid = shapes.shape_id.values
    ok = (sid[1:] == sid[:-1]) & (inv[1:] != inv[:-1])
    w = shapes.shape_id.map(trips.groupby("shape_id").size()).values[1:][ok]
    a, b = inv[:-1][ok], inv[1:][ok]
    e = pd.DataFrame(dict(a=np.minimum(a, b), b=np.maximum(a, b), w=w)).groupby(["a", "b"]).w.sum().reset_index()
    e = e[np.hypot(*(xy[e.a] - xy[e.b]).T) < 900]
    mid = (xy[e.a] + xy[e.b]) / 2
    busy = e.w.values
    e["w"] = [busy[j].max() for j in cKDTree(mid).query_ball_point(mid, 95)]  # closes gaps between carriageways
    bands = []
    for low, high, tol, shortest in ((8, 60, 60, 200), (60, 200, 50, 200), (200, 600, 40, 30), (600, 1e9, 35, 30)):
        q = e[(e.w >= low) & (e.w < high)]
        g = linemerge([LineString([xy[i], xy[j]]) for i, j in zip(q.a, q.b)]).geoms
        bands.append([[int(round(c / 10)) for pt in l.simplify(tol).coords for c in pt] for l in g
                      if l.length > shortest and abs(l.coords[0][0]) < 24000 and -24000 < l.coords[0][1] < 29000])
    wards = json.loads((RAW / "wards.geojson").read_text(encoding="utf-8"))["features"]
    city = unary_union([shape(f["geometry"]).buffer(0.0004) for f in wards])
    city = max(getattr(city, "geoms", [city]), key=lambda g: g.area)
    edge = LineString(to_xy(np.array(city.exterior.coords)[:, :2])).simplify(80)
    out = dict(roads=bands, outline=[int(round(c / 10)) for pt in edge.coords for c in pt])
    (ROOT / "docs" / "basemap.js").write_text("const BASE=" + json.dumps(out, separators=(",", ":")) + ";\n")
    print("basemap written")


def timetable(trips, stops, st):
    """Today's weekday bus movements between 5:00 and 13:00."""
    used = stops[stops.stop_id.isin(st.stop_id.unique())].drop_duplicates("stop_id").reset_index(drop=True)
    s = st.merge(trips[["trip_id", "route_short_name", "t0", "base", "direction_id"]], on="trip_id")
    day = s[(s.t >= 7 * 3600) & (s.t < 21 * 3600)].groupby(["stop_id", "base", "direction_id"]).size()
    frequent = set(day[day >= 84].reset_index().stop_id)  # one route number, 84 trips in 14 hours
    s = s[(s.t >= 5 * 3600) & (s.t < 13 * 3600)].sort_values(["trip_id", "stop_sequence"])
    tid, trip = np.unique(s.trip_id.values, return_inverse=True)
    stop = s.stop_id.map(dict(zip(used.stop_id, range(len(used))))).values
    t = s.t.values
    same = np.where(trip[1:] == trip[:-1])[0]
    first = s.drop_duplicates("trip_id").set_index("trip_id").loc[tid]
    names, route = np.unique(first.route_short_name.values.astype(str), return_inverse=True)
    names = np.array(names.tolist())
    assert len(tid) < 65_536 and len(used) < 65_536, "ids no longer fit in 16 bits"
    dep, ride = t[same], np.maximum(t[same + 1] - t[same], 0)
    # Many trips share a stop pattern, so store each pattern once and only the ride times per trip.
    cuts = np.flatnonzero(np.diff(trip[same])) + 1
    patterns, pattern_of, used_trips = {}, [], trip[same][np.r_[0, cuts]]
    for f, g in zip(np.split(stop[same], cuts), np.split(stop[same + 1], cuts)):
        calls = np.r_[f, g[-1]].astype(np.uint16)
        pattern_of.append(patterns.setdefault(calls.tobytes(), len(patterns)))
    calls = [np.frombuffer(k, np.uint16) for k in patterns]
    assert (dep + ride == t[same + 1]).all(), "a trip goes back in time"
    np.savez_compressed(
        DATA / "bmtc_weekday.npz", ride=ride.astype(np.uint16), first_dep=dep[np.r_[0, cuts]].astype(np.int32),
        timed_trip=used_trips.astype(np.uint16), pattern=np.array(pattern_of, np.uint16),
        pattern_stops=np.concatenate(calls), pattern_len=np.array([len(c) for c in calls], np.uint16),
        trip_start=first.t0.values.astype(np.int32), trip_route=route.astype(np.uint16), route_names=names,
        trip_airport=np.char.startswith(names, "KIA")[route], stop_xy=used[["x", "y"]].values.astype(np.float32),
        stop_names=np.array(used.stop_name.tolist()), stop_frequent=used.stop_id.isin(frequent).values)
    print(f"timetable: {len(tid):,} trips, {len(dep):,} movements")


RENAMED = {"Swagath Road Cross": "Tavarekere", "Gottigere": "Kalena Agrahara", "MICO Industries": "Lakkasandra",
           "Vellara Road": "Rashtriya Military School", "Arabic College": "Kadugundanahalli",
           "Rashtreeya Vidyalaya Road": "RV Road", "Mahatma Gandhi Road": "MG Road", "Central Silkboard": "Silk Board",
           "Shivaji Nagar": "Shivajinagar", "Mahadevpura": "Mahadevapura", "Jayaprakash Nagar": "JP Nagar"}


def metro():
    """Surveyed geometry for lines that are open or being built."""
    from .scenario import places
    nodes = places()["nodes"]
    f = json.loads((RAW / "metro.geojson").read_text(encoding="utf-8"))["features"]
    lines = {x["properties"]["Name"].strip(): x["geometry"]["coordinates"] for x in f if x["geometry"]["type"] == "LineString"}
    points = [(x["properties"]["Name"].strip("* "), to_xy(x["geometry"]["coordinates"][:2])[0])
              for x in f if x["geometry"]["type"] == "Point"]
    points = [(n, p) for n, p in points if "Ramp" not in n and "Depot" not in n]

    def join(*keys):
        parts = [to_xy([c[:2] for c in next(v for n, v in lines.items() if k in n)]) for k in keys]
        cur = parts[0]
        for c in parts[1:]:
            options = [(u, v) for u in (cur, cur[::-1]) for v in (c, c[::-1])]
            u, v = min(options, key=lambda o: np.hypot(*(o[0][-1] - o[1][0])))
            cur = np.vstack([u, v])
        return LineString(cur)

    def stations(line):
        s = sorted(([n, line.project(Point(p)), *p] for n, p in points if line.distance(Point(p)) < 130), key=lambda z: z[1])
        out = []
        for z in s:
            if not out or z[1] - out[-1][1] > 350:
                out.append([RENAMED.get(z[0], z[0]), *map(float, z[1:])])
        return out

    out = {}

    def add(key, name, colour, line, stops):
        out[key] = dict(name=name, colour=colour, path=[[round(x), round(y)] for x, y in line.simplify(12).coords],
                        stations=[[n, round(d), round(x), round(y)] for n, d, x, y in stops])

    for key, name, colour, parts in (
            ("purple", "Purple Line", "#7b2d8e", ["Kengeri - 8", "Mysore Road - Baiy", "Whitefield (15"]),
            ("green", "Green Line", "#1f9d4d", ["Cross - BIEC", "Hessarghatta Cross", "Anjanapura - 6"]),
            ("yellow", "Yellow Line", "#e0b000", ["Bommasandra"])):
        line = join(*parts)
        add(key, name, colour, line, stations(line))

    line = join("Nagavara")
    if stations(line)[0][0] != "Kalena Agrahara":
        line = LineString(list(line.coords)[::-1])
    s = stations(line)
    k = [n for n, *_ in s].index("Tavarekere")
    add("pink_open", "Pink Line", "#e0559a", substring(line, s[0][1], s[k][1]), [[n, d - s[0][1], x, y] for n, d, x, y in s[:k + 1]])
    add("pink", "Pink Line", "#e0559a", line, s)

    line = join("Silkboard - KR", "KIAL")
    if Point(to_xy([nodes["Silk Board"]])[0]).distance(Point(line.coords[0])) > 2000:
        line = LineString(list(line.coords)[::-1])
    s = [z for z in stations(line) if z[0] not in ("Nagawara", "Jyothipuram", "HSR Layout")]
    marks = [(n, d) for n, d, *_ in s if n == "KR Puram"]
    for n in ("Horamavu", "Hennur", "Nagawara", "Hebbal", "Jakkur", "Kogilu Cross"):
        marks.append((n, line.project(Point(to_xy([nodes[n]])[0]))))
    marks.append(("Airport", line.length))
    city = marks[4][1]
    for (_, a), (n, b) in zip(marks, marks[1:]):  # this source has no stations north of KR Puram
        m = max(1, round((b - a) / (1300 if a < city else 3000)))
        for j in range(1, m + 1):
            d = a + (b - a) * j / m
            s.append([n if j == m else "", d, *line.interpolate(d).coords[0]])
    add("blue", "Blue Line", "#1d6fd1", line, sorted(s, key=lambda z: z[1]))
    (DATA / "existing_metro.json").write_text(json.dumps(out, ensure_ascii=False) + "\n", encoding="utf-8")
    print("metro:", ", ".join(out))


def local_routes(trips, st, xy, pop, target=0.90, max_km=1500):
    """Pick real BMTC routes that reach the most people the main bus routes miss, per km."""
    from .scenario import load
    tree, covered = cKDTree(xy), np.zeros(len(xy), bool)
    for line in load("better_buses_trunks").lines:
        if line.mode in ("trunk", "express"):
            for r in tree.query_ball_point([s[2:] for s in line.stations], 500):
                covered[r] = True
    g = trips.groupby(["base", "direction_id", "shape_id"]).agg(n=("trip_id", "size"), m=("metres", "max"), trip=("trip_id", "first"))
    g = g.reset_index().sort_values(["n", "shape_id"], ascending=[False, True]).drop_duplicates(["base", "direction_id"])
    g = g[(g.m > 4000) & (g.m < 18000)]
    calls = dict(list(st[st.trip_id.isin(set(g.trip))].groupby("trip_id")))
    pool = []
    for r in g.itertuples():
        c = calls[r.trip]
        p = c[["x", "y"]].values
        reach = np.unique(np.concatenate([np.array(q, int) for q in tree.query_ball_point(p, 500)]))
        if len(reach):
            along = c.shape_dist_traveled.values - c.shape_dist_traveled.values[0]  # road distance
            crow = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
            if along[-1] < crow[-1] or (np.diff(along) < 0).any():
                along = crow * 1.25  # a few routes in the feed have broken distances
            if along[-1] < 3000:
                continue
            pool.append((r.base, along[-1] / 1000, c.stop_name.values, p, reach, along))
    chosen, km = [], 0.0
    while km < max_km and pool:
        gains = [pop[c[4]][~covered[c[4]]].sum() for c in pool]
        i = int(np.argmax([g_ / (c[1] + 1) for g_, c in zip(gains, pool)]))
        base, length, names, p, reach, along = pool[i]
        if gains[i] < 2500 or (gains[i] < 6000 and pop[covered].sum() / pop.sum() > target):
            break
        covered[reach] = True
        km += length
        chosen.append(dict(id=f"L-{base}", name=f"Local {base}",
                           stations=[[str(n), round(d), round(x), round(y)] for n, d, (x, y) in zip(names, along, p)]))
        pool = [c for c in pool if c[0] != base]
    (DATA / "local_routes.json").write_text(json.dumps(chosen, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"local routes: {len(chosen)}, {km:.0f} km, frequent bus reaches {pop[covered].sum() / pop.sum():.1%}")


def main():
    fetch()
    DATA.mkdir(exist_ok=True)
    xy, pop = residents()
    trips, stops, st, shapes = read_feed()
    facts(trips, stops, st, xy, pop)
    roads(trips, shapes)
    basemap(trips, shapes)
    timetable(trips, stops, st)
    metro()
    local_routes(trips, st, xy, pop)
