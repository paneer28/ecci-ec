"""Tests whether the ECCI-EC would have helped forecast youth unemployment, following docs/forecast-protocol.md.
Every forecast uses only data published by the 20th of the month after the index month. Writes data/forecast.json.

    python3 scripts/fetch_vintages.py     once, then again each month
    python3 scripts/backtest.py"""
import json, pathlib
import numpy as np, pandas as pd
from scipy import stats
ROOT = pathlib.Path(__file__).resolve().parent.parent
AGE = [.331, .442, .227]; DIM = ["LSI", "RIM", "PCI", "HFT", "SMI"]; Y = "LNS14000036"
HH = [["LNS14000012", "LNS14000036", "LNS14000089"], ["LNS11300012", "LNS11300036", "LNS11300060"]]
RETAIL = ["RSCCAS", "RSEAS", "MRTSSM451USS", "MRTSSM454USN", "MRTSSM7225USN"]
read = lambda p: pd.read_csv(p, index_col=0, parse_dates=True).apply(pd.to_numeric, errors="coerce")
V = {p.stem: read(p) for p in (ROOT / "data/vintages").glob("*.csv")}
NEVER_REVISED = {s: read(ROOT / f"data/fred/{s}.csv").iloc[:, 0].dropna().resample("MS").mean() for s in ("GASREGW", "T5YIE", "T10YIE")}
DATES = list(V[Y].columns); ORIGINS = {pd.Timestamp(d[:7] + "-01") - pd.DateOffset(months=1): d for d in DATES}   # index month -> day it is seen
COVID = (pd.Timestamp("2020-03-01"), pd.Timestamp("2020-12-01")); M = lambda t, k: t + pd.DateOffset(months=k)

def series(s, t):
    "One input as it stood for index month t: months after t dropped, gaps bridged only when both sides are known, late data carried forward."
    x = NEVER_REVISED[s] if s in NEVER_REVISED else V[s][ORIGINS[t]]
    x = x.reindex(pd.date_range("2010-01-01", t, freq="MS"))
    if s not in ("TERMCBCCALLNS", "DRCCLACBS"): x = x.interpolate(limit=1, limit_area="inside")
    return x.ffill()
window = lambda t: (M(t, -59), t) if t < pd.Timestamp("2019-12-01") else (pd.Timestamp("2015-01-01"), pd.Timestamp("2019-12-01"))
yoy = lambda x: (x / x.shift(12) - 1) * 100
ma3 = lambda x: x.rolling(3).mean()

def parts(t):
    "The transformed inputs, before scaling: {dimension: [(series, sign, weight)]}"
    g = lambda s: series(s, t); inf = yoy(g("CPIAUCSL")); L = []
    for ids, sign in zip(HH, (-1, 1)): L += [(ma3(g(i)), sign, w) for i, w in zip(ids, AGE)]
    L += [(ma3(g(i)), 1, 1) for i in ("JTS7000HIR", "JTS4400HIR")] + [(ma3(yoy(g(i))), 1, 1) for i in ("JTS7000JOL", "JTS4400JOL")]
    P = {"LSI": L, "RIM": [(yoy(g(i)) - inf, 1, 1) for i in ("CES7000000003", "CES4200000003")],
            "PCI": [(yoy(g(i)), -1, 1) for i in ("GASREGW", "CUSR0000SETA02", "CUSR0000SEHA")] + [(g(i), -1, 1) for i in ("T5YIE", "T10YIE")],
            "HFT": [(g("TERMCBCCALLNS"), -1, 1), (g("DRCCLACBS"), -1, 1), (g("PSAVERT"), 1, .5)], "SMI": [(yoy(g(i)) - inf, 1, 1) for i in RETAIL]}
    P["SMI"] = [r for r in P["SMI"] if r[0].notna().any()]   # early retail copies that ALFRED does not hold are left out, see the protocol
    return P
def scaling(P, w):
    "Everything that has to be learned from the scaling window"
    q = {k: [(x[w[0]:w[1]].median(), (x[w[0]:w[1]] - x[w[0]:w[1]].median()).abs().median() * 1.4826) for x, _, _ in v] for k, v in P.items()}
    raw = combine(P, q); ds = {k: (r[w[0]:w[1]].mean(), r[w[0]:w[1]].std()) for k, r in raw.items()}
    h = sum((raw[k] - ds[k][0]) / ds[k][1] for k in DIM) / 5; ref = h[M(w[1], -23):w[1]].mean()
    return q, ds, ref, h[w[0]:w[1]].std()
def combine(P, q): return {k: sum(sg * a * ((x - m) / s).clip(-3, 3) for (x, sg, a), (m, s) in zip(v, q[k])) / sum(a for (*_, a), _ in zip(v, q[k])) for k, v in P.items()}
def index(P, sc):
    q, ds, ref, sd = sc; raw = combine(P, q); S = pd.DataFrame({k: (raw[k] - ds[k][0]) / ds[k][1] for k in DIM})
    return 100 + 10 * (S.sum(axis=1, skipna=False) / 5 - ref) / sd, S

SEEN = {}
for t in ORIGINS:
    P = parts(t); sc = scaling(P, window(t)); SEEN[t] = (P, sc, *index(P, sc))
def published(t): return not np.isnan(V[Y][ORIGINS[t]].get(t, np.nan))
def first_value(m):
    r = V[Y].loc[m].dropna() if m in V[Y].index else []
    return float(r.iloc[0]) if len(r) else np.nan

def design(t, target):
    _, _, I, S = SEEN[t]; u = series(Y, t); us = series("UNRATE", t); y = u if target == "youth" else I
    ar = pd.DataFrame({"d1": y.diff(), "d3": y.diff(3)}); other = pd.DataFrame({"gap": u - us, "us3": us.diff(3)}); ec = pd.DataFrame({"I": I, "I3": I.diff(3)})
    X = {"ar": (ar, 0), "ar+us": (ar.join(other), 0), "ar+dims": (ar.join(S), 10)}
    if target == "youth": X["ar+ecci"] = (ar.join(ec), 0)
    return y, X
def predict(X, y, t, h, lam):
    dy = y.shift(-h) - y; ok = X.notna().all(axis=1) & dy.notna()
    if t >= COVID[0]: end = X.index + pd.DateOffset(months=h); ok &= ~(((X.index >= COVID[0]) & (X.index <= COVID[1])) | ((end >= COVID[0]) & (end <= COVID[1])))
    A, b = X[ok], dy[ok]; m, s = A.mean(), A.std(); Z = ((A - m) / s).values
    c = np.linalg.solve(Z.T @ Z + lam * np.eye(Z.shape[1]), Z.T @ (b - b.mean()).values)
    return float(b.mean() + ((X.loc[t] - m) / s).values @ c)
def run(target, h, live=False):
    rows = []
    for t in ORIGINS:
        if not published(t): continue
        y, X = design(t, target); T = M(t, h)
        if target == "youth": actual = first_value(T)
        else: actual = float(index(SEEN[T][0], SEEN[t][1])[0][T]) if T in SEEN and published(T) else np.nan
        if np.isnan(actual) and not (live and t == list(ORIGINS)[-1]): continue
        rows.append({"origin": t, "target": T, "now": float(y[t]), "actual": actual, "none": float(y[t]), **{k: float(y[t]) + predict(x, y, t, h, l) for k, (x, l) in X.items()}})
    return pd.DataFrame(rows)

rmse = lambda e: float(np.sqrt(np.mean(np.square(e))))
def tstat(d, h):
    d = np.asarray(d); n = len(d); c = d - d.mean(); v = (c @ c + 2 * sum((1 - j / h) * (c[j:] @ c[:-j]) for j in range(1, h))) / n
    return d.mean() / np.sqrt(v / n) * np.sqrt((n + 1 - 2 * h + h * (h - 1) / n) / n), n
def compare(F, a, b, h):
    "Is b better than a? One-sided p values: Diebold-Mariano, Clark-West"
    ea, eb = F.actual - F[a], F.actual - F[b]; s, n = tstat(ea**2 - eb**2, h); c, _ = tstat(ea**2 - (eb**2 - (F[a] - F[b])**2), h)
    return {"rmse_ratio": round(rmse(eb) / rmse(ea), 3), "p_dm": round(float(stats.t.sf(s, n - 1)), 3), "p_cw": round(float(stats.t.sf(c, n - 1)), 3)}
def cuts(F):
    cv = ((F.origin >= COVID[0]) & (F.origin <= COVID[1])) | ((F.target >= COVID[0]) & (F.target <= COVID[1]))
    return {"all": F, "no_covid": F[~cv], "since_2022": F[F.origin >= "2022"]}
if __name__ == "__main__":
    out = {"results": {}}
    for target in ("youth", "index"):
        for h in (1, 3):
            F = run(target, h); mods = [c for c in F if c not in ("origin", "target", "now", "actual", "none")]; res = {}
            for n, G in cuts(F).items():
                res[n] = {"n": len(G), "rmse": {m: round(rmse(G.actual - G[m]), 3) for m in ["none"] + mods}, "vs_none": {m: compare(G, "none", m, h) for m in mods}, "vs_ar": {m: compare(G, "ar", m, h) for m in mods if m != "ar"}}
            out["results"][f"{target}_{h}"] = res; F.to_csv(ROOT / f"data/backtest_{target}_{h}.csv", index=False, float_format="%.3f")
            print(f"\n== {target}, {h} month(s) ahead")
            for n, r in res.items():
                print(f" {n} n={r['n']} none rmse {r['rmse']['none']}"); [print(f"    {m:8s} /none {r['vs_none'][m]}  /ar {r['vs_ar'].get(m, '')}") for m in mods]
    # the live forecast: the primary model next to the no-change baseline, with 80% ranges taken from past misses
    last = list(ORIGINS)[-1]; out["live"] = {"seen_on": ORIGINS[last], "index_month": f"{last:%Y-%m}", "youth": []}
    for h in (1, 3):
        F = run("youth", h, live=True); G = cuts(F[F.actual.notna()])["no_covid"]; r = F.iloc[-1]; e = (G.actual - G["ar+ecci"])
        assert r.origin == last and np.isnan(r.actual)
        out["live"]["youth"].append({"target": f"{r.target:%Y-%m}", "now": round(r.now, 1), "ar+ecci": round(r["ar+ecci"], 2), "none": round(r.none, 1), "low": round(r["ar+ecci"] + e.quantile(.1), 1), "high": round(r["ar+ecci"] + e.quantile(.9), 1)})
    F = run("youth", 1); out["scorecard"] = [{"target": f"{r.target:%Y-%m}", "actual": r.actual, "ar+ecci": round(r["ar+ecci"], 2), "none": round(r.none, 1)} for _, r in F.tail(12).iterrows()]
    # how far a month's first index reading moves once the late data is in (three months later, same scaling)
    rev = pd.DataFrame({t: {"first": SEEN[t][2][t], "later": index(SEEN[M(t, 3)][0], SEEN[t][1])[0][t]} for t in ORIGINS if t >= pd.Timestamp("2022-01-01") and M(t, 3) in SEEN}).T; d = (rev["later"] - rev["first"]).abs()
    dd = {k: float(np.mean([abs(index(SEEN[M(t, 3)][0], SEEN[t][1])[1][k][t] - SEEN[t][3][k][t]) for t in rev.index])) for k in DIM}
    out["revisions_since_2022"] = {"n": len(rev), "mean_abs": round(float(d.mean()), 1), "median_abs": round(float(d.median()), 1), "max_abs": round(float(d.max()), 1), "by_score": {k: round(v, 2) for k, v in dd.items()}}
    print(json.dumps({k: out[k] for k in ("live", "scorecard", "revisions_since_2022")}, indent=1))
    (ROOT / "data/forecast.json").write_text(json.dumps(out, indent=1) + "\n")
