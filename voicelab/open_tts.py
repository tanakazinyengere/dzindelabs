"""Reads the test sentences with the open voice models and writes out/<engine>/<id>.wav.

Engines:
  mms      facebook/mms-tts-sna (Meta, Shona only, CC-BY-NC 4.0: fine for tests, not for selling)
  openbible multilingual-tts/VITS-OpenBible-Shona and -Ndebele (CC-BY-SA 4.0: commercial use allowed with attribution)

Run with the voicelab .venv (Python 3.12):  .venv/Scripts/python.exe open_tts.py [mms] [openbible]
"""
import json, os, sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

HERE = Path(__file__).parent
LINES = json.loads((HERE / "sentences.json").read_text(encoding="utf-8"))
OUT = HERE / "out"
SPEAKERS_PER_MODEL = int(os.environ.get("SPEAKERS", "2"))


def mms():
    from transformers import AutoTokenizer, VitsModel
    model = VitsModel.from_pretrained("facebook/mms-tts-sna")
    tok = AutoTokenizer.from_pretrained("facebook/mms-tts-sna")
    out = OUT / "mms"
    out.mkdir(parents=True, exist_ok=True)
    for s in LINES["shona"]:
        inputs = tok(s["text"], return_tensors="pt")
        with torch.no_grad():
            wav = model(**inputs).waveform[0].numpy()
        sf.write(out / f"{s['id']}.wav", wav, model.config.sampling_rate)
        print("mms", s["id"], "ok", flush=True)


def openbible():
    from huggingface_hub import snapshot_download
    from TTS.utils.synthesizer import Synthesizer
    for lang, key in (("Shona", "shona"), ("Ndebele", "ndebele")):
        folder = Path(snapshot_download(f"multilingual-tts/VITS-OpenBible-{lang}"))
        config = json.loads((folder / "config.json").read_text(encoding="utf-8"))
        # The saved config points at the trainer's own paths; point it at the downloaded speaker file instead.
        for k in ("speakers_file", "d_vector_file"):
            if k in config.get("model_args", {}) and config["model_args"][k]:
                config["model_args"][k] = str(folder / "speakers.pth")
        if config.get("speakers_file"):
            config["speakers_file"] = str(folder / "speakers.pth")
        fixed = folder / "config.local.json"
        fixed.write_text(json.dumps(config), encoding="utf-8")
        synth = Synthesizer(
            tts_checkpoint=str(folder / "model_last.pth"),
            tts_config_path=str(fixed),
            tts_speakers_file=str(folder / "speakers.pth"),
            use_cuda=False,
        )
        manager = synth.tts_model.speaker_manager
        # These checkpoints are single-voice; multi-voice ones list their speakers here.
        speakers = list(manager.name_to_id.keys()) if manager else [None]
        print(lang, "voices:", len(speakers), flush=True)
        for n, speaker in enumerate(speakers[:SPEAKERS_PER_MODEL]):
            out = OUT / f"openbible-v{n + 1}"
            out.mkdir(parents=True, exist_ok=True)
            for s in LINES[key]:
                wav = synth.tts(s["text"], speaker_name=speaker) if speaker else synth.tts(s["text"])
                sf.write(out / f"{s['id']}.wav", np.array(wav, dtype=np.float32), synth.output_sample_rate)
                print(f"openbible-v{n + 1}", s["id"], "ok", flush=True)


if __name__ == "__main__":
    wanted = sys.argv[1:] or ["mms", "openbible"]
    if "mms" in wanted:
        mms()
    if "openbible" in wanted:
        openbible()
