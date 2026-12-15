import numpy as np
import pytest
from shapely.geometry import LineString

from blrsim.geo import SCENARIOS
from blrsim.measure import coverage, evaluate, hubs, metro_km, residents
from blrsim.network import build
from blrsim.scenario import load, make_line

KEYS = sorted(p.stem for p in SCENARIOS.glob("*.yaml"))


@pytest.mark.parametrize("key", KEYS)
def test_lines_are_well_formed(key):
    s = load(key)
    assert len({l.id for l in s.lines}) == len(s.lines)
    for l in s.lines:
        along = [p[1] for p in l.stations]
        assert along == sorted(along) and len(along) >= 2, l.id
        assert l.km > 1 and l.headway > 0


def test_population_is_the_2011_census_total():
    assert residents()[1].sum() == pytest.approx(8_443_675, rel=1e-4)


def test_published_results_still_hold():
    r = {k: evaluate(load(k))["home_to_hub"] for k in ("today", "better_buses", "buses_and_metro", "from_zero")}
    assert r["today"] == pytest.approx(68.9, abs=0.5)
    assert r["today"] > r["better_buses"] > r["buses_and_metro"] > r["from_zero"]


def test_removing_a_line_never_adds_coverage():
    s = load("buses_and_metro")
    assert coverage(s.without("N2"))["rail"] <= coverage(s)["rail"]


def test_journey_ends_where_and_when_it_should():
    names, h = hubs()
    net = build(load("buses_and_metro"), h)
    a, b, start = names.index("Kengeri"), names.index("Hebbal"), 31_800
    secs, legs = net.journey(a, b, start)
    assert legs[0][3] >= start and start + secs >= legs[-1][4]
    assert all(x[4] <= y[3] for x, y in zip(legs, legs[1:]))
    assert np.linalg.norm(net.xy[legs[-1][2]] - h[b]) <= 1000


def test_ring_runs_through_and_takes_the_short_way():
    names, h = hubs()
    s = load("from_zero")
    ring = next(l for l in s.lines if l.id == "C0")
    net = build(s, h)
    # Silk Board is where the ring is joined, so these two trips used to go wrong there.
    for a, b, changes in (("Banashankari", "Marathahalli", 0), ("Silk Board", "Nagarbhavi", 0), ("Nagarbhavi", "Silk Board", 0)):
        _, legs = net.journey(names.index(a), names.index(b), 31_800)
        assert len(legs) - 1 == changes
        (_, label), u, v, dep, arr = legs[0]
        path = LineString(ring.ride_path(net.xy[u], net.xy[v], arr - dep))
        assert label == "C0" and path.length < ring.km * 1000 / 2
        assert path.length / (arr - dep) == pytest.approx(ring.speed / 3.6, rel=0.03)


def test_ring_trains_are_evenly_spaced():
    s = load("from_zero")
    s.lines = [l for l in s.lines if l.id == "C0"]
    net = build(s, np.zeros((1, 2)))
    dep, _, frm, _, _ = net.conn
    station = frm[np.argmax(dep > 31_000)]
    per_hour = ((frm == station) & (dep >= 31_000) & (dep < 34_600)).sum()
    assert per_hour == pytest.approx(2 * 60 / 3, abs=3)  # every 3 minutes, both ways


def test_helpful_errors():
    with pytest.raises(ValueError, match="unknown place 'Atlantis'"):
        make_line(dict(id="X", name="X", mode="metro", via=["Majestic", "Atlantis"]))
    with pytest.raises(ValueError, match="mode must be one of"):
        make_line(dict(id="X", name="X", mode="boat", via=["Majestic", "Hebbal"]))
    with pytest.raises(FileNotFoundError, match="Available"):
        load("nope")


def test_drawn_coordinates_work_in_via():
    l = make_line(dict(id="X", name="X", mode="metro", via=[[77.57, 12.97], [77.65, 12.97]]))
    assert l.km == pytest.approx(8.68, abs=0.05)


def test_shared_track_counts_once():
    s = load("buses_and_metro")
    loop = next(l for l in s.lines if l.id == "OL")
    assert loop.shares == "blue"
    total = sum(l.km for l in s.lines if l.mode == "metro")
    assert total - metro_km(s) == pytest.approx(28.5, abs=3)  # the ring half of Blue
    assert metro_km(load("today")) == pytest.approx(103.26, abs=0.05)  # lines that share nothing are unchanged
    assert metro_km(load("from_zero")) == pytest.approx(333.4, abs=0.1)


def test_crosstown_buses_are_limited_stop_at_23_kmh():
    for key, ids in (("buses_and_metro", {"X1", "X2", "X4", "X5", "X6"}), ("from_zero", {"Z1", "Z2", "Z3", "Z4", "Z5", "Z6"})):
        found = [l for l in load(key).lines if l.id in ids]
        assert {l.id for l in found} == ids
        assert all(l.mode == "express" and l.speed == 23 and l.headway == 10 for l in found)


def test_from_zero_keeps_its_buses_and_east_west_stays_optional():
    zero = load("from_zero")
    assert not {"T1", "T2", "T7", "T8", "T12", "T15"} & {l.id for l in zero.lines}
    assert sum(l.mode in ("trunk", "express") for l in zero.lines) >= 19  # 13 main routes plus 6 crosstown
    assert "ND" not in {l.id for l in load("buses_and_metro").lines}
    assert "ND" in {l.id for l in load("buses_and_metro_east_west").lines}
