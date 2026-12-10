"""
A pickup place typed as words ("Močiutės namai") has no address: an hour before, every adult is asked at once.

  python3 tests/e2e_place_words.py [base_url]
"""
import re
import sys
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"


def be(page, who):
    page.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
    page.get_by_role("button", name=re.compile("^Aš ne")).click()
    page.locator(".pick-grid button", has_text=who).click()


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="lt-LT", timezone_id="Europe/Vilnius")
    ctx.route(re.compile(r"https://nominatim\.openstreetmap\.org/search.*"),
              lambda r: r.fulfill(status=200, content_type="application/json", body="[]"))
    errors = []
    mama = ctx.new_page()
    mama.on("pageerror", lambda e: errors.append(str(e)))
    mama.goto(BASE)
    mama.get_by_role("button", name="Išbandyti su pavyzdine šeima").click()
    mama.locator(".pick-grid button", has_text="Mama").click()
    # Tėtis's phone is open too (a second tab acts as a second phone here)
    tetis = ctx.new_page()
    tetis.on("pageerror", lambda e: errors.append(str(e)))
    tetis.goto(BASE)
    be(tetis, "Tėtis")

    mama.get_by_role("navigation").get_by_role("button", name="Šiandien").click()
    mama.get_by_role("button", name=re.compile("^Kas paims")).click()
    mama.get_by_role("button", name="Pridėti paėmimą").click()
    mama.get_by_label("Ką paimti?").select_option(label="Lukas")
    mama.get_by_role("combobox", name=re.compile("Iš kur")).fill("močiutės namai")
    mama.get_by_role("listbox").get_by_role("button", name=re.compile("Naudoti taip, kaip parašyta")).click()
    expect(mama.get_by_text(re.compile("Vieta be adreso"))).to_be_visible()
    in50 = datetime.now(ZoneInfo("Europe/Vilnius")) + timedelta(minutes=50)
    # Set the day too: late in the evening the form's default day is already tomorrow.
    mama.get_by_label("Diena").fill(in50.strftime("%Y-%m-%d"))
    mama.get_by_label("Laikas").fill(in50.strftime("%H:%M"))
    mama.get_by_role("button", name="Pridėti", exact=True).click()

    # Less than an hour left and no address: both adults with phones are asked at once
    sheet = mama.get_by_role("dialog")
    expect(sheet).to_contain_text("Ar gali paimti Luką?", timeout=15_000)
    expect(sheet).to_contain_text("klausiame visų suaugusiųjų")
    mama.screenshot(path="/tmp/homeloop-shots/18-ask-all.png")

    t_sheet = tetis.get_by_role("dialog")
    expect(t_sheet).to_contain_text("Ar gali paimti Luką?", timeout=15_000)
    print("OK no address: Mama and Tėtis asked at the same time")

    t_sheet.get_by_role("button", name="Taip, paimsiu").click()
    expect(mama.get_by_role("dialog")).to_have_count(0, timeout=10_000)
    expect(mama.locator("article.ticket", has_text="Močiutės namai")).to_contain_text("Paims Tėtis", timeout=10_000)
    print("OK first yes wins; Mama's question goes away")

    assert not errors, errors
    print("ALL GOOD")
    b.close()
