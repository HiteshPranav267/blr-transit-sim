"""Score trips that don't start or end in the centre.

    python scripts/crosstown.py today buses_and_metro my_scenario
    python scripts/crosstown.py buses_and_metro --worst 10

Times are the median door-to-door minutes over departures from 8:30 to 9:30 am, averaged over both
directions. "Speed" is straight-line km/h, so a low number means a slow or roundabout trip.
"""
import argparse

import numpy as np

from blrsim.geo import to_xy
from blrsim.network import build
from blrsim.scenario import load, places

EAST = ["Whitefield", "Marathahalli", "Bellandur", "KR Puram", "Kasavanahalli"]
WEST = ["Kengeri", "Nagarbhavi", "Peenya", "Hosakerehalli", "Yeshwanthpur"]
NORTH = ["Yelahanka", "Hebbal", "Vidyaranyapura", "Hennur"]
SOUTH = ["Electronic City", "Begur", "Hulimavu", "Banashankari"]
CENTRE = ["Majestic", "MG Road"]
# Suburbs next to each other, 5 to 10 km apart, where going through the centre makes no sense.
NEIGHBOURS = [("Konanakunte", "Begur"), ("Banashankari", "Begur"), ("Uttarahalli", "Bommanahalli"), ("Talaghattapura", "Hulimavu"),
              ("Kengeri", "Uttarahalli"), ("Nagarbhavi", "Peenya"), ("Vidyaranyapura", "Thanisandra"), ("Yelahanka", "Kothanur"),
              ("Hennur", "KR Puram"), ("Hoodi", "Marathahalli"), ("HSR Layout", "Kasavanahalli"), ("Electronic City", "Carmelaram")]
GROUPS = {
    "East-West": [(a, b) for a in EAST for b in WEST],
    "North-South": [(a, b) for a in NORTH for b in SOUTH],
    "Neighbours": NEIGHBOURS,
    "To centre": [(a, b) for a in EAST + WEST + NORTH + SOUTH for b in CENTRE],
}


def measure(scenario):
    where = {**places()["nodes"], **places()["hubs"]}
    pairs = [(g, a, b) for g, ps in GROUPS.items() for a, b in ps]
    names = sorted({x for _, a, b in pairs for x in (a, b)})
    at = {n: i for i, n in enumerate(names)}
    xy = to_xy([where[n] for n in names])
    net, every = build(scenario, xy), np.arange(len(names))
    t = np.minimum(net.times(every, every), 120)
    rows = []
    for g, a, b in pairs:
        i, j = at[a], at[b]
        minutes = (t[i, j] + t[j, i]) / 2
        km = float(np.hypot(*(xy[i] - xy[j]))) / 1000
        changes = np.mean([max(0, len(net.journey(p, q, 31_800)[1]) - 1) for p, q in ((i, j), (j, i))])
        rows.append((g, a, b, km, minutes, km / minutes * 60, changes))
    return rows


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("scenarios", nargs="+")
    p.add_argument("--worst", type=int, default=0, help="also list this many of the slowest pairs for their distance")
    a = p.parse_args()
    for key in a.scenarios:
        rows = measure(load(key))
        print(f"\n{key}\n  {'':12}{'minutes':>9}{'km/h':>7}{'changes':>9}")
        for g in GROUPS:
            r = np.array([x[4:] for x in rows if x[0] == g])
            print(f"  {g:12}{r[:, 0].mean():9.1f}{r[:, 1].mean():7.1f}{r[:, 2].mean():9.2f}")
        if a.worst:
            print("  slowest for their distance:")
            for g, x, y, km, m, v, c in sorted((x for x in rows if x[0] != "To centre"), key=lambda x: x[5])[: a.worst]:
                print(f"    {x} - {y}: {km:.1f} km, {m:.0f} min, {v:.0f} km/h, {c:.1f} changes")


if __name__ == "__main__":
    main()
