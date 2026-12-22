"""Builds data/ecci.json from the source tables (sections 4A-4C, 5 of the build prompt).
Only needed once; after launch, edit data/ecci.json directly (see README)."""
import json, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
D = ["LSI","RIM","PCI","HFT","SMI"]
sec, rows = None, {"A":{}, "B":{}, "C":{}}
for line in (root/"scripts/source_tables.txt").read_text().splitlines():
    if line.startswith("#"): sec = line[1]; continue
    if not line.strip(): continue
    p = line.split(); rows[sec][p[0]] = [float(x) for x in p[1:]]
texts = dict(l.split("|",1) for l in (root/"scripts/release_texts.txt").read_text().splitlines() if l.strip())
NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"]
months = []
for m in sorted(rows["A"]):
    a, b, c = rows["A"][m], rows["B"][m], rows["C"][m]
    y, mo = m.split("-")
    text, note = texts[m], None
    if "Data note: " in text:
        text, note = [s.strip() for s in text.split("Data note: ", 1)]
    entry = {
        "month": m, "label": f"{NAMES[int(mo)-1]} {y}",
        "ecci": a[0], "change": a[1],
        "sub": dict(zip(D, [0.0 if v == 0 else v for v in a[2:]])),
        "contrib": dict(zip(D, b)),
        "contrib_change": dict(zip(D, c)),
        "preliminary": m == "2026-11",
        "note": note,
        "note_short": "BLS did not collect October 2025 household-survey or CPI data because of the federal government shutdown. Those inputs were interpolated between September and November 2025." if note else None,
        "release_text": text,
    }
    months.append(entry)
data = {
  "index_name": "Emerging Consumer Confidence Index (ECCI-EC)",
  "base": "100 = 2018-2019 average; 10 points = 1 SD of 2015-2019",
  "vintage": "2026-12-17", "released": "2026-12-17", "next_release": "January 2027",
  "prior_month": {"month": "2025-07", "ecci": 77.4, "shown": False},
  "dimensions": D,
  "dimension_names": {"LSI":"Labor security","RIM":"Real income","PCI":"Price calm","HFT":"Household finance","SMI":"Spending"},
  "dimension_blurbs": {
    "LSI":"Youth job availability and hiring",
    "RIM":"Pay growth in youth-heavy industries after inflation",
    "PCI":"Prices young consumers feel most",
    "HFT":"Credit cost and stress",
    "SMI":"Momentum in youth-heavy categories"},
  "months": months,
}
(root/"data/ecci.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
print("months", len(months))
