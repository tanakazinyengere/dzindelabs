// node gemini_tts.cjs [list]   Reads the test sentences with Gemini's speech model (free API key, read from credentials.md
// inside this script and never printed). "list" prints the available speech-capable model names only.
// Output: out/gemini/<id>.wav
const fs = require("fs");
const path = require("path");
const creds = fs.readFileSync("C:/Users/User/projects/_ops/credentials.md", "utf8");
const key = (creds.match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
if (!key) { console.error("no Gemini key found"); process.exit(1); }
const API = "https://generativelanguage.googleapis.com/v1beta";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function wav(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

(async () => {
  const models = (await (await fetch(`${API}/models?pageSize=200&key=${key}`)).json()).models || [];
  const tts = models.map((m) => m.name.replace("models/", "")).filter((n) => /tts/i.test(n));
  if (process.argv[2] === "list") { console.log(tts.join("\n")); return; }
  const model = process.argv[2] || tts.find((n) => /3.8-flash-tts$/.test(n)) || tts.find((n) => /flash/.test(n)) || tts[0];
  if (!model) { console.error("no speech model available on this key"); process.exit(1); }
  console.log("model:", model);
  const lines = JSON.parse(fs.readFileSync(path.join(__dirname, "sentences.json"), "utf8"));
  const out = path.join(__dirname, "out", "gemini");
  fs.mkdirSync(out, { recursive: true });
  for (const [lang, list] of [["Shona", lines.shona], ["Zimbabwean Ndebele (isiNdebele, closely related to Zulu, with click consonants)", lines.ndebele]]) {
    for (const s of list) {
      const body = {
        contents: [{ parts: [{ text: `Say this in ${lang}, as a warm, calm native-speaker clinic receptionist from Zimbabwe, pronouncing every consonant and click correctly: ${s.text}` }] }],
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } } }
      };
      for (let attempt = 0; attempt < 4; attempt++) {
        const r = await fetch(`${API}/models/${model}:generateContent?key=${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json();
        const data = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data;
        if (data) { fs.writeFileSync(path.join(out, s.id + ".wav"), wav(Buffer.from(data, "base64"))); console.log(s.id, "ok"); break; }
        console.log(s.id, "status", r.status, (j.error?.message || "").slice(0, 120));
        if (r.status === 429) await sleep(25000); else break;
      }
      await sleep(7000);
    }
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
