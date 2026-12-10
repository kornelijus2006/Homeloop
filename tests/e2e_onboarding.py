"""
A real family signs up: Tėtis creates the family, Mama joins with the code.

  python3 tests/e2e_onboarding.py [base_url]
"""
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
PHONE = dict(viewport={"width": 390, "height": 844}, locale="lt-LT", timezone_id="Europe/Vilnius")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(**PHONE)
    errors = []

    tetis = ctx.new_page()
    tetis.on("pageerror", lambda e: errors.append(str(e)))
    tetis.goto(BASE)
    tetis.get_by_role("button", name="Sukurti šeimą").click()
    tetis.get_by_label("Šeimos pavadinimas").fill("Sinkevičių šeima")
    tetis.get_by_label("Tavo vardas").fill("Tėtis")
    tetis.get_by_role("button", name="Sukurti šeimą").click()
    expect(tetis.get_by_role("heading", name="Labas, Tėtis")).to_be_visible()
    code = tetis.locator(".invite .code").inner_text().strip()
    assert re.fullmatch(r"[0-9A-Z]{6}", code), code
    tetis.screenshot(path="/tmp/homeloop-shots/11-new-family.png")
    print("OK Tėtis created the family, code", code)

    # Mama's phone (a new tab acts as a separate device in test mode): join with the code, type her name
    mama = ctx.new_page()
    mama.on("pageerror", lambda e: errors.append(str(e)))
    mama.goto(BASE.split("?")[0] + "?local&kodas=" + code)
    # This test browser remembers the family already; a real new phone starts at the code screen
    if mama.get_by_role("heading", name="Prisijungti prie šeimos").count():
        mama.get_by_role("button", name="Toliau").click()
    else:
        mama.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
        mama.get_by_role("button", name=re.compile("^Aš ne")).click()
    expect(mama.get_by_role("heading", name=re.compile("Sinkevičių šeima"))).to_be_visible()
    if mama.get_by_role("button", name="Manęs sąraše nėra").count():
        mama.get_by_role("button", name="Manęs sąraše nėra").click()
    mama.get_by_label("Tavo vardas").fill("Mama")
    mama.get_by_role("button", name="Prisijungti").click()
    expect(mama.get_by_role("heading", name="Labas, Mama")).to_be_visible()
    print("OK Mama joined with the code")

    # Both see each other; the invite card is gone
    tetis.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
    expect(tetis.locator(".member", has_text="Mama")).to_be_visible(timeout=10_000)
    tetis.get_by_role("navigation").get_by_role("button", name="Šiandien").click()
    expect(tetis.locator(".invite")).to_have_count(0, timeout=10_000)
    print("OK Tėtis sees Mama, invite card gone")

    assert not errors, errors
    print("ALL GOOD")
    b.close()
