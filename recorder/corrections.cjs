// node corrections.cjs [lineId...]   Writes down what a reader actually said in each recording (word for word, any
// language), plus any spoken corrections ("it should be ... not ..."), so the owner's spoken fixes become text we can use.
// Saves recordings/transcripts.jsonl. Gemini key read inside this script, never printed.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { geminiKey } = require("../keys.cjs");
const REC = path.join(__dirname, "recordings");
const MODELS = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-flash-latest", "gemini-3.5-flash"];
const key = geminiKey();
const want = new Set(process.argv.slice(2));
const clips = fs.readFileSync(path.join(REC, "clips.jsonl"), "utf8").trim().split("\n").map(JSON.parse).filter((c) => !want.size || want.has(c.lineId));
const outFile = path.join(REC, "transcripts.jsonl");
const done = new Set(fs.existsSync(outFile) ? fs.readFileSync(outFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).file) : []);

const PROMPT = (c) => `This is a native speaker reading a clinic sentence in ${c.lang === "ndebele" ? "Zimbabwean (Northern) isiNdebele" : "ChiShona"}. They were shown: "${c.text}".
They may also explain out loud, in English or ${c.lang === "ndebele" ? "isiNdebele" : "ChiShona"}, what was wrong with the sentence and how it should be said.
Return JSON only: {"verbatim": "<everything they said, word for word, in the original languages>", "corrected_sentence": "<the sentence as they say it should be, in ${c.lang === "ndebele" ? "isiNdebele" : "ChiShona"}>", "corrections": ["<each specific fix they state, e.g. 'use X not Y' or 'X is Zulu, Ndebele says Y'>"], "notes": "<pronunciation or meaning notes they give>"}`;

(async () => {
  for (const c of clips) {
    if (done.has(c.file)) continue;
    const wav = path.join(require("os").tmpdir(), `dz-${c.lineId}.ogg`);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", path.join(REC, c.file), "-ar", "16000", "-ac", "1", "-c:a", "libopus", "-b:a", "24k", wav]);
    const audio = fs.readFileSync(wav).toString("base64");
    let result = null;
    for (const model of MODELS) {
      let r;
      try { r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ inlineData: { mimeType: "audio/ogg", data: audio } }, { text: PROMPT(c) }] }], generationConfig: { responseMimeType: "application/json", temperature: 0 } }),
      }); } catch (e) { console.log(`  ${model}: ${e.message}`); continue; }
      if (!r.ok) { console.log(`  ${model}: ${r.status}`); continue; }
      const j = await r.json();
      try { result = { model, ...JSON.parse(j.candidates[0].content.parts[0].text) }; break; } catch { console.log(`  ${model}: unreadable answer`); }
    }
    fs.unlinkSync(wav);
    if (!result) { console.log(c.lineId, "no model available right now"); continue; }
    fs.appendFileSync(outFile, JSON.stringify({ file: c.file, lineId: c.lineId, lang: c.lang, shown: c.text, ...result }) + "\n");
    console.log(`\n${c.lineId} (${result.model})\n  shown:     ${c.text}\n  corrected: ${result.corrected_sentence}\n  said:      ${result.verbatim}\n  fixes:     ${(result.corrections || []).join(" | ")}\n  notes:     ${result.notes || ""}`);
  }
})();
