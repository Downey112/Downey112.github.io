"""Pack the real rows behind the homepage charts into assets/sample/data.json.

One dot on the homepage is one row (or a fixed number of rows) of a real project's data. Nothing here is
drawn from a random generator; the only computed layout is the 2D map of the budget passages (t-SNE of the
bot's own embeddings), and that is labelled as a map on the page.

Sources, all in the sibling project folders:
  words   Walters & Wilder 2023, Sci Rep 13:14045 (CC BY 4.0), run through the live Literature Review RAG app
          on 23 Dec 2026. Quotes come from the "Evidence" sheet of the Excel file the app returned.
  budget  belanjawan-bot/index (3,531 passages) and eval/golden.jsonl, searched with the bot's own code.
  bursa   bursa-filing-agent/eval/expected.yaml (hand-checked totals).
  pay     fresh-grad-salary-model/data/skpg_2024_first_degree_income_by_field.csv (KPT tracer study 2024).
  rail    lrt-ridership-events/data/raw/ridership_headline.csv (data.gov.my, daily riders).
  face    assets/web/portrait.webp

Usage: python tools/sample/build_data.py <work folder with paper/, matrix.xlsx, tsne.npy, sims.npy, asked.json>
"""

import base64
import csv
import datetime as dt
import json
import re
import sys
import unicodedata
import warnings
from pathlib import Path

import numpy as np

warnings.filterwarnings("ignore")
REPO = Path(__file__).resolve().parents[2]
ROOT = REPO.parents[1]
WORK = Path(sys.argv[1])
out = {}


def b64(a, dtype):
    """Little-endian typed array as base64; the page decodes it straight into a typed array."""
    a = np.asarray(a)
    info = np.iinfo(dtype)
    assert a.min() >= info.min and a.max() <= info.max, (a.min(), a.max(), dtype)
    return base64.b64encode(a.astype(np.dtype(dtype).newbyteorder("<")).tobytes()).decode()


# ---- words of one paper, and which of them the app quoted ------------------------------------------------
def words():
    import openpyxl
    import pymupdf

    pdf = pymupdf.open(WORK / "paper" / "walters2023.pdf")
    plain = lambda t: re.sub(r"[^a-z0-9%]", "", unicodedata.normalize("NFKD", t).lower())
    rows, page_text, page_map = [], [], []
    for p, page in enumerate(pdf):
        chars, owner = [], []
        for x0, y0, x1, y1, text, *_ in page.get_text("words"):
            i = len(rows)
            rows.append([p, (x0 + x1) / 2 / page.rect.width, (y0 + y1) / 2 / page.rect.height, 0])
            for ch in plain(text):
                chars.append(ch)
                owner.append(i)
        page_text.append("".join(chars))
        page_map.append(owner)
    sheet = openpyxl.load_workbook(WORK / "matrix.xlsx")["Evidence"]
    head = [c.value for c in sheet[1]]
    quotes = []
    for r in sheet.iter_rows(min_row=2, values_only=True):
        r = dict(zip(head, r))
        p, key = int(r["Page"]) - 1, plain(r["Quote from the paper"])
        at = page_text[p].find(key)
        assert at >= 0, ("quote not found word for word", r["Quote from the paper"])
        hit = sorted(set(page_map[p][at:at + len(key)]))
        for i in hit:
            rows[i][3] = len(quotes) + 1
        quotes.append({"field": r["Field"], "page": p + 1, "words": len(hit), "text": r["Statement"]})
    a = np.array(rows)
    print("words", len(a), "pages", len(pdf), "quoted", int((a[:, 3] > 0).sum()), [q["words"] for q in quotes])
    out["words"] = {
        "n": len(a), "aspect": round(pdf[0].rect.height / pdf[0].rect.width, 4),
        "page": b64(a[:, 0], np.uint8), "x": b64((a[:, 1] * 65535).round(), np.uint16),
        "y": b64((a[:, 2] * 65535).round(), np.uint16), "quote": b64(a[:, 3], np.uint8), "quotes": quotes,
    }


# Names for the regions of the budget map. A name is only used where its words are common under the label and
# rare elsewhere, so the map cannot claim a neighbourhood that is not there.
REGIONS = {
    "Wages": r"\bwages?\b|salary|gaji", "Schools": r"\bschools?\b|pupils|teachers|sekolah", "Trade": r"\bexports?\b|\btariffs?\b",
    "Roads and floods": r"\broads?\b|flood|jalan|highway|bridge", "Tax relief": r"tax relief|individual income tax|income tax|tax deduction",
    "AI policy": r"\bai\b|artificial intelligence", "Climate": r"climate|\bghg\b|emissions|carbon|sustainab",
    "Loans": r"financing|loans?\b|guarantee", "Household spending": r"household|expenditure|\bd10\b|consumption",
    "Startups": r"startup|start-up|venture|\bvc\b", "Other economies": r"asean-5|china|united states|indonesia|philippine|singapore|thailand",
}


def regions(texts, xy):
    from scipy.stats import gaussian_kde

    everywhere, found = gaussian_kde(xy.T, bw_method=.13), []
    for name, words in REGIONS.items():
        hit = np.array([bool(re.search(words, t)) for t in texts])
        p = xy[hit]
        x, y = p[np.argmax(gaussian_kde(p.T, bw_method=.13)(p.T) / (everywhere(p.T) + .25))]
        near = np.hypot(*(xy - (x, y)).T) < .055
        inside, outside = hit[near].mean(), hit[~near].mean()
        assert inside > .55 and inside > 5 * outside, (name, inside, outside)
        print(f"  region {name:<20} {inside:.0%} of the {near.sum()} passages under the label, {outside:.0%} elsewhere")
        found.append({"name": name, "x": round(float(x), 3), "y": round(float(y), 3)})
    return found


# ---- passages of six budget documents, and four test questions --------------------------------------------
def budget():
    src = ROOT / "AI-Apps" / "belanjawan-bot" / "index" / "chunks.jsonl"
    chunks = [json.loads(line) for line in open(src, encoding="utf-8")]
    xy = np.load(WORK / "tsne.npy")
    xy = (xy - xy.min(0)) / (xy.max(0) - xy.min(0))
    sims = np.load(WORK / "sims.npy")
    names = {
        "budget2027_speech.pdf": "Budget 2027 speech", "budget_speech.pdf": "Budget 2026 speech",
        "budget2027_economic_outlook.pdf": "Economic Outlook 2027", "economic_outlook.pdf": "Economic Outlook 2026",
        "budget2027_economic_ch1.pdf": "Economic Management 2027", "economic_ch1_management.pdf": "Economic Management 2026",
    }
    docs = list(names)
    asked = {a["id"]: a for a in json.load(open(WORK / "asked.json", encoding="utf-8"))}
    qs = []
    for qid, s in zip(["q11", "q16", "q10", "q08"], sims):
        g = asked[qid]
        right = [i for i, c in enumerate(chunks) if c["doc"] == g["doc"] and c["page"] in g["pages"]]
        qs.append({
            "id": qid, "q": g["q"].strip(), "answer": g["answer"], "quote": re.sub(r"\s+", " ", g["quote"]).strip(),
            "doc": names[g["doc"]], "page": g["pages"][0], "hits": g["hybrid_rerank"], "right": right,
            "rank": g["hybrid_rerank_rank"], "rankVector": g["dense_rank"],
            "sim": b64(((s - s.min()) / (s.max() - s.min()) * 255).round(), np.uint8),
        })
    n = sum(1 for a in asked.values() if a["doc"])
    ok = lambda m: sum(1 for a in asked.values() if a["doc"] and a[m] and a[m] <= 5)
    print("budget", len(chunks), "questions", n, "vector", ok("dense_rank"), "hybrid", ok("hybrid_rerank_rank"))
    out["budget"] = {
        "n": len(chunks), "docs": [names[d] for d in docs], "tested": n,
        "vector": ok("dense_rank"), "hybrid": ok("hybrid_rerank_rank"),
        "x": b64((xy[:, 0] * 65535).round(), np.uint16), "y": b64((xy[:, 1] * 65535).round(), np.uint16),
        "doc": b64([docs.index(c["doc"]) for c in chunks], np.uint8), "page": b64([c["page"] for c in chunks], np.uint16),
        "questions": qs, "regions": regions([c["text"].lower() for c in chunks], xy),
    }


# ---- eight balance sheets, RM million ---------------------------------------------------------------------
def bursa():
    src = ROOT / "AI-Apps" / "bursa-filing-agent" / "eval" / "expected.yaml"
    names = {"genting": "Genting", "ytlpower": "YTL Power", "ihh": "IHH", "simedarby": "Sime Darby", "gamuda": "Gamuda",
             "gentingmy": "Genting Malaysia", "sdproperty": "Sime Darby Property", "mrdiy": "MR DIY"}
    rows = []
    for line in open(src, encoding="utf-8"):
        m = re.match(r"(\w+?)_\w+:\s+\{status: ok, unit: RM (\w+), total_assets: ([\d.]+), total_liabilities: ([\d.]+), total_equity: ([\d.]+)", line)
        if m:
            k = 1000 if m[2] == "thousand" else 1
            a, l, e = (round(float(v) / k, 1) for v in m.groups()[2:])
            assert abs(a - l - e) <= .005 * a, line
            rows.append({"name": names[m[1]], "assets": a, "liabilities": l, "equity": e})
    rows.sort(key=lambda r: -r["assets"])
    assert len(rows) == 8
    print("bursa", [(r["name"], r["assets"]) for r in rows])
    out["bursa"] = rows


# ---- what 109,414 graduates earned ------------------------------------------------------------------------
def pay():
    src = ROOT / "Data-Projects" / "fresh-grad-salary-model" / "data" / "skpg_2024_first_degree_income_by_field.csv"
    rows = list(csv.DictReader(open(src, encoding="utf-8")))
    bands = [k for k in rows[0] if k.startswith("pct_")]
    n = np.array([int(r["respondents"]) for r in rows])
    p = np.array([[float(r[b]) for b in bands] for r in rows])
    count = (p / p.sum(1, keepdims=True) * n[:, None]).sum(0)
    share = np.cumsum((p / 100 * n[:, None]).sum(0)) / n.sum()          # as published, before the rows are scaled to 100%
    print("pay", n.sum(), count.round().astype(int).tolist(), "cumulative", (share * 100).round(1))
    assert n.sum() == 109414 and abs(share[3] - .497) < .001 and abs(share[2] - .306) < .001
    out["pay"] = {"n": int(n.sum()), "count": count.round().astype(int).tolist(),
                  "upTo": [min(100, round(float(v) * 100, 1)) for v in share],
                  "label": ["1,000 or less", "1,001 to 1,500", "1,501 to 2,000", "2,001 to 2,500", "2,501 to 3,000",
                            "3,001 to 4,000", "4,001 to 5,000", "5,001 to 10,000", "over 10,000"]}


# ---- riders per day on six rail lines ---------------------------------------------------------------------
def rail():
    src = ROOT / "Data-Projects" / "lrt-ridership-events" / "data" / "raw" / "ridership_headline.csv"
    rows = list(csv.DictReader(open(src, encoding="utf-8")))
    first = dt.date.fromisoformat(rows[0]["date"])
    lines = [("Kelana Jaya", "rail_lrt_kj"), ("Ampang and Sri Petaling", "rail_lrt_ampang"), ("Kajang", "rail_mrt_kajang"),
             ("Monorail", "rail_monorail"), ("Putrajaya", "rail_mrt_pjy"), ("Shah Alam", "rail_lrt_shah_alam")]
    made, total = [], 0
    for name, col in lines:
        # LRT Shah Alam has 30 placeholder rows of 0 riders for April 2026, before it opened on 29 June: not service days.
        ran = [r for r in rows if r[col] and float(r[col]) > 0]
        day = [(dt.date.fromisoformat(r["date"]) - first).days for r in ran]
        val = [int(float(r[col])) for r in ran]
        assert day == list(range(day[0], day[0] + len(day))), (name, "has gaps")
        made.append({"name": name, "start": day[0], "n": len(val), "max": max(val), "riders": b64(np.round(np.array(val) / 10), np.uint16)})
        total += len(val)
    print("rail", total, "days", len(rows), rows[0]["date"], rows[-1]["date"], [(m["name"], m["n"], m["max"]) for m in made])
    assert total == 12802
    out["rail"] = {"first": rows[0]["date"], "last": rows[-1]["date"], "days": len(rows), "lines": made}


# ---- the closing portrait, as a small tone map (0 = outside the cut-out, 1..255 = dark to light) ----------
def face():
    from PIL import Image, ImageFilter

    im = Image.open(REPO / "assets" / "web" / "portrait.webp").convert("RGBA")
    alpha = im.getchannel("A").filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(1.2))   # trims the pale halo
    grey = np.asarray(im.convert("L"), dtype=np.float32)
    mask = np.asarray(alpha, dtype=np.float32) / 255
    w = 132
    h = round(im.height * w / im.width)
    small = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.LANCZOS))
    m, g = small(mask), small(grey * mask)
    tone = np.where(m > .5, g / np.maximum(m, .01), 0)
    lo, hi = np.percentile(tone[m > .5], [1, 99])
    tone = np.clip((tone - lo) / (hi - lo), 0, 1)
    px = np.where(m > .5, 1 + tone * 254, 0).round()
    print("face", (w, h), "inside", int((px > 0).sum()))
    out["face"] = {"w": w, "h": h, "tone": b64(px, np.uint8)}


for build in (words, budget, bursa, pay, rail, face):
    build()
dest = REPO / "assets" / "sample" / "data.json"
dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
import gzip
print(dest.name, dest.stat().st_size, "bytes,", len(gzip.compress(dest.read_bytes(), 9)), "gzipped")
