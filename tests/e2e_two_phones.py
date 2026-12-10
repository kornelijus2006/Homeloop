"""
End-to-end check of the core flow with two "phones" (two pages).

  python3 tests/e2e_two_phones.py [base_url] [shots_dir]

With the default URL (?local) the two pages share one browser's storage.
Against a Supabase build, pass a URL without ?local: the pages then use separate
browser contexts, so they sync only through the server, like two real phones.
"""
import os
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else "/tmp/homeloop-shots"
LOCAL = "local" in BASE
os.makedirs(SHOTS, exist_ok=True)
PHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="lt-LT", timezone_id="Europe/Vilnius")


def tab(page, name):
    page.get_by_role("navigation").get_by_role("button", name=name).click()


def shot(page, name):
    page.screenshot(path=f"{SHOTS}/{name}.png")


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx_a = browser.new_context(**PHONE)
    ctx_b = ctx_a if LOCAL else browser.new_context(**PHONE)
    mama = ctx_a.new_page()
    errors = []
    mama.on("pageerror", lambda e: errors.append(str(e)))

    # Phone A: create the family and be Mama
    mama.goto(BASE)
    shot(mama, "01-welcome")
    mama.get_by_role("button", name="Sukurti šeimą su pavyzdžiu").click()
    expect(mama.get_by_role("heading", name="Kas tu?")).to_be_visible()
    shot(mama, "02-who")
    mama.get_by_role("button", name="Mama").click()
    expect(mama.get_by_role("heading", name="Labas, Mama")).to_be_visible()
    shot(mama, "03-today")
    tab(mama, "Paėmimai")
    expect(mama.get_by_role("heading", name="Kas paims?")).to_be_visible()
    shot(mama, "03b-pickups")

    tab(mama, "Šeima")
    code = mama.get_by_label("Šeimos kodas").inner_text().strip()
    print("family code", code)

    # Phone B: join with the code and be Tėtis
    tetis = ctx_b.new_page()
    tetis.on("pageerror", lambda e: errors.append(str(e)))
    if LOCAL:
        # Same browser: the second tab starts as Mama, so switch person
        tetis.goto(BASE)
        tab(tetis, "Šeima")
        tetis.get_by_role("button", name="Aš ne Mama").click()
    else:
        tetis.goto(BASE.split("?")[0] + "?kodas=" + code)
        tetis.get_by_role("button", name="Prisijungti prie šeimos").click()
    tetis.get_by_role("button", name="Tėtis").click()
    expect(tetis.get_by_role("heading", name="Labas, Tėtis")).to_be_visible()

    # Shopping list syncs: Tėtis adds oil, Mama sees it
    tab(tetis, "Pirkiniai")
    tetis.get_by_label("Naujas pirkinys").fill("aliejus")
    tetis.get_by_role("button", name="Įdėti").click()
    tab(mama, "Pirkiniai")
    expect(mama.get_by_text("Aliejus", exact=True)).to_be_visible(timeout=10_000)
    shot(mama, "04-list-synced")
    print("OK shopping list synced")

    # Chores: Mama asks Homeloop to share out the unassigned chores; Tėtis sees the result
    tab(mama, "Darbai")
    shot(mama, "04b-chores")
    mama.get_by_role("button", name="Paskirstyti teisingai").click()
    expect(mama.get_by_text("be atsakingo")).to_have_count(0, timeout=10_000)
    tab(tetis, "Darbai")
    expect(tetis.get_by_role("heading", name="Mano darbai")).to_be_visible(timeout=10_000)
    shot(mama, "04c-chores-shared")
    # A kid-free check: Tėtis ticks his first chore and gets points
    first = tetis.locator(".item.chore").first
    first.get_by_role("button").first.click()
    expect(tetis.locator(".scores .me-score b")).not_to_have_text("0", timeout=10_000)
    print("OK chores shared fairly and points counted")

    # Move the family clock 30 min: Gabija's pickup is now < 1 h away and nobody claimed it
    tab(mama, "Šeima")
    mama.get_by_role("button", name="+30 min.").click()
    sheet = mama.get_by_role("dialog")
    expect(sheet).to_be_visible(timeout=15_000)
    expect(sheet).to_contain_text("Ar gali paimti Gabiją?")
    shot(mama, "05-mama-asked")
    print("OK nearest adult (Mama) asked first")

    sheet.get_by_role("button", name="Negaliu").click()
    expect(mama.get_by_role("dialog")).to_have_count(0, timeout=10_000)

    # Senelė is next but her phone is off: after 10 min of silence PickUpas moves on to Tėtis
    mama.get_by_role("button", name="+10 min.").click()
    t_sheet = tetis.get_by_role("dialog")
    expect(t_sheet).to_be_visible(timeout=20_000)
    expect(t_sheet).to_contain_text("Ar gali paimti Gabiją?")
    shot(tetis, "06-tetis-asked")
    print("OK skipped silent Senelė, asked Tėtis")

    t_sheet.get_by_role("button", name="Taip, paimsiu").click()
    tab(mama, "Paėmimai")
    expect(mama.locator("article.ticket.claimed").first).to_contain_text("Paims Tėtis", timeout=10_000)
    shot(mama, "07-mama-sees-claim")
    print("OK claim synced to Mama")

    assert not errors, errors
    print("ALL GOOD")
    browser.close()
