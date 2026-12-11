"""
Records the Homeloop demo for the pitch video: a family of four (Tėtis, Mama, Lukas, Gabija)
goes through every feature, two phones on screen at a time.

  python3 tests/demo/record.py [base_url] [out_dir]

Writes one video per phone plus scenes.json (which two phones, from when to when).
tests/demo/compose.py then cuts and stacks them into demo.mp4.
"""
import base64
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/homeloop-demo"
FONTS = "/tmp/fontsrc/node_modules/@fontsource/onest/files"
TZ = ZoneInfo("Europe/Vilnius")
os.makedirs(OUT, exist_ok=True)

# The app loads its font (Onest) from Google Fonts, which this machine can't reach: serve it locally.
faces = []
for w in (400, 500, 600, 700, 800):
    for sub, rng in (("latin", "U+0000-00FF"), ("latin-ext", "U+0100-024F")):
        data = base64.b64encode(open(f"{FONTS}/onest-{sub}-{w}-normal.woff2", "rb").read()).decode()
        faces.append(
            f"@font-face{{font-family:'Onest';font-weight:{w};font-display:block;"
            f"src:url(data:font/woff2;base64,{data}) format('woff2');unicode-range:{rng};}}"
        )
FONT_CSS = "\n".join(faces)

PAUSE = 1.1  # seconds between steps, so viewers can follow


def beat(page, s=PAUSE):
    page.wait_for_timeout(int(s * 1000))


def typed(locator, text):
    locator.click()
    locator.press_sequentially(text, delay=70)


def as_person(name):
    """Before the app loads in this tab, say who uses this phone (each tab is one family member's phone)."""
    return f"""
      (() => {{
        if (sessionStorage.getItem('demo-who')) return
        sessionStorage.setItem('demo-who', {json.dumps(name)})
        try {{
          const fid = localStorage.getItem('homeloop-local-family')
          const db = JSON.parse(localStorage.getItem('homeloop-local-db') || '{{}}')
          const m = (db.members || []).find(x => x.family_id === fid && x.name === {json.dumps(name)})
          if (m) sessionStorage.setItem('homeloop-me-' + fid, m.id)
        }} catch (e) {{}}
      }})()
    """


def edit_db(page, js):
    """Changes stored data directly (positions, points) and tells every open tab."""
    page.evaluate(
        """(js) => {
          const db = JSON.parse(localStorage.getItem('homeloop-local-db'))
          new Function('db', js)(db)
          localStorage.setItem('homeloop-local-db', JSON.stringify(db))
          new BroadcastChannel('homeloop').postMessage('change')
        }""",
        js,
    )


if __name__ == "__main__":
    with sync_playwright() as p:
        # Every phone keeps running at full speed, as real phones would (no background-tab throttling).
        b = p.chromium.launch(args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"])
        # A 390x844 phone drawn at 2x (the page is zoomed), so the video is sharp.
        ctx = b.new_context(
            viewport={"width": 780, "height": 1688},
            device_scale_factor=1,
            locale="lt-LT",
            timezone_id="Europe/Vilnius",
            record_video_dir=OUT,
            record_video_size={"width": 780, "height": 1688},
        )
        ctx.add_init_script("document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'html { zoom: 2 } .test-only, .push-unsupported, h3.group:has(+ .push-unsupported), h3.group:has(+ .test-only) { display: none !important }'; document.head.appendChild(st) })")
        # Recorded as if on a weekday afternoon, so the times on screen look like a real school day.
        afternoon = datetime.now(TZ).replace(hour=16, minute=5, second=0, microsecond=0)
        ctx.clock.install(time=afternoon)
        ctx.clock.resume()
        ctx.route(re.compile(r"https://fonts\.googleapis\.com/.*"), lambda r: r.fulfill(status=200, content_type="text/css", body=FONT_CSS))
        ctx.route(re.compile(r"https://nominatim\.openstreetmap\.org/search.*"), lambda r: r.fulfill(status=200, content_type="application/json", body="[]"))
        errors = []
        t_start = time.time()
        started = {}
        scenes = []

        def phone(name, first_visit_fresh=False):
            page = ctx.new_page()
            started[name] = time.time()
            page.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
            if first_visit_fresh:
                # This phone has never opened Homeloop: no family on it yet.
                page.add_init_script("if (!sessionStorage.getItem('demo-fresh')) { sessionStorage.setItem('demo-fresh','1'); localStorage.removeItem('homeloop-local-family'); Object.keys(localStorage).filter(k => k.startsWith('homeloop-me-')).forEach(k => localStorage.removeItem(k)) }")
            page.add_init_script(as_person(name))
            page.goto(BASE)
            return page

        class Scene:
            def __init__(self, title, left, right):
                self.s = dict(title=title, left=left, right=right)

            def __enter__(self):
                self.s["start"] = time.time()
                return self

            def __exit__(self, *a):
                self.s["end"] = time.time()
                scenes.append(self.s)

        # ---------- 1. Tėtis creates the family, Mama joins with the code ----------
        tetis = phone("Tėtis")
        mama = phone("Mama", first_visit_fresh=True)
        with Scene("Tėtis sukuria šeimą, Mama prisijungia su kodu", "Tėtis", "Mama"):
            beat(tetis, 1.5)
            tetis.get_by_role("button", name=re.compile("^Sukurti šeimą")).click()
            beat(tetis)
            typed(tetis.get_by_label("Šeimos pavadinimas"), "Mūsų šeima")
            typed(tetis.get_by_label("Tavo vardas"), "Tėtis")
            beat(tetis, 0.6)
            tetis.get_by_role("button", name="Sukurti šeimą").click()
            expect(tetis.get_by_role("heading", name="Labas, Tėtis")).to_be_visible()
            beat(tetis)
            tetis.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
            code = tetis.get_by_label("Šeimos kodas").inner_text().strip()
            beat(tetis, 1.6)

            # Mama's phone: opened Homeloop for the first time, no family on it yet
            mama.get_by_role("button", name=re.compile("^Turiu šeimos kodą")).click()
            beat(mama, 0.6)
            typed(mama.get_by_label("Šeimos kodas"), code)
            beat(mama, 0.6)
            # (In this recording all phones are tabs of one browser: forget who used it last.)
            mama.evaluate("Object.keys(localStorage).filter(k => k.startsWith('homeloop-me-')).forEach(k => localStorage.removeItem(k))")
            mama.get_by_role("button", name="Toliau").click()
            beat(mama)
            mama.get_by_role("button", name="Manęs sąraše nėra").click()
            typed(mama.get_by_label("Tavo vardas"), "Mama")
            beat(mama, 0.5)
            mama.get_by_role("button", name="Prisijungti").click()
            expect(mama.get_by_role("heading", name="Labas, Mama")).to_be_visible()
            beat(mama)

            # Tėtis adds the children
            for kid in ("Lukas", "Gabija"):
                tetis.get_by_role("button", name="Pridėti šeimos narį").click()
                typed(tetis.get_by_label("Vardas"), kid)
                beat(tetis, 0.4)
                tetis.get_by_role("button", name="Pridėti", exact=True).click()
                beat(tetis, 0.8)
            expect(tetis.get_by_text("Gabija")).to_be_visible()
            beat(tetis, 1.5)

        # Where everyone is right now (live GPS isn't available in this recording, so set it like phones would)
        edit_db(
            tetis,
            """
            const at = { 'Tėtis': [54.6839, 25.2860, 'Senamiestis'], 'Mama': [54.7320, 25.2280, 'Pašilaičiai'],
                         'Lukas': [54.7085, 25.2995, 'Mokykla'], 'Gabija': [54.6820, 25.2870, 'Dailės būrelis'] }
            for (const m of db.members) if (at[m.name]) {
              m.lat = at[m.name][0]; m.lng = at[m.name][1]; m.loc_label = at[m.name][2]; m.loc_at = new Date().toISOString(); m.accuracy = 15
            }
            """,
        )

        # ---------- 2. Fridge note + shopping list, live on both phones ----------
        tetis.get_by_role("navigation").get_by_role("button", name="Šiandien").click()
        with Scene("Lapeliai ir pirkiniai – gyvai visuose telefonuose", "Mama", "Tėtis"):
            beat(mama)
            typed(mama.get_by_label("Naujas lapelis"), "Penktadienį tėvų susirinkimas 18:00")
            mama.get_by_role("button", name="Priklijuoti").click()
            beat(mama, 1.8)
            tetis.get_by_role("navigation").get_by_role("button", name="Pirkiniai").click()
            mama.get_by_role("navigation").get_by_role("button", name="Pirkiniai").click()
            beat(tetis, 0.6)
            for item in ("pienas", "duona", "obuoliai"):
                typed(tetis.get_by_label("Naujas pirkinys"), item)
                tetis.get_by_role("button", name="Įdėti").click()
                beat(tetis, 0.7)
            beat(mama, 1.0)
            mama.get_by_role("button", name="Nupirkta: Pienas").click()
            beat(mama, 2.0)

        # ---------- 3. Calendar ----------
        with Scene("Bendras kalendorius", "Mama", "Tėtis"):
            mama.get_by_role("navigation").get_by_role("button", name="Kalendorius").click()
            tetis.get_by_role("navigation").get_by_role("button", name="Kalendorius").click()
            beat(mama)
            mama.get_by_role("button", name="Pridėti įvykį").click()
            typed(mama.get_by_label("Kas vyks?"), "Luko krepšinio rungtynės")
            mama.get_by_label("Laikas").fill("18:30")
            mama.locator(".who-pick").get_by_role("button", name="Lukas").click()
            beat(mama, 0.6)
            mama.get_by_role("button", name="Pridėti", exact=True).click()
            tetis.wait_for_timeout(1500)
            expect(tetis.locator(".event", has_text="krepšinio rungtynės")).to_be_visible()
            beat(tetis, 2.2)

        # ---------- 4. Who picks up: Homeloop asks the nearest adult ----------
        in50 = afternoon + timedelta(seconds=time.time() - t_start, minutes=50)
        with Scene("Kas paims? Homeloop klausia arčiausiai esančio", "Mama", "Tėtis"):
            mama.get_by_role("navigation").get_by_role("button", name="Šiandien").click()
            tetis.get_by_role("navigation").get_by_role("button", name="Šiandien").click()
            beat(mama)
            mama.get_by_role("button", name=re.compile("^Kas paims")).click()
            beat(mama, 0.6)
            mama.get_by_role("button", name="Pridėti paėmimą").click()
            mama.get_by_label("Ką paimti?").select_option(label="Gabija")
            beat(mama, 0.5)
            combo = mama.get_by_role("combobox", name=re.compile("Iš kur"))
            combo.click()
            beat(mama, 0.6)
            mama.locator(".suggest li:not(.as-typed) button", has_text="Dailės būrelis").click()
            mama.get_by_label("Diena").fill(in50.strftime("%Y-%m-%d"))
            mama.get_by_label("Laikas").fill(in50.strftime("%H:%M"))
            beat(mama, 0.8)
            mama.get_by_role("button", name="Pridėti", exact=True).click()
            # Less than an hour left and nobody took it: Tėtis is nearest, so he is asked
            sheet = tetis.get_by_role("dialog")
            expect(sheet).to_contain_text("Ar gali paimti Gabiją?", timeout=15_000)
            beat(tetis, 3.0)
            sheet.get_by_role("button", name="Taip, paimsiu").click()
            expect(mama.locator("article.ticket", has_text="Dailės būrelis")).to_contain_text("Paims Tėtis", timeout=10_000)
            beat(mama, 2.5)

        # ---------- 5. A child asks to be picked up ----------
        lukas = phone("Lukas")
        expect(lukas.get_by_role("heading", name="Labas, Lukas")).to_be_visible()
        with Scene("Vaikas pats paprašo, kad jį paimtų", "Lukas", "Mama"):
            beat(lukas)
            lukas.get_by_role("button", name=re.compile("^Kas paims")).click()
            beat(lukas, 0.6)
            lukas.get_by_role("button", name="Paprašyti, kad paimtų").click()
            lukas.get_by_role("combobox", name=re.compile("Iš kur")).click()
            beat(lukas, 0.5)
            lukas.locator(".suggest li:not(.as-typed) button", has_text="Krepšinio treniruotė").click()
            later = afternoon + timedelta(hours=3)
            lukas.get_by_label("Diena").fill(later.strftime("%Y-%m-%d"))
            lukas.get_by_label("Laikas").fill(later.strftime("%H:00"))
            beat(lukas, 0.6)
            lukas.get_by_role("button", name="Prašyti paimti").click()
            ticket = mama.locator("article.ticket", has_text="Krepšinio treniruotė")
            expect(ticket).to_be_visible(timeout=10_000)
            beat(mama, 1.5)
            ticket.get_by_role("button", name="Aš paimsiu").click()
            expect(lukas.locator("article.ticket", has_text="Krepšinio treniruotė")).to_contain_text("Paims Mama", timeout=10_000)
            beat(lukas, 2.2)

        # ---------- 6. Chores: the child says done, a parent approves, points ----------
        with Scene("Darbai: vaikas pažymi, tėvai patvirtina, taškai", "Mama", "Lukas"):
            mama.get_by_role("navigation").get_by_role("button", name="Darbai").click()
            lukas.get_by_role("navigation").get_by_role("button", name="Darbai").click()
            beat(mama)
            mama.get_by_role("button", name="Pridėti darbą").click()
            typed(mama.get_by_label("Ką reikia padaryti?"), "Išnešti šiukšles")
            mama.get_by_label("Taškai").select_option("10")
            mama.get_by_label("Kas atsakingas?").select_option(label="Lukas")
            beat(mama, 0.6)
            mama.get_by_role("button", name="Pridėti", exact=True).click()
            row = lukas.locator(".item.chore", has_text="Išnešti šiukšles")
            expect(row).to_be_visible(timeout=10_000)
            beat(lukas, 1.2)
            row.get_by_role("button", name="Atlikta: Išnešti šiukšles").click()
            expect(row).to_contain_text("Laukia tėvų patvirtinimo")
            check = mama.locator(".check-row", has_text="Išnešti šiukšles")
            expect(check).to_be_visible(timeout=10_000)
            beat(mama, 1.8)
            check.get_by_role("button", name="Patvirtinti").click()
            expect(lukas.locator(".my-money")).to_contain_text("10", timeout=10_000)
            beat(lukas, 2.2)

        # ---------- 7. Pocket money ----------
        edit_db(mama, "for (const m of db.members) if (m.name === 'Gabija') m.points = 110")
        gabija = phone("Gabija")
        gabija.get_by_role("navigation").get_by_role("button", name="Darbai").click()
        with Scene("Kišenpinigiai: 100 taškų = 10 €", "Gabija", "Mama"):
            beat(gabija, 1.5)
            gabija.get_by_role("button", name=re.compile("^Prašyti")).click()
            req = mama.locator(".request", has_text="Gabija")
            expect(req).to_be_visible(timeout=10_000)
            beat(mama, 1.8)
            req.get_by_role("button", name="Išmokėjau").click()
            expect(gabija.locator(".my-money")).to_contain_text("10", timeout=10_000)
            beat(gabija, 2.2)

        # ---------- 8. Family screen and language ----------
        with Scene("Šeima, pranešimai ir kalba", "Mama", "Tėtis"):
            mama.get_by_role("button", name=re.compile("Atidaryti šeimą")).click()
            beat(mama, 1.5)
            mama.mouse.wheel(0, 700)
            beat(mama, 1.5)
            mama.get_by_role("button", name="English").click()
            beat(mama, 1.2)
            mama.get_by_role("navigation").get_by_role("button", name="Today").click()
            expect(mama.get_by_role("heading", name="Hi, Mama")).to_be_visible()
            beat(mama, 2.5)

        paths = {}
        for name, page in (("Tėtis", tetis), ("Mama", mama), ("Lukas", lukas), ("Gabija", gabija)):
            paths[name] = page.video.path()
        ctx.close()
        b.close()
        for s in scenes:
            for side in ("left", "right"):
                s[side + "_file"] = paths[s[side]]
                s[side + "_from"] = s["start"] - started[s[side]]
            s["length"] = s["end"] - s["start"]
        json.dump(scenes, open(f"{OUT}/scenes.json", "w"), ensure_ascii=False, indent=2)
        assert not errors, errors
        print("RECORDED", len(scenes), "scenes,", round(sum(s["length"] for s in scenes)), "s")
