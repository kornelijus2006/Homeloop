"""
More demo scenes for the pitch video, same family as record.py (Tėtis, Mama, Lukas, Gabija):
  A. nobody answers for 10 minutes: the next adult is asked; nobody can: the alarm
  B. a place without an address: every adult is asked at once
  C. the reminder an hour before, for whoever agreed
  D. unassigned chores shared out fairly
  E. Mama's list from Viber pasted, a paper list scanned; Tėtis in the shop ticks things off

  python3 tests/demo/record_more.py [base_url] [out_dir]

Time jumps (10 minutes, an hour) use the browser's fake clock, so the video doesn't wait.
"""
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from record import FONT_CSS, PAUSE, as_person, beat, typed  # noqa: E402  (record.py only runs its recording under __main__)

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/homeloop-demo/more"
TZ = ZoneInfo("Europe/Vilnius")
os.makedirs(OUT, exist_ok=True)


def family_seed(now_iso: str) -> str:
    """The family as record.py leaves it, written straight into this browser's local storage."""
    fid = "f-demo"
    people = [
        ("m-tetis", "Tėtis", "parent", "#e4572e", 54.6839, 25.2860, "Senamiestis"),
        ("m-mama", "Mama", "parent", "#2f5fd0", 54.7320, 25.2280, "Pašilaičiai"),
        ("m-lukas", "Lukas", "child", "#7a4fb8", 54.7085, 25.2995, "Mokykla"),
        ("m-gabija", "Gabija", "child", "#d63c78", 54.6822, 25.2872, "Dailės būrelis"),
    ]
    db = {
        "families": [{"id": fid, "name": "Mūsų šeima", "code": "VB7SO1", "clock_offset_min": 0, "payout_points": 100, "payout_eur": 10}],
        "members": [
            {"id": i, "family_id": fid, "name": n, "role": r, "color": c, "lat": la, "lng": ln, "loc_label": lab,
             "loc_at": now_iso, "accuracy": 15, "points": 10 if n == "Lukas" else 0, "user_id": None}
            for i, n, r, c, la, ln, lab in people
        ],
        "pickups": [], "chores": [], "events": [], "payouts": [], "activity": [],
        "items": [
            {"id": "i1", "family_id": fid, "name": "Duona", "done": False, "added_by": "m-tetis", "created_at": now_iso},
            {"id": "i2", "family_id": fid, "name": "Obuoliai", "done": False, "added_by": "m-tetis", "created_at": now_iso},
        ],
        "notes": [{"id": "n1", "family_id": fid, "text": "Penktadienį tėvų susirinkimas 18:00", "color": "#ffd84d", "author": "m-mama", "created_at": now_iso}],
    }
    return f"""
      if (!localStorage.getItem('demo-seeded')) {{
        localStorage.setItem('demo-seeded', '1')
        localStorage.setItem('homeloop-local-db', {json.dumps(json.dumps(db, ensure_ascii=False))})
        localStorage.setItem('homeloop-local-family', 'f-demo')
        localStorage.setItem('homeloop-lang', 'lt')
      }}
    """


def paper_list(path):
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (900, 700), (246, 242, 230))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 56)
    for i, line in enumerate(["Sviestas", "Kiaušiniai", "Bananai", "Ryžiai"]):
        d.text((90, 80 + i * 140), line, fill=(30, 34, 52), font=font)
    img.save(path)


def add_pickup(page, child, place_text, when, as_typed=False):
    page.get_by_role("button", name="Pridėti paėmimą").click()
    page.get_by_label("Ką paimti?").select_option(label=child)
    beat(page, 0.4)
    combo = page.get_by_role("combobox", name=re.compile("Iš kur"))
    if as_typed:
        typed(combo, place_text)
        beat(page, 0.6)
        page.locator(".suggest li.as-typed button").click()
    else:
        combo.click()
        beat(page, 0.5)
        page.locator(".suggest li:not(.as-typed) button", has_text=place_text).click()
    page.get_by_label("Diena").fill(when.strftime("%Y-%m-%d"))
    page.get_by_label("Laikas").fill(when.strftime("%H:%M"))
    beat(page, 0.6)
    page.get_by_role("button", name="Pridėti", exact=True).click()


if __name__ == "__main__":
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"])
        ctx = b.new_context(
            viewport={"width": 780, "height": 1688}, device_scale_factor=1, locale="lt-LT", timezone_id="Europe/Vilnius",
            record_video_dir=OUT, record_video_size={"width": 780, "height": 1688},
        )
        ctx.add_init_script("document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'html { zoom: 2 } .test-only, .push-unsupported, h3.group:has(+ .push-unsupported), h3.group:has(+ .test-only) { display: none !important }'; document.head.appendChild(st) })")
        afternoon = datetime.now(TZ).replace(hour=16, minute=5, second=0, microsecond=0)
        ctx.clock.install(time=afternoon)
        ctx.clock.resume()
        ctx.add_init_script(family_seed(afternoon.isoformat()))
        ctx.route(re.compile(r"https://fonts\.googleapis\.com/.*"), lambda r: r.fulfill(status=200, content_type="text/css", body=FONT_CSS))
        ctx.route(re.compile(r"https://nominatim\.openstreetmap\.org/search.*"), lambda r: r.fulfill(status=200, content_type="application/json", body="[]"))
        errors, started, scenes = [], {}, []
        offset = timedelta(0)  # how far the fake clock has been moved ahead

        def phone(name):
            page = ctx.new_page()
            started[name] = time.time()
            page.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
            page.add_init_script(as_person(name))
            page.goto(BASE)
            return page

        def now_app():
            return afternoon + timedelta(seconds=time.time() - t0) + offset

        class Scene:
            def __init__(self, title, left, right):
                self.s = dict(title=title, left=left, right=right)

            def __enter__(self):
                self.s["start"] = time.time()

            def __exit__(self, *a):
                self.s["end"] = time.time()
                scenes.append(self.s)

        t0 = time.time()
        tetis, mama = phone("Tėtis"), phone("Mama")
        for pg, who in ((tetis, "Tėtis"), (mama, "Mama")):
            expect(pg.get_by_role("heading", name=f"Labas, {who}")).to_be_visible()

        # ---------- A. Nobody answers: the next adult, then the alarm ----------
        with Scene("Tėtis neatsako 10 min. – klausiama Mamos, tada aliarmas", "Tėtis", "Mama"):
            mama.get_by_role("button", name=re.compile("^Kas paims")).click()
            beat(mama)
            add_pickup(mama, "Gabija", "Dailės būrelis", now_app() + timedelta(minutes=50))
            sheet = tetis.get_by_role("dialog")
            expect(sheet).to_contain_text("Ar gali paimti Gabiją?", timeout=15_000)
            beat(tetis, 2.5)
            # Tėtis is driving and doesn't answer: 10 minutes pass
            ctx.clock.fast_forward("10:30")
            offset += timedelta(minutes=10, seconds=30)
            msheet = mama.get_by_role("dialog")
            expect(msheet).to_contain_text("Ar gali paimti Gabiją?", timeout=15_000)
            beat(mama, 2.5)
            msheet.get_by_role("button", name="Negaliu").click()
            expect(mama.get_by_role("alertdialog")).to_contain_text("Niekas nepaims", timeout=15_000)
            expect(tetis.get_by_role("alertdialog")).to_contain_text("Niekas nepaims", timeout=15_000)
            beat(mama, 3.0)
            tetis.get_by_role("alertdialog").get_by_role("button", name="Aš paimsiu").click()
            expect(mama.locator("article.ticket", has_text="Dailės būrelis")).to_contain_text("Paims Tėtis", timeout=10_000)
            beat(mama, 2.0)

        # ---------- B. A place without an address: every adult at once ----------
        with Scene("Vieta be adreso („pas močiutę“) – klausiami visi suaugę", "Mama", "Tėtis"):
            add_pickup(mama, "Lukas", "pas močiutę", now_app() + timedelta(minutes=45), as_typed=True)
            for pg in (mama, tetis):
                expect(pg.get_by_role("dialog")).to_contain_text("Ar gali paimti Luką?", timeout=15_000)
            beat(tetis, 3.0)
            mama.get_by_role("dialog").get_by_role("button", name="Taip, paimsiu").click()
            expect(tetis.get_by_role("dialog")).to_have_count(0, timeout=10_000)
            beat(tetis, 2.0)

        # ---------- C. The reminder an hour before ----------
        with Scene("Priminimas valandą prieš tam, kas sutiko paimti", "Mama", "Tėtis"):
            later = now_app() + timedelta(hours=2, minutes=10)
            add_pickup(mama, "Lukas", "Krepšinio treniruotė", later)
            ticket = tetis.locator("article.ticket", has_text="Krepšinio treniruotė")
            tetis.get_by_role("navigation").get_by_role("button", name="Šiandien").click()
            tetis.get_by_role("button", name=re.compile("^Kas paims")).click()
            expect(ticket).to_be_visible(timeout=10_000)
            beat(tetis, 1.2)
            ticket.get_by_role("button", name="Aš paimsiu").click()
            beat(tetis, 1.5)
            # An hour and a bit later
            ctx.clock.fast_forward("01:12:00")
            offset += timedelta(hours=1, minutes=12)
            expect(tetis.get_by_role("dialog")).to_contain_text("Nepamiršk", timeout=15_000)
            beat(tetis, 3.5)
            tetis.get_by_role("dialog").get_by_role("button", name="Gerai, paimsiu").click()
            beat(tetis, 1.0)

        # ---------- D. Chores nobody took: shared out fairly ----------
        lukas = phone("Lukas")
        expect(lukas.get_by_role("heading", name="Labas, Lukas")).to_be_visible()
        lukas.get_by_role("navigation").get_by_role("button", name="Darbai").click()
        with Scene("Niekam nepaskirti darbai – Homeloop paskirsto teisingai", "Mama", "Lukas"):
            mama.get_by_role("navigation").get_by_role("button", name="Darbai").click()
            beat(mama)
            for title in ("Išplauti indus", "Palaistyti gėles", "Susitvarkyti kambarį"):
                mama.get_by_role("button", name="Pridėti darbą").click()
                typed(mama.get_by_label("Ką reikia padaryti?"), title)
                mama.get_by_role("button", name="Pridėti", exact=True).click()
                beat(mama, 0.6)
            mama.get_by_label("Tarp ko skirstyti").select_option("kids")
            beat(mama, 0.8)
            mama.get_by_role("button", name="Paskirstyti teisingai").click()
            expect(lukas.locator(".item.chore").first).to_be_visible(timeout=10_000)
            beat(lukas, 3.0)

        # ---------- E. A list from Viber and a paper list, into one shared list ----------
        photo = f"{OUT}/paper-list.png"
        paper_list(photo)
        tetis.get_by_role("navigation").get_by_role("button", name="Pirkiniai").click()
        with Scene("Sąrašas iš Viber ir popierinis sąrašas – į vieną bendrą", "Mama", "Tėtis"):
            mama.get_by_role("navigation").get_by_role("button", name="Pirkiniai").click()
            beat(mama)
            mama.get_by_role("button", name="Įklijuoti sąrašą").click()
            beat(mama, 0.6)
            mama.get_by_label("Sąrašo tekstas").fill("[2026-12-14 15:40] Mama: pienas, varškė\n- pomidorai\n- kava 2 vnt\n✓ duona")
            beat(mama, 1.5)
            mama.get_by_role("button", name="Peržiūrėti prekes").click()
            beat(mama, 2.5)
            mama.get_by_role("button", name=re.compile(r"^Pridėti \d")).click()
            expect(tetis.locator(".item", has_text="Varškė")).to_be_visible(timeout=10_000)
            beat(mama, 1.2)
            mama.locator('input[type="file"][accept="image/*"]').set_input_files(photo)
            expect(mama.locator(".review li").first).to_be_visible(timeout=90_000)
            beat(mama, 2.5)
            mama.get_by_role("button", name=re.compile(r"^Pridėti \d")).click()
            expect(tetis.locator(".item", has_text="Kiaušiniai")).to_be_visible(timeout=10_000)
            beat(tetis, 1.0)
            for name in ("Varškė", "Kiaušiniai", "Pomidorai"):
                tetis.get_by_role("button", name=f"Nupirkta: {name}").click()
                beat(tetis, 0.8)
            beat(mama, 2.0)

        paths = {n: pg.video.path() for n, pg in (("Tėtis", tetis), ("Mama", mama), ("Lukas", lukas))}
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
