"""Takes the pictures the site shows of itself: the share image and the portfolio poster on the About page.

Serve the repository first, then:  python tools/sample/shots.py http://127.0.0.1:8000/
Needs Playwright and Pillow. Set BROWSER to use something other than Brave.
"""
import io
import os
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

BROWSER = os.environ.get("BROWSER", r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe")
REPO = Path(__file__).resolve().parents[2]
url = sys.argv[1]
HIDE = ".bar nav, .motion, .dock, .hint, .hero .go { display: none !important; } .hero .lead { max-width: 21ch; }"

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=BROWSER, headless=False, args=["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars"])

    def shoot(w, h, dpr, phone=False, css=""):
        ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=phone, has_touch=phone)
        page = ctx.new_page()
        if css:
            page.add_init_script("addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: %r })))" % css)
        page.goto(url, wait_until="load")
        page.wait_for_function("document.documentElement.dataset.field === 'on'")
        page.wait_for_timeout(4200)                              # the opening, plus the hint fading in
        im = Image.open(io.BytesIO(page.screenshot())).convert("RGB")
        ctx.close()
        return im

    og = shoot(1200, 630, 1, css=HIDE)
    og.quantize(64, dither=Image.Dither.NONE).save(REPO / "assets/sample/og.png", optimize=True)
    shoot(1440, 900, 1).save(REPO / "assets/web/portfolio.webp", quality=84, method=6)
    shoot(390, 844, 2, phone=True).resize((520, 1125), Image.LANCZOS).save(REPO / "assets/web/portfolio-phone.webp", quality=84, method=6)
    browser.close()
for f in ("assets/sample/og.png", "assets/web/portfolio.webp", "assets/web/portfolio-phone.webp"):
    print(f, (REPO / f).stat().st_size, "bytes")
