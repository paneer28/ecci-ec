"""Acceptance checks for data/ecci.json and the HTML. Run: python3 scripts/check.py"""
import json, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
D = json.loads((root / "data/ecci.json").read_text())
fails = []
dims = D["dimensions"]
for m in D["months"]:
    s = round(sum(m["contrib"][k] for k in dims), 1)
    if abs(s - round(m["ecci"] - 100, 1)) > 0.1 + 1e-9:
        fails.append(f"{m['month']}: contributions sum {s} vs index-100 {m['ecci']-100:.1f}")
prev = D["prior_month"]["ecci"]
for m in D["months"]:
    if abs(round(m["ecci"] - prev, 1) - m["change"]) > 0.1 + 1e-9:  # published changes use unrounded levels
        fails.append(f"{m['month']}: change {m['change']} != {m['ecci']}-{prev}")
    prev = m["ecci"]
prelim = [m["month"] for m in D["months"] if m["preliminary"]]
if prelim != ["2026-11"]: fails.append(f"preliminary months: {prelim}")
noted = [m["month"] for m in D["months"] if m["note"]]
if noted != ["2025-10"]: fails.append(f"noted months: {noted}")
for f in ["index.html", "releases.html", "methodology.html", "assets/app.js", "data/ecci.json", "README.md"]:
    p = root / f
    if p.exists() and "Conditions Index" in p.read_text():
        fails.append(f"old name 'Conditions Index' found in {f}")
print("months:", len(D["months"]))
print("FAIL\n  " + "\n  ".join(fails) if fails else "all checks passed")
sys.exit(1 if fails else 0)
