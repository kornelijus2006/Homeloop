"""
A child's "done" needs a parent's check before points are given.

  python3 tests/e2e_chore_approval.py [base_url]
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

    row = lukas.locator(".item.chore", has_text="Išnešti šiukšles")
    row.get_by_role("button", name="Atlikta: Išnešti šiukšles").click()
    expect(row).to_contain_text("Laukia tėvų patvirtinimo")
    expect(lukas.locator(".my-money")).to_contain_text("120")  # no points yet
    lukas.screenshot(path="/tmp/homeloop-shots/14-kid-waits.png")
    print("OK Lukas marked it; waits for a parent, no points yet")

    mama = ctx.new_page()
    mama.on("pageerror", lambda e: errors.append(str(e)))
    mama.goto(BASE)
    mama.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
    mama.get_by_role("button", name=re.compile("^Aš ne")).click()
    mama.get_by_role("button", name="Mama").click()
    mama.get_by_role("navigation").get_by_role("button", name="Darbai").click()
    check = mama.locator(".check-row", has_text="Išnešti šiukšles")
    expect(check).to_contain_text("Lukas sako: atlikta")
    mama.screenshot(path="/tmp/homeloop-shots/15-parent-checks.png")
    check.get_by_role("button", name="Patvirtinti").click()
    expect(mama.locator(".check-row")).to_have_count(0, timeout=10_000)
    expect(lukas.locator(".my-money")).to_contain_text("125", timeout=10_000)
    print("OK Mama approved; Lukas got +5")

    # A second claim that Mama rejects goes back to Lukas without points
    lukas.get_by_role("button", name="Atlikta: Išplauti indus").click()
    mama.locator(".check-row", has_text="Išplauti indus").get_by_role("button", name="Neatlikta").click()
    expect(lukas.get_by_role("button", name="Atlikta: Išplauti indus")).to_be_visible(timeout=10_000)
    expect(lukas.locator(".my-money")).to_contain_text("125")
    print("OK rejected claim goes back, no points")

    assert not errors, errors
    print("ALL GOOD")
    b.close()
