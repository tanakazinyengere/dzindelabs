"""Builds the listening-test video: each clinic line is shown on screen, then every engine that produced it reads it in turn.

    python -I make_video.py            -> out/listening-test.mp4 (plus a scoring sheet, out/scores.csv)

Engines are the sub-folders of out/ that contain <id>.wav files (gemini, mms, openbible-v1, ...).
"""
import csv, json, subprocess, sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
OUT = HERE / "out"
WORK = OUT / "_video"
WORK.mkdir(parents=True, exist_ok=True)
LINES = json.loads((HERE / "sentences.json").read_text(encoding="utf-8"))

LABELS = {
    "gemini": "Gemini 3.8 Flash TTS (Google, general AI voice)",
    "mms": "Meta MMS Shona (open research model, non-commercial)",
    "openbible-v1": "Open Bible VITS (open model we can train, commercial OK)",
    "openbible-v2": "Open Bible VITS, voice 2 (open model, commercial OK)",
    "openbible-v3": "Open Bible VITS, voice 3 (open model, commercial OK)",
}
ORDER = ["gemini", "mms", "openbible-v1", "openbible-v2", "openbible-v3"]
engines = [e for e in ORDER if (OUT / e).is_dir()] + sorted(
    p.name for p in OUT.iterdir() if p.is_dir() and not p.name.startswith("_") and p.name not in ORDER + ["stt"]
)

W, H = 1280, 720
BG, FG, MUTED, ACCENT = (16, 22, 20), (240, 244, 240), (150, 168, 160), (56, 189, 140)
font = lambda size, bold=False: ImageFont.truetype("C:/Windows/Fonts/" + ("segoeuib.ttf" if bold else "segoeui.ttf"), size)


def wrap(draw, text, f, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if draw.textlength(trial, font=f) <= width:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def card(path, lang, line, n, total, engine_label, step):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.text((64, 48), f"{lang}  ·  line {n} of {total}", font=font(28, True), fill=ACCENT)
    d.text((64, 92), f"Hard sounds: {line['sounds']}", font=font(24), fill=MUTED)
    y = 190
    for row in wrap(d, line["text"], font(52, True), W - 128):
        d.text((64, y), row, font=font(52, True), fill=FG)
        y += 70
    y += 16
    for row in wrap(d, line["en"], font(30), W - 128):
        d.text((64, y), row, font=font(30), fill=MUTED)
        y += 42
    d.rounded_rectangle((64, H - 140, W - 64, H - 60), radius=18, fill=(28, 40, 36))
    d.text((92, H - 122), f"{step}  {engine_label}", font=font(30, True), fill=FG)
    img.save(path)


def run(args):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


segments, rows = [], []
intro = WORK / "intro.png"
img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)
d.text((64, 220), "Shona + Ndebele clinic voice", font=font(60, True), fill=FG)
d.text((64, 310), "Listening test: the same lines read by each available voice.", font=font(32), fill=MUTED)
d.text((64, 360), "Score every line 1-5 for pronunciation and accent.", font=font(32), fill=MUTED)
d.text((64, 460), "Engines: " + ", ".join(engines), font=font(26), fill=ACCENT)
img.save(intro)
seg = WORK / "seg_000.mp4"
run(["ffmpeg", "-y", "-loop", "1", "-i", str(intro), "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "4",
     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "25", "-c:a", "aac", "-ar", "24000", "-ac", "1", str(seg)])
segments.append(seg)

for lang, key in (("Shona", "shona"), ("Ndebele", "ndebele")):
    total = len(LINES[key])
    for n, line in enumerate(LINES[key], 1):
        step = 0
        for engine in engines:
            wav = OUT / engine / f"{line['id']}.wav"
            if not wav.exists():
                continue
            step += 1
            png = WORK / f"{line['id']}_{engine}.png"
            card(png, lang, line, n, total, LABELS.get(engine, engine), f"Voice {step}:")
            seg = WORK / f"seg_{len(segments):03d}.mp4"
            # Half a second of silence before and after each reading so voices don't run together.
            run(["ffmpeg", "-y", "-loop", "1", "-i", str(png), "-i", str(wav),
                 "-filter_complex", "[1:a]aresample=24000,aformat=channel_layouts=mono,adelay=500,apad=pad_dur=0.7[a]",
                 "-map", "0:v", "-map", "[a]", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "25",
                 "-c:a", "aac", "-ar", "24000", "-ac", "1", str(seg)])
            segments.append(seg)
            rows.append({"line": line["id"], "language": lang, "text": line["text"], "voice": f"Voice {step}",
                         "engine": engine, "pronunciation_1to5": "", "accent_1to5": "", "notes": ""})

listing = WORK / "list.txt"
listing.write_text("".join(f"file '{s.as_posix()}'\n" for s in segments), encoding="utf-8")
final = OUT / "listening-test.mp4"
run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(final)])
with open(OUT / "scores.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
print("video:", final, "| segments:", len(segments) - 1, "| engines:", ", ".join(engines))
