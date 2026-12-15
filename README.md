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
| + four new links | 53 min | 39% | 73% | 340 km |
| A network designed from zero | 51 min | 42% | 72% | 333 km |

1. **Starting over isn't worth it.** Keeping every metro line and filling the gaps gets about 90% of what an ideal fresh network would.
2. **Bus stops aren't the problem, frequency is.** 92% of residents live within 500 m of a stop, but only 47 of 4,922 route variants run every 10 minutes or better.
3. **The Outer Ring Road matters most among the new bus routes.** Removing that one route from the redesign adds 4 minutes to the average trip, more than twice as much as any other.
4. **The best value is the smallest project.** A 2.6 km metro link from JP Nagar to Silk Board completes a ring. Per kilometre, it saves over twice as much time as any other new or planned line.

### Where the result is weak

![Average trip by network, and how it changes with traffic speed](docs/scores.png)

The bus redesign only helps when traffic is slow. If ordinary buses could average 21 km/h, today's network would do just as well, because it has more direct routes. The metro results hold at every speed tested.

## Try it

**In the browser**, with nothing to install: [plan a trip](https://hiteshpranav267.github.io/blr-transit-sim/trip.html). Set a start and a destination, and see the journey today next to the same journey with the new connections. You can switch each set of connections on or off and play both trips side by side.

There's also [a map that explains the ideas](https://hiteshpranav267.github.io/blr-transit-sim/).

To run the pages from your own copy, use `python -m http.server -d docs` and open <http://localhost:8000/trip.html>.

**In Python** (3.10 or newer). The data is included, so there's nothing else to download:

```bash
pip install -e .
blrsim compare today better_buses buses_and_metro
blrsim trip Hosakerehalli Marathahalli
blrsim lines buses_and_metro --only N1 N2 N3 N4
```

```
Better buses and more metro: 54 min
    7 min  West crosstown: Hosakerehalli to Vijayanagar
    2 min  Purple Line: Vijayanagar to Hosahalli
   33 min  Cross-city: Hosahalli to Marathahalli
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

Then run `blrsim compare today better_buses my_scenario`. Lines follow real roads between the places you list. Put `~` before a place to go there in a straight tunnel. You can add places to [`data/places.yaml`](data/places.yaml).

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

## Assumptions and limits

- **Speeds, stops included:** buses in traffic 15 km/h, buses in their own lane 18, airport express 30, metro 34, suburban rail 45. The published timetable implies 23 km/h for buses, which looks too fast for peak hours. Airport buses keep their timetabled speed.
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
