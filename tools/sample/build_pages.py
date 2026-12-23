"""Builds index.html, portfolio.html and about/index.html from their templates, projects.json, cafes.json and data.json.

Usage, from the repository root: uv run --with shapely python tools/sample/build_pages.py
"""
import html
import json
import subprocess
from collections import Counter
from pathlib import Path

from shapely.geometry import Polygon
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
data = json.loads((REPO / "assets/sample/data.json").read_text(encoding="utf-8"))
projects = json.loads((HERE / "projects.json").read_text(encoding="utf-8"))
assert [p["n"] for p in projects] == list(range(1, len(projects) + 1)), "number the projects 1, 2, 3 ... in page order"
COUNTS = {"n": len(projects), "live": sum(1 for p in projects if p["live"]), "code": sum(1 for p in projects if p["code"])}


def esc(text):
    return html.escape(text, quote=False).replace("'", "\u2019")


# ---------------------------------------------------------------- pieces that all pages share
ICON = ("<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cpath fill='%232a2dd4' d='M0 0h64v64H0z'/%3E"
        "%3Cpath fill='%23f3f5f0' d='M10 40h8v8h8v6H10z'/%3E%3Cpath fill='%23ffb4dc' d='M30 10h8v18h8V10h8v44h-8V35h-8v19h-8z'/%3E%3C/svg%3E\">")
MOTION = ('<button class="motion" type="button" hidden><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path class="i-pause" d="M4 3h3v10H4zM9 3h3v10H9z"/>'
          '<path class="i-play" d="M4 2.5 13 8l-9 5.5z"/></svg><span>Pause motion</span></button>')
FOOT = ('  <footer class="foot">\n    <p>© 2026 Muhammad Luqman Hakim bin Syahrulnizam</p>\n'
        '    <p><a href="https://github.com/Downey112">GitHub</a><a href="https://linkedin.com/in/luqmansyahrulnizam">LinkedIn</a>'
        '<a href="https://www.credly.com/users/luqmansyahrulnizam/badges/credly">Credly</a>%s</p>\n  </footer>')


# ---------------------------------------------------------------- homepage
def outline(tris):
    parts = [Polygon([(t[k], t[k + 1]) for k in (0, 2, 4)]) for t in (tris[i:i + 6] for i in range(0, len(tris), 6))]
    shape = unary_union([p.buffer(.02) for p in parts if p.area > .01]).buffer(-.02).simplify(.12)
    d = ""
    for poly in getattr(shape, "geoms", [shape]):
        for ring in [poly.exterior, *poly.interiors]:
            if Polygon(ring).area > 2:
                d += "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in list(ring.coords)[:-1]) + "Z"
    return d.replace(".0 ", " ").replace(".0L", "L").replace(".0Z", "Z")


def still_wordmark(w=1208, h=560):
    run = subprocess.run(["node", str(HERE / "wordmark.mjs"), str(w), str(h)], capture_output=True, text=True, check=True)
    letters = [outline(t) for t in json.loads(run.stdout)]
    return (f'      <svg class="still" viewBox="0 0 {w} {h}" preserveAspectRatio="none" aria-hidden="true" fill-rule="evenodd">'
            f'<path fill="#f3f5f0" d="{"".join(letters[:6])}"/><path fill="#ffb4dc" d="{"".join(letters[6:])}"/></svg>')


def bursa():
    out = ["        <tr><th>Company</th><th>Assets</th><th>Liabilities</th><th>Equity</th></tr>"]
    for r in data["bursa"]:
        out.append(f'        <tr><th>{r["name"]}</th>' + "".join(f"<td>{r[k]:,.1f}</td>" for k in ("assets", "liabilities", "equity")) + "</tr>")
    return "\n".join(out)


def pay():
    p = data["pay"]
    out = ["        <tr><th>RM a month</th><th>Graduates</th></tr>"]
    out += [f"        <tr><th>{b}</th><td>{n:,}</td></tr>" for b, n in zip(p["label"], p["count"])]
    return "\n".join(out)


def short_list():
    out = []
    for p in projects:
        main = p["code"] or p["live"] or f'portfolio.html#p{p["n"]}'
        away = ' target="_blank" rel="noopener"' if main.startswith("http") else ""
        live = f'<a class="live" href="{p["live"]}" target="_blank" rel="noopener">Open it<span class="sr">: {esc(p["name"])}</span></a>' if p["live"] else ""
        out.append(f'      <li data-cat="{p["cat"]}"><a class="name" href="{main}"{away}>{esc(p["name"])}</a><span class="fact">{esc(p["fact"])}</span>{live}</li>')
    return "\n".join(out)


# ---------------------------------------------------------------- all 34 projects
def full_list():
    out = []
    for p in projects:
        flags = (" data-live" if p["live"] else "") + (" data-code" if p["code"] else "")
        when = p["when"] + (f', {p["field"][0].lower() + p["field"][1:]}' if p["field"] else "")
        links = ""
        if p["live"]:
            links += f'<a class="btn" href="{p["live"]}" target="_blank" rel="noopener">{p["open"]}<span class="sr">: {esc(p["name"])}</span></a>'
        if p["code"]:
            links += f'<a class="lnk" href="{p["code"]}" target="_blank" rel="noopener">Read the code<span class="sr">: {esc(p["name"])}</span></a>'
        found = f'<p>{esc(p["found"])}</p>' if p["found"] else ""
        out.append(f'''    <li class="row" id="p{p["n"]}" data-cat="{p["cat"]}"{flags}>
      <div class="who"><h2 class="grow-line">{esc(p["name"])}</h2><p>{esc(when)}</p></div>
      <div class="what"><p class="why">{esc(p["why"])}</p>{found}<p class="tech">{esc(", ".join(p["tech"]))}</p></div>
      <div class="out"><p class="fact">{esc(p["fact"])}</p>{f'<p class="go">{links}</p>' if links else ""}</div>
    </li>''')
    return "\n".join(out)


# ---------------------------------------------------------------- About
def tiles():
    out = []
    for i, c in enumerate(json.loads((HERE / "cafes.json").read_text(encoding="utf-8"))):
        out.append(f'  <div class="tile" style="--c:{(i + 2) % 4}"><a href="{c["page"]}"><span class="pic"><img src="../assets/web/{c["picture"]}" width="960" height="600" loading="lazy" decoding="async" alt=""></span>'
                   f'<span><b>{esc(c["name"])}</b><p>{esc(c["idea"])}</p></span></a></div>')
    return "\n".join(out).replace("<p>", '<span class="idea">').replace("</p>", "</span>")


def build(template, target, parts):
    page = (HERE / template).read_text(encoding="utf-8")
    for mark, text in {"ICON": ICON, "MOTION": MOTION, "FOOT": FOOT, **parts}.items():
        if mark in parts:
            assert page.count(f"<!--{mark}-->") == 1, (template, mark)
        page = page.replace(f"<!--{mark}-->", text)
    for key, value in COUNTS.items():
        page = page.replace("{{" + key + "}}", str(value))
    assert "<!--" not in page and "{{" not in page, template
    (REPO / target).write_text(page, encoding="utf-8", newline="\n")
    print(target, len(page.encode()), "bytes")


build("home.template.html", "index.html", {"WORDMARK": still_wordmark(), "BURSA": bursa(), "PAY": pay(), "PROJECTS": short_list()})
build("work.template.html", "portfolio.html", {"PROJECTS": full_list(), "FOOT": FOOT % '<a href="about/">About</a>'})
build("about.template.html", "about/index.html", {"CAFES": tiles(), "FOOT": FOOT % '<a href="../">Home</a>'})
(REPO / "assets/sample/face.json").write_text(json.dumps(data["face"], separators=(",", ":")), encoding="utf-8")
print(COUNTS, dict(Counter(p["cat"] for p in projects)))
