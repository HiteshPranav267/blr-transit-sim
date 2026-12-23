"""Write public/line.json for the game from the simulator's own data.

Run from anywhere:  python game/tools/export_line.py
Catchment = 2011 census residents within 1.8 km of each station, from data/residents.npz.
"""
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
line = json.loads((ROOT / "data/existing_metro.json").read_text(encoding="utf-8"))["yellow"]
res = np.load(ROOT / "data/residents.npz")
xy, pop = res["xy"].astype(float), res["pop"].astype(float)

stops = np.array([s[2:4] for s in line["stations"]], float)
d = np.linalg.norm(xy[:, None] - stops[None], axis=2)
near = np.where(d < 1800, np.exp(-d / 900), 0)
# a resident near two stations is shared between them, not counted twice
share = near / np.maximum(near.sum(1, keepdims=True), 1e-9)
catch = (share * (d.min(1) < 1800)[:, None] * pop[:, None]).sum(0)

KN = ["ಆರ್.ವಿ. ರಸ್ತೆ", "ರಾಗಿಗುಡ್ಡ", "ಜಯದೇವ ಆಸ್ಪತ್ರೆ", "ಬಿ.ಟಿ.ಎಂ. ಲೇಔಟ್", "ಸಿಲ್ಕ್ ಬೋರ್ಡ್", "ಎಚ್.ಎಸ್.ಆರ್. ಲೇಔಟ್",
      "ಆಕ್ಸ್‌ಫರ್ಡ್ ಕಾಲೇಜು", "ಮುನೇಶ್ವರ ನಗರ", "ಚಿಕ್ಕಬೇಗೂರು", "ಬಸಾಪುರ ರಸ್ತೆ", "ಹೊಸ ರಸ್ತೆ", "ಎಲೆಕ್ಟ್ರಾನಿಕ್ ಸಿಟಿ-1",
      "ಎಲೆಕ್ಟ್ರಾನಿಕ್ ಸಿಟಿ-2", "ಹುಸ್ಕೂರು ರಸ್ತೆ", "ಹೆಬ್ಬಗೋಡಿ", "ಬೊಮ್ಮಸಂದ್ರ"]
assert len(KN) == len(line["stations"])
out = dict(name=line["name"], path=line["path"], stations=[
    dict(name=s[0], kn=k, x=s[2], y=s[3], residents=int(c))
    for s, k, c in zip(line["stations"], KN, catch)])
p = ROOT / "game/public/line.json"
p.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(*[(s["name"], s["residents"]) for s in out["stations"]], sep="\n")
