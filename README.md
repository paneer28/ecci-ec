# ECCI-EC website

Static site for the Emerging Consumer Confidence Index (ECCI-EC). Plain HTML, CSS and JavaScript, with no build step and no dependencies. It deploys as-is to GitHub Pages or Netlify.

```
index.html          Home: featured books, the shelf, then the release detail, charts, table and key
releases.html       Archive of every monthly release, newest first (anchors like #2026-11)
methodology.html    How the index is built, sources, limitations, changelog
data/ecci.json      All published index data. The only file you edit by hand each month.
data/checks.json    Written by scripts/rebuild.py: the robustness figures on the methodology page
data/forecast.json  Written by scripts/backtest.py: first forecast test (single-month rate, 1 and 3 months ahead)
data/forecast2.json Written by scripts/backtest2.py: second test (three-month average, 6 and 12 months ahead) and the live forecast
data/forecast_coverage.json  Written by scripts/coverage.py: how often past 80% ranges held the actual value
assets/style.css    Design system (theme follows local time; the picker overrides it)
assets/app.js       Books, painted panels, scroll choreography, charts, table
scripts/check.py    Acceptance checks (sums, preliminary/note flags, banned-word scan)
scripts/rebuild.py  Rebuilds the index from raw FRED data and compares it with the published numbers
scripts/fetch_vintages.py  Downloads each input as it stood on past dates (ALFRED)
scripts/backtest.py        Tests forecasts using only data available at the time (plan: docs/forecast-protocol.md)
scripts/backtest2.py       The second, pre-planned forecast test
scripts/coverage.py        Checks the forecast ranges in real time
scripts/make_csv.py        Writes data/ecci.csv (every month, for spreadsheets) from data/ecci.json
```

Each month after the new data are out: `python3 scripts/fetch_vintages.py`, then `backtest.py`, `backtest2.py`, `coverage.py` and `make_csv.py`. The methodology page reads the results itself.

## Preview locally

The pages load `data/ecci.json` with `fetch()`, which browsers block on `file://`. Serve the folder instead:

```
python3 scripts/serve.py
# open http://127.0.0.1:8417/
```

## Monthly update

1. In `data/ecci.json`, replace the preliminary month's numbers with its final values and set its `"preliminary": false`.
2. Append the new month to `months` (oldest first) with `month`, `label`, `ecci`, `change`, `sub`, `contrib`, `contrib_change`, `preliminary`, `note`, `note_short` and `release_text`.
3. Update `released`, `vintage` and `next_release`. Also update the vintage date in the footer sentence of the three HTML pages.
4. Run `python3 scripts/check.py`.

The headline, marquee, books (each gets its own cover, and every cover's foil line traces the series up to its month), shelf, charts, table and archive all update from the JSON. No HTML edits are needed beyond the footer date.

Deep links: `index.html#release-2026-05` opens that month's release details on the home page.

## Paintings

The homepage panels use public-domain paintings from the Art Institute of Chicago (CC0), saved in `assets/paintings/` (full size plus `-sm` for small screens):

- George Inness, *Catskill Mountains*, 1870
- George Inness, *The Lonely Farm, Nantucket*, 1892
- Claude Monet, *Cliff Walk at Pourville*, 1882
- Claude Monet, *Bordighera*, 1884

Book covers, spines and backs are painted onto canvases at page load (`bakeBooks` in `assets/app.js`), before anything animates.
