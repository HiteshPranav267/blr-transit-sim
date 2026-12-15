# blr-transit-sim

[![tests](https://github.com/HiteshPranav267/blr-transit-sim/actions/workflows/test.yml/badge.svg)](https://github.com/HiteshPranav267/blr-transit-sim/actions/workflows/test.yml)

**What would it take to make Bengaluru's public transport faster?** Pick two points in the city and this simulator shows how you'd travel between them today, and how you would with new metro lines and bus routes added.

**[Try a trip in your browser](https://hiteshpranav267.github.io/blr-transit-sim/trip.html)**

![Four versions of the network and their average trip times](docs/maps.png)

## What it found

The average trip runs from a random home to one of 26 major places, door to door, leaving between 8:30 and 9:30 am.

| Network | Average trip | Trips within 45 min | People within 1 km of a station | Metro length |
|---|---|---|---|---|
| Today | 69 min | 21% | 32% | 103 km |
| Better buses, same metro | 64 min | 25% | 32% | 103 km |
| + the official metro plan | 56 min | 33% | 63% | 255 km |
| + new links and crosstown buses | 52 min | 42% | 73% | 343 km |
| A network designed from zero | 51 min | 43% | 72% | 333 km |

1. **Starting over isn't worth it.** Keeping every metro line and filling the gaps gets about 95% of what an ideal fresh network would.
2. **Bus stops aren't the problem, frequency is.** 92% of residents live within 500 m of a stop, but only 47 of 4,922 route variants run every 10 minutes or better.
3. **The Outer Ring Road matters most among the new bus routes.** Removing that one route from the redesign adds 4 minutes to the average trip, more than twice as much as any other.
4. **The best value is on the two crosstown lines.** The East and West crosstown lines save about 2.3 and 2.6 seconds of average trip per kilometre, the most of any new line. The orbital loop (Orange, a 2.6 km link and the ring half of Blue run as one circle) saves the most in total, 1.5 minutes, but 28 of its 62 km are shared with the Blue Line, which is counted once in "Metro km".

### Where the result is weak

![Average trip by network, and how it changes with traffic speed](docs/scores.png)

The bus redesign only helps when traffic is slow. If ordinary buses could average 21 km/h, today's network would do just as well, because it has more direct routes. The metro results hold at every speed tested.

The crosstown buses depend on one assumption, 23 km/h for limited-stop buses, which is explained below. At 18 km/h they help less, and at 30 km/h more.

## Crossing the city without the centre

Most plans help trips to Majestic and MG Road. `python scripts/crosstown.py today buses_and_metro ...` scores trips that avoid the centre, door to door, over departures from 8:30 to 9:30 am, in minutes:

| Network | East to west | North to south | Between neighbours | To the centre |
|---|---|---|---|---|
| Today | 79.4 | 91.7 | 51.4 | 47.8 |
| Better buses | 71.7 | 80.3 | 46.5 | 43.1 |
| + the official metro plan | 64.2 | 67.8 | 40.0 | 37.8 |
| + new links and crosstown buses | 56.9 | 59.0 | 28.3 | 35.6 |
| Optional later stage: + a south east-west line | 55.3 | 59.0 | 28.3 | 35.3 |
| From zero (with its crosstown buses) | 52.4 | 58.3 | 30.1 | 33.4 |

"Between neighbours" is 12 pairs of suburbs 4 to 10 km apart, such as Konanakunte and Begur, which took 58 minutes today and 39 with every metro line built. East to west is Whitefield-side places to Nagarbhavi-side places, and north to south is Yelahanka-side to Begur-side.

What changed in `buses_and_metro` (before it, East to west was 59.5, North to south 60.0, Neighbours 36.6, To the centre 35.7):

- **The East crosstown line runs on to Konanakunte**, 3.5 km more. Konanakunte to Begur goes from 39 to 16 minutes.
- **Orange, the 2.6 km JP Nagar link and the ring half of Blue run as one circular line.** No new track is needed, but the Blue Line keeps its own trains too, so the stretch from Silk Board to Hebbal gets more trains. East to west improves by about 3 minutes.
- **Five limited-stop crosstown buses** (Hoodi–Marathahalli, Electronic City–Carmelaram, Yelahanka–Kothanur, Vidyaranyapura–Thanisandra, Kengeri–Uttarahalli), about 30 more buses in service. Each saves its own pair between 4 and 14 minutes (Kengeri to Uttarahalli: 36 to 22). They do almost nothing for the average trip, under 0.1 minute.

**What got worse.** About 2% of home-to-destination trips get more than 2 minutes slower than before this change, by up to 10 minutes. About 16% get more than 2 minutes faster. On the test pairs the biggest losses are small: Hebbal to Electronic City 1.7 minutes, Hennur to Electronic City 1.1, Whitefield to Nagarbhavi 1.0 (the same three legs, with the loop taking Orange's place, and a different wait at the change). Whitefield to Nagarbhavi still takes about 70 minutes, mostly on the suburban train, so these changes don't fix it.

**How the limited-stop buses are timed.** A bus in its own lane averages 18 km/h with a stop every 550 m, and each stop costs about 30 seconds. Stopping only every 2.5 km removes most of those stops, which gives about 23 km/h. So these routes use the `express` mode with `speed: 23`, a stop about every 2.5 km and a bus every 10 minutes. The default `express` speed of 30 km/h is for the airport route and is left alone. The result depends on this speed, so here is the range for the whole set of crosstown buses, in `buses_and_metro` (Neighbours, minutes):

| Bus speed | 18 km/h | 23 km/h (used) | 30 km/h |
|---|---|---|---|
| Neighbours, `buses_and_metro` | 30.9 | 28.4 | 25.9 |
| Neighbours, `from_zero` | 32.6 | 30.1 | 27.3 |

**Targets not met.** East to west in `buses_and_metro` is about 57 minutes, short of the 55 we aimed for. North to south is 59.0, on the line.

**An optional later stage.** [`buses_and_metro_east_west`](scenarios/buses_and_metro_east_west.yaml) adds a 31 km line from Kengeri through Hosakerehalli, Gandhi Bazaar and Koramangala to Marathahalli. East to west drops from 56.9 to 55.3 and trips to the centre improve by 0.3, for 31 km of new metro: about 0.05 minutes of East-to-west time per kilometre, and even then still just short of 55. It is not part of `buses_and_metro`.

In `from_zero`, six main routes that run beside a new metro line are dropped (the Outer Ring Road loop, Old Madras Road, Magadi Road, Mysuru Road, Sarjapur Road and Hosur Road). Restoring them barely changes anything. Instead the 13 remaining main routes and 123 local routes feed the metro, and six crosstown buses (Z1–Z6) link the suburbs it leaves apart. They cut Neighbours from 33.6 to 30.1 and leave east to west (52.4) and north to south (58.3, was 58.4) about where they were: those need metro, not buses. They add about 35 buses (1,545 to 1,580).

These are concept lines, not engineering plans or official proposals.

## Try it

**In the browser**, with nothing to install: [plan a trip](https://hiteshpranav267.github.io/blr-transit-sim/trip.html). Set a start and a destination, and see the journey today next to the same journey with the new connections. You can switch each set of connections on or off and play both trips side by side.

There's also [a map that explains the ideas](https://hiteshpranav267.github.io/blr-transit-sim/).

To run the pages from your own copy, use `python -m http.server -d docs` and open <http://localhost:8000/trip.html>.

**In Python** (3.10 or newer). The data is included, so there's nothing else to download:

```bash
pip install -e .
blrsim compare today better_buses buses_and_metro
blrsim trip Hosakerehalli Marathahalli
blrsim lines buses_and_metro --only N1 N2 N3 OL
```

```
Better buses and more metro: 44 min
    3 min  West crosstown: Hosakerehalli to Kathriguppe
   35 min  Orbital Line: Kathriguppe to Marathahalli
```

## Test your own idea

A scenario is a short text file. Edit [`scenarios/my_scenario.yaml`](scenarios/my_scenario.yaml):

```yaml
title: My idea
extends: better_buses        # start from another scenario
remove: [T7]                 # optional: take lines out
lines:
  - id: ME1
    name: Hebbal to Electronic City
    mode: metro              # metro, suburban, trunk, express or local
    headway: 5               # minutes between trains
    via: [Hebbal, RT Nagar, Shivajinagar, "~Koramangala", HSR, Electronic City]
```

Then run `blrsim compare today better_buses my_scenario`. If a line runs over another line's track, say `shares: blue` (the other line's id) so the shared kilometres count once in "Metro km". Lines follow real roads between the places you list. Put `~` before a place to go there in a straight tunnel. You can add places to [`data/places.yaml`](data/places.yaml).

## How it works

1. **Network.** Today's buses come from BMTC's published timetable: 62,854 trips each weekday. New lines are routed over the 92,000-point road graph those buses trace.
2. **Trips.** A [Connection Scan](https://arxiv.org/abs/1703.05997) router finds the earliest arrival, counting walking, waiting and changing. It's checked against a brute-force solver in the tests.
3. **Loops.** Trains and buses on a ring keep circling in both directions, so a trip takes whichever way round is quicker.
4. **People.** Homes are drawn at random, weighted by the 2011 census.
5. **Local routes.** A greedy search picks 123 real BMTC routes that reach the most people the main routes miss, per kilometre.

The trip page runs the same planner in JavaScript, with today's full BMTC timetable loaded in the browser. A test checks its trips against Python's.

| Command | What it does |
|---|---|
| `blrsim list` | Show the scenarios |
| `blrsim compare A B ...` | Score scenarios side by side |
| `blrsim trip FROM TO` | Plan one trip in each network |
| `blrsim lines A` | Remove each line in turn to see what it's worth |
| `blrsim sensitivity A B ...` | Repeat with other bus speeds and random samples |
| `blrsim rebuild-data` | Rebuild `data/` from the original sources |
| `blrsim export-web` | Refresh the data behind the web pages |
| `python scripts/crosstown.py A B ...` | Score trips between suburbs, east to west and north to south |

## Assumptions and limits

- **Speeds, stops included:** buses in traffic 15 km/h, buses in their own lane 18, airport express 30, metro 34, suburban rail 45. The published timetable implies 23 km/h for buses, which looks too fast for peak hours. Airport buses keep their timetabled speed. The limited-stop crosstown buses run at 23 km/h with a stop about every 2.5 km (see above); at 18 or 30 km/h the results are in the table there.
- **Destinations count equally.** There's no open data on how many people travel where, so busy and quiet trips weigh the same. This is the most useful thing to improve.
- **Population is from 2011.** Suburbs that have grown since, such as Whitefield, are undercounted.
- **Not modelled:** crowding, fares, land, tunnelling, or people changing how they travel.
- **Trips with no route,** or longer than two hours, count as two hours.
- New and planned metro lines are approximate, and suburban lines run straight between stations.

This is a tool for comparing ideas, not an engineering study.

## Ideas for contributions

- Weight trips by real travel demand, such as jobs by area
- Model crowding, so a full bus makes people wait for the next one
- Search for the best new line automatically instead of drawing it by hand
- Compare predicted trip times with real ones

## Credits

Built on the [unofficial BMTC GTFS](https://github.com/Vonter/bmtc-gtfs) by Vivek Matthew, [namma-metro](https://github.com/geohacker/namma-metro) by Sajjad Anwar and [opendata](https://github.com/suvajit/opendata) by suvajit. The code is MIT. The data keeps its original licences, listed in [DATA_LICENSES.md](DATA_LICENSES.md).
