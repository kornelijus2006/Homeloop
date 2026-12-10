"""
Pickup rules: a child can ask to be picked up, adults can be picked up too, any date can be chosen,
only adults pick up, only adults add chores, and the one who agreed gets a reminder an hour before.

  python3 tests/e2e_pickup_rules.py [base_url]
"""
import json
import re
import sys
from datetime import date, timedelta

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
FAKE = [{"display_name": "Lazdynų baseinas, 5, Erfurto g., Lazdynai, Vilnius, Lietuva", "name": "Lazdynų baseinas", "lat": "54.6702", "lon": "25.2075"}]


def tab(page, name):
    page.get_by_role("navigation").get_by_role("button", name=name).click()


def be(page, who):
    page.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
    page.get_by_role("button", name=re.compile("^Aš ne")).click()
    page.locator(".pick-grid button", has_text=who).click()


def open_pickups(page):
    tab(page, "Šiandien")
    page.get_by_role("button", name=re.compile("^Kas paims")).click()


def choose_place(page, text):
    page.get_by_role("combobox", name=re.compile("Iš kur")).fill(text)
    page.get_by_role("listbox").get_by_role("option").first.get_by_role("button").click()


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="lt-LT", timezone_id="Europe/Vilnius")
    ctx.route(re.compile(r"https://nominatim\.openstreetmap\.org/search.*"),
              lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(FAKE)))
    errors = []
    gabija = ctx.new_page()
    gabija.on("pageerror", lambda e: errors.append(str(e)))
    gabija.goto(BASE)
    gabija.get_by_role("button", name="Išbandyti su pavyzdine šeima").click()
    gabija.get_by_role("button", name="Gabija").click()

    # A child can ask to be picked up, on a day she picks; she cannot pick anyone up
    open_pickups(gabija)
    gabija.get_by_role("button", name="Paprašyti, kad paimtų").click()
    expect(gabija.get_by_label("Ką paimti?")).to_have_count(0)
    choose_place(gabija, "baseinas")
    in3 = (date.today() + timedelta(days=3)).isoformat()
    gabija.get_by_label("Diena").fill(in3)
    gabija.get_by_label("Laikas").fill("17:00")
    gabija.get_by_role("button", name="Prašyti paimti").click()
    ticket = gabija.locator("article.ticket", has_text="Baseinas (Lazdynai)")
    expect(ticket).to_contain_text("17:00")
    expect(gabija.get_by_role("button", name="Aš paimsiu")).to_have_count(0)
    gabija.screenshot(path="/tmp/homeloop-shots/16-kid-request.png")
    print("OK child asked to be picked up in 3 days; no 'I'll pick up' for a child")

    tab(gabija, "Darbai")
    expect(gabija.get_by_role("button", name="Pridėti darbą")).to_have_count(0)
    expect(gabija.get_by_role("button", name="Paskirstyti teisingai")).to_have_count(0)
    print("OK child cannot add or share out chores")

    # An adult can be picked up too, and is never in their own ask chain
    mama = ctx.new_page()
    mama.on("pageerror", lambda e: errors.append(str(e)))
    mama.goto(BASE)
    be(mama, "Mama")
    open_pickups(mama)
    expect(mama.locator("article.ticket", has_text="Baseinas (Lazdynai)")).to_contain_text("Gabija")
    mama.get_by_role("button", name="Pridėti paėmimą").click()
    mama.get_by_label("Ką paimti?").select_option(label="Senelė")
    choose_place(mama, "baseinas")
    mama.get_by_label("Diena").fill((date.today() + timedelta(days=5)).isoformat())
    mama.get_by_label("Laikas").fill("11:30")
    mama.get_by_role("button", name="Pridėti", exact=True).click()
    senele_ticket = mama.locator("article.ticket", has_text="11:30")
    expect(senele_ticket).to_contain_text("Senelė")
    expect(senele_ticket.locator(".chain")).not_to_contain_text("Senelė")
    print("OK an adult can be picked up; she is not asked to pick herself up")

    # Mama takes today's art class pickup, so no other questions pop up while the clock moves
    mama.locator("article.ticket", has_text="Dailės būrelis").get_by_role("button", name="Aš paimsiu").click()
    expect(mama.locator("article.ticket", has_text="Dailės būrelis")).to_contain_text("Paimsi tu")

    # Reminder: Senelė agreed to pick up Lukas (in ~4 h); an hour before she gets a reminder
    tab(mama, "Šiandien")
    be(mama, "Senelė")
    mama.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
    for _ in range(7):  # +3 h 30 min: inside the last hour before Lukas's pickup
        mama.get_by_role("button", name="+30 min.").click()
        mama.wait_for_timeout(300)
    sheet = mama.get_by_role("dialog")
    expect(sheet).to_contain_text("Nepamiršk: paimti Luką", timeout=10_000)
    mama.screenshot(path="/tmp/homeloop-shots/17-reminder.png")
    sheet.get_by_role("button", name="Gerai, paimsiu").click()
    expect(mama.get_by_role("dialog")).to_have_count(0)
    print("OK reminder an hour before for the one who agreed")

    assert not errors, errors
    print("ALL GOOD")
    b.close()
