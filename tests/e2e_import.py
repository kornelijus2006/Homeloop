"""
Shopping list import: a pasted Viber chat, a photo of a paper list (read on the phone), and
"Add to Google Calendar" on an event.

  python3 tests/e2e_import.py [base_url]
"""
import re
import sys
import tempfile
from urllib.parse import parse_qs, urlparse

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"

# A photo of a handwritten-style paper list: dark text on off-white paper, slightly uneven light.
def paper_list(path):
    img = Image.new("RGB", (900, 700), (246, 242, 230))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 56)
    for i, line in enumerate(["Sviestas", "Kiaušiniai", "Bananai", "Pienas"]):
        d.text((90, 80 + i * 140), line, fill=(30, 34, 52), font=font)
    img.save(path)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="lt-LT", timezone_id="Europe/Vilnius")
    errors = []
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE)
    pg.get_by_role("button", name="Išbandyti su pavyzdine šeima").click()
    pg.get_by_role("button", name="Mama").click()
    pg.get_by_role("navigation").get_by_role("button", name="Pirkiniai").click()
    items = pg.locator(".item")
    before = items.count()

    # 1. Paste a list copied from Viber. Milk, bread and apples are already on the list, so they come unticked.
    pg.get_by_role("button", name="Įklijuoti sąrašą").click()
    pg.get_by_label("Sąrašo tekstas").fill("[2026-12-13 09:12] Mama: pienas, varškė\n- obuoliai\n2. kava 2 vnt\n✓ duona")
    pg.get_by_role("button", name="Peržiūrėti prekes").click()
    review = pg.locator(".review li")
    expect(review).to_have_count(5)
    expect(pg.locator(".review li.off")).to_have_count(3)  # milk, bread and apples are already on the list
    expect(pg.locator(".review li.off").first).to_contain_text("jau sąraše")
    pg.screenshot(path="/tmp/homeloop-shots/20-import-review.png")
    pg.get_by_role("button", name=re.compile(r"^Pridėti \d")).click()
    expect(pg.locator(".modal")).to_have_count(0)
    expect(pg.locator(".item", has_text="Varškė")).to_have_count(1)
    expect(pg.locator(".item", has_text="Kava 2 vnt")).to_have_count(1)
    expect(pg.locator(".item:not(.done)", has_text="Pienas")).to_have_count(1)  # no duplicate
    print("OK pasted Viber list: new items added, duplicates skipped")

    # 2. A photo of a paper list, read on the device.
    photo = tempfile.mktemp(suffix=".png")
    paper_list(photo)
    pg.locator('input[type="file"][accept="image/*"]').set_input_files(photo)
    expect(pg.locator(".review li").first).to_be_visible(timeout=90_000)
    names = [pg.locator(".review .name").nth(i).input_value() for i in range(pg.locator(".review li").count())]
    print("   OCR read:", names)
    for want in ["Sviestas", "Kiaušiniai", "Bananai"]:
        assert want in names, (want, names)
    pg.screenshot(path="/tmp/homeloop-shots/21-scan-review.png")
    pg.get_by_role("button", name=re.compile(r"^Pridėti \d")).click()
    expect(pg.locator(".item", has_text="Kiaušiniai")).to_have_count(1)
    print("OK photo of a paper list read and added")

    # 3. Bought items disappear at once; a wrong tap can be put back.
    pg.get_by_role("button", name="Nupirkta: Varškė").click()
    expect(pg.locator(".item", has_text="Varškė")).to_have_count(0)
    expect(pg.locator(".undo")).to_contain_text("Varškė")
    pg.get_by_role("button", name="Nupirkta: Bananai").click()
    expect(pg.locator(".item", has_text="Bananai")).to_have_count(0)
    pg.locator(".undo").get_by_role("button", name="Grąžinti").click()
    expect(pg.locator(".item", has_text="Bananai")).to_have_count(1)
    expect(pg.locator(".item", has_text="Varškė")).to_have_count(0)
    print("OK bought items vanish; undo puts one back")

    # 4. Google Calendar link on an event.
    pg.get_by_role("navigation").get_by_role("button", name="Kalendorius").click()
    link = pg.get_by_role("link", name=re.compile("^Į Google kalendorių")).first
    url = urlparse(link.get_attribute("href"))
    q = parse_qs(url.query)
    assert url.netloc == "calendar.google.com" and q["action"] == ["TEMPLATE"], url
    assert re.fullmatch(r"\d{8}T\d{6}Z/\d{8}T\d{6}Z", q["dates"][0]), q
    assert link.get_attribute("target") == "_blank"
    print("OK Google Calendar link:", q["text"][0], q["dates"][0])

    assert not errors, errors
    print("ALL GOOD")
    b.close()
