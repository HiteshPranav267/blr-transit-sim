# Data licences

The MIT licence in `LICENSE` covers the code. The data comes from other people and keeps their terms.

| Files | Made from | Licence |
|---|---|---|
| `data/bmtc_weekday.npz`, `data/roads.npz`, `data/local_routes.json` | [Unofficial BMTC GTFS](https://github.com/Vonter/bmtc-gtfs) by Vivek Matthew, 4 December 2026 | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| `data/existing_metro.json` | [namma-metro](https://github.com/geohacker/namma-metro), Copyright (c) 2020 Sajjad Anwar | MIT, text below |
| `data/residents.npz` | [opendata](https://github.com/suvajit/opendata) by suvajit: 2011 census ward populations | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `docs/basemap.js`, `docs/map-data.js`, `docs/lines.json`, `docs/timetable.json` | All of the above | Bus and road data ODbL 1.0, city outline CC BY-SA 3.0, metro lines MIT |

If you share a changed version of the ODbL or CC BY-SA data, credit the source and keep the same licence.

## What was changed

- **Bus timetable:** kept one weekday (Tuesday), 5 am to 1 pm, stored as stop-to-stop movements.
- **Roads:** every bus path merged into one graph on a 45 m grid.
- **Metro:** segments joined, some station names updated, and stations added to the northern Blue Line.
- **Population:** each ward's total spread evenly over a 150 m grid.

## MIT notice for namma-metro

MIT License

Copyright (c) 2020 Sajjad Anwar

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
