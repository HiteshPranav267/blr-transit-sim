"""Route a line along roads that BMTC buses actually use."""
from functools import lru_cache

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from shapely.geometry import LineString

from .geo import DATA


@lru_cache(maxsize=1)
def graph():
    z = np.load(DATA / "roads.npz")
    xy, a, b, d = z["xy"].astype(float), z["a"], z["b"], z["d"].astype(float)
    n = len(xy)
    return xy, cKDTree(xy), coo_matrix((d, (a, b)), shape=(n, n)).tocsr()


def follow(p, q, max_detour=1.45, tolerance=40.0):
    """Path from p to q on the road graph, or a straight line if the detour is too long."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    straight = np.array([p, q])
    xy, tree, w = graph()
    i, j = tree.query(p)[1], tree.query(q)[1]
    crow = float(np.hypot(*(p - q)))
    _, prev = dijkstra(w, directed=False, indices=i, return_predecessors=True)
    path = [j]
    while path[-1] != i and prev[path[-1]] >= 0:
        path.append(prev[path[-1]])
    if path[-1] != i:
        return straight
    line = LineString(np.vstack([p, xy[path[::-1]], q]))
    if line.length > max_detour * crow:
        return straight
    return np.array(line.simplify(tolerance).coords)


def build(points, straight, spacing, names, **kw):
    """Join waypoints into a line and place stations along it.

    points: waypoint coordinates, straight: whether the leg INTO each waypoint is a direct
    tunnel, spacing: target metres between stations, names: waypoint names.
    Returns (polyline array, stations as [name, metres along, x, y]).
    """
    coords, marks = [tuple(points[0])], [0.0]
    for k in range(1, len(points)):
        a, b = points[k - 1], points[k]
        leg = np.array([a, b]) if straight[k] else follow(a, b, **kw)
        coords += [tuple(c) for c in leg[1:]]
        marks.append(marks[-1] + LineString(leg).length)
    line = LineString(coords)
    stations = []
    for k in range(len(marks) - 1):
        a, b = marks[k], marks[k + 1]
        n = max(1, round((b - a) / spacing))
        stations.append([names[k], a])
        stations += [["", a + (b - a) * j / n] for j in range(1, n)]
    stations.append([names[-1], marks[-1]])
    return np.array(coords), [[s, d, *line.interpolate(d).coords[0]] for s, d in stations]
