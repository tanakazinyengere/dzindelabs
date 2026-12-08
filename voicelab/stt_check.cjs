// node stt_check.cjs [count]   Can Gemini understand spoken Shona and Ndebele? Takes short real recordings from the Open Bible
// dataset (CC-BY-SA, with the true text), asks Gemini (free key, never printed) to transcribe them, and prints the word error rate.
const fs = require("fs");
const path = require("path");
const creds = fs.readFileSync("C:/Users/User/projects/_ops/credentials.md", "utf8");
const key = (creds.match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
const MODEL = process.env.MODEL || "gemini-3.8-flash";
const COUNT = Number(process.argv[2] || 4);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (t) => t.toLowerCase().replace(/[^\p{L}\s']/gu, " ").split(/\s+/).filter(Boolean);
function wer(ref, hyp) {
  const a = norm(ref), b = norm(hyp);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return { errors: d[a.length][b.length], words: a.length };
}
async function gemini(audio, mime, lang) {
  const body = { contents: [{ parts: [
    { inlineData: { mimeType: mime, data: audio.toString("base64") } },
    { text: `This is ${lang} speech. Write down exactly what is said, word for word, in ${lang} spelling. Output only the transcript.` }
  ] }] };
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join("");
    if (text) return text.trim();
    if (r.status === 429 || r.status === 503) { await sleep(20000); continue; }
    return "(error " + r.status + ")";
  }
  return "(gave up)";
}
(async () => {
  const out = path.join(__dirname, "out", "stt");
  fs.mkdirSync(out, { recursive: true });
  for (const [config, lang] of [["Shona", "Shona"], ["Ndebele", "Zimbabwean Ndebele"]]) {
    const res = await (await fetch(`https://datasets-server.huggingface.co/rows?dataset=davidguzmanr/open-bible-resources&config=${config}&split=test&offset=0&length=60`)).json();
    const rows = (res.rows || []).map((r) => r.row).filter((r) => Number(r.duration_seconds) <= 9).slice(0, COUNT);
    let errors = 0, words = 0;
    for (const [i, row] of rows.entries()) {
      const src = row.audio[0].src;
      const audio = Buffer.from(await (await fetch(src)).arrayBuffer());
      const mime = /\.mp3/.test(src) ? "audio/mpeg" : "audio/wav";
      fs.writeFileSync(path.join(out, `${config}-${i}${mime === "audio/mpeg" ? ".mp3" : ".wav"}`), audio);
      const hyp = await gemini(audio, mime, lang);
      const w = wer(row.text, hyp);
      errors += w.errors; words += w.words;
      console.log(`${config} ${i} (${row.duration_seconds}s) WER ${Math.round((100 * w.errors) / w.words)}%\n  said:  ${row.text}\n  heard: ${hyp}`);
      await sleep(6000);
    }
    console.log(`== ${config}: overall word error rate ${Math.round((100 * errors) / Math.max(1, words))}% over ${words} words\n`);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
