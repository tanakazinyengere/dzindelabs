"""python -I word_counts.py <word-or-prefix> ...   How often each word (or word start, with a trailing *) appears in every
reference text, per million words, so a usage question ("namuhla or lamuhla?") is settled by evidence.
Ndebele sources: research/ndebele/text/*.txt. Zulu: research/zulu/text/*.txt. Shona: research/shona/text/*.txt."""
import re, sys
from pathlib import Path

HERE = Path(__file__).parent
queries = sys.argv[1:]
rows = []
for lang in ["ndebele", "zulu", "shona"]:
    for f in sorted((HERE / lang / "text").glob("*.txt")):
        words = re.findall(r"[a-zA-Z']+", f.read_text(encoding="utf-8").lower())
        if len(words) < 500:
            continue
        counts = []
        for q in queries:
            q = q.lower()
            n = sum(1 for w in words if (w.startswith(q[:-1]) if q.endswith("*") else w == q))
            counts.append(n)
        rows.append((f"{lang}/{f.stem[:34]}", len(words), counts))
w = max(len(q) for q in queries) + 2
print(f"{'source':44}{'words':>9}" + "".join(f"{q:>{w}}" for q in queries))
for name, total, counts in rows:
    print(f"{name:44}{total:>9}" + "".join(f"{c:>{w}}" for c in counts))
