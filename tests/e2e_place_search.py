"""
Adding a pickup from a typed address (not from the list).

  python3 tests/e2e_place_search.py [base_url] [shots_dir]

The address search (OpenStreetMap Nominatim) is answered by a stub here, so the test
doesn't depend on the network; in the real app the same request goes to Nominatim.
"""
import json
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else "/tmp/homeloop-shots"
os.makedirs(SHOTS, exist_ok=True)

FAKE = [
    {
        "display_name": "Vilniaus licėjus, 21, Žirmūnų g., Žirmūnai, Vilnius, Vilniaus m. sav., 09111, Lietuva",
        "name": "Vilniaus licėjus",
        "lat": "54.7029",
        "lon": "25.2972",
    }
]

with sync_playwright() as p:
    b = p.chromium.launch()
    c = b.new_context(
        viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="lt-LT",
        timezone_id="Europe/Vilnius", permissions=["geolocation"],
        geolocation={"latitude": 54.679, "longitude": 25.265, "accuracy": 15},
    )
    queries = []

    def answer(route):
        queries.append(route.request.url)
        route.fulfill(status=200, content_type="application/json", body=json.dumps(FAKE))

    c.route(re.compile(r"https://nominatim\.openstreetmap\.org/search.*"), answer)
    pg = c.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE)
    pg.get_by_role("button", name="Išbandyti su pavyzdine šeima").click()
    pg.get_by_role("button", name="Mama").click()
    pg.get_by_role("navigation").get_by_role("button", name="Šiandien").click()
    pg.get_by_role("button", name=re.compile("^Kas paims")).click()
    pg.get_by_role("button", name="Pridėti paėmimą").click()

    # Saving without picking a place is refused with a clear message
    pg.get_by_role("button", name="Pridėti", exact=True).click()
    expect(pg.get_by_role("alert")).to_contain_text("Pasirink vietą")

    box = pg.get_by_role("combobox", name=re.compile("Iš kur"))
    box.fill("Žirmūnų 21")
    option = pg.get_by_role("option").filter(has_text="Vilniaus licėjus")
    expect(option).to_be_visible(timeout=5_000)
    pg.screenshot(path=f"{SHOTS}/09-place-search.png")
    option.get_by_role("button").click()
    expect(pg.get_by_text("Vieta pasirinkta.")).to_be_visible()
    assert "countrycodes=lt" in queries[-1], queries
    pg.get_by_role("button", name="Pridėti", exact=True).click()

    ticket = pg.locator("article.ticket", has_text="Vilniaus licėjus, Žirmūnų g. 21, Vilnius")
    expect(ticket).to_be_visible(timeout=5_000)
    expect(ticket.locator(".chain")).to_contain_text("km")
    pg.screenshot(path=f"{SHOTS}/10-place-ticket.png")
    print("OK typed address saved with coordinates; distances shown")

    # The place is remembered: it's offered first next time, without searching
    pg.get_by_role("button", name="Pridėti paėmimą").click()
    n = len(queries)
    pg.get_by_role("combobox", name=re.compile("Iš kur")).click()
    expect(pg.get_by_role("listbox").get_by_role("option").first).to_contain_text("Vilniaus licėjus")
    assert len(queries) == n
    print("OK used place remembered for next time")

    assert not errors, errors
    print("ALL GOOD")
    b.close()
