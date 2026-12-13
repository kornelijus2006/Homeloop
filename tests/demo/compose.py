"""
Builds the demo videos from the recordings: per scene two phones side by side (or one, for the map),
the scene's title above, each phone's owner below. 1920x1080, 30 fps, H.264.

  python3 tests/demo/compose.py [demo_dir]

Reads demo_dir/scenes.json (record.py), demo_dir/more/scenes.json (record_more.py) and the map
frames in demo_dir/map/ (taken from a real browser, where the map tiles load). Writes:
  demo_dir/demo-full.mp4   every scene
  demo_dir/demo-pitch.mp4  the scenes that fit a 3-minute pitch
"""
import json
import subprocess
import sys

from PIL import Image, ImageDraw

D = sys.argv[1] if len(sys.argv) > 1 else "/tmp/homeloop-demo"
FONT_B = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
FONT_M = "/usr/share/fonts/opentype/inter/Inter-Medium.otf"
W, H = 1920, 1080
PH_H = 860  # phone height on screen
PH_W = round(PH_H * 780 / 1688 / 2) * 2
GAP = 120
BG = "0x0d1526"
HOLD = 1.2  # seconds on each scene's last frame, so it can be read
Y = 140
ROLE = {"Tėtis": "Tėtis", "Mama": "Mama", "Lukas": "Lukas (sūnus)", "Gabija": "Gabija (dukra)"}

mask = Image.new("L", (PH_W, PH_H), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, PH_W - 1, PH_H - 1], radius=38, fill=255)
mask.save(f"{D}/mask.png")


def esc(t: str) -> str:
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace(",", "\\,")


def text(t, font, size, color, x, y):
    return f"drawtext=fontfile={font}:text='{esc(t)}':fontcolor={color}:fontsize={size}:x={x}:y={y}"


def encode(inputs, graph, length, out):
    cmd = ["ffmpeg", "-y", "-loglevel", "error"]
    for i in inputs:
        cmd += ["-i", i]
    cmd += ["-filter_complex", graph, "-map", "[v]", "-t", f"{length:.2f}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-r", "30", out]
    subprocess.run(cmd, check=True)


def phone_in(idx, start, length, hold, label):
    return (
        f"[{idx}:v]trim=start={start:.2f}:duration={length:.2f},setpts=PTS-STARTPTS,scale={PH_W}:{PH_H},fps=30,"
        f"tpad=stop_mode=clone:stop_duration={hold}[{label}0];"
    )


def pair(s, title, out, hold=HOLD):
    length = s["length"]
    total = length + hold
    xl = (W - 2 * PH_W - GAP) // 2
    xr = xl + PH_W + GAP
    g = (
        f"color=c={BG}:s={W}x{H}:r=30:d={total}[bg];"
        + phone_in(0, s["left_from"], length, hold, "l")
        + phone_in(1, s["right_from"], length, hold, "r")
        + "[2:v]format=gray,loop=-1:size=1,setpts=N/30/TB[m1];[3:v]format=gray,loop=-1:size=1,setpts=N/30/TB[m2];"
        "[l0][m1]alphamerge[l];[r0][m2]alphamerge[r];"
        f"[bg][l]overlay={xl}:{Y}:shortest=1[a];[a][r]overlay={xr}:{Y}:shortest=1[b];[b]"
        + ",".join([
            text(title, FONT_B, 46, "white", "(w-text_w)/2", 52),
            text(ROLE[s["left"]], FONT_M, 34, "0xffb020", f"{xl}+({PH_W}-text_w)/2", Y + PH_H + 22),
            text(ROLE[s["right"]], FONT_M, 34, "0xffb020", f"{xr}+({PH_W}-text_w)/2", Y + PH_H + 22),
        ])
        + f",fade=t=in:st=0:d=0.3,fade=t=out:st={total - 0.3:.2f}:d=0.3,format=yuv420p[v]"
    )
    encode([s["left_file"], s["right_file"], f"{D}/mask.png", f"{D}/mask.png"], g, total, out)
    return total


def map_scene(title, out):
    """The map, from still frames of a real browser: overview, Tėtis, Lukas, everyone again."""
    shots = [("1-all", 3.0), ("2-fly", 0.5), ("3-tetis", 3.0), ("4-lukas", 3.0), ("1-all", 2.5)]
    inputs, chain = [], ""
    for i, (name, dur) in enumerate(shots):
        inputs.append(f"{D}/map/{name}.png")
        chain += (
            f"[{i}:v]scale={PH_W}:{PH_H}:force_original_aspect_ratio=increase,crop={PH_W}:{PH_H},"
            f"loop=-1:size=1,setpts=N/30/TB,trim=duration={dur},fps=30,format=yuv420p[s{i}];"
        )
    # Cross-fade the stills into one phone clip
    xf, prev, t = "", "s0", shots[0][1]
    for i in range(1, len(shots)):
        d = 0.35
        xf += f"[{prev}][s{i}]xfade=transition=fade:duration={d}:offset={t - d:.2f}[x{i}];"
        prev, t = f"x{i}", t + shots[i][1] - d
    total = t + HOLD
    m = len(shots)
    x = (W - PH_W) // 2
    g = (
        chain + xf
        + f"[{prev}]tpad=stop_mode=clone:stop_duration={HOLD}[p0];"
        f"[{m}:v]format=gray,loop=-1:size=1,setpts=N/30/TB[mk];[p0][mk]alphamerge[p];"
        f"color=c={BG}:s={W}x{H}:r=30:d={total}[bg];[bg][p]overlay={x}:{Y}:shortest=1[b];[b]"
        + ",".join([
            text(title, FONT_B, 46, "white", "(w-text_w)/2", 52),
            text("Mama", FONT_M, 34, "0xffb020", f"{x}+({PH_W}-text_w)/2", Y + PH_H + 22),
            text("Vietą mato tik šeima.", FONT_M, 30, "0xc9d1e0", f"{x + PH_W + 70}", Y + PH_H // 2 - 40),
            text("Saugoma tik paskutinė vieta.", FONT_M, 30, "0xc9d1e0", f"{x + PH_W + 70}", Y + PH_H // 2 + 5),
        ])
        + f",fade=t=in:st=0:d=0.3,fade=t=out:st={total - 0.3:.2f}:d=0.3,format=yuv420p[v]"
    )
    encode(inputs + [f"{D}/mask.png"], g, total, out)
    return total


first = json.load(open(f"{D}/scenes.json"))
more = json.load(open(f"{D}/more/scenes.json"))
# (key, recorded scene, title, hold on the last frame)
PLAN = [
    ("family", first[0], "Tėtis sukuria šeimą, Mama prisijungia su kodu", HOLD),
    ("lists", first[1], "Lapeliai ir pirkiniai – gyvai visuose telefonuose", HOLD),
    ("import", more[4], "Mamos sąrašas iš Viber ir popierinis sąrašas – vienas bendras", HOLD),
    ("calendar", first[2], "Bendras kalendorius", HOLD),
    ("map", None, "Kur visi – gyvas šeimos žemėlapis", HOLD),
    ("ask", first[3], "Kas paims? Homeloop klausia arčiausiai esančio", 6.0),
    ("nobody", more[0], "Tėtis neatsako 10 min. – klausiama Mamos, tada aliarmas", HOLD),
    ("words", more[1], "Vieta be adreso („pas močiutę“) – klausiami visi suaugę", HOLD),
    ("remind", more[2], "Priminimas valandą prieš tam, kas sutiko paimti", HOLD),
    ("child", first[4], "Vaikas pats paprašo, kad jį paimtų", HOLD),
    ("chores", first[5], "Darbai: vaikas pažymi, tėvai patvirtina, taškai", HOLD),
    ("fair", more[3], "Niekam nepaskirti darbai – Homeloop paskirsto teisingai", HOLD),
    ("pocket", first[6], "Kišenpinigiai: 100 taškų = 10 €", HOLD),
    ("language", first[7], "Šeima, pranešimai ir kalba", HOLD),
]
PITCH = ["family", "lists", "import", "map", "ask", "nobody", "child", "chores", "pocket"]

clips, lengths = {}, {}
for key, src, title, hold in PLAN:
    out = f"{D}/clip-{key}.mp4"
    lengths[key] = map_scene(title, out) if key == "map" else pair(src, title, out, hold)
    clips[key] = out
    print(f"{key:9s} {lengths[key]:5.1f} s")


def join(keys, out):
    with open(f"{out}.txt", "w") as fh:
        fh.write("".join(f"file '{clips[k]}'\n" for k in keys))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", f"{out}.txt", "-c", "copy", out], check=True)
    print("WROTE", out, round(sum(lengths[k] for k in keys), 1), "s")


join([k for k, *_ in PLAN], f"{D}/demo-full.mp4")
join(PITCH, f"{D}/demo-pitch.mp4")
json.dump({k: round(v, 1) for k, v in lengths.items()}, open(f"{D}/lengths.json", "w"), indent=1)
