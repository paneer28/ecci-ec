"""Rebuilds the ECCI-EC from raw FRED data using only the steps written on methodology.html,
then runs the checks quoted on the site. Writes data/checks.json. Needs pandas and numpy.

    python3 scripts/rebuild.py            use the saved pull in data/fred
    python3 scripts/rebuild.py --fetch    pull every series again first

It never reads the published numbers until the index is finished; they are only compared at the end."""
import json, pathlib, sys, urllib.request
import numpy as np, pandas as pd
ROOT = pathlib.Path(__file__).resolve().parent.parent; FRED = ROOT / "data/fred"
HH = ["LNS14000012","LNS14000036","LNS14000089","LNS11300012","LNS11300036","LNS11300060"]
RETAIL = ["RSCCAS","RSEAS","MRTSSM451USS","MRTSSM454USN","MRTSSM7225USN"]
ALL = HH + ["JTS7000HIR","JTS4400HIR","JTS7000JOL","JTS4400JOL","CES7000000003","CES4200000003","CPIAUCSL","GASREGW","CUSR0000SETA02",
            "CUSR0000SEHA","T5YIE","T10YIE","TERMCBCCALLNS","DRCCLACBS","PSAVERT"] + RETAIL + ["UMCSENT","UNRATE"]
if "--fetch" in sys.argv:
    FRED.mkdir(exist_ok=True)
    for s in ALL: urllib.request.urlretrieve(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={s}&cosd=2010-01-01", FRED / f"{s}.csv")
D = json.loads((ROOT / "data/ecci.json").read_text()); K = D["dimensions"]
END = pd.Timestamp(D["months"][-1]["month"] + "-01"); IDX = pd.date_range("2010-01-01", END, freq="MS"); GAP = pd.Timestamp("2025-10-01")
AGE = [.331, .442, .227]; BASE = ("2015-01", "2019-12"); REF = ("2018-01", "2019-12")

def monthly(s):
    x = pd.to_numeric(pd.read_csv(FRED / f"{s}.csv", index_col=0, parse_dates=True).iloc[:, 0], errors="coerce").dropna()
    x = x.resample("MS").mean().reindex(IDX)
    if np.isnan(x[GAP]) and s not in ("TERMCBCCALLNS", "DRCCLACBS"): x[GAP] = (x[GAP - pd.DateOffset(months=1)] + x[GAP + pd.DateOffset(months=1)]) / 2
    return x.ffill()
yoy = lambda x: (x / x.shift(12) - 1) * 100
ma3 = lambda x: x.rolling(3).mean()

def build(cap=3, base=BASE, weights=None, robust=True):
    inf = yoy(monthly("CPIAUCSL"))
    def z(x, sign):
        b = x[base[0]:base[1]]
        m, s = (b.median(), (b - b.median()).abs().median() * 1.4826) if robust else (b.mean(), b.std())
        return sign * ((x - m) / s).clip(-cap, cap)
    blend = lambda ids, sign: sum(w * z(ma3(monthly(i)), sign) for w, i in zip(AGE, ids))
    avg = lambda xs, w=None: sum(a * x for a, x in zip(w or [1] * len(xs), xs)) / sum(w or [1] * len(xs))
    dims = {
        "LSI": avg([blend(HH[:3], -1), blend(HH[3:], 1)] + [z(ma3(monthly(i)), 1) for i in ("JTS7000HIR", "JTS4400HIR")] + [z(ma3(yoy(monthly(i))), 1) for i in ("JTS7000JOL", "JTS4400JOL")]),
        "RIM": avg([z(yoy(monthly(i)) - inf, 1) for i in ("CES7000000003", "CES4200000003")]),
        "PCI": avg([z(yoy(monthly(i)), -1) for i in ("GASREGW", "CUSR0000SETA02", "CUSR0000SEHA")] + [z(monthly(i), -1) for i in ("T5YIE", "T10YIE")]),
        "HFT": avg([z(monthly("TERMCBCCALLNS"), -1), z(monthly("DRCCLACBS"), -1), z(monthly("PSAVERT"), 1)], [1, 1, .5]),
        "SMI": avg([z(yoy(monthly(i)) - inf, 1) for i in RETAIL])}
    S = pd.DataFrame({k: (v - v[base[0]:base[1]].mean()) / v[base[0]:base[1]].std() for k, v in dims.items()})
    w = pd.Series(weights or {k: 1 for k in K}, dtype=float); w /= w.sum()
    h = (S * w).sum(axis=1, skipna=False); sd = h[base[0]:base[1]].std()
    return 100 + 10 * (h - h[REF[0]:REF[1]].mean()) / sd, (S - S[REF[0]:REF[1]].mean()) * w * 10 / sd, S

idx, contrib, S = build()
pub = pd.Series({pd.Timestamp(m["month"] + "-01"): m["ecci"] for m in D["months"]})
h = idx["2015-01":]; mine = idx[pub.index]; err = (mine - pub).abs()
run = int((h[::-1] < 100).cumprod().sum())
drop = {k: build(weights={q: 0. if q == k else 1. for q in K})[0][pub.index] for k in K}
rng = np.random.default_rng(0); W = rng.dirichlet(np.ones(5), 5000)
A = S["2015-01":]; T = A.values @ W.T; b = A.index < "2020"; r = b & (A.index >= "2018")
R = (100 + 10 * (T - T[r].mean(0)) / T[b].std(0, ddof=1))[-len(pub):]
um, un = monthly("UMCSENT"), monthly("UNRATE")
avg19 = lambda s: round(float(monthly(s)["2018":"2019"].mean()), 1)
SET = {"cap 2.5": dict(cap=2.5), "cap 4": dict(cap=4), "no cap": dict(cap=1e9), "mean and SD": dict(robust=False), "window 2012-19": dict(base=("2012-01", "2019-12"))}
OTHER_MAX = {n: round(float(build(**a)[0][pub.index].max()), 1) for n, a in SET.items()}
apr = monthly("TERMCBCCALLNS"); ab = apr[BASE[0]:BASE[1]]; capped = (apr - ab.median()) / ((ab - ab.median()).abs().median() * 1.4826) >= 3
CAP = str((END - pd.DateOffset(months=int(capped[::-1].cumprod().sum()) - 1)).date())[:7]
out = {
  "vintage": D["vintage"], "months_compared": len(pub),
  "replication": {"mean_abs_diff": round(float(err.mean()), 2), "max_abs_diff": round(float(err.max()), 2), "correlation": round(float(np.corrcoef(mine, pub)[0, 1]), 3)},
  "below_100_run": run, "below_100_since": str((END - pd.DateOffset(months=run - 1)).date())[:7],
  "low": {"month": str(h.idxmin().date())[:7], "ecci": round(float(h.min()), 1)},
  "drop_one_max": {k: round(float(v.max()), 1) for k, v in drop.items()}, "drop_one_latest": {k: round(float(v.iloc[-1]), 1) for k, v in drop.items()},
  "random_weights_all_below_100": round(float((R.max(0) < 100).mean()), 3), "random_weights_latest_below_100": round(float((R[-1] < 100).mean()), 3),
  "other_settings_latest": {n: round(float(build(**a)[0].iloc[-1]), 1) for n, a in SET.items()},
  "other_settings_max": OTHER_MAX, "card_apr_capped_since": CAP, "sentiment": {"levels": round(float(h.corr(um["2015-01":])), 2), "changes_12m": round(float(h.diff(12).corr(um["2015-01":].diff(12))), 2)},
  "context": {"unemployment_all": [avg19("UNRATE"), float(un.iloc[-1])], "unemployment_20_24": [avg19("LNS14000036"), float(monthly("LNS14000036").iloc[-1])], "card_apr": [avg19("TERMCBCCALLNS"), round(float(monthly("TERMCBCCALLNS").iloc[-1]), 1)], "saving_rate": [avg19("PSAVERT"), float(monthly("PSAVERT").iloc[-1])]},
  "contrib_by_year": {str(y): {k: round(float(v), 1) for k, v in g.mean().items()} for y, g in contrib["2015":].groupby(contrib["2015":].index.year)},
  "history": [[str(t.date())[:7], round(float(v), 1)] for t, v in h.items()]}
(ROOT / "data/checks.json").write_text(json.dumps(out, indent=1).replace("[\n   \"", "[\"").replace(",\n   ", ", ").replace("\n  ]", "]") + "\n")
print(json.dumps({k: v for k, v in out.items() if k != "history"}, indent=1))
