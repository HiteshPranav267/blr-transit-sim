"""Local flat coordinates. Metres east and north of a point near MG Road."""
import os
from pathlib import Path

import numpy as np

LON0, LAT0 = 77.6, 12.97
M_PER_LON, M_PER_LAT = 108_500.0, 110_600.0

ROOT = Path(os.environ.get("BLRSIM_ROOT", Path(__file__).resolve().parents[2]))
DATA = ROOT / "data"
SCENARIOS = ROOT / "scenarios"


def to_xy(lonlat):
    p = np.asarray(lonlat, float).reshape(-1, 2)
    return np.c_[(p[:, 0] - LON0) * M_PER_LON, (p[:, 1] - LAT0) * M_PER_LAT]
