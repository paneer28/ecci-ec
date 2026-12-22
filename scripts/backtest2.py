"""The second forecast test in docs/forecast-protocol.md: the three-month average youth unemployment rate (ages 20-24),
6 and 12 months ahead, with Clark-West tests and a Holm correction. Reuses the real-time index from backtest.py.
Writes data/forecast2.json and data/backtest2_youth_{6,12}.csv.

    python3 scripts/backtest2.py"""
import json
import numpy as np, pandas as pd
from backtest import ROOT, ORIGINS, SEEN, COVID, M, Y, series, published, first_value, predict, compare, cuts, rmse


def design(t):
    I = SEEN[t][2]; y = series(Y, t).rolling(3).mean()
    ar = pd.DataFrame({"d3": y.diff(3), "d6": y.diff(6)})
    return y, {"ar": ar, "ar+ecci": ar.join(pd.DataFrame({"I": I.rolling(3).mean(), "I6": I.diff(6)}))}


def actual(T):
    v = [first_value(M(T, -k)) for k in (2, 1, 0)]
    return float(np.mean(v)) if not any(np.isnan(v)) else np.nan


def run(h, live=False):
    rows, last = [], list(ORIGINS)[-1]
    for t in ORIGINS:
        if not published(t): continue
        y, X = design(t); T = M(t, h); a = actual(T)
        if np.isnan(a) and not (live and t == last): continue
        rows.append({"origin": t, "target": T, "now": float(y[t]), "actual": a, "none": float(y[t]), **{k: float(y[t]) + predict(x, y, t, h, 0) for k, x in X.items()}})
    return pd.DataFrame(rows)


def holm(ps, alpha=0.05):
    "Holm step-down: which hypotheses are rejected"
    order = sorted(ps, key=ps.get); out = {}; stop = False
    for i, k in enumerate(order):
        stop = stop or ps[k] > alpha / (len(ps) - i); out[k] = not stop
    return out


if __name__ == "__main__":
    out = {"results": {}, "live": []}; ps = {}
    for h in (6, 12):
        F = run(h); F.to_csv(ROOT / f"data/backtest2_youth_{h}.csv", index=False, float_format="%.3f"); res = {}
        for n, G in cuts(F).items():
            res[n] = {"n": len(G), "rmse": {m: round(rmse(G.actual - G[m]), 3) for m in ("none", "ar", "ar+ecci")},
                      "vs_none": {m: compare(G, "none", m, h) for m in ("ar", "ar+ecci")}, "vs_ar": {"ar+ecci": compare(G, "ar", "ar+ecci", h)}}
        out["results"][f"h{h}"] = res; r = res["no_covid"]
        ps[f"h{h} vs none"] = r["vs_none"]["ar+ecci"]["p_cw"]; ps[f"h{h} vs ar"] = r["vs_ar"]["ar+ecci"]["p_cw"]
        # live forecast, with an 80% range from the model's earlier misses (2020 left out)
        L = run(h, live=True); G = cuts(L[L.actual.notna()])["no_covid"]; e = G.actual - G["ar+ecci"]; z = L.iloc[-1]
        out["live"].append({"target": f"{z.target:%Y-%m}", "now": round(z.now, 2), "ar+ecci": round(z["ar+ecci"], 2), "ar": round(z["ar"], 2), "none": round(z.none, 2),
                            "low": round(z["ar+ecci"] + e.quantile(.1), 1), "high": round(z["ar+ecci"] + e.quantile(.9), 1)})
    rej = holm(ps); out["holm"] = {k: {"p_cw": ps[k], "rejected": bool(rej[k])} for k in ps}
    wins = [h for h in (6, 12) if rej[f"h{h} vs ar"] and out["results"][f"h{h}"]["no_covid"]["rmse"]["ar+ecci"] < min(out["results"][f"h{h}"]["no_covid"]["rmse"][m] for m in ("none", "ar"))]
    out["decision"] = {"helps": bool(wins), "horizons": wins}; out["seen_on"] = ORIGINS[list(ORIGINS)[-1]]
    (ROOT / "data/forecast2.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))
