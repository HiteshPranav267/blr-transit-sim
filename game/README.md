# Yellow Line Control

A browser game about running one metro line. You sit at the control desk of Bengaluru's Yellow Line, from RV Road to Bommasandra, for a 45-minute shift. Trains run late, bunch up and fill up, and you decide what to do about it.

The line follows the real alignment and has its 16 real stations. The city around it is generated, so the buildings are not the actual ones.

**Play it:** https://hiteshpranav267.github.io/blr-transit-sim/game/ (about 35 MB to load, best on a computer with a mouse)

## Run it

You need Node 20.19 or newer and a browser with WebGL 2.

```bash
cd game
npm install --legacy-peer-deps
npm run dev        # then open http://localhost:5199
```

`npm run build` puts a static copy in `dist/`, and `npm run preview` serves it. `npm test` runs the simulation tests.

`npm run build:site` rebuilds the online copy in `docs/game/`. It goes live when that is pushed to `main`.

If it runs slowly on a laptop with two graphics chips, open Windows Settings > System > Display > Graphics and set your browser to High performance. There is also a Graphics setting in the menu.

## How it plays

| Problem | What you can do |
|---|---|
| Two trains are too close (red track) | Hold the one behind at a platform, or run it slower |
| A long gap (amber track) | Speed up the next train, turn one back early, or bring out a spare |
| A platform is filling up | Slow the gates, send one of three crowd teams, or get a train there |
| Something breaks | Pick one of the options on the alarm card before its countdown ends |

A platform that stays over 750 people is shut for three minutes. Four shutdowns end the shift.

There are three shifts: a clear morning peak, a monsoon evening and a night service with few trains.

| Key | Action |
|---|---|
| 1 to 5 | Follow, cab, platform, street and aerial views |
| Space, + and − | Pause, change speed |
| ← and → | Step through the trains |
| F | Hide the desk |
| M, H, Esc | Mute, help, close |

Drag to look around, scroll to zoom, and click a train to select it.

## What is real and what is made up

- **Real:** the alignment and station names.
- **From the 2011 census:** how many people live near stations 1 to 10. The data stops at the old city limit, so the figures from Hosa Road outwards are estimates.
- **Estimated:** where people work, total demand, dwell times and passenger patience. They are set to make a good game and are not BMRCL figures.
- **Invented for the game:** where trains can turn back early, the crowd teams, the alarms, and every shop and company name.

## Where things are

| Folder | Contents |
|---|---|
| `src/sim` | The line, passengers and alarms. No graphics, so the tests run it in Node |
| `src/world` | The 3D city, stations, trains, people, traffic and weather |
| `src/game` | Cameras, control desk and sound |
| `tools` | Scripts that prepared the models, textures and skies |
| `lab.html` | Shows the world from any spot, for development |

Credits and licences for the models, textures and data are in `public/credits.html`, which the menu links to.
