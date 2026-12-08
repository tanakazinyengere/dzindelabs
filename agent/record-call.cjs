// node record-call.cjs <script.json> [out-name]   Records a whole scripted call against the agent, as a phone would hear it.
// Acts as Twilio towards AGENT_URL (default: the hosted agent): plays each caller line in real time, waits for the agent to finish
// speaking, plays the agent's audio back at phone speed (honouring "clear" for barge-in and answering the hang-up "mark"), and writes
// out/<name>.wav (8 kHz, both sides mixed) plus out/<name>.json (who spoke when). The words are in the agent's call log.
// script.json: { "caller": [ { "lang": "shona"|"ndebele"|"english", "text": "...", "after": 1.0 } ] }   (after = pause before speaking, s)
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const WebSocket = require("ws");
const { pcmToMuLaw, muLawToPcm, down3, int16FromBytes, bytesFromInt16, wav } = require("./audio.cjs");

const [scriptFile, nameArg] = process.argv.slice(2);
const script = JSON.parse(fs.readFileSync(scriptFile, "utf8"));
const name = nameArg || path.basename(scriptFile, ".json");
const BASE = process.env.AGENT_URL || "https://dzindelabs.tanakazinyengere2.workers.dev";
const OUT = path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = require("../keys.cjs").geminiKey();
const LANG = { shona: "Shona", ndebele: "Zimbabwean Ndebele", english: "Zimbabwean English" };

// Caller voice: the real-time model reads the line once (voice Puck); cached by its text in out/caller-<hash>.pcm (24 kHz).
async function say(line) {
  const cache = path.join(OUT, `caller-${crypto.createHash("sha1").update(line.lang + line.text).digest("hex").slice(0, 12)}.pcm`);
  if (fs.existsSync(cache)) return fs.readFileSync(cache);
  const pcm = await new Promise((resolve, reject) => {
    const ws = new globalThis.WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${key}`);
    const chunks = [];
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: "models/gemini-3.8-live", generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: line.voice || "Puck" } } } },
      systemInstruction: { parts: [{ text: `Read the user's text aloud exactly as written, as a calm Zimbabwean caller speaking ${LANG[line.lang]} on the phone. Say nothing else.` }] } } }));
    ws.onmessage = async (e) => {
      const m = JSON.parse(typeof e.data === "string" ? e.data : Buffer.from(await e.data.arrayBuffer()).toString());
      if (m.setupComplete) ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: line.text }] }], turnComplete: true } }));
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
  const lines = [];
  for (const l of script.caller) lines.push(pcmToMuLaw(down3(int16FromBytes(await say(l)))));
  const callSid = "CArec" + Date.now();
  const twiml = await (await fetch(BASE + "/voice", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `CallSid=${callSid}` })).text();
  const ticket = (twiml.match(/name="ticket" value="([0-9a-f.]+)"/) || [])[1];
  if (!ticket) throw new Error("no ticket in TwiML: " + twiml.slice(0, 200));

  // Timeline in 20 ms frames (160 mu-law bytes each). The agent's audio plays from a cursor, as Twilio's buffer would.
  const t0 = Date.now();
  const frameAt = (ms) => Math.floor(ms / 20);
  const agent = [], caller = [], spans = [];
  let cursor = 0, lastAudio = 0, closed = false, pendingMark = null;
  const ws = new WebSocket(BASE.replace(/^http/, "ws") + "/media");
  await new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    const now = frameAt(Date.now() - t0);
    if (m.event === "media") {
      const b = Buffer.from(m.media.payload, "base64");
      if (cursor < now) cursor = now;
      for (let i = 0; i < b.length; i += 160) agent[cursor++] = b.subarray(i, i + 160);
      lastAudio = Date.now();
    } else if (m.event === "clear") { agent.length = Math.min(agent.length, now); cursor = now; }
    else if (m.event === "mark") pendingMark = m.mark.name;
  });
  ws.on("close", () => { closed = true; });
  const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  send({ event: "connected", protocol: "Call", version: "1.0.0" });
  send({ event: "start", streamSid: "MZrec", start: { streamSid: "MZrec", callSid, customParameters: { ticket }, mediaFormat: { encoding: "audio/x-mulaw", sampleRate: 8000, channels: 1 } } });
  const silence = Buffer.alloc(160, 0xff);
  const frame = (buf) => send({ event: "media", streamSid: "MZrec", media: { track: "inbound", payload: buf.toString("base64") } });
  // Clock-driven sender: one 20 ms frame per 20 ms of wall time (Windows timers are too coarse for sleep(20) per frame).
  // The caller line being spoken is queued; otherwise line noise (silence) is sent.
  let queue = [], sent = 0;
  const pump = setInterval(() => { const target = frameAt(Date.now() - t0); while (sent < target) { const f = queue.shift(); if (f) caller[sent] = f; frame(f || silence); sent++; } }, 5);
  // Wait until the agent has finished playing and been quiet for `gap` seconds (or the call ends).
  const waitForAgent = async (limit = 40000, gap = 2.0) => {
    const start = Date.now();
    while (!closed && Date.now() - start < limit) {
      await sleep(40);
      const playedOut = frameAt(Date.now() - t0) > cursor + gap * 50;
      if (pendingMark && frameAt(Date.now() - t0) >= cursor) { send({ event: "mark", streamSid: "MZrec", mark: { name: pendingMark } }); pendingMark = null; }
      if (lastAudio && playedOut && Date.now() - lastAudio > 2500) return;
    }
  };
  await waitForAgent(25000);
  for (let i = 0; i < lines.length && !closed; i++) {
    await sleep((script.caller[i].after ?? 0.6) * 1000);
    const from = sent;
    for (let f = 0; f < lines[i].length; f += 160) queue.push(lines[i].subarray(f, f + 160));
    while (queue.length && !closed) await sleep(20);
    spans.push({ who: "caller", lang: script.caller[i].lang, text: script.caller[i].text, from: from / 50, to: sent / 50 });
    lastAudio = 0;
    await waitForAgent();
  }
  clearInterval(pump);
  const ended = closed ? "agent hung up" : "caller hung up";
  if (!closed) { send({ event: "stop", streamSid: "MZrec" }); ws.close(); }
  await sleep(300);

  // Mix both sides into one phone-quality track and note where the agent spoke.
  const n = Math.max(agent.length, caller.length);
  const out = new Int16Array(n * 160);
  let run = null;
  for (let f = 0; f < n; f++) {
    const a = agent[f] ? muLawToPcm(agent[f]) : null, c = caller[f] ? muLawToPcm(caller[f]) : null;
    for (let k = 0; k < 160; k++) out[f * 160 + k] = Math.max(-32768, Math.min(32767, (a ? a[k] : 0) + (c ? c[k] : 0)));
    const speaking = a && a.some((v) => Math.abs(v) > 600);
    if (speaking) { if (run && f - run.to <= 25) run.to = f; else { if (run) spans.push({ who: "agent", from: run.from / 50, to: (run.to + 1) / 50 }); run = { from: f, to: f }; } }
  }
  if (run) spans.push({ who: "agent", from: run.from / 50, to: (run.to + 1) / 50 });
  spans.sort((x, y) => x.from - y.from);
  fs.writeFileSync(path.join(OUT, `${name}.wav`), wav(bytesFromInt16(out), 8000));
  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify({ callSid, agent: BASE, ended, seconds: n / 50, spans }, null, 1));
  console.log(`${callSid}: ${(n / 50).toFixed(1)} s, ${ended} -> out/${name}.wav`);
  for (const s of spans) console.log(`  ${s.from.toFixed(1).padStart(5)}-${s.to.toFixed(1).padEnd(5)} ${s.who.padEnd(6)} ${s.text || ""}`);
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
