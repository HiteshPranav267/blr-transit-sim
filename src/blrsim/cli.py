"""Command line: blrsim list | compare | trip | lines | sensitivity | rebuild-data"""
import argparse
import csv
import sys
from pathlib import Path

import numpy as np

from .geo import SCENARIOS, to_xy
from .measure import evaluate, hubs, line_values
from .network import build, stop_name
from .scenario import RAIL, load, places

HEAD = [("scenario", "Scenario", "{}"), ("home_to_hub", "Avg trip (min)", "{:.1f}"), ("within_45", "Within 45 min", "{:.0%}"),
        ("within_60", "Within 60 min", "{:.0%}"), ("rail", "Near station", "{:.0%}"), ("bus", "Near frequent bus", "{:.0%}"),
        ("metro_km", "Metro km", "{:.0f}"), ("buses", "Buses needed", "{:,.0f}")]


def show(rows, head):
    cells = [[t for _, t, _ in head]] + [["-" if r[k] is None else f.format(r[k]) for k, _, f in head] for r in rows]
    width = [max(len(c[i]) for c in cells) for i in range(len(head))]
    for n, c in enumerate(cells):
        print("  ".join(v.ljust(w) if i == 0 else v.rjust(w) for i, (v, w) in enumerate(zip(c, width))))
        if not n:
            print("  ".join("-" * w for w in width))


def save(path, rows):
    if path:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, list(rows[0]))
            w.writeheader()
            w.writerows({k: round(v, 4) if isinstance(v, float) else v for k, v in r.items()} for r in rows)
        print(f"\nsaved {path}")


def point(text):
    """A hub, a named place, or 'lon,lat'."""
    known = {**places()["nodes"], **places()["hubs"]}
    for name, c in known.items():
        if name.lower() == text.lower():
            return to_xy([c])[0]
    try:
        lon, lat = map(float, text.split(","))
    except ValueError:
        raise ValueError(f"don't know {text!r}. Use a name from data/places.yaml, or lon,lat") from None
    return to_xy([[lon, lat]])[0]


def trip(a):
    ends = np.array([point(a.origin), point(a.destination)])
    for key in a.scenarios:
        s = load(key)
        net = build(s, ends, a.bus_speed)
        names = {l.id: l for l in s.lines}
        starts = np.arange(30_600, 34_201, 600)
        took = sorted((net.journey(0, 1, t)[0] or 10**9, t) for t in starts)
        secs, start = took[len(took) // 2]
        if secs == 10**9:
            print(f"\n{s.title}: no route (is there a stop within 1 km of both ends?)")
            continue
        print(f"\n{s.title}: {secs / 60:.0f} min")
        for (kind, label), u, v, dep, arr in net.journey(0, 1, start)[1]:
            what = f"Bus {label}" if kind == "bmtc" else names[label].name + (
                "" if names[label].mode in RAIL else " (bus)")
            print(f"  {(arr - dep) / 60:3.0f} min  {what}: {stop_name(net, u)} to {stop_name(net, v)}")


def main(argv=None):
    p = argparse.ArgumentParser(prog="blrsim", description="Simulate changes to Bengaluru's metro and bus network.")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list", help="show the available scenarios")
    c = sub.add_parser("compare", help="compare scenarios side by side")
    c.add_argument("scenarios", nargs="+")
    t = sub.add_parser("trip", help="plan one trip in several scenarios")
    t.add_argument("origin")
    t.add_argument("destination")
    t.add_argument("scenarios", nargs="*", default=["today", "better_buses", "buses_and_metro", "from_zero"])
    v = sub.add_parser("lines", help="measure what each line in a scenario is worth")
    v.add_argument("scenario")
    v.add_argument("--only", nargs="*", help="line ids (default: every line that isn't a local route)")
    s = sub.add_parser("sensitivity", help="repeat a comparison with other bus speeds and random samples")
    s.add_argument("scenarios", nargs="+")
    for q in (c, v, s):
        q.add_argument("--homes", type=int, default=400, help="number of random homes (default 400)")
        q.add_argument("--csv", help="also save the table here")
    for q in (c, v):
        q.add_argument("--seed", type=int, default=1)
    for q in (c, t, v):
        q.add_argument("--bus-speed", type=float, default=15.0, help="km/h for buses in mixed traffic (default 15)")
    sub.add_parser("rebuild-data", help="rebuild data/ from the original sources")
    sub.add_parser("export-web", help="refresh the data behind the pages in docs/")
    a = p.parse_args(argv)
    try:
        if a.cmd == "list":
            for f in sorted(SCENARIOS.glob("*.yaml")):
                print(f"{f.stem:22}{load(f.stem).title}")
        elif a.cmd == "compare":
            rows = [evaluate(load(k), a.homes, a.seed, a.bus_speed) for k in a.scenarios]
            show(rows, HEAD)
            save(a.csv, rows)
        elif a.cmd == "trip":
            trip(a)
        elif a.cmd == "lines":
            s_ = load(a.scenario)
            ids = a.only or [l.id for l in s_.lines if l.mode != "local"]
            rows = line_values(s_, ids, n_homes=a.homes, seed=a.seed, bus_speed=a.bus_speed)
            show(rows, [("id", "Line", "{}"), ("name", "Name", "{}"), ("km", "Km", "{:.1f}"),
                        ("minutes", "Minutes lost without it", "{:.2f}"), ("seconds_per_km", "Seconds per km", "{:.2f}")])
            save(a.csv, rows)
        elif a.cmd == "sensitivity":
            rows = []
            for k in a.scenarios:
                line = load(k)
                for speed in (12, 15, 18, 21):
                    rows.append(dict(scenario=k, bus_speed=speed, seed=1, home_to_hub=evaluate(line, a.homes, 1, speed)["home_to_hub"]))
                rows += [dict(scenario=k, bus_speed=15, seed=i, home_to_hub=evaluate(line, a.homes, i)["home_to_hub"]) for i in (2, 3, 4, 5)]
            show(rows, [("scenario", "Scenario", "{}"), ("bus_speed", "Bus km/h", "{}"), ("seed", "Sample", "{}"), ("home_to_hub", "Avg trip (min)", "{:.1f}")])
            save(a.csv, rows)
        elif a.cmd == "export-web":
            from .web import main as export
            export()
        else:
            from .rebuild import main as rebuild
            rebuild()
    except (ValueError, KeyError, FileNotFoundError) as e:
        print("error:", e.args[0] if e.args else e, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
