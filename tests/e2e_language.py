"""
Language: an English phone opens Homeloop in English, can switch to Lithuanian and back,
and every screen reads in English, including the family feed written by a Lithuanian phone.

  python3 tests/e2e_language.py [base_url] [screenshot_dir]
"""
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
PHONE = dict(viewport={"width": 390, "height": 844}, timezone_id="Europe/Vilnius")
# Everyday Lithuanian words that must not show on an English screen (names and Vilnius places may).
LT_WORDS = re.compile(
    r"\b(Šiandien|Kalendorius|Pirkiniai|Darbai|Kur visi|Paimti|paims|Pridėti|Atšaukti|Laukia|tšk\.|Kišenpinigiai|"
    r"Šeima|Suaugę|Vaikai|Labas|Niekas|nėra|Klausiame|įdėjo|lapel|Prisijungti|Sukurti)\b"
)


def shot(page, name):
    if SHOTS:
        page.screenshot(path=f"{SHOTS}/{name}.png")


def no_lithuanian(page, where):
    text = page.locator("body").inner_text()
    found = sorted(set(LT_WORDS.findall(text)))
    assert not found, f"Lithuanian on the English {where} screen: {found}"


with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []

    # An English phone: the app starts in English.
    en = b.new_context(**PHONE, locale="en-GB")
    page = en.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE)
    expect(page.get_by_role("button", name="Create a family")).to_be_visible()
    shot(page, "en-welcome")

    # Switch to Lithuanian and back, before signing up.
    page.get_by_role("button", name="Lietuvių").click()
    expect(page.get_by_role("button", name="Sukurti šeimą")).to_be_visible()
    page.get_by_role("button", name="English").click()
    expect(page.get_by_role("button", name="Create a family")).to_be_visible()

    page.get_by_role("button", name="Create a family").click()
    expect(page.get_by_role("heading", name="New family")).to_be_visible()
    shot(page, "en-create")
    page.get_by_role("button", name="Back").click()
    page.get_by_role("button", name="Try it with a sample family").click()
    expect(page.get_by_role("heading", name=re.compile("Welcome to"))).to_be_visible()
    page.get_by_role("button", name=re.compile("^Mom")).click()
    expect(page.get_by_role("heading", name="Hi, Mom")).to_be_visible()
    no_lithuanian(page, "today")
    shot(page, "en-today")

    nav = page.get_by_role("navigation")
    for tab, heading, name in [
        ("Calendar", "Calendar", "calendar"),
        ("Shopping", "Shopping", "shopping"),
        ("Chores", "Chores", "chores"),
    ]:
        nav.get_by_role("button", name=tab).click()
        expect(page.get_by_role("heading", name=heading, exact=True)).to_be_visible()
        no_lithuanian(page, name)
        shot(page, "en-" + name)

    nav.get_by_role("button", name="Today").click()
    page.get_by_role("button", name=re.compile("Who picks up")).click()
    expect(page.get_by_role("heading", name="Who picks up?")).to_be_visible()
    no_lithuanian(page, "pickups")
    page.get_by_role("button", name="Add a pickup").click()
    expect(page.get_by_text("From where?")).to_be_visible()
    no_lithuanian(page, "add pickup")
    shot(page, "en-pickups")
    page.get_by_role("button", name="Cancel").click()

    page.get_by_role("button", name=re.compile("Open family")).click()
    expect(page.get_by_role("heading", name="Family", exact=True)).to_be_visible()
    no_lithuanian(page, "family")
    shot(page, "en-family")

    # A Lithuanian phone (here a second tab) in the same family writes to the shopping list; the English phone reads it in English.
    lt_page = en.new_page()
    lt_page.add_init_script("localStorage.setItem('homeloop-lang', 'lt')")
    lt_page.goto(BASE)
    expect(lt_page.get_by_role("heading", name="Labas, Mom")).to_be_visible()  # same browser, so already Mom
    lt_page.get_by_role("navigation").get_by_role("button", name="Pirkiniai").click()
    lt_page.get_by_label("Naujas pirkinys").fill("sviestas")
    lt_page.get_by_role("button", name="Įdėti").click()
    expect(lt_page.get_by_text("Sviestas")).to_be_visible()
    page.bring_to_front()
    page.get_by_role("navigation").get_by_role("button", name="Today").click()
    expect(page.locator(".feed")).to_contain_text("Mom added to shopping: sviestas.")

    # Switching language in Family settings changes the whole app at once.
    page.get_by_role("button", name=re.compile("Open family")).click()
    page.get_by_role("button", name="Lietuvių").click()
    expect(page.get_by_role("heading", name="Šeima", exact=True)).to_be_visible()
    page.get_by_role("navigation").get_by_role("button", name="Šiandien").click()
    expect(page.locator(".feed")).to_contain_text("Mom įdėjo į pirkinius: sviestas.")

    assert not errors, errors
    print("ALL GOOD")
    b.close()
