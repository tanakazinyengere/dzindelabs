// node test-call.cjs [shona|ndebele]   A pretend phone call with no Twilio credit used: starts the agent on :8792, acts as
// Twilio (TwiML request, Media Stream start, 20 ms mu-law frames in real time), plays a recorded caller asking for an
// appointment, and saves everything the agent said to out/test-call-<lang>.wav plus the call transcript.
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const WebSocket = require("ws");
const { pcmToMuLaw, muLawToPcm, down3, int16FromBytes, bytesFromInt16, wav } = require("./audio.cjs");

const lang = process.argv[2] || "shona";
const CALLER = {
  shona: "Mhoroi. Ndinoda kubhuka nguva yekuona chiremba neChipiri mangwanani, pa9 o'clock. Zita rangu ndiTendai Moyo. Ndine chikosoro chave nevhiki mbiri.",
  ndebele: "Salibonani. Ngicela ukubhukha isikhathi sokubona udokotela ngoLwesibili ekuseni, ngo-9. Ibizo lami nginguThandeka Ncube. Ngilomkhuhlane osulamaviki amabili.",
}[lang];
const OUT = path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = require("../keys.cjs").geminiKey();

// Caller voice: made once with the real-time model reading the line, cached in out/caller-<lang>.pcm (24 kHz).
async function callerAudio() {
  const cache = path.join(OUT, `caller-${lang}.pcm`);
  if (fs.existsSync(cache)) return fs.readFileSync(cache);
  const pcm = await new Promise((resolve, reject) => {
    const ws = new globalThis.WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${key}`);
    const chunks = [];
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: "models/gemini-3.8-live", generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } } } },
      systemInstruction: { parts: [{ text: `Read the user's text aloud exactly as written, as a Zimbabwean caller speaking ${lang === "shona" ? "Shona" : "Zimbabwean Ndebele"} on the phone. Say nothing else.` }] } } }));
    ws.onmessage = async (e) => {
      const m = JSON.parse(typeof e.data === "string" ? e.data : Buffer.from(await e.data.arrayBuffer()).toString());
      if (m.setupComplete) ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: CALLER }] }], turnComplete: true } }));
      for (const p of m.serverContent?.modelTurn?.parts || []) if (p.inlineData?.data) chunks.push(Buffer.from(p.inlineData.data, "base64"));
      if (m.serverContent?.turnComplete) { ws.close(); resolve(Buffer.concat(chunks)); }
      if (m.error) reject(new Error(m.error.message));
    };
    ws.onerror = () => reject(new Error("caller voice socket error"));
  });
  fs.writeFileSync(cache, pcm);
  return pcm;
}

(async () => {
  let ok = true;
  const check = (name, pass) => { ok = ok && pass; console.log(pass ? "ok  " : "FAIL", name); };
  const caller = pcmToMuLaw(down3(int16FromBytes(await callerAudio())));
  // AGENT_URL=https://<host> tests a hosted agent instead of starting server.cjs here (its transcript is in the host's logs).
  const remote = process.env.AGENT_URL;
  const base = remote || "http://127.0.0.1:8792";
  const server = remote ? null : spawn("node", ["server.cjs"], { cwd: __dirname, stdio: "ignore", env: { ...process.env, PORT: "8792", TWILIO_AUTH_TOKEN: "" } });
  const said = [];
  const callSid = "CAtest" + Date.now();
  try {
    for (let i = 0; i < 20; i++) { try { if ((await fetch(base + "/health")).ok) break; } catch {} await sleep(300); }
    const twiml = await (await fetch(base + "/voice", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `CallSid=${callSid}` })).text();
    const ticket = (twiml.match(/name="ticket" value="([0-9a-f.]+)"/) || [])[1];
    check("TwiML opens a media stream with a one-time ticket", /<Connect><Stream url="wss:\/\/[^"]+\/media">/.test(twiml) && !!ticket);

    const ws = new WebSocket(base.replace(/^http/, "ws") + "/media");
    await new Promise((r) => ws.on("open", r));
    let lastAudio = 0, cleared = 0;
    ws.on("message", (raw) => {
      const m = JSON.parse(raw);
      if (m.event === "media") { said.push(Buffer.from(m.media.payload, "base64")); lastAudio = Date.now(); }
      if (m.event === "clear") cleared++;
    });
    ws.send(JSON.stringify({ event: "connected", protocol: "Call", version: "1.0.0" }));
    ws.send(JSON.stringify({ event: "start", streamSid: "MZtest", start: { streamSid: "MZtest", callSid, customParameters: { ticket }, mediaFormat: { encoding: "audio/x-mulaw", sampleRate: 8000, channels: 1 } } }));
    const silence = Buffer.alloc(160, 0xff);
    const frame = (buf) => ws.send(JSON.stringify({ event: "media", streamSid: "MZtest", media: { track: "inbound", payload: buf.toString("base64") } }));
    // Line noise (silence) while the agent greets, until it has been quiet for 1.5 s.
    const t0 = Date.now();
    while (Date.now() - t0 < 25000 && !(lastAudio && Date.now() - lastAudio > 1500)) { frame(silence); await sleep(20); }
    const bytes = () => said.reduce((n, b) => n + b.length, 0);
    const greeting = bytes();
    check("agent greets first (over 1 s of speech)", greeting > 8000);
    for (let i = 0; i < caller.length; i += 160) { frame(caller.subarray(i, i + 160)); await sleep(20); }
    const t1 = Date.now(); lastAudio = 0;
    while (Date.now() - t1 < 30000 && !(lastAudio && Date.now() - lastAudio > 2500)) { frame(silence); await sleep(20); }
    check("agent answers the caller (over 1 s of speech)", bytes() - greeting > 8000);
    ws.close();
    await sleep(500);
  } catch (e) { ok = false; console.log("FAIL", e.message); }
  finally { server?.kill(); }

  const pcm = muLawToPcm(Buffer.concat(said));
  fs.writeFileSync(path.join(OUT, `test-call-${lang}.wav`), wav(bytesFromInt16(pcm), 8000));
  const tf = path.join(__dirname, "calls", `${callSid}.jsonl`);
  const lines = fs.existsSync(tf) ? fs.readFileSync(tf, "utf8").trim().split("\n").map(JSON.parse) : [];
  for (const l of lines) console.log(`  ${l.who.padEnd(7)} ${l.text}`);
  if (!remote) check("transcript has both sides", lines.some((l) => l.who === "caller") && lines.some((l) => l.who === "agent"));
  console.log(`${(pcm.length / 8000).toFixed(1)}s of agent audio -> out/test-call-${lang}.wav`);
  console.log(ok ? "call works" : "call has problems");
  process.exit(ok ? 0 : 1);
})();
