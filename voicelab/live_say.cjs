// node live_say.cjs [model]   Asks a Gemini real-time (Live) model to say one Shona and one Ndebele test line and saves
// out/live/<id>.wav, to hear whether the phone-speed model keeps the clicks. Key read here, never printed.
const fs = require("fs");
const path = require("path");
const key = (fs.readFileSync("C:/Users/User/projects/_ops/credentials.md", "utf8").match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
const model = process.argv[2] || "gemini-3.8-live";
const S = JSON.parse(fs.readFileSync(path.join(__dirname, "sentences.json"), "utf8"));
const OUT = path.join(__dirname, "out", "live");
fs.mkdirSync(OUT, { recursive: true });

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

function say(line, lang) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${key}`);
    const chunks = [];
    const timer = setTimeout(() => { ws.close(); reject(new Error("timeout")); }, 45000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: {
      model: `models/${model}`,
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } } },
      systemInstruction: { parts: [{ text: `You are a warm Zimbabwean clinic receptionist. Read the user's text aloud exactly as written, in ${lang} with a natural Zimbabwean accent. Pronounce every click (c, q, x, gc, gq, gx, nc, nq, nx) and lateral (dl, hl) properly. Say nothing else.` }] },
    } }));
    ws.onmessage = async (e) => {
      const m = JSON.parse(typeof e.data === "string" ? e.data : Buffer.from(await e.data.arrayBuffer()).toString());
      if (m.setupComplete) ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: line.text }] }], turnComplete: true } }));
      for (const p of m.serverContent?.modelTurn?.parts || []) if (p.inlineData?.data) chunks.push(Buffer.from(p.inlineData.data, "base64"));
      if (m.serverContent?.turnComplete) { clearTimeout(timer); ws.close(); resolve(Buffer.concat(chunks)); }
      if (m.error) { clearTimeout(timer); reject(new Error(m.error.message)); }
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error("socket error")); };
    ws.onclose = (e) => { if (e.code !== 1000 && e.code !== 1005) { clearTimeout(timer); reject(new Error("closed " + e.code + " " + e.reason)); } };
  });
}

(async () => {
  for (const [lang, name] of [["shona", "Shona"], ["ndebele", "Zimbabwean Ndebele (isiNdebele)"]]) {
    const line = S[lang][0];
    try {
      const pcm = await say(line, name);
      fs.writeFileSync(path.join(OUT, `${line.id}.wav`), wav(pcm, 24000));
      console.log(line.id, (pcm.length / 48000).toFixed(1) + "s");
    } catch (e) { console.log(line.id, "failed:", e.message); }
  }
})();
