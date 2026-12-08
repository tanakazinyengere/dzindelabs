// node make_script.cjs [perTheme]   Drafts the clinic recording script with Gemini (free key, never printed):
// short phone-call sentences in Zimbabwean Shona and Zimbabwean (Northern) Ndebele, grouped by theme, written to
// ../recorder/public/script/<lang>.json. Readers correct the wording while recording, so the drafts only need to be close.
const fs = require("fs");
const path = require("path");
const creds = fs.readFileSync("C:/Users/User/projects/_ops/credentials.md", "utf8");
const key = (creds.match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
const MODEL = process.env.MODEL || "gemini-3.8-flash";
const PER = Number(process.argv[2] || 40);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const THEMES = [
  "receptionist greetings, language choice, asking the caller's name, age and village or suburb, and polite closings",
  "a caller describing symptoms in everyday words: fever, headache, cough, diarrhoea, vomiting, rash, pain in different body parts, pregnancy, a sick child",
  "the agent asking follow-up questions: how long, how bad, which part of the body, any blood, any trouble breathing, medicines already taken",
  "advice and instructions: drink water, rest, take medicine twice a day after food, come to the clinic, go to hospital now, call an ambulance",
  "times, dates, days of the week, ages, phone numbers and amounts of medicine spoken in full words, plus booking and changing appointments",
  "sentences packed with the language's hardest sounds, still sounding like natural clinic-phone speech"
];
const LANGS = {
  shona: "Zimbabwean ChiShona as spoken in Harare (standard Shona spelling: sv, zv, dz, ts, mh, nh, bh, vh, pf, ng', etc.)",
  ndebele: "Zimbabwean isiNdebele (Northern Ndebele, as spoken in Bulawayo and Matabeleland). Use Ndebele words and spelling, NOT South African Zulu (e.g. 'lamuhla', 'kumbe', 'njalo', 'lokhu', 'emtholampilo'). Use the clicks c, q, x and their gc, gq, gx, nc, nq, nx forms, and dl, hl, where natural."
};
async function ask(prompt) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.9 } })
    });
    const j = await r.json();
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join("");
    if (text) return JSON.parse(text);
    console.log("  retry", r.status, (j.error?.message || "").slice(0, 80));
    await sleep(25000);
  }
  throw new Error("Gemini did not answer");
}
(async () => {
  const outDir = path.join(__dirname, "..", "recorder", "public", "script");
  fs.mkdirSync(outDir, { recursive: true });
  for (const [lang, desc] of Object.entries(LANGS)) {
    const file = path.join(outDir, lang + ".json");
    const lines = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
    const seen = new Set(lines.map((l) => l.text.toLowerCase()));
    for (const [t, theme] of THEMES.entries()) {
      if (lines.some((l) => l.theme === t)) continue;
      const items = await ask(`Write ${PER} different short sentences (4 to 14 words each) in ${desc}, for a phone call between a clinic voice agent and a caller. Theme: ${theme}. Natural spoken language a real person would say on the phone, not formal or biblical. Return a JSON array of objects {"text": "<sentence>", "en": "<English meaning>"}.`);
      let added = 0;
      for (const it of items) {
        const text = String(it.text || "").trim();
        if (!text || seen.has(text.toLowerCase()) || text.split(/\s+/).length > 18) continue;
        seen.add(text.toLowerCase());
        lines.push({ id: `${lang === "shona" ? "sn" : "nd"}${String(lines.length + 1).padStart(4, "0")}`, theme: t, text, en: String(it.en || "").trim() });
        added++;
      }
      fs.writeFileSync(file, JSON.stringify(lines, null, 1));
      console.log(lang, "theme", t, "+", added, "=", lines.length);
      await sleep(8000);
    }
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
