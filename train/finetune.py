"""Fine-tunes the open Open Bible VITS voice (CC-BY-SA) on our own recordings, so the voice learns the reader's accent.
Runs on a normal CPU (slow but free); the same script runs on a free Kaggle/Colab GPU for longer runs.

    python finetune.py --lang ndebele --steps 4000          # real run on data/ndebele
    python finetune.py --lang shona --data shona-smoke --steps 10   # pipeline check

Output: runs/<lang>-<time>/ with checkpoints; samples for the test lines are written by sample.py.
"""
import argparse, json, os
from pathlib import Path

from huggingface_hub import snapshot_download
from trainer import Trainer, TrainerArgs
from TTS.config.shared_configs import BaseDatasetConfig
from TTS.tts.configs.vits_config import VitsConfig
from TTS.tts.datasets import load_tts_samples
from TTS.tts.models.vits import Vits

import soundfile as sf
import torch
import TTS.tts.models.vits as vits_module

# torchaudio needs FFmpeg DLLs on Windows; WAV files load fine with soundfile, so use that instead.
def _load_audio(path):
    x, sr = sf.read(path, dtype="float32", always_2d=True)
    return torch.from_numpy(x.T.copy()), sr
vits_module.load_audio = _load_audio

HERE = Path(__file__).parent
BASE = {"shona": "multilingual-tts/VITS-OpenBible-Shona", "ndebele": "multilingual-tts/VITS-OpenBible-Ndebele"}
TEST = json.loads((HERE.parent / "voicelab" / "sentences.json").read_text(encoding="utf-8"))

ap = argparse.ArgumentParser()
ap.add_argument("--lang", choices=list(BASE), required=True)
ap.add_argument("--data", help="folder under data/ (default: the language name)")
ap.add_argument("--steps", type=int, default=4000)
ap.add_argument("--batch", type=int, default=8)
ap.add_argument("--lr", type=float, default=5e-5, help="small learning rate: adjust the accent, keep the pronunciation")
a = ap.parse_args()

base = Path(snapshot_download(BASE[a.lang]))
config = VitsConfig()
config.load_json(str(base / "config.json"))
data = HERE / "data" / (a.data or a.lang)
config.datasets = [BaseDatasetConfig(formatter="ljspeech", meta_file_train="metadata.csv", path=str(data))]
config.output_path = str(HERE / "runs")
config.run_name = f"{a.lang}-{data.name}"
config.batch_size = a.batch
config.eval_batch_size = max(1, min(a.batch, 4))
config.num_loader_workers = 0
config.num_eval_loader_workers = 0
config.run_eval = False
config.test_delay_epochs = -1
config.mixed_precision = False
config.min_audio_len, config.max_audio_len = 1, 22050 * 15
config.min_text_len, config.max_text_len = 1, 400
config.lr_gen = a.lr
config.lr_disc = a.lr
config.print_step = 5
config.save_step = max(10, min(500, a.steps // 4))
config.save_n_checkpoints = 2
config.save_best_after = 10 ** 9
config.epochs = 10 ** 6  # stopped by --steps below
config.test_sentences = [[s["text"]] for s in TEST[a.lang]]
config.model_args.speakers_file = None
config.speakers_file = None

train, _ = load_tts_samples(config, eval_split=True, eval_split_size=1, eval_split_max_size=1)
model = Vits.init_from_config(config)

args = TrainerArgs(restore_path=str(base / "model_last.pth"), skip_train_epoch=False)
trainer = Trainer(args, config, config.output_path, model=model, train_samples=train, eval_samples=[], parse_command_line_args=False)

# Stop after the requested number of optimiser steps.
_orig = trainer.train_step
def _limited(*x, **k):
    out = _orig(*x, **k)
    if trainer.total_steps_done >= a.steps:
        trainer.save_checkpoint()
        print(f"stopping after {trainer.total_steps_done} steps; checkpoint in {trainer.output_path}", flush=True)
        os._exit(0)
    return out
trainer.train_step = _limited
trainer.fit()
