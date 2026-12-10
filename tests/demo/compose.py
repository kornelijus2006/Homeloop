"""
Builds demo.mp4 from the recording: per scene two phones side by side, the scene's title above,
each phone's owner below. 1920x1080, 30 fps, H.264.

  python3 tests/demo/compose.py [rec_dir] [out.mp4]
"""
import json
import subprocess
import sys

from PIL import Image, ImageDraw

REC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/homeloop-demo"
OUT = sys.argv[2] if len(sys.argv) > 2 else f"{REC}/demo.mp4"
FONT_B = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
FONT_M = "/usr/share/fonts/opentype/inter/Inter-Medium.otf"
W, H = 1920, 1080
PH_H = 860  # phone height on screen
PH_W = round(PH_H * 780 / 1688 / 2) * 2
GAP = 120
BG = "0x14213d"
HOLD = 1.2  # extra seconds on each scene's last frame, so it can be read
# Longer holds where the voice-over needs more time (scene index -> seconds): the pickup question is the key moment.
HOLDS = {3: 6.0}

# Rounded phone corners: an alpha mask
mask = Image.new("L", (PH_W, PH_H), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, PH_W - 1, PH_H - 1], radius=38, fill=255)
mask.save(f"{REC}/mask.png")

ROLE = {"Tėtis": "Tėtis", "Mama": "Mama", "Lukas": "Lukas (sūnus)", "Gabija": "Gabija (dukra)"}


def esc(t: str) -> str:
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace(",", "\\,")


scenes = json.load(open(f"{REC}/scenes.json"))
parts = []
x_left = (W - 2 * PH_W - GAP) // 2
x_right = x_left + PH_W + GAP
y = 140
for i, s in enumerate(scenes):
    out = f"{REC}/scene{i}.mp4"
    n = f"{i + 1}. "
    length = s["length"]
    hold = HOLDS.get(i, HOLD)
    f = (
        f"color=c={BG}:s={W}x{H}:r=30:d={length + hold}[bg];"
        f"[0:v]trim=start={s['left_from']:.2f}:duration={length:.2f},setpts=PTS-STARTPTS,scale={PH_W}:{PH_H},fps=30,"
        f"tpad=stop_mode=clone:stop_duration={hold}[l0];"
        f"[1:v]trim=start={s['right_from']:.2f}:duration={length:.2f},setpts=PTS-STARTPTS,scale={PH_W}:{PH_H},fps=30,"
        f"tpad=stop_mode=clone:stop_duration={hold}[r0];"
        "[2:v]format=gray,loop=-1:size=1,setpts=N/30/TB[m1];[3:v]format=gray,loop=-1:size=1,setpts=N/30/TB[m2];"
        "[l0][m1]alphamerge[l];[r0][m2]alphamerge[r];"
        f"[bg][l]overlay={x_left}:{y}:shortest=1[a];[a][r]overlay={x_right}:{y}:shortest=1[b];"
        f"[b]drawtext=fontfile={FONT_B}:text='{esc(n + s['title'])}':fontcolor=white:fontsize=46:x=(w-text_w)/2:y=52,"
        f"drawtext=fontfile={FONT_M}:text='{esc(ROLE[s['left']])}':fontcolor=0xffb020:fontsize=34:x={x_left}+({PH_W}-text_w)/2:y={y + PH_H + 22},"
        f"drawtext=fontfile={FONT_M}:text='{esc(ROLE[s['right']])}':fontcolor=0xffb020:fontsize=34:x={x_right}+({PH_W}-text_w)/2:y={y + PH_H + 22},"
        f"fade=t=in:st=0:d=0.3,fade=t=out:st={length + hold - 0.3:.2f}:d=0.3,format=yuv420p[v]"
    )
    cmd = [
        "ffmpeg", "-y", "-loglevel", "error",
        "-i", s["left_file"], "-i", s["right_file"], "-i", f"{REC}/mask.png", "-i", f"{REC}/mask.png",
        "-filter_complex", f, "-map", "[v]", "-t", f"{length + hold:.2f}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-r", "30", out,
    ]
    subprocess.run(cmd, check=True)
    parts.append(out)
    print("scene", i + 1, "ok")

with open(f"{REC}/parts.txt", "w") as fh:
    fh.write("".join(f"file '{p}'\n" for p in parts))
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", f"{REC}/parts.txt", "-c", "copy", OUT], check=True)
print("WROTE", OUT)
