"""Builds the "Ndebele, not Zulu" word list from evidence.

    python -I build_ndebele_guard.py

Counts every word in Zimbabwean Ndebele sources and in Zulu text. A word that is common in Zulu but (almost) never
appears in Zimbabwean Ndebele is a Zulu marker: if our Ndebele contains it, it is probably Zulu leaking in.
Also writes the Zimbabwean Ndebele word list (lexicon) used to sanity-check new sentences.

Zimbabwean Ndebele sources: the owner's school books, the Ndebele Constitution and the Open Bible Ndebele text.
NOT used as Ndebele: South African isiNdebele papers (dhasa-6734, lexikos-1258) - that is a different language.
Outputs: ndebele/lexicon.tsv, ndebele/zulu-markers.json
"""
import json, re
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
ZIM_NDEBELE = ["Grade 4 isiNdebele", "Grade 5 isiNdebele", "Constitution of Zimbabwe 2013 (PDF Format) Ndebele",
               "Understanding-Ndebele-Form-1-and-2-Study-Pack-Sample_Compress", "AS Ndebele topics", "openbible"]
WORD = re.compile(r"[a-z]+(?:-[a-z]+)?")


def words(text):
    # Nguni words end in a vowel; this also drops most English words and names mixed into the sources.
    return [w for w in WORD.findall(text.lower()) if len(w) >= 3 and w[-1] in "aeiou"]


nd = Counter()
for name in ZIM_NDEBELE:
    p = HERE / "ndebele" / "text" / f"{name}.txt"
    if p.exists():
        nd.update(words(p.read_text(encoding="utf-8")))
zu = Counter()
for p in (HERE / "zulu" / "text").glob("*.txt"):
    zu.update(words(p.read_text(encoding="utf-8")))

nd_total, zu_total = sum(nd.values()), sum(zu.values())
print(f"Zimbabwean Ndebele: {nd_total} words, {len(nd)} distinct. Zulu: {zu_total} words, {len(zu)} distinct.")

with open(HERE / "ndebele" / "lexicon.tsv", "w", encoding="utf-8") as f:
    for w, c in nd.most_common():
        f.write(f"{w}\t{c}\n")

# Zulu marker: seen at least 8 times in Zulu, and at least 25x rarer (per word of text) in Zimbabwean Ndebele.
markers = []
for w, c in zu.items():
    if c < 8:
        continue
    zu_rate = c / zu_total
    nd_rate = nd.get(w, 0) / nd_total
    if nd_rate * 25 <= zu_rate:
        markers.append({"word": w, "zulu": c, "ndebele": nd.get(w, 0)})
markers.sort(key=lambda m: -m["zulu"])
(HERE / "ndebele" / "zulu-markers.json").write_text(json.dumps(markers, ensure_ascii=False, indent=0), encoding="utf-8")
print(f"{len(markers)} Zulu marker words. Top 40:")
print(", ".join(f"{m['word']}({m['zulu']}/{m['ndebele']})" for m in markers[:40]))
