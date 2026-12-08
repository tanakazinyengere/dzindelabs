"""Runs voice training on Kaggle's free GPU, driven from this PC with the Kaggle API.
Needs C:/Users/User/.kaggle/kaggle.json (or access_token) and a phone-verified Kaggle account (GPU + internet).

    python kaggle_run.py push --lang ndebele --data ndebele --steps 3000   # upload data + code, start the GPU run
    python kaggle_run.py status                                           # queued / running / complete / error
    python kaggle_run.py pull                                             # download checkpoint, samples and log to kaggle-out/

Both the dataset and the notebook are private. The data folder holds consented recordings, so it never goes public.
"""
import argparse, json, shutil, subprocess, sys
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent
BUILD = HERE / "kaggle-build"
USER = "tanakazinyengere"
DATASET = f"{USER}/dzinde-voice-data"
KERNEL = f"{USER}/dzinde-voice-finetune"
KAGGLE = [sys.executable, "-m", "kaggle"]


def run(*args):
    print("$ kaggle", " ".join(args[1:] if args[0] == "-m" else args))
    return subprocess.run(KAGGLE + list(args), check=True)


def push(a):
    ds = BUILD / "dataset"
    shutil.rmtree(BUILD, ignore_errors=True)
    (ds / "train" / "data").mkdir(parents=True)
    (ds / "voicelab").mkdir()
    for f in ["finetune.py", "sample.py"]:
        shutil.copy(HERE / f, ds / "train" / f)
    shutil.copy(ROOT / "voicelab" / "sentences.json", ds / "voicelab" / "sentences.json")
    shutil.copytree(HERE / "data" / a.data, ds / "train" / "data" / a.data)
    (ds / "dataset-metadata.json").write_text(json.dumps({"title": "dzinde-voice-data", "id": DATASET, "licenses": [{"name": "other"}]}))
    exists = subprocess.run(KAGGLE + ["datasets", "status", DATASET], capture_output=True, text=True).returncode == 0
    if exists:
        run("datasets", "version", "-p", str(ds), "-m", f"{a.lang} {a.data}", "--dir-mode", "zip")
    else:
        run("datasets", "create", "-p", str(ds), "--dir-mode", "zip")

    k = BUILD / "kernel"
    k.mkdir()
    (k / "kernel.py").write_text(KERNEL_CODE.format(lang=a.lang, data=a.data, steps=a.steps, batch=a.batch))
    (k / "kernel-metadata.json").write_text(json.dumps({
        "id": KERNEL, "title": "dzinde-voice-finetune", "code_file": "kernel.py", "language": "python", "kernel_type": "script",
        "is_private": True, "enable_gpu": True, "enable_internet": True, "dataset_sources": [DATASET],
        "competition_sources": [], "kernel_sources": []}))
    run("kernels", "push", "-p", str(k))


# Runs on Kaggle. The dataset is mounted read-only under /kaggle/input; everything is copied to /kaggle/working.
KERNEL_CODE = r'''
import glob, os, shutil, subprocess, sys
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "coqui-tts==0.28.0"], check=True)
src = glob.glob("/kaggle/input/*/train")[0].rsplit("/train", 1)[0]
work = "/kaggle/working/job"
shutil.copytree(src, work, dirs_exist_ok=True)
os.chdir(work + "/train")
subprocess.run([sys.executable, "finetune.py", "--lang", "{lang}", "--data", "{data}", "--steps", "{steps}", "--batch", "{batch}"], check=True)
run = sorted(glob.glob(work + "/train/runs/*/"))[-1]
subprocess.run([sys.executable, "sample.py", run, "--lang", "{lang}"], check=True)
out = "/kaggle/working/result"
os.makedirs(out, exist_ok=True)
ckpts = sorted(glob.glob(run + "checkpoint_*.pth"), key=lambda p: int(p.rsplit("_", 1)[1].split(".")[0]))
for f in [ckpts[-1], run + "config.json"] + glob.glob(run + "trainer_*.log"):
    shutil.copy(f, out)
shutil.copytree(run + "samples", out + "/samples", dirs_exist_ok=True)
shutil.rmtree(work)
print("done:", os.listdir(out))
'''


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("push")
    p.add_argument("--lang", required=True, choices=["shona", "ndebele"])
    p.add_argument("--data", required=True, help="folder under train/data/")
    p.add_argument("--steps", type=int, default=3000)
    p.add_argument("--batch", type=int, default=16)
    sub.add_parser("status")
    sub.add_parser("pull")
    a = ap.parse_args()
    if a.cmd == "push":
        push(a)
    elif a.cmd == "status":
        run("kernels", "status", KERNEL)
    else:
        out = HERE / "kaggle-out"
        out.mkdir(exist_ok=True)
        run("kernels", "output", KERNEL, "-p", str(out))
