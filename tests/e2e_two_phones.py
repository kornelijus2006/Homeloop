"""
End-to-end check of the core flow with two "phones" (two pages).

  python3 tests/e2e_two_phones.py [base_url] [shots_dir]

With the default URL (?local) the two pages share one browser's storage.
Against a Supabase build, pass a URL without ?local: the pages then use separate
browser contexts, so they sync only through the server, like two real phones.
"""
import json
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else "/tmp/homeloop-shots"
LOCAL = "local" in BASE
os.makedirs(SHOTS, exist_ok=True)
PHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="lt-LT", timezone_id="Europe/Vilnius",
             permissions=["geolocation"], geolocation={"latitude": 54.6893, "longitude": 25.2700, "accuracy": 15})


def tab(page, name):
    page.get_by_role("navigation").get_by_role("button", name=name).click()


def family(page):
    page.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()


def pickups(page):
    tab(page, "Šiandien")
    page.get_by_role("button", name=re.compile("^Kas paims")).click()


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
    mama.get_by_role("button", name="Išbandyti su pavyzdine šeima").click()
    expect(mama.get_by_role("heading", name=re.compile("Sveiki atvykę"))).to_be_visible()
    shot(mama, "02-who")
    mama.get_by_role("button", name="Mama").click()
    expect(mama.get_by_role("heading", name="Labas, Mama")).to_be_visible()
    shot(mama, "03-today")
    pickups(mama)
    expect(mama.get_by_role("heading", name="Kas paims?")).to_be_visible()
    shot(mama, "03b-pickups")

    family(mama)
    code = mama.get_by_label("Šeimos kodas").inner_text().strip()
    print("family code", code)

    # Phone B: join with the code and be Tėtis
    tetis = ctx_b.new_page()
    tetis.on("pageerror", lambda e: errors.append(str(e)))
    if LOCAL:
        # Same browser: the second tab starts as Mama, so switch person
        tetis.goto(BASE)
        family(tetis)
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

    # Calendar: Mama adds an event, Tėtis sees it
    tab(mama, "Kalendorius")
    mama.get_by_role("button", name="Pridėti įvykį").click()
    mama.get_by_label("Kas vyks?").fill("Tėvų susirinkimas")
    mama.get_by_label("Laikas").fill("20:30")
    mama.get_by_role("button", name="Pridėti", exact=True).click()
    tab(tetis, "Kalendorius")
    expect(tetis.get_by_text("Tėvų susirinkimas", exact=True)).to_be_visible(timeout=10_000)
    shot(tetis, "05a-calendar")
    print("OK calendar event synced")

    # Fridge note: Tėtis sticks a note, Mama sees it on Today
    tab(tetis, "Šiandien")
    tetis.get_by_label("Naujas lapelis").fill("Nupirkau aliejų")
    tetis.get_by_role("button", name="Priklijuoti").click()
    tab(mama, "Šiandien")
    expect(mama.locator(".sticky", has_text="Nupirkau aliejų")).to_be_visible(timeout=10_000)
    mama.locator(".notes").scroll_into_view_if_needed()
    shot(mama, "05b-notes")
    print("OK fridge note synced")

    # Live location: Tėtis's phone reports GPS, then moves; Mama's map follows
    tab(tetis, "Kur visi")
    expect(tetis.get_by_text("Tavo vieta gyvai rodoma šeimai")).to_be_visible(timeout=15_000)
    tab(mama, "Kur visi")
    expect(mama.locator(".leaflet-marker-icon").first).to_be_visible(timeout=10_000)
    def tetis_pos():
        if LOCAL:
            db = json.loads(mama.evaluate("localStorage.getItem('homeloop-local-db')"))
            t = next(m for m in db["members"] if m["name"] == "Tėtis")
            return round(t["lat"], 4), round(t["lng"], 4)
        return None
    if LOCAL:
        mama.wait_for_function("JSON.parse(localStorage.getItem('homeloop-local-db')).members.find(m => m.name==='Tėtis').lat > 54.68 && JSON.parse(localStorage.getItem('homeloop-local-db')).members.find(m => m.name==='Tėtis').lat < 54.70", timeout=15_000)
        print("   Tėtis at", tetis_pos())
    ctx_b.set_geolocation({"latitude": 54.7105, "longitude": 25.2763, "accuracy": 10})
    tetis.wait_for_timeout(1500)
    if LOCAL:
        mama.wait_for_function("JSON.parse(localStorage.getItem('homeloop-local-db')).members.find(m => m.name==='Tėtis').lat > 54.70", timeout=15_000)
        print("   Tėtis moved to", tetis_pos())
    expect(mama.locator(".who-where li", has_text="Tėtis")).to_contain_text("atnaujinta dabar", timeout=10_000)
    shot(mama, "05c-map")
    print("OK live location moved on Mama's map")

    # Both phones near the old town, so Mama and Tėtis are the two nearest adults (Mama first by name on a tie)
    ctx_b.set_geolocation({"latitude": 54.6835, "longitude": 25.2885, "accuracy": 10})
    tetis.wait_for_timeout(1500)

    # Move the family clock 30 min: Gabija's pickup is now < 1 h away and nobody claimed it
    family(mama)
    mama.get_by_role("button", name="+30 min.").click()
    sheet = mama.get_by_role("dialog")
    expect(sheet).to_be_visible(timeout=15_000)
    expect(sheet).to_contain_text("Ar gali paimti Gabiją?")
    shot(mama, "06-mama-asked")
    print("OK nearest adult (Mama) asked first")

    sheet.get_by_role("button", name="Negaliu").click()
    expect(mama.get_by_role("dialog")).to_have_count(0, timeout=10_000)

    # Mama said no: Homeloop asks the next nearest adult, Tėtis, straight away
    t_sheet = tetis.get_by_role("dialog")
    expect(t_sheet).to_be_visible(timeout=20_000)
    expect(t_sheet).to_contain_text("Ar gali paimti Gabiją?")
    shot(tetis, "07-tetis-asked")
    print("OK after Mama's no, Tėtis asked")

    t_sheet.get_by_role("button", name="Taip, paimsiu").click()
    pickups(mama)
    expect(mama.locator("article.ticket.claimed").first).to_contain_text("Paims Tėtis", timeout=10_000)
    shot(mama, "08-mama-sees-claim")
    print("OK claim synced to Mama")

    assert not errors, errors
    print("ALL GOOD")
    browser.close()
