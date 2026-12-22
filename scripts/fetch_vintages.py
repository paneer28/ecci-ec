"""Downloads every input series as it stood on the 20th of each month since February 2016 (ALFRED, no key needed).
One file per series in data/vintages: rows are months, columns are the dates the data was seen on. Safe to rerun; finished parts are kept.

    python3 scripts/fetch_vintages.py"""
import io, pathlib, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
import pandas as pd
ROOT = pathlib.Path(__file__).resolve().parent.parent; OUT = ROOT / "data/vintages"; PART = OUT / "parts"; PART.mkdir(parents=True, exist_ok=True)
SERIES = ["LNS14000036","UNRATE","LNS14000012","LNS14000089","LNS11300012","LNS11300036","LNS11300060","JTS7000HIR","JTS4400HIR","JTS7000JOL","JTS4400JOL",
          "CES7000000003","CES4200000003","CPIAUCSL","CUSR0000SETA02","CUSR0000SEHA","TERMCBCCALLNS","DRCCLACBS","PSAVERT","RSCCAS","RSEAS","MRTSSM451USS","MRTSSM454USN","MRTSSM7225USN"]
DATES = [f"{d:%Y-%m}-20" for d in pd.date_range("2016-02-01", "2026-11-01", freq="MS")] + ["2026-12-17"]
def get(job):
    s, k, vs = job; f = PART / f"{s}_{k:02d}.csv"
    if f.exists(): return None
    n = len(vs); u = f"https://alfred.stlouisfed.org/graph/alfredgraph.csv?id={','.join([s]*n)}&vintage_date={','.join(vs)}&cosd={','.join(['2010-01-01']*n)}"
    for wait in (0, 8, 25):
        time.sleep(wait); r = subprocess.run(["curl", "-sf", "-m", "90", u], capture_output=True, text=True).stdout
        if r.startswith("observation_date"): f.write_text(r); return None
    return f"{s} {vs[0]}..{vs[-1]}: {r[:80]!r}"
jobs = [(s, k, DATES[k:k+12]) for k in range(0, len(DATES), 12) for s in SERIES]
with ThreadPoolExecutor(3) as ex: bad = [b for b in ex.map(get, jobs) if b]
print("failed parts:", len(bad), *bad, sep="\n  ")
for s in SERIES:
    fs = sorted(PART.glob(f"{s}_*.csv"))
    if not fs: continue
    t = pd.concat([pd.read_csv(f, index_col=0) for f in fs], axis=1).sort_index(); t.columns = [c[-8:-4] + "-" + c[-4:-2] + "-" + c[-2:] for c in t.columns]
    t = t.reindex(columns=DATES)   # dates ALFRED has no copy for stay empty
    t.to_csv(OUT / f"{s}.csv"); print(s, t.shape, "empty vintages:", int(t.isna().all().sum()))
