"""Draw the README figures from results/ and the scenario files."""
import csv

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

from blrsim.geo import ROOT
from blrsim.network import bmtc
from blrsim.scenario import load

plt.rcParams.update({"font.size": 11, "axes.spines.top": False, "axes.spines.right": False})
KEYS = ["today", "better_buses", "official_plan", "buses_and_metro", "from_zero"]
NAMES = ["Today", "Better buses", "+ official metro plan", "+ new links and crosstown buses", "From zero"]


def rows(name):
    with open(ROOT / "results" / name, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def maps():
    fig, axes = plt.subplots(1, 4, figsize=(16, 5.9))
    shown = [("today", "Today"), ("better_buses", "Better buses"), ("buses_and_metro", "Better buses + metro"), ("from_zero", "From zero")]
    avg = {r["scenario"]: float(r["home_to_hub"]) for r in rows("comparison.csv")}
    for ax, (key, title) in zip(axes, shown):
        s = load(key)
        if s.bmtc:
            b = bmtc()
            f = b["stop_frequent"]
            ax.scatter(*b["stop_xy"][~f].T, s=0.5, c="#c9ccd2", lw=0)
            ax.scatter(*b["stop_xy"][f].T, s=1.6, c="#d7141a", lw=0)
        for mode, w, a in (("local", 0.5, 0.35), ("trunk", 1.1, 0.8), ("express", 1.1, 0.8), ("suburban", 1.0, 0.9), ("metro", 2.6, 1)):
            for l in s.lines:
                if l.mode == mode:
                    ax.plot(*l.path.T, color=l.colour, lw=w, alpha=a, ls="--" if mode == "suburban" else "-", solid_capstyle="round")
        ax.set(xlim=(-17500, 20500), ylim=(-19500, 27500), aspect="equal")
        ax.axis("off")
        ax.set_title(f"{title}\n{avg[key]:.0f} min", fontsize=14, fontweight="bold")
    fig.tight_layout(w_pad=0)
    fig.savefig(ROOT / "docs" / "maps.png", dpi=110)


def scores():
    fig, (a, b) = plt.subplots(1, 2, figsize=(13, 4.2), gridspec_kw=dict(width_ratios=[1, 1.15]))
    avg = [float(r["home_to_hub"]) for r in rows("comparison.csv")]
    a.barh(NAMES[::-1], avg[::-1], color=["#8a8f99"] * 4 + ["#d7141a"])
    for i, v in enumerate(avg[::-1]):
        a.text(v - 1, i, f"{v:.0f}", ha="right", va="center", color="white", fontweight="bold")
    a.set_title("Average trip, home to a major place (minutes)", loc="left", fontweight="bold", fontsize=12)
    a.tick_params(left=False, bottom=False, labelbottom=False)
    a.spines[["bottom", "left"]].set_visible(False)
    s = [r for r in rows("sensitivity.csv") if r["seed"] == "1"]
    for key, name, colour in zip(KEYS, NAMES, ["#d7141a", "#ef7d1a", "#1d6fd1", "#00a3a3", "#111111"]):
        p = [(int(r["bus_speed"]), float(r["home_to_hub"])) for r in s if r["scenario"] == key]
        b.plot(*zip(*p), marker="o", color=colour)
        b.annotate(name, p[-1], xytext=(8, {"today": -5, "better_buses": 4, "buses_and_metro": 0, "from_zero": -8}.get(key, 0)),
                   textcoords="offset points", va="center", color=colour, fontweight="bold")
    b.set(xlim=(11.5, 26), ylim=(45, 75), xticks=[12, 15, 18, 21], xlabel="Speed of buses in mixed traffic (km/h)", ylabel="Minutes")
    b.set_title("The same test with faster and slower traffic", loc="left", fontweight="bold", fontsize=12)
    fig.tight_layout(w_pad=3)
    fig.savefig(ROOT / "docs" / "scores.png", dpi=110)


if __name__ == "__main__":
    maps()
    scores()
