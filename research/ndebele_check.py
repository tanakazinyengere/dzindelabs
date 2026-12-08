"""Checks Ndebele text for Zulu leaking in and for words never seen in Zimbabwean Ndebele.

    python -I ndebele_check.py ../recorder/public/script/ndebele.json     # a recorder script (list of {id, text})
    python -I ndebele_check.py "Salibonani, ngingakunceda njani namuhla?"   # one sentence

Flags, per line:
  ZULU     a word on the Zulu-marker list (common in Zulu, absent from Zimbabwean Ndebele sources)
  RULE     a known Zulu form: sh (Ndebele uses tsh), na-/no- "with/and/have" (Ndebele la-/lo-), nina/ni- (Ndebele lina/li-)
  OWNER    a word the owner has corrected (research/ndebele/owner-corrections.json)
  UNSEEN   a word not found anywhere in the Zimbabwean Ndebele sources (could be fine, could be wrong: worth a look)
"""
import json, re, sys
from pathlib import Path

HERE = Path(__file__).parent
markers = {m["word"] for m in json.loads((HERE / "ndebele" / "zulu-markers.json").read_text(encoding="utf-8"))}
lexicon = {l.split("\t")[0] for l in (HERE / "ndebele" / "lexicon.tsv").read_text(encoding="utf-8").splitlines()}
owner = {c["wrong"]: c["right"] for c in json.loads((HERE / "ndebele" / "owner-corrections.json").read_text(encoding="utf-8"))}
RULES = [
    (re.compile(r"\b\w*(?<!t)sh\w*", re.I), "Zulu 'sh': Zimbabwean Ndebele uses 'tsh' (tshaya, tshela)"),
    (re.compile(r"\bna(mi|we|ye|thi|bo|lo|zo|so|wo)\b", re.I), "Zulu 'na-' (with/and): Ndebele uses 'la-' (lami, lawe, labo)"),
    (re.compile(r"\b(ngi|u|si|ba|ku)no[a-z]+", re.I), "Possible Zulu 'no-' (have): Ndebele uses 'lo-' (ngilomkhuhlane)"),
    (re.compile(r"\bnina\b|\bnin(jani|ya)\w*", re.I), "Zulu 'nina/ni-' (you, plural): Ndebele uses 'lina/li-' (linjani)"),
]


def check(text):
    issues = []
    for w in re.findall(r"[A-Za-z]+", text):
        lw = w.lower()
        if lw in owner:
            issues.append(f"OWNER  {w} -> {owner[lw]}")
        elif lw in markers:
            issues.append(f"ZULU   {w}")
        elif len(lw) >= 4 and lw[-1] in "aeiou" and lw not in lexicon:
            issues.append(f"UNSEEN {w}")
    for rx, why in RULES:
        for m in rx.finditer(text):
            issues.append(f"RULE   {m.group(0)}: {why}")
    return issues


if __name__ == "__main__":
    arg = sys.argv[1]
    p = Path(arg)
    lines = json.loads(p.read_text(encoding="utf-8")) if p.exists() else [{"id": "-", "text": arg}]
    flagged = 0
    counts = {}
    for l in lines:
        found = check(l["text"])
        if any(not f.startswith("UNSEEN") for f in found):
            flagged += 1
        for f in found:
            counts[f.split()[0]] = counts.get(f.split()[0], 0) + 1
        if found:
            print(f"{l['id']}: {l['text']}\n    " + "\n    ".join(found))
    print(f"\n{len(lines)} lines, {flagged} with Zulu/owner/rule flags; totals {counts}")
