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
from record_en import FONT_CSS, PAUSE, as_person, beat, typed  # noqa: E402  (record.py only runs its recording under __main__)

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5173/?local"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/homeloop-demo-en/more"
TZ = ZoneInfo("Europe/Vilnius")
os.makedirs(OUT, exist_ok=True)


def family_seed(now_iso: str) -> str:
    """The family as record.py leaves it, written straight into this browser's local storage."""
    fid = "f-demo"
    people = [
        ("m-tetis", "Dad", "parent", "#e4572e", 54.6839, 25.2860, "Old Town"),
        ("m-mama", "Mom", "parent", "#2f5fd0", 54.7320, 25.2280, "Pašilaičiai"),
        ("m-lukas", "Lukas", "child", "#7a4fb8", 54.7085, 25.2995, "School"),
        ("m-gabija", "Gabija", "child", "#d63c78", 54.6822, 25.2872, "Art class"),
    ]
    db = {
        "families": [{"id": fid, "name": "Our family", "code": "VB7SO1", "clock_offset_min": 0, "payout_points": 100, "payout_eur": 10}],
        "members": [
            {"id": i, "family_id": fid, "name": n, "role": r, "color": c, "lat": la, "lng": ln, "loc_label": lab,
             "loc_at": now_iso, "accuracy": 15, "points": 10 if n == "Lukas" else 0, "user_id": None}
            for i, n, r, c, la, ln, lab in people
        ],
        "pickups": [], "chores": [], "events": [], "payouts": [], "activity": [],
        "items": [
            {"id": "i1", "family_id": fid, "name": "Bread", "done": False, "added_by": "m-tetis", "created_at": now_iso},
            {"id": "i2", "family_id": fid, "name": "Apples", "done": False, "added_by": "m-tetis", "created_at": now_iso},
        ],
        "notes": [{"id": "n1", "family_id": fid, "text": "Parents' evening Friday 6 pm", "color": "#ffd84d", "author": "m-mama", "created_at": now_iso}],
    }
    return f"""
      if (!localStorage.getItem('demo-seeded')) {{
        localStorage.setItem('demo-seeded', '1')
        localStorage.setItem('homeloop-local-db', {json.dumps(json.dumps(db, ensure_ascii=False))})
        localStorage.setItem('homeloop-local-family', 'f-demo')
        localStorage.setItem('homeloop-lang', 'en')
      }}
    """


def paper_list(path):
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (900, 700), (246, 242, 230))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 56)
    for i, line in enumerate(["Butter", "Eggs", "Bananas", "Rice"]):
        d.text((90, 80 + i * 140), line, fill=(30, 34, 52), font=font)
    img.save(path)


def add_pickup(page, child, place_text, when, as_typed=False):
    page.get_by_role("button", name="Add a pickup").click()
    page.get_by_label("Who to pick up?").select_option(label=child)
    beat(page, 0.4)
    combo = page.get_by_role("combobox", name=re.compile("From where"))
    if as_typed:
        typed(combo, place_text)
        beat(page, 0.6)
        page.locator(".suggest li.as-typed button").click()
    else:
        combo.click()
        beat(page, 0.5)
        page.locator(".suggest li:not(.as-typed) button", has_text=place_text).click()
    page.get_by_label("Day").fill(when.strftime("%Y-%m-%d"))
    page.get_by_label("Time").fill(when.strftime("%H:%M"))
    beat(page, 0.6)
    page.get_by_role("button", name="Add", exact=True).click()


if __name__ == "__main__":
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"])
        ctx = b.new_context(
            viewport={"width": 780, "height": 1688}, device_scale_factor=1, locale="en-GB", timezone_id="Europe/Vilnius",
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
        tetis, mama = phone("Dad"), phone("Mom")
        for pg, who in ((tetis, "Dad"), (mama, "Mom")):
            expect(pg.get_by_role("heading", name=f"Hi, {who}")).to_be_visible()

        # ---------- A. Nobody answers: the next adult, then the alarm ----------
        with Scene("Tėtis neatsako 10 min. – klausiama Mamos, tada aliarmas", "Dad", "Mom"):
            mama.get_by_role("button", name=re.compile("^Who picks up")).click()
            beat(mama)
            add_pickup(mama, "Gabija", "Art class", now_app() + timedelta(minutes=50))
            sheet = tetis.get_by_role("dialog")
            expect(sheet).to_contain_text("Can you pick up Gabija?", timeout=15_000)
            beat(tetis, 2.5)
            # Tėtis is driving and doesn't answer: 10 minutes pass
            ctx.clock.fast_forward("10:30")
            offset += timedelta(minutes=10, seconds=30)
            msheet = mama.get_by_role("dialog")
            expect(msheet).to_contain_text("Can you pick up Gabija?", timeout=15_000)
            beat(mama, 2.5)
            msheet.get_by_role("button", name="I can't").click()
            expect(mama.get_by_role("alertdialog")).to_contain_text("Nobody will pick up", timeout=15_000)
            expect(tetis.get_by_role("alertdialog")).to_contain_text("Nobody will pick up", timeout=15_000)
            beat(mama, 3.0)
            tetis.get_by_role("alertdialog").get_by_role("button", name="I'll pick up").click()
            expect(mama.locator("article.ticket", has_text="Art class")).to_contain_text("Dad picks up", timeout=10_000)
            beat(mama, 2.0)

        # ---------- B. A place without an address: every adult at once ----------
        with Scene("Vieta be adreso („pas močiutę“) – klausiami visi suaugę", "Mom", "Dad"):
            add_pickup(mama, "Lukas", "at Grandma's", now_app() + timedelta(minutes=45), as_typed=True)
            for pg in (mama, tetis):
                expect(pg.get_by_role("dialog")).to_contain_text("Can you pick up Lukas?", timeout=15_000)
            beat(tetis, 3.0)
            mama.get_by_role("dialog").get_by_role("button", name="Yes, I'll pick up").click()
            expect(tetis.get_by_role("dialog")).to_have_count(0, timeout=10_000)
            beat(tetis, 2.0)

        # ---------- C. The reminder an hour before ----------
        with Scene("Priminimas valandą prieš tam, kas sutiko paimti", "Mom", "Dad"):
            later = now_app() + timedelta(hours=2, minutes=10)
            add_pickup(mama, "Lukas", "Basketball practice", later)
            ticket = tetis.locator("article.ticket", has_text="Basketball practice")
            tetis.get_by_role("navigation").get_by_role("button", name="Today").click()
            tetis.get_by_role("button", name=re.compile("^Who picks up")).click()
            expect(ticket).to_be_visible(timeout=10_000)
            beat(tetis, 1.2)
            ticket.get_by_role("button", name="I'll pick up").click()
            beat(tetis, 1.5)
            # An hour and a bit later
            ctx.clock.fast_forward("01:12:00")
            offset += timedelta(hours=1, minutes=12)
            expect(tetis.get_by_role("dialog")).to_contain_text("Don't forget", timeout=15_000)
            beat(tetis, 3.5)
            tetis.get_by_role("dialog").get_by_role("button", name="OK, I'll pick up").click()
            beat(tetis, 1.0)

        # ---------- D. Chores nobody took: shared out fairly ----------
        lukas = phone("Lukas")
        expect(lukas.get_by_role("heading", name="Hi, Lukas")).to_be_visible()
        lukas.get_by_role("navigation").get_by_role("button", name="Chores").click()
        with Scene("Niekam nepaskirti darbai – Homeloop paskirsto teisingai", "Mom", "Lukas"):
            mama.get_by_role("navigation").get_by_role("button", name="Chores").click()
            beat(mama)
            for title in ("Do the dishes", "Water the plants", "Tidy your room"):
                mama.get_by_role("button", name="Add a chore").click()
                typed(mama.get_by_label("What needs doing?"), title)
                mama.get_by_role("button", name="Add", exact=True).click()
                beat(mama, 0.6)
            mama.get_by_label("Share among").select_option("kids")
            beat(mama, 0.8)
            mama.get_by_role("button", name="Share out fairly").click()
            expect(lukas.locator(".item.chore").first).to_be_visible(timeout=10_000)
            beat(lukas, 3.0)

        # ---------- E. A list from Viber and a paper list, into one shared list ----------
        photo = f"{OUT}/paper-list.png"
        paper_list(photo)
        tetis.get_by_role("navigation").get_by_role("button", name="Shopping").click()
        with Scene("Sąrašas iš Viber ir popierinis sąrašas – į vieną bendrą", "Mom", "Dad"):
            mama.get_by_role("navigation").get_by_role("button", name="Shopping").click()
            beat(mama)
            mama.get_by_role("button", name="Paste a list").click()
            beat(mama, 0.6)
            mama.get_by_label("List text").fill("[14/12/2026 15:40] Mom: milk, cottage cheese\n- tomatoes\n- coffee x2\n✓ bread")
            beat(mama, 1.5)
            mama.get_by_role("button", name="Review items").click()
            beat(mama, 2.5)
            mama.get_by_role("button", name=re.compile(r"^Add \d")).click()
            expect(tetis.locator(".item", has_text="Cottage cheese")).to_be_visible(timeout=10_000)
            beat(mama, 1.2)
            mama.locator('input[type="file"][accept="image/*"]').set_input_files(photo)
            expect(mama.locator(".review li").first).to_be_visible(timeout=90_000)
            beat(mama, 2.5)
            mama.get_by_role("button", name=re.compile(r"^Add \d")).click()
            expect(tetis.locator(".item", has_text="Eggs")).to_be_visible(timeout=10_000)
            beat(tetis, 1.0)
            for name in ("Cottage cheese", "Eggs", "Tomatoes"):
                tetis.get_by_role("button", name=f"Bought: {name}").click()
                beat(tetis, 0.8)
            beat(mama, 2.0)

        paths = {n: pg.video.path() for n, pg in (("Dad", tetis), ("Mom", mama), ("Lukas", lukas))}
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
