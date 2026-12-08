"""python pdf_text.py <pdf> <out.txt>   Extracts the text layer of a PDF (no OCR). Prints pages and characters found."""
import sys
from pypdf import PdfReader
r = PdfReader(sys.argv[1])
parts = [(p.extract_text() or "") for p in r.pages]
open(sys.argv[2], "w", encoding="utf-8").write("\n\f\n".join(parts))
print(f"{len(r.pages)} pages, {sum(len(x) for x in parts)} chars, {sum(1 for x in parts if len(x.strip()) > 50)} pages with text")
