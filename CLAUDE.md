# Context for Claude Code

This repo simulates changes to Bengaluru's buses and metro and measures what they do to travel times. `README.md` explains the idea and the commands. This file explains the current job.

## The job

Make it quick to cross the city in any direction, without going through the centre. The plans so far mostly help trips to Majestic and MG Road. These are still slow:

1. **East to west**, such as Whitefield to Nagarbhavi.
2. **Between neighbouring suburbs**, such as Konanakunte to Begur: 6.8 km in a straight line, but 58 min today and still 39 min with every new line built.
3. **North to south** on either side of the centre, such as Vidyaranyapura to Begur.

Two scenarios need the work: `buses_and_metro` (keep every existing line and add to it) and `from_zero` (a thought experiment in which nothing has been built).

Buses must be a real part of both. `from_zero` still has 123 local and 13 main bus routes, but six main routes were dropped for running beside a metro line (T1, T2, T7, T8, T12, T15), and the web page never mentions the rest. To the project owner it looked as if buses had been removed. Design its bus network on purpose, as crosstown links and feeders to that metro, and make it visible and explained on the page.

## Where things stand

From `python scripts/crosstown.py today better_buses official_plan buses_and_metro from_zero`. Minutes are door to door.

| Network | East-West | North-South | Neighbours | To centre |
|---|---|---|---|---|
| today | 79.4 | 91.7 | 51.4 | 47.8 |
| better_buses | 71.7 | 80.3 | 46.5 | 43.1 |
| official_plan | 64.2 | 67.8 | 40.0 | 37.8 |
| buses_and_metro | 59.5 | 60.0 | 36.6 | 35.7 |
| from_zero | 52.4 | 58.4 | 33.6 | 33.5 |

Neighbours are the worst off: 12 km/h in a straight line even in `buses_and_metro`, with about two changes for a 4 to 10 km trip. The slowest pairs there are Hoodi-Marathahalli (37 min for 4.2 km), Electronic City-Carmelaram (55 min, 7.6 km), Yelahanka-Kothanur (45 min, 7.3 km), HSR Layout-Kasavanahalli (27 min, 4.4 km), Konanakunte-Begur, Kengeri-Uttarahalli (36 min, 6.3 km) and Vidyaranyapura-Thanisandra (47 min, 8.4 km).

## Leads already tested

Each was added to `buses_and_metro`. They aren't in the scenario files yet.

| Change | New km | East-West | North-South | Neighbours | To centre |
|---|---|---|---|---|---|
| None | 0 | 59.5 | 60.0 | 36.6 | 35.7 |
| A. Extend N2 from Hulimavu to Konanakunte | 3.5 | 59.5 | 59.4 | 33.1 | 35.7 |
| B. Run Orange, N4 and the ring half of Blue as one circular line, keeping Blue | 0 | 56.7 | 59.9 | 35.0 | 35.4 |
| C. Kengeri, Banashankari, Silk Board, Bellandur, Varthur, Whitefield | 36 | 56.4 | 59.2 | 33.2 | 35.2 |
| D. Kengeri, Hosakerehalli, Gandhi Bazaar, Koramangala, Bellandur, Marathahalli | 28 | 54.8 | 60.0 | 35.9 | 35.3 |
| E. Sunkadakatte, Yeshwanthpur, RT Nagar, Banaswadi, KR Puram, Whitefield | 34 | 58.6 | 60.0 | 36.0 | 35.7 |
| A + B | 3.5 | 56.7 | 59.4 | 31.8 | 35.4 |
| A + B + C | 40 | 55.2 | 58.6 | 29.4 | 35.2 |
| A + B + D | 31 | 54.3 | 59.4 | 31.2 | 35.2 |

- **Start with A and B.** A takes Konanakunte-Begur from 39 to 16 min for 3.5 km of track. B needs no new track, though it does run more trains over the Blue Line.
- Choose between C and D rather than building both. C helps neighbours more, D helps East-West more.
- E does little for its length.
- Restoring the six dropped bus routes in `from_zero` barely changes the times (East-West 52.4 to 52.2) and needs about 310 more buses. Better-placed crosstown routes are needed, not the same ones back.

Ideas not tested yet:

- **Near-miss stations.** The Cross-city (N1) and West crosstown (N3) lines cross near Hosahalli and Vijayanagar without sharing a station, which costs a 6-minute walk. Look for other crossings like this.
- **Short crosstown buses** for each slow neighbour pair above. They're far cheaper than metro.
- **Limited-stop buses** on the Outer Ring Road, using the `express` mode.

## How to check an idea

```bash
pip install -e ".[dev]"
python scripts/crosstown.py buses_and_metro my_scenario --worst 10
blrsim compare buses_and_metro my_scenario
blrsim trip Konanakunte Begur buses_and_metro my_scenario
blrsim lines my_scenario --only X1 X2      # what each new line is worth
pytest
```

Work in a new scenario file that extends an existing one. Move a change into the main scenarios once it has proved itself.

## What counts as better

Suggested targets. Ask the project owner before changing them.

- `buses_and_metro`: East-West at or below 55 min, North-South at or below 59, Neighbours at or below 30.
- `from_zero`: better than today's `from_zero` on all three.
- "To centre" and the `blrsim compare` average must not get worse in either.
- No more than about 45 km of new metro on top of `buses_and_metro`. Try a bus first, and report minutes saved per km.
- "Buses needed" stays well under 6,272, the number of services BMTC runs a day. It's 1,857 now.

## Rules

- **Never change the assumptions to get a better score:** speeds, walking distances, waiting, or anything about `today`. Frequencies are part of a design, but every extra train or bus has to show up in what you report.
- **Don't design only for the test pairs.** Confirm each gain with `blrsim compare`, which uses 400 random homes, and repeat with `--seed 2` and `--seed 3`.
- **Keep every existing and approved line** in `buses_and_metro`.
- Report what got worse as well as what got better.
- These are concept lines. Don't describe them as engineering plans or official proposals.

## How the code behaves

- **Interchanges:** lines connect easily when they use the same place name in `via`. Otherwise people walk between stations, up to 380 m, and lines further apart don't connect at all. Add places in `data/places.yaml` as `[longitude, latitude]`.
- **Routing:** lines follow roads that buses use. `~` before a place means a straight tunnel to it. If a road route is too roundabout, it silently becomes a straight line, so look at the map.
- **Loops:** a line whose first and last places match runs as a continuous loop in both directions. Frequencies apply to each direction.
- **Order of inheritance:** today > better_buses_trunks > better_buses > official_plan > buses_and_metro. `from_zero` branches off better_buses. A change to a parent changes all its children.
- **`data/` is generated.** Edit only `places.yaml` by hand. `blrsim rebuild-data` picks the 123 local routes again from scratch, so rerun it only if you mean to change them.
- **Two routers:** `src/blrsim/router.py` and `network.py` have a JavaScript twin in `docs/sim.js`. Change both together. `tests/test_js.py` compares them.

## After changing a main scenario

1. `blrsim export-web` refreshes the data behind both web pages.
2. Save new results with `--csv` to `results/`, then run `python scripts/figures.py`.
3. Update the numbers written by hand in `README.md`, `docs/index.html` and `tests/test_scenarios.py`.
4. In `docs/index.html`, line lists and notes are written by hand: `WHY`, `DROP`, and the `list('lnfix', ...)` calls. `DROP` must match the `remove` list in `from_zero.yaml`.
5. In `src/blrsim/web.py`, set the status of any line that is planned or being built.
6. Run `pytest`, then open both pages with `python -m http.server -d docs` and try Konanakunte to Begur, Whitefield to Nagarbhavi, and Silk Board to Nagarbhavi. Check that the drawn route matches the steps.

Pushing to `main` updates the live site, so show the project owner the results first.
