// node voice_bakeoff.cjs [lang] [voice,voice,...]   Each Gemini Live voice reads the same test lines; the audio goes
// through the real phone path (24 kHz -> 8 kHz mu-law -> back), and is saved to out/bakeoff/<voice>-<id>.wav with a
// manifest, ready for the engine's by-ear check (dzinde.listen). Key read here, never printed.
const fs = require("fs");
const path = require("path");
const { geminiToTwilio, muLawToPcm, bytesFromInt16, wav } = require("../agent/audio.cjs");
const key = require("../keys.cjs").geminiKey();
const MODEL = process.env.LIVE_MODEL || "gemini-3.8-live";
const lang = process.argv[2] || "shona";
const VOICES = (process.argv[3] || "Kore,Puck,Charon,Fenrir,Aoede,Leda,Orus,Zephyr").split(",");
const S = JSON.parse(fs.readFileSync(path.join(__dirname, "sentences.json"), "utf8"));
const LINES = { shona: ["sn2", "sn3"], ndebele: ["nd1", "nd3"] }[lang].map((id) => S[lang].find((l) => l.id === id));
const NAME = { shona: "ChiShona", ndebele: "Zimbabwean Ndebele (isiNdebele)" }[lang];
const OUT = path.join(__dirname, "out", "bakeoff");
fs.mkdirSync(OUT, { recursive: true });

function say(text, voice) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${key}`);
    const chunks = [];
    const timer = setTimeout(() => { ws.close(); reject(new Error("timeout")); }, 45000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: {
      model: `models/${MODEL}`,
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      systemInstruction: { parts: [{ text: `You are a warm Zimbabwean clinic receptionist on the phone. Read the user's text aloud exactly as written, in ${NAME}, with a natural Zimbabwean accent, clearly and not too fast. Say nothing else.` }] },
    } }));
    ws.onmessage = async (e) => {
      const m = JSON.parse(typeof e.data === "string" ? e.data : Buffer.from(await e.data.arrayBuffer()).toString());
      if (m.setupComplete) ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } }));
      for (const p of m.serverContent?.modelTurn?.parts || []) if (p.inlineData?.data) chunks.push(Buffer.from(p.inlineData.data, "base64"));
      if (m.serverContent?.turnComplete) { clearTimeout(timer); ws.close(); resolve(Buffer.concat(chunks)); }
      if (m.error) { clearTimeout(timer); reject(new Error(m.error.message)); }
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error("socket error")); };
    ws.onclose = (e) => { if (e.code !== 1000 && e.code !== 1005) { clearTimeout(timer); reject(new Error("closed " + e.code)); } };
  });
}

(async () => {
  const manifest = [];
  for (const voice of VOICES) {
    for (const line of LINES) {
      try {
        const pcm24 = await say(line.text, voice);
        const phone = bytesFromInt16(muLawToPcm(geminiToTwilio(pcm24))); // exactly what a caller hears
        const file = path.join(OUT, `${voice}-${line.id}.wav`);
        fs.writeFileSync(file, wav(phone, 8000));
        manifest.push({ voice, id: line.id, lang, text: line.text, file });
        console.log(voice, line.id, (pcm24.length / 48000).toFixed(1) + "s");
      } catch (e) { console.log(voice, line.id, "failed:", e.message); }
    }
  }
  fs.writeFileSync(path.join(OUT, `manifest-${lang}.json`), JSON.stringify(manifest, null, 1));
})();
