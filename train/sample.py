"""Reads the clinic test lines with a trained voice so we can listen to it.

    python sample.py runs/<run-folder> --lang ndebele      # writes runs/<run-folder>/samples/<id>.wav
"""
import argparse, json
from pathlib import Path

from TTS.utils.synthesizer import Synthesizer

HERE = Path(__file__).parent
ap = argparse.ArgumentParser()
ap.add_argument("run", help="run folder with config.json and checkpoints")
ap.add_argument("--lang", required=True, choices=["shona", "ndebele"])
a = ap.parse_args()

run = Path(a.run)
ckpts = sorted(run.glob("checkpoint_*.pth"), key=lambda p: int(p.stem.split("_")[1]))
ckpt = ckpts[-1] if ckpts else run / "best_model.pth"
synth = Synthesizer(tts_checkpoint=str(ckpt), tts_config_path=str(run / "config.json"), use_cuda=False)
lines = json.loads((HERE.parent / "voicelab" / "sentences.json").read_text(encoding="utf-8"))[a.lang]
out = run / "samples"
out.mkdir(exist_ok=True)
for line in lines:
    synth.save_wav(synth.tts(line["text"]), str(out / f"{line['id']}.wav"))
    print(line["id"], "->", out / f"{line['id']}.wav")
