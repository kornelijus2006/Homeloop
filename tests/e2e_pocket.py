"""
Pocket money: 100 points = 10 €. Lukas (120 points) asks, Mama pays, Lukas has 20 points left.

  python3 tests/e2e_pocket.py [base_url]
"""
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="lt-LT", timezone_id="Europe/Vilnius")
    errors = []
    lukas = ctx.new_page()
    lukas.on("pageerror", lambda e: errors.append(str(e)))
    lukas.goto(BASE)
    lukas.get_by_role("button", name="Išbandyti su pavyzdine šeima").click()
    lukas.get_by_role("button", name="Lukas").click()
    lukas.get_by_role("navigation").get_by_role("button", name="Darbai").click()
    expect(lukas.locator(".my-money")).to_contain_text("120")
    expect(lukas.locator(".my-money")).to_contain_text("12 €")
    lukas.get_by_role("button", name="Prašyti 10 €").click()
    expect(lukas.locator(".waiting")).to_contain_text("10 €")
    expect(lukas.get_by_role("button", name="Prašyti 10 €")).to_have_count(0)
    lukas.screenshot(path="/tmp/homeloop-shots/12-pocket-kid.png")
    print("OK Lukas asked for 10 €; can't ask twice")

    mama = ctx.new_page()
    mama.on("pageerror", lambda e: errors.append(str(e)))
    mama.goto(BASE)
    mama.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
    mama.get_by_role("button", name=re.compile("^Aš ne")).click()
    mama.get_by_role("button", name="Mama").click()
    mama.get_by_role("navigation").get_by_role("button", name="Darbai").click()
    req = mama.locator(".request", has_text="Lukas")
    expect(req).to_contain_text("10 €")
    mama.screenshot(path="/tmp/homeloop-shots/13-pocket-parent.png")
    req.get_by_role("button", name="Išmokėjau").click()
    expect(mama.locator(".request")).to_have_count(0, timeout=10_000)
    expect(lukas.locator(".my-money")).to_contain_text("20", timeout=10_000)
    expect(lukas.locator(".waiting")).to_have_count(0)
    print("OK Mama paid; Lukas has 20 points left")

    assert not errors, errors
    print("ALL GOOD")
    b.close()
