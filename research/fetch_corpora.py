"""Downloads the openly licensed reference text used to keep our Ndebele Ndebele (not Zulu) and our Shona Shona.

    python -I fetch_corpora.py

- Zulu Wikipedia (CC-BY-SA): random articles as plain text -> zulu/text/zuwiki.txt. Used ONLY as the "this is Zulu" side
  of the comparison, never as Ndebele data.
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


def zulu_wiki(target_chars=3_000_000):
    out = HERE / "zulu" / "text" / "zuwiki.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    seen, total, parts = set(), 0, []
    while total < target_chars and len(seen) < 6000:
        q = urllib.parse.urlencode({"action": "query", "format": "json", "generator": "random", "grnnamespace": 0, "grnlimit": 20,
                                    "prop": "extracts", "explaintext": 1, "exlimit": 20})
        pages = get(f"https://zu.wikipedia.org/w/api.php?{q}").get("query", {}).get("pages", {})
        for p in pages.values():
            if p["pageid"] in seen or len(p.get("extract", "")) < 300:
                continue
            seen.add(p["pageid"])
            parts.append(p["extract"])
            total += len(p["extract"])
        time.sleep(2)
    out.write_text("\n\n".join(parts), encoding="utf-8")
    print(f"zulu wikipedia: {len(parts)} articles, {total} chars")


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
            zulu_wiki()
        else:
            open_bible(what.capitalize(), what)
