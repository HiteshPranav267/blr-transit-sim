import numpy as np

from blrsim.router import BOARD, NEVER, scan


def brute(dep, arr, frm, to, trip, foot, n, origin, start):
    """Slow and obvious: keep relaxing every ride until nothing improves."""
    best = np.full(n, NEVER)
    best[origin] = start
    for a, b, s in foot:
        if a == origin:
            best[b] = min(best[b], start + s)
    changed = True
    while changed:
        changed = False
        for t in np.unique(trip):
            on = False
            for i in np.where(trip == t)[0]:
                on = on or best[frm[i]] <= dep[i]
                if on:
                    reach = [(to[i], arr[i] + BOARD)] + [(b, arr[i] + s) for a, b, s in foot if a == to[i]]
                    for q, v in reach:
                        if v < best[q]:
                            best[q], changed = v, True
    return best


def test_scan_matches_brute_force():
    rng = np.random.default_rng(0)
    for _ in range(60):
        n, rows, foot = 14, [], []
        for t in range(12):
            stops, clock = rng.choice(n, 5, replace=False), int(rng.integers(0, 4000))
            for a, b in zip(stops, stops[1:]):
                ride = int(rng.integers(60, 600))
                rows.append((clock, clock + ride, a, b, t))
                clock += ride
        for a in range(n):
            for b in rng.choice(n, 2, replace=False):
                if a != b:
                    foot.append((a, int(b), int(rng.integers(60, 400))))
        c = np.array(sorted(rows), np.int64)
        ptr = np.searchsorted([f[0] for f in foot], np.arange(n + 1)).astype(np.int64)
        walk = np.array(foot, np.int64)
        cols = [np.ascontiguousarray(c[:, i]) for i in range(5)]
        got, _, _ = scan(*cols, 12, ptr, walk[:, 1].copy(), walk[:, 2].copy(), n, 0, 0, True)
        assert (got == brute(*cols, foot, n, 0, 0)).all()
