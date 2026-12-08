"""Turns recordings into a training set the voice trainer can read.

    python prepare.py --lang ndebele                 # from the recording page: ../recorder/recordings/clips.jsonl
    python prepare.py --lang shona --openbible 24    # smoke-test set: 24 short licensed Open Bible clips (CC-BY-SA)

Writes data/<lang>/wavs/*.wav (22,050 Hz mono, silence trimmed, loudness evened) and data/<lang>/metadata.csv
in LJSpeech format (id|text|text). The reader's corrected wording is used, not the original draft.
"""
import argparse, csv, json, subprocess, urllib.request
from pathlib import Path

HERE = Path(__file__).parent
REC = HERE.parent / "recorder" / "recordings"
FILTER = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.2,areverse,loudnorm=I=-20:TP=-2"


def convert(src, dst):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", FILTER, "-ar", "22050", "-ac", "1", str(dst)], check=True)


def from_recordings(lang, out):
    rows = []
    clips = [json.loads(l) for l in (REC / "clips.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    latest = {}
    for c in clips:  # a re-recorded line replaces the earlier take
        if c.get("lang") == lang:
            latest[(c["speakerId"], c["lineId"])] = c
    for (speaker, line), c in latest.items():
        name = f"{speaker}_{line}"
        convert(REC / c["file"], out / "wavs" / f"{name}.wav")
        rows.append((name, c["text"].strip()))
    return rows


def from_openbible(lang, out, count):
    config = {"shona": "Shona", "ndebele": "Ndebele"}[lang]
    url = f"https://datasets-server.huggingface.co/rows?dataset=davidguzmanr/open-bible-resources&config={config}&split=train&offset=0&length=100"
    data = json.load(urllib.request.urlopen(url))
    rows = []
    for r in (x["row"] for x in data["rows"]):
        if float(r["duration_seconds"]) > 8 or len(rows) >= count:
            continue
        name = f"ob_{config}_{len(rows):03d}"
        tmp = out / "wavs" / f"{name}.src"
        tmp.write_bytes(urllib.request.urlopen(r["audio"][0]["src"]).read())
        convert(tmp, out / "wavs" / f"{name}.wav")
        tmp.unlink()
        rows.append((name, r["text"].strip()))
    return rows


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", choices=["shona", "ndebele"], required=True)
    ap.add_argument("--openbible", type=int, default=0, help="use N licensed Open Bible clips instead of our recordings")
    a = ap.parse_args()
    out = HERE / "data" / (a.lang + ("-smoke" if a.openbible else ""))
    (out / "wavs").mkdir(parents=True, exist_ok=True)
    rows = from_openbible(a.lang, out, a.openbible) if a.openbible else from_recordings(a.lang, out)
    with open(out / "metadata.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter="|", quoting=csv.QUOTE_NONE, escapechar="\\")
        for name, text in rows:
            w.writerow([name, text, text])
    seconds = sum(float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out / "wavs" / f"{n}.wav")], capture_output=True, text=True).stdout or 0) for n, _ in rows)
    print(f"{a.lang}: {len(rows)} clips, {seconds / 60:.1f} minutes -> {out}")
