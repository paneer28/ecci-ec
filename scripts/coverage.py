#!/usr/bin/env python3
"""How often the forecasts' 80% ranges contained the actual value, checked in real time: each past range is built
the way the live one is (10th to 90th percentile of the index model's earlier misses), but only from misses that were
already known at that origin. 2020-03 to 2020-12 left out. Writes data/forecast_coverage.json.

    python3 scripts/coverage.py      after backtest.py and backtest2.py"""
import json, pathlib
import numpy as np, pandas as pd
ROOT = pathlib.Path(__file__).resolve().parent.parent
covid = lambda d: pd.Timestamp("2020-03-01") <= d <= pd.Timestamp("2020-12-01")
out = {}
for name in ("backtest_youth_1", "backtest_youth_3", "backtest2_youth_6", "backtest2_youth_12"):
    b = pd.read_csv(ROOT / f"data/{name}.csv", parse_dates=["origin", "target"]).sort_values("origin")
    b["miss"] = b["actual"] - b["ar+ecci"]; clean = ~b.origin.map(covid) & ~b.target.map(covid)
    hit = n = 0
    for _, r in b[clean].iterrows():
        past = b[clean & (b.target < r.origin)]["miss"]
        if len(past) < 24: continue
        lo, hi = np.percentile(past, [10, 90]); n += 1; hit += bool(r["ar+ecci"] + lo <= r.actual <= r["ar+ecci"] + hi)
    out[name] = {"n": n, "inside": hit, "share": round(hit / n, 3)}
(ROOT / "data/forecast_coverage.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
