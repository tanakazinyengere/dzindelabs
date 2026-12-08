// node server.cjs   Dzinde Labs clinic phone agent.
// Twilio calls POST /voice -> we answer with TwiML that opens a Media Stream to wss://<host>/media.
// Each call is bridged to a Gemini real-time (Live) session: caller audio in, spoken reply out, with barge-in,
// clinic tools (booking, clinic facts, emergency guidance, hang-up) and a transcript per call in calls/.
// Env: PORT (8795), GEMINI_API_KEY (else KEY_FILE in .env.local, see keys.cjs), LIVE_MODEL, VOICE,
//      PUBLIC_HOST (else taken from the request), TWILIO_AUTH_TOKEN (if set, /voice requests must be signed by Twilio).
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");
const { twilioToGemini, geminiToTwilio } = require("./audio.cjs");

const PORT = Number(process.env.PORT || 8795);
const MODEL = process.env.LIVE_MODEL || "gemini-3.8-live";
const VOICE = process.env.VOICE || "Kore";
const KEY = (() => { try { return require("../keys.cjs").geminiKey(); } catch { return ""; } })();
const CLINIC = JSON.parse(fs.readFileSync(path.join(__dirname, "clinic.json"), "utf8"));
const CALLS = path.join(__dirname, "calls");
fs.mkdirSync(CALLS, { recursive: true });
const tickets = new Map(); // one-time tokens: only calls that came through /voice may open a stream
// Optional private Dzinde engine (word library + Ndebele-not-Zulu guide). The agent runs without it.
const ENGINE = process.env.ENGINE_DIR || path.join(__dirname, "..", "..", "dzindelabs-engine");
const GUIDE = (() => {
  try {
    const g = JSON.parse(fs.readFileSync(path.join(ENGINE, "export", "ndebele-guide.json"), "utf8"));
    return `\nZimbabwean Ndebele word guide (from our word library; follow it exactly when speaking Ndebele):\n- ${g.rules.concat(g.words).join("\n- ")}`;
  } catch { return ""; }
})();

const PROMPT = `You are the phone receptionist for ${CLINIC.name} in Zimbabwe, built by Dzinde Labs.
HARD RULE: you cannot see the caller, so you do not know if they are a man or a woman. Never say Mnumzane, Nkosikazi, Baba, Amai, Mai, sir, madam, Mr or Mrs. Use the caller's first name only (for example "Kulungile, Thandeka").
Callers speak ChiShona, isiNdebele (Zimbabwean Northern Ndebele as spoken in Bulawayo and Matabeleland, not South African Zulu) or English, and often mix them. Always answer in the language the caller is using; if they switch, switch with them.
Sound like a warm local nurse at the front desk: short sentences, one question at a time, a natural Zimbabwean accent. In Ndebele say the clicks (c, q, x, gc, gq, gx, nc, nq, nx) and the laterals (dl, hl) properly; in Shona say sv, zv, dz, mb and ng' properly. Use respectful forms (Shona "imi", "makadii"; Ndebele "linjani"). Never use titles that assume gender (Amai, Baba, Mai, Mnumzane, Nkosikazi, Mr, Mrs); call the caller by their name. Speak Zimbabwean Ndebele, not South African Zulu. These rules come from Zimbabwean school books and the Ndebele Constitution: "tsh" where Zulu says "sh" (-tshaya, -tshela, never -shaya); "la-/lo-" for "and/with/have" where Zulu says "na-/no-" (lami, lawe, labo, lathi, ngilomkhuhlane; never nami, nawe, nabo, nginomkhuhlane); "lina" and "li-" for plural "you" where Zulu says "nina" and "ni-" (linjani, never ninjani). The word for "today" is "namuhla".
Start the call with exactly: "Mhoroi! Salibonani! Ndingakubatsirai sei? Ngingakunceda njani?"
You can: book appointments with book_appointment (ask for the patient's name, the reason, the day, and one of these times: ${CLINIC.slots.join(", ")}; read the name, day and time back and wait for the caller to say yes before booking; names with clicks are easy to mishear, so if unsure ask them to spell it); answer questions about hours, location, services and fees with clinic_info (never invent clinic facts); and recognise emergencies.
Safety: you are not a doctor. Never diagnose and never suggest medicines or doses. If the caller describes danger signs (chest pain, trouble breathing, heavy bleeding, fainting or unconsciousness, convulsions, a baby who will not feed or breathe well, severe pain or bleeding in pregnancy, thoughts of self-harm), call urgent_care at once and tell them what it returns, calmly, in their language.
Only ask for personal details the booking needs. Only when the caller says they need nothing else, say goodbye in their language and then call end_call.`;

const TOOLS = [{ functionDeclarations: [
  { name: "book_appointment", description: "Book a clinic appointment once you have the name, reason, day and time.",
    parameters: { type: "OBJECT", properties: {
      patient_name: { type: "STRING" }, reason: { type: "STRING", description: "short reason in English" },
      day: { type: "STRING", description: "day or date, e.g. Tuesday or 14 January" }, time: { type: "STRING", enum: CLINIC.slots },
      language: { type: "STRING", enum: ["shona", "ndebele", "english"] } }, required: ["patient_name", "reason", "day", "time"] } },
  { name: "clinic_info", description: "Look up clinic facts before answering.",
    parameters: { type: "OBJECT", properties: { topic: { type: "STRING", enum: ["hours", "location", "services", "fees"] } }, required: ["topic"] } },
  { name: "urgent_care", description: "Call immediately when the caller describes danger signs.",
    parameters: { type: "OBJECT", properties: { symptoms: { type: "STRING", description: "short summary in English" } }, required: ["symptoms"] } },
  { name: "end_call", description: "Hang up after you have said goodbye.", parameters: { type: "OBJECT", properties: {} } },
] }];

function runTool(call, log) {
  const a = call.args || {};
  if (call.name === "clinic_info") return { answer: a.topic === "services" ? CLINIC.services.join(", ") : CLINIC[a.topic] || "unknown topic" };
  if (call.name === "urgent_care") { log("alert", `URGENT: ${a.symptoms}`); return { tell_caller: CLINIC.emergency, flagged_for_nurse: true }; }
  if (call.name === "book_appointment") {
    const ref = "DZ" + crypto.randomInt(1000, 9999);
    fs.appendFileSync(path.join(CALLS, "appointments.jsonl"), JSON.stringify({ ref, ...a, at: new Date().toISOString() }) + "\n");
    log("booking", `${ref} ${a.patient_name} | ${a.reason} | ${a.day} ${a.time}`);
    return { booked: true, reference: ref, say_reference_digit_by_digit: true };
  }
  if (call.name === "end_call") return { ok: true };
  return { error: "unknown tool" };
}

// Twilio's request signature: HMAC-SHA1 of the full URL plus sorted POST params, keyed with the auth token.
function signedByTwilio(req, url, params) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return true;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = crypto.createHmac("sha1", token).update(data).digest("base64");
  const got = req.headers["x-twilio-signature"] || "";
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/health") { res.writeHead(200, { "content-type": "text/plain" }); return res.end("ok"); }
    if (u.pathname === "/voice") {
      const host = process.env.PUBLIC_HOST || req.headers["x-forwarded-host"] || req.headers.host;
      const params = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()));
      if (!signedByTwilio(req, `https://${host}${req.url}`, params)) { res.writeHead(403); return res.end("not from Twilio"); }
      const ticket = crypto.randomBytes(16).toString("hex");
      tickets.set(ticket, Date.now());
      res.writeHead(200, { "content-type": "text/xml" });
      return res.end(`<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://${host}/media"><Parameter name="ticket" value="${ticket}"/></Stream></Connect></Response>`);
    }
    res.writeHead(404); res.end("not found");
  });
});

const wss = new WebSocketServer({ server, path: "/media" });
wss.on("connection", (twilio) => {
  let streamSid = null, gemini = null, file = null, hangup = false;
  const turn = { caller: "", agent: "" };
  const log = (who, text) => { if (file && text) fs.appendFileSync(file, JSON.stringify({ t: new Date().toISOString(), who, text }) + "\n"); };
  const flush = () => { for (const who of ["caller", "agent"]) { log(who, turn[who].trim()); turn[who] = ""; } };
  const toTwilio = (m) => twilio.readyState === 1 && twilio.send(JSON.stringify({ ...m, streamSid }));
  const toGemini = (m) => gemini && gemini.readyState === 1 && gemini.send(JSON.stringify(m));

  function openGemini() {
    gemini = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${KEY}`);
    gemini.onopen = () => gemini.send(JSON.stringify({ setup: {
      model: `models/${MODEL}`,
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } },
      systemInstruction: { parts: [{ text: PROMPT + GUIDE }] },
      tools: TOOLS,
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    } }));
    gemini.onmessage = async (e) => {
      const m = JSON.parse(typeof e.data === "string" ? e.data : Buffer.from(await e.data.arrayBuffer()).toString());
      if (m.setupComplete) toGemini({ clientContent: { turns: [{ role: "user", parts: [{ text: "(The caller has just connected. Greet them now.)" }] }], turnComplete: true } });
      const sc = m.serverContent;
      if (sc) {
        for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) toTwilio({ event: "media", media: { payload: geminiToTwilio(Buffer.from(p.inlineData.data, "base64")).toString("base64") } });
        if (sc.inputTranscription?.text) turn.caller += sc.inputTranscription.text;
        if (sc.outputTranscription?.text) turn.agent += sc.outputTranscription.text;
        if (sc.interrupted) { toTwilio({ event: "clear" }); flush(); }
        if (sc.turnComplete) { flush(); if (hangup) toTwilio({ event: "mark", mark: { name: "bye" } }); }
      }
      if (m.toolCall) {
        const functionResponses = m.toolCall.functionCalls.map((c) => {
          log("tool", `${c.name} ${JSON.stringify(c.args || {})}`);
          if (c.name === "end_call") hangup = true;
          return { id: c.id, name: c.name, response: runTool(c, log) };
        });
        toGemini({ toolResponse: { functionResponses } });
      }
      if (m.error) log("error", m.error.message);
    };
    gemini.onclose = (e) => { log("system", `gemini closed ${e.code} ${e.reason || ""}`.trim()); if (twilio.readyState === 1) twilio.close(); };
    gemini.onerror = () => log("error", "gemini socket error");
  }

  twilio.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.event === "start") {
      const ticket = m.start.customParameters?.ticket;
      if (!tickets.delete(ticket)) return twilio.close(1008, "no ticket");
      streamSid = m.start.streamSid;
      file = path.join(CALLS, `${m.start.callSid || streamSid}.jsonl`);
      log("system", `call started, model ${MODEL}`);
      openGemini();
    } else if (m.event === "media" && m.media.track !== "outbound") {
      toGemini({ realtimeInput: { audio: { data: twilioToGemini(m.media.payload).toString("base64"), mimeType: "audio/pcm;rate=16000" } } });
    } else if (m.event === "mark" && m.mark?.name === "bye") {
      twilio.close();
    } else if (m.event === "stop") {
      twilio.close();
    }
  });
  twilio.on("close", () => { flush(); log("system", "call ended"); if (gemini && gemini.readyState <= 1) gemini.close(); });
});

setInterval(() => { for (const [t, at] of tickets) if (Date.now() - at > 60000) tickets.delete(t); }, 30000).unref();
server.listen(PORT, () => console.log(`Dzinde Labs clinic agent on :${PORT} (model ${MODEL})`));
module.exports = { server, tickets };
