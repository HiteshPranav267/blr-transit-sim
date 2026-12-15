"""Earliest-arrival trip planning with the Connection Scan Algorithm.

Every vehicle movement between two neighbouring stops is a "connection". Scanning them once in
departure order gives the earliest arrival at every stop (Dibbelt et al., 2013).
"""
import numpy as np
from numba import njit

NEVER = 2_000_000_000
BOARD = 45  # seconds needed to get off and be ready to board again at the same stop


@njit(cache=True)
def scan(dep, arr, frm, to, trip, n_trips, foot_ptr, foot_to, foot_s, n, origin, start, journeys):
    best = np.full(n, NEVER, np.int64)
    ridden = np.full(n, NEVER, np.int64)  # earliest arrival by vehicle, before the boarding allowance
    entered = np.full(n_trips, -1, np.int64)
    via_in = np.full(n, -1, np.int64)
    via_out = np.full(n, -1, np.int64)
    best[origin] = start
    for k in range(foot_ptr[origin], foot_ptr[origin + 1]):
        s, t = foot_to[k], start + foot_s[k]
        if t < best[s]:
            best[s] = t
    for i in range(np.searchsorted(dep, start), len(dep)):
        t = trip[i]
        if entered[t] < 0 and best[frm[i]] <= dep[i]:
            entered[t] = i
        if entered[t] >= 0:
            s = to[i]
            if arr[i] < ridden[s]:
                ridden[s] = arr[i]
                if arr[i] + BOARD < best[s]:
                    best[s] = arr[i] + BOARD
                    if journeys:
                        via_in[s], via_out[s] = entered[t], i
                for k in range(foot_ptr[s], foot_ptr[s + 1]):
                    q, a = foot_to[k], arr[i] + foot_s[k]
                    if a < best[q]:
                        best[q] = a
                        if journeys:
                            via_in[q], via_out[q] = entered[t], i
    return best, via_in, via_out


@njit(cache=True)
def sweep(dep, arr, frm, to, trip, n_trips, foot_ptr, foot_to, foot_s, n, origins, targets, starts):
    """Travel seconds for every origin, start time and target."""
    out = np.empty((len(origins), len(starts), len(targets)), np.int64)
    for a in range(len(origins)):
        for b in range(len(starts)):
            best, _, _ = scan(dep, arr, frm, to, trip, n_trips, foot_ptr, foot_to, foot_s, n,
                              origins[a], starts[b], False)
            for c in range(len(targets)):
                v = best[targets[c]]
                out[a, b, c] = NEVER if v >= NEVER else v - starts[b]
    return out
