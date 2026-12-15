"""The numbers used to compare scenarios."""
from functools import lru_cache

import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import LineString

from .geo import DATA, to_xy
from .network import bmtc, build
from .scenario import RAIL, places

CAP = 120  # a trip with no route, or longer than this, counts as 120 minutes in averages


@lru_cache(maxsize=1)
def residents():
    z = np.load(DATA / "residents.npz")
    return z["xy"].astype(float), z["pop"].astype(float)


def homes(n=400, seed=1):
    """n points drawn at random, weighted by where people lived in the 2011 census."""
    xy, pop = residents()
    rng = np.random.default_rng(seed)
    return xy[rng.choice(len(xy), n, replace=False, p=pop / pop.sum())]


def hubs():
    h = places()["hubs"]
    return list(h), to_xy(list(h.values()))


def coverage(scenario):
    """Share of residents near a station, and near a bus every 10 minutes or better."""
    xy, pop = residents()

    def share(stops, radius):
        if not len(stops):
            return np.zeros(len(xy), bool)
        return cKDTree(np.asarray(stops, float)).query(xy)[0] <= radius

    rail = share([s[2:] for l in scenario.lines if l.mode in RAIL for s in l.stations], 1000)
    bus = [s[2:] for l in scenario.lines if l.mode not in RAIL and l.headway <= 10 for s in l.stations]
    if scenario.bmtc:
        b = bmtc()
        bus = bus + list(b["stop_xy"][b["stop_frequent"]])
    bus = share(bus, 500)
    return dict(rail=float(pop[rail].sum() / pop.sum()), bus=float(pop[bus].sum() / pop.sum()),
                either=float(pop[rail | bus].sum() / pop.sum()))


def metro_km(scenario):
    """Metro length, counting track that two lines share only once (a line says so with `shares`)."""
    by_id = {l.id: l for l in scenario.lines}
    total = 0.0
    for l in scenario.lines:
        if l.mode != "metro":
            continue
        total += l.km
        other = by_id.get(l.shares)
        if other is not None:
            total -= LineString(l.path).intersection(LineString(other.path).buffer(150)).length / 1000
    return total


def evaluate(scenario, n_homes=400, seed=1, bus_speed=15.0):
    home = homes(n_homes, seed)
    _, hub = hubs()
    net = build(scenario, np.vstack([home, hub]), bus_speed)
    h, t = np.arange(len(home)), np.arange(len(home), len(home) + len(hub))
    to_hub = net.times(h, t)
    between = net.times(t, t)[~np.eye(len(t), dtype=bool)]
    capped = np.minimum(to_hub, CAP)
    return dict(
        scenario=scenario.key,
        home_to_hub=float(capped.mean()),
        within_45=float((to_hub <= 45).mean()),
        within_60=float((to_hub <= 60).mean()),
        no_route=float(np.isinf(to_hub).mean()),
        hub_to_hub=float(np.minimum(between, CAP).mean()),
        **coverage(scenario),
        metro_km=metro_km(scenario),
        buses=None if scenario.bmtc else sum(l.buses for l in scenario.lines),
    )


def line_values(scenario, ids, **kw):
    """What each line is worth: how much worse trips get if only that line is removed."""
    full = evaluate(scenario, **kw)["home_to_hub"]
    by_id = {l.id: l for l in scenario.lines}
    rows = []
    for i in ids:
        lost = evaluate(scenario.without(i), **kw)["home_to_hub"] - full
        rows.append(dict(id=i, name=by_id[i].name, km=by_id[i].km, minutes=lost,
                         seconds_per_km=lost * 60 / by_id[i].km))
    return sorted(rows, key=lambda r: -r["minutes"])
