// node intelligibility.cjs   Objective score next to the human one: Gemini (free key, never printed) transcribes every engine's
// reading of every test line, and we count how many words come back different from what the voice was asked to say.
// Lower = clearer. Writes out/intelligibility.json and prints a table.
const fs = require("fs");
const path = require("path");
const key = (fs.readFileSync("C:/Users/User/projects/_ops/credentials.md", "utf8").match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
const MODEL = process.env.MODEL || "gemini-3.8-flash";
const OUT = path.join(__dirname, "out");
const LINES = JSON.parse(fs.readFileSync(path.join(__dirname, "sentences.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (t) => t.toLowerCase().replace(/[^\p{L}\s']/gu, " ").split(/\s+/).filter(Boolean);
function wer(ref, hyp) {
  const a = norm(ref), b = norm(hyp);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return { errors: d[a.length][b.length], words: a.length };
}
async function transcribe(file, lang) {
  const body = { contents: [{ parts: [
    { inlineData: { mimeType: "audio/wav", data: fs.readFileSync(file).toString("base64") } },
    { text: `This is ${lang} speech. Write down exactly what is said, word for word, in ${lang} spelling. If a word is unclear, write what it sounds like. Output only the transcript.` }
  ] }] };
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join("");
    if (text) return text.trim();
    await sleep(20000);
  }
  return null;
}
(async () => {
  const engines = ["gemini", "mms", "openbible-v1"].filter((e) => fs.existsSync(path.join(OUT, e)));
  const results = {};
  for (const engine of engines) {
    results[engine] = {};
    for (const [lang, key2] of [["Shona", "shona"], ["Zimbabwean Ndebele", "ndebele"]]) {
      let errors = 0, words = 0, rows = [];
      for (const line of LINES[key2]) {
        const file = path.join(OUT, engine, line.id + ".wav");
        if (!fs.existsSync(file)) continue;
        const heard = await transcribe(file, lang);
        if (heard == null) { rows.push({ id: line.id, heard: null }); continue; }
        const w = wer(line.text, heard);
        errors += w.errors; words += w.words;
        rows.push({ id: line.id, heard, wer: Math.round((100 * w.errors) / w.words) });
        await sleep(5000);
      }
      if (words) results[engine][key2] = { wer: Math.round((100 * errors) / words), rows };
    }
    fs.writeFileSync(path.join(OUT, "intelligibility.json"), JSON.stringify(results, null, 1));
  }
  console.log("words misheard (lower is clearer)");
  for (const [engine, r] of Object.entries(results)) console.log(engine.padEnd(14), "Shona", (r.shona ? r.shona.wer + "%" : "-").padEnd(6), "Ndebele", r.ndebele ? r.ndebele.wer + "%" : "-");
})().catch((e) => { console.error(e.message); process.exit(1); });
