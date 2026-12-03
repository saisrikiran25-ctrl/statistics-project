"""Schooling and marriage before 18: the calculation core of the Statistics Lab.

Standard library only (Python 3.8+). The website runs this file in the browser
(through Pyodide), and it also runs from the project folder:
    python python/analysis.py
"""
import csv
import io
import json
import math
import sys
from decimal import Decimal
from pathlib import Path
from statistics import mean, median, stdev

X_NAME = "15. Women with 10 or more years of schooling (%)"
Y_NAME = "16. Women age 20-24 years married before age 18 years (%)"
EPS = 1e-9


# [step:1] Read the source file
def parse_rows(text):
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    needed = ["State", "State-Code", "District", "Indicator", "NFHS-5", "NFHS-5-note", "Source file"]
    missing = [h for h in needed if h not in (reader.fieldnames or [])]
    if missing:
        raise ValueError("CSV is missing column(s): " + ", ".join(missing))
    return list(reader)


def read_rows(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return parse_rows(f.read())
# [end]


# [step:2] Validate and pair the two indicators
def pair_districts(rows):
    pairs = {}
    for line, row in enumerate(rows, start=2):
        state, district = row["State"].strip(), row["District"].strip()
        where = f"record {line} ({state}, {district})"
        if not state or not district:
            raise ValueError(f"Blank state or district in {where}.")
        name = {X_NAME: "x", Y_NAME: "y"}.get(row["Indicator"].strip())
        if name is None:
            raise ValueError(f"Unrecognised indicator in {where}.")
        try:
            value = float(row["NFHS-5"])
        except (TypeError, ValueError):
            raise ValueError(f"Blank or non-numeric NFHS-5 value in {where}.")
        if not 0 <= value <= 100:
            raise ValueError(f"{value} is not a percentage between 0 and 100 in {where}.")
        found = pairs.setdefault((state, district), {"source": row["Source file"].strip()})
        if name in found:
            raise ValueError(f"Duplicate indicator row in {where}.")
        found[name] = value
    if not pairs:
        raise ValueError("CSV contains no district records.")
    for (state, district), found in pairs.items():
        if "x" not in found or "y" not in found:
            raise ValueError(f"Missing indicator row for {district}, {state}.")
    return [{"key": f"{s}|{d}", "state": s, "district": d, **v} for (s, d), v in pairs.items()]
# [end]


# [step:3] Choose the comparison: pooled, or centred on state means
def by_state(districts):
    groups = {}
    for d in districts:
        groups.setdefault(d["state"], []).append(d)
    return groups


def coordinates(districts, within):
    """One point per district, in the same order as the districts."""
    if not within:
        return [(d["state"], d["x"], d["y"]) for d in districts]
    means = {s: (mean(d["x"] for d in g), mean(d["y"] for d in g))
             for s, g in by_state(districts).items()}
    return [(d["state"], d["x"] - means[d["state"]][0], d["y"] - means[d["state"]][1])
            for d in districts]
# [end]


# [step:4] Fit the straight line by ordinary least squares
def fit(points, within=False):
    """Ordinary least squares. Returns a reason instead when no line exists."""
    if len(points) < 2:
        return {"ok": False, "reason": "A line needs at least two districts."}
    xs, ys = [p[1] for p in points], [p[2] for p in points]
    # centred data have mean zero by construction
    mx, my = (0.0, 0.0) if within else (mean(xs), mean(ys))
    sxx = math.fsum((x - mx) ** 2 for x in xs)
    syy = math.fsum((y - my) ** 2 for y in ys)
    sxy = math.fsum((x - mx) * (y - my) for x, y in zip(xs, ys))
    if sxx < EPS:
        return {"ok": False, "reason": (
            "Schooling does not vary within any selected state, so no within-state slope can be estimated."
            if within else
            "Schooling is the same in every selected district, so no slope can be estimated.")}
    b = sxy / sxx
    a = my - b * mx
    fitted = [a + b * x for x in xs]
    residuals = [y - f for y, f in zip(ys, fitted)]
    sse = math.fsum(e * e for e in residuals)
    varies = syy >= EPS  # r and R2 are undefined when Y is constant
    return {"ok": True, "n": len(points), "clusters": len({p[0] for p in points}),
            "mx": mx, "my": my, "sxx": sxx, "sxy": sxy, "syy": syy, "a": a, "b": b,
            "r": sxy / math.sqrt(sxx * syy) if varies else None,
            "r2": 1 - sse / syy if varies else None,
            "rmse": math.sqrt(sse / len(points)), "fitted": fitted, "residuals": residuals}
# [end]


# [step:5] State-clustered standard error and 95% interval
def t_critical(df):
    """Two-sided 95% point of Student's t, by bisection on the exact finite series."""
    def central(t):  # P(|T| <= t) for whole degrees of freedom
        theta = math.atan(t / math.sqrt(df))
        sin, cos = math.sin(theta), math.cos(theta)
        if df % 2 == 0:
            term = total = 1.0
            for k in range(1, df // 2):
                term *= cos * cos * (2 * k - 1) / (2 * k)
                total += term
            return sin * total
        total, term = 0.0, cos
        for k in range((df - 1) // 2):
            total += term
            term *= cos * cos * (2 * k + 2) / (2 * k + 3)
        return 2 / math.pi * (theta + sin * total)
    lo, hi = 0.0, 1000.0
    for _ in range(200):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if central(mid) < 0.95 else (lo, mid)
    return (lo + hi) / 2


def interval(points, model, within):
    """State-clustered standard error and 95% interval for the slope."""
    g, n = model["clusters"], model["n"]
    k = g + 1 if within else 2
    if g < 2:
        return {"ok": False, "reason": "No interval: state-clustered uncertainty needs at least two "
                                       "states/UTs, and this selection has one."}
    if n <= k:
        return {"ok": False, "reason": "No interval: too few districts for the number of fitted parameters."}
    scores = {}
    for (state, x, _), e in zip(points, model["residuals"]):
        scores[state] = scores.get(state, 0.0) + (x - model["mx"]) * e
    correction = g / (g - 1) * (n - 1) / (n - k)
    se = math.sqrt(correction * math.fsum(u * u for u in scores.values())) / model["sxx"]
    t = t_critical(g - 1)  # 21 states give 20 degrees of freedom
    return {"ok": True, "se": se, "t": t, "g": g, "k": k,
            "low": model["b"] - t * se, "high": model["b"] + t * se}
# [end]


# [step:6] Association of attributes and Yule's Q
def attributes(districts, x_cut, y_cut):
    cells = [0, 0, 0, 0]  # a, b, c, d in reading order; "high" includes equality
    for d in districts:
        cells[(0 if d["x"] >= x_cut else 2) + (0 if d["y"] >= y_cut else 1)] += 1
    a, b, c, dd = cells
    denominator = a * dd + b * c
    return {"a": a, "b": b, "c": c, "d": dd,
            "q": (a * dd - b * c) / denominator if denominator else None,
            "shareHighRow": 100 * a / (a + b) if a + b else None,
            "shareLowRow": 100 * c / (c + dd) if c + dd else None}
# [end]


def describe(values):
    if not values:
        return None
    return {"count": len(values), "mean": mean(values), "median": median(values),
            "sd": stdev(values) if len(values) > 1 else None,
            "min": min(values), "max": max(values)}


def number(v):
    """Plain decimal text: 5 not 5.0, and no exponent for small residuals."""
    if float(v).is_integer():
        return str(int(v))
    text = repr(float(v))
    return format(Decimal(text), "f") if "e" in text and abs(v) >= 1e-6 else text


def export_csv(districts, points, model, within):
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(
        ["State / UT", "District", "Comparison", "Schooling 10+ years (%)", "Married before 18 (%)"]
        + (["Schooling minus state mean (pp)", "Marriage minus state mean (pp)"] if within else [])
        + ["Predicted married before 18 (%)", "Residual (pp)", "Source file"])
    for d, (_, px, py), e in zip(districts, points, model["residuals"]):
        writer.writerow(
            [d["state"], d["district"], "within-state" if within else "pooled", number(d["x"]), number(d["y"])]
            + ([number(px), number(py)] if within else [])
            # within-state predictions are shown back on the original scale
            + [number(d["y"] - e), number(e), d["source"]])
    return out.getvalue()


# ---------- What the Statistics Lab asks for ----------
_districts = []


def load(text):
    """Read, validate and keep the source file. Returns the district count."""
    _districts[:] = pair_districts(parse_rows(text))
    return len(_districts)


def selection(state):
    return _districts if state == "All" else [d for d in _districts if d["state"] == state]


def regression(state, within):
    """Everything on the Regression tab, as JSON."""
    active = selection(state)
    points = coordinates(active, within)
    model = fit(points, within)
    fitted = model.pop("fitted", None)
    residuals = model.get("residuals")
    result = {
        "points": [{"key": d["key"], "px": p[1], "py": p[2],
                    "fitted": fitted[i] if model["ok"] else None,
                    "residual": residuals[i] if model["ok"] else None}
                   for i, (d, p) in enumerate(zip(active, points))],
        "descriptives": {"x": describe([d["x"] for d in active]), "y": describe([d["y"] for d in active])},
        "model": model, "interval": None, "csv": None,
    }
    if model["ok"]:
        result["interval"] = interval(points, model, within)
        result["csv"] = export_csv(active, points, model, within)
        del model["residuals"]
    return json.dumps(result, allow_nan=False)


def medians(state):
    """Default cutoffs on the Attributes tab, as JSON."""
    active = selection(state)
    return json.dumps({
        "medianX": median(d["x"] for d in active),
        "medianY": median(d["y"] for d in active),
    }, allow_nan=False)


def counts(state, x_cut, y_cut):
    return json.dumps(attributes(selection(state), x_cut, y_cut), allow_nan=False)


# ---------- The printed report ----------
def report(path):
    path = Path(path)
    print("== 1. Read the source file ==")
    rows = read_rows(path)
    print(f"{path.name}: {len(rows)} indicator rows")

    print("\n== 2. Validate and pair ==")
    districts = pair_districts(rows)
    print(f"{len(districts)} districts in {len(by_state(districts))} states/UTs, all checks passed")
    for name, key in (("Schooling", "x"), ("Marriage <18", "y")):
        v = describe([d[key] for d in districts])
        print(f"{name:<13} mean {v['mean']:.2f}  median {v['median']:.1f}  sd {v['sd']:.2f}  "
              f"min {v['min']:.1f}  max {v['max']:.1f}")

    print("\n== 3. Choose the comparison ==")
    pooled_pts, within_pts = coordinates(districts, False), coordinates(districts, True)
    first = districts[0]
    print(f"{first['district']}: raw ({first['x']:.1f}, {first['y']:.1f})  "
          f"state-centred ({within_pts[0][1]:+.2f}, {within_pts[0][2]:+.2f})")

    print("\n== 4. Fit the line ==")
    pooled, within = fit(pooled_pts), fit(within_pts, True)
    print(f"Sxx = {pooled['sxx']:.2f}   Sxy = {pooled['sxy']:.2f}")
    print(f"pooled:  y = {pooled['a']:.5f} + ({pooled['b']:.6f}) x")
    print(f"         r = {pooled['r']:.4f}   R2 = {pooled['r2']:.4f}   RMSE = {pooled['rmse']:.2f}")
    print(f"within:  slope = {within['b']:.6f}")

    print("\n== 5. Uncertainty ==")
    for name, pts, model, flag in (("pooled", pooled_pts, pooled, False),
                                   ("within", within_pts, within, True)):
        ci = interval(pts, model, flag)
        print(f"{name}:  per 10 points {10 * model['b']:.2f} pp  "
              f"95% CI [{10 * ci['low']:.2f}, {10 * ci['high']:.2f}]  (SE {ci['se']:.5f}, t {ci['t']:.4f})")

    print("\n== 6. Attributes ==")
    x_cut, y_cut = median(d["x"] for d in districts), median(d["y"] for d in districts)
    t = attributes(districts, x_cut, y_cut)
    print(f"cutoffs: schooling >= {x_cut:.1f}%, marriage >= {y_cut:.1f}%")
    print("                marriage high  marriage low")
    print(f"schooling high  {t['a']:>13}  {t['b']:>12}")
    print(f"schooling low   {t['c']:>13}  {t['d']:>12}")
    print(f"Yule's Q = {t['q']:.4f}")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    here = Path(__file__).resolve().parent
    default = here.parent / "public" / "assets" / "NFHS5_Source_Extract.csv"
    report(sys.argv[1] if len(sys.argv) > 1 else default)


if __name__ == "__main__":
    main()
