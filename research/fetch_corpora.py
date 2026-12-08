"""Downloads the openly licensed reference text used to keep our Ndebele Ndebele (not Zulu) and our Shona Shona.

    python -I fetch_corpora.py

- Zulu Wikipedia (CC-BY-SA) and the Vukuzenzele Zulu newspaper (CC-BY-4.0) -> zulu/text/. Used ONLY as the
  "this is Zulu" side of the comparison, never as Ndebele data.
- Open Bible Ndebele and Shona transcripts (CC-BY-SA, Biblica open.bible via davidguzmanr/open-bible-resources)
  -> ndebele/text/openbible.txt, shona/text/openbible.txt.
"""
import json, time, urllib.parse, urllib.request
from pathlib import Path

HERE = Path(__file__).parent
UA = {"User-Agent": "DzindeResearch/0.1 (language research)"}


def get(url):
    for attempt in range(7):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r)
        except Exception as e:  # rate limits or a dropped connection: back off and retry
            time.sleep(min(90, 5 * 2 ** attempt))
            last = e
    raise last


def hf_rows(dataset, config, splits, out_name, lang, field="text"):
    """All rows of a Hugging Face dataset config, via the public datasets-server API (100 rows per request)."""
    out = HERE / lang / "text" / f"{out_name}.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    texts = []
    for split in splits:
        offset = 0
        while True:
            q = urllib.parse.urlencode({"dataset": dataset, "config": config, "split": split, "offset": offset, "length": 100})
            rows = get(f"https://datasets-server.huggingface.co/rows?{q}").get("rows", [])
            if not rows:
                break
            texts += [r["row"][field] for r in rows if r["row"].get(field)]
            offset += 100
            time.sleep(0.3)
    out.write_text("\n\n".join(texts), encoding="utf-8")
    print(f"{dataset} {config}: {len(texts)} texts, {sum(map(len, texts))} chars")


def zulu():
    # Zulu Wikipedia (CC-BY-SA) and the Vukuzenzele government newspaper in Zulu (dsfsi, CC-BY-4.0).
    # Used ONLY as the "this is Zulu" side of the comparison, never as Ndebele data.
    hf_rows("wikimedia/wikipedia", "20231101.zu", ["train"], "zuwiki", "zulu")
    hf_rows("dsfsi/vukuzenzele-monolingual", "zul", ["train", "test", "eval"], "vukuzenzele", "zulu")


def open_bible(config, lang, rows=3000):
    out = HERE / lang / "text" / "openbible.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    lines = []
    for offset in range(0, rows, 100):
        q = urllib.parse.urlencode({"dataset": "davidguzmanr/open-bible-resources", "config": config, "split": "train", "offset": offset, "length": 100})
        data = get(f"https://datasets-server.huggingface.co/rows?{q}")
        batch = [r["row"]["text"].strip() for r in data.get("rows", [])]
        if not batch:
            break
        lines += batch
        time.sleep(0.3)
    out.write_text("\n".join(lines), encoding="utf-8")
    print(f"open bible {lang}: {len(lines)} lines, {sum(map(len, lines))} chars")


if __name__ == "__main__":
    import sys
    for what in sys.argv[1:] or ["ndebele", "shona", "zulu"]:
        if what == "zulu":
            zulu()
        else:
            open_bible(what.capitalize(), what)
