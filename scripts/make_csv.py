"""Writes data/ecci.csv from data/ecci.json: one row per month, for spreadsheets.

Columns: month, the headline index and its change, whether the month is preliminary,
then each dimension's sub-index (z-score) and its contribution in index points.
Run after the index is rebuilt: python3 scripts/make_csv.py
"""
import csv
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
d = json.loads((ROOT / "data" / "ecci.json").read_text())
dims = list(d["dimension_names"])
names = d["dimension_names"]

with open(ROOT / "data" / "ecci.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["month", "ecci_ec", "change", "preliminary"]
               + [f"{names[k]} sub-index (z)" for k in dims]
               + [f"{names[k]} contribution (pts)" for k in dims])
    for m in d["months"]:
        w.writerow([m["month"], m["ecci"], m["change"], "yes" if m["preliminary"] else "no"]
                   + [m["sub"][k] for k in dims]
                   + [m["contrib"][k] for k in dims])
print("wrote data/ecci.csv,", len(d["months"]), "months, vintage", d["vintage"])
