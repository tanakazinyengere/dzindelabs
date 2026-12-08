// Dzinde Labs clinic phone agent on Cloudflare Workers. Same call flow as ../../server.cjs:
// Twilio POST /voice -> TwiML opens a Media Stream to wss://<host>/media with a short-lived ticket bound to the call.
// Each stream gets its own Durable Object that bridges the caller to a Gemini Live session (audio both ways,
// barge-in, clinic tools, hang-up). Transcripts and bookings go to the Worker logs.
import { Buffer } from "node:buffer";
import core from "../../agent-core.cjs";
import audio from "../../audio.cjs";
import CLINIC from "../../clinic.json";
import guide from "./guide.json";

globalThis.Buffer ||= Buffer; // audio.cjs uses the Node Buffer global

const lines = guide.rules.concat(guide.words);
const GUIDE = lines.length ? `\nZimbabwean Ndebele word guide (from our word library; follow it exactly when speaking Ndebele):\n- ${lines.join("\n- ")}` : "";
const PROMPT = core.prompt(CLINIC, GUIDE);
const TOOLS = core.tools(CLINIC);
const TICKET_AGE_MS = 60000;
const enc = new TextEncoder();

async function hmac(alg, key, data) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: alg }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}
const b64 = (u8) => Buffer.from(u8).toString("base64");
const hex = (u8) => Buffer.from(u8).toString("hex");
const same = (a, b) => a.length === b.length && crypto.subtle.timingSafeEqual(enc.encode(a), enc.encode(b));

// Ticket = "<time>.<HMAC(call sid + time)>": only a call that came through /voice can open a stream, within a minute.
const ticketKey = (env) => "dzinde-ticket:" + env.GEMINI_API_KEY;
const makeTicket = async (env, callSid) => { const t = Date.now(); return `${t}.${hex(await hmac("SHA-256", ticketKey(env), `${callSid}.${t}`))}`; };
async function ticketOk(env, ticket, callSid) {
  const [t, sig] = String(ticket || "").split(".");
  if (!t || !sig || Date.now() - Number(t) > TICKET_AGE_MS) return false;
  return same(sig, hex(await hmac("SHA-256", ticketKey(env), `${callSid || ""}.${t}`)));
}

// Twilio's request signature: HMAC-SHA1 of the full URL plus sorted POST params, keyed with the auth token.
async function signedByTwilio(env, request, params) {
  if (!env.TWILIO_AUTH_TOKEN) return true;
  const data = request.url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  return same(request.headers.get("x-twilio-signature") || "", b64(await hmac("SHA-1", env.TWILIO_AUTH_TOKEN, data)));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("ok");
    if (url.pathname === "/voice" && request.method === "POST") {
      const params = Object.fromEntries(new URLSearchParams(await request.text()));
      if (!(await signedByTwilio(env, request, params))) return new Response("not from Twilio", { status: 403 });
      const ticket = await makeTicket(env, params.CallSid || "");
      return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://${url.host}/media"><Parameter name="ticket" value="${ticket}"/></Stream></Connect></Response>`,
        { headers: { "content-type": "text/xml" } });
    }
    if (url.pathname === "/media" && request.headers.get("upgrade") === "websocket") {
      return env.CALL.get(env.CALL.newUniqueId()).fetch(request);
    }
    if (url.pathname === "/") return new Response("Dzinde Labs clinic phone agent (ChiShona and Zimbabwean Ndebele). Call the demo number to talk to it.\n");
    return new Response("not found", { status: 404 });
  },
};

export class Call {
  constructor(state, env) { this.env = env; }

  async fetch() {
    const { 0: client, 1: twilio } = new WebSocketPair();
    twilio.accept();
    this.bridge(twilio);
    return new Response(null, { status: 101, webSocket: client });
  }

  bridge(twilio) {
    const env = this.env, model = env.LIVE_MODEL || "gemini-3.8-live";
    let streamSid = null, callId = null, gemini = null, hangup = false, ended = false;
    const turn = { caller: "", agent: "" };
    const log = (who, text) => { if (callId && text) console.log(JSON.stringify({ call: callId, who, text })); };
    const flush = () => { for (const who of ["caller", "agent"]) { log(who, turn[who].trim()); turn[who] = ""; } };
    const send = (ws, m) => { try { ws.send(JSON.stringify(m)); } catch {} };
    const toTwilio = (m) => !ended && send(twilio, { ...m, streamSid });
    const toGemini = (m) => gemini && send(gemini, m);
    const end = () => {
      if (ended) return;
      flush(); log("system", "call ended"); ended = true;
      try { twilio.close(1000, "done"); } catch {}
      try { gemini?.close(1000, "done"); } catch {}
    };
    const noStart = setTimeout(() => { if (!callId) end(); }, 10000);

    const runTool = (call) => {
      const r = core.toolResult(call, CLINIC, () => "DZ" + (1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9000)));
      if (r.alert) log("alert", r.alert);
      if (r.booking) log("booking", JSON.stringify({ ...r.booking, at: new Date().toISOString() }));
      return r.response;
    };

    const openGemini = async () => {
      const res = await fetch(`https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${env.GEMINI_API_KEY}`,
        { headers: { Upgrade: "websocket" } });
      if (!res.webSocket) { log("error", `gemini socket refused ${res.status}`); return end(); }
      gemini = res.webSocket;
      log("system", `gemini socket ${res.status}`);
      gemini.accept();
      gemini.addEventListener("message", async (e) => {
        const d = e.data;
        const m = JSON.parse(typeof d === "string" ? d : d instanceof Blob ? await d.text() : new TextDecoder().decode(d));
        if (m.setupComplete) toGemini({ clientContent: { turns: [{ role: "user", parts: [{ text: "(The caller has just connected. Greet them now.)" }] }], turnComplete: true } });
        const sc = m.serverContent;
        if (sc) {
          for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) toTwilio({ event: "media", media: { payload: audio.geminiToTwilio(Buffer.from(p.inlineData.data, "base64")).toString("base64") } });
          if (sc.inputTranscription?.text) turn.caller += sc.inputTranscription.text;
          if (sc.outputTranscription?.text) turn.agent += sc.outputTranscription.text;
          if (sc.interrupted) { toTwilio({ event: "clear" }); flush(); }
          if (sc.turnComplete) { flush(); if (hangup) toTwilio({ event: "mark", mark: { name: "bye" } }); }
        }
        if (m.toolCall) {
          const functionResponses = m.toolCall.functionCalls.map((c) => {
            log("tool", `${c.name} ${JSON.stringify(c.args || {})}`);
            if (c.name === "end_call") hangup = true;
            return { id: c.id, name: c.name, response: runTool(c) };
          });
          toGemini({ toolResponse: { functionResponses } });
        }
        if (m.error) log("error", m.error.message);
      });
      gemini.addEventListener("close", (e) => { log("system", `gemini closed ${e.code} ${e.reason || ""}`.trim()); end(); });
      gemini.addEventListener("error", (e) => log("error", `gemini socket error ${e.message || e.error?.message || e.error || ""}`.trim()));
      send(gemini, { setup: {
        model: `models/${model}`,
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: env.VOICE || "Kore" } } } },
        systemInstruction: { parts: [{ text: PROMPT }] },
        tools: TOOLS,
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      } });
    };

    twilio.addEventListener("message", async (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.event === "start") {
        if (callId) return;
        if (!(await ticketOk(env, m.start.customParameters?.ticket, m.start.callSid))) { try { twilio.close(1008, "no ticket"); } catch {} return; }
        clearTimeout(noStart);
        streamSid = m.start.streamSid;
        callId = m.start.callSid || streamSid;
        log("system", `call started, model ${model}`);
        openGemini().catch((err) => { log("error", `gemini: ${err.message}`); end(); });
      } else if (m.event === "media" && m.media.track !== "outbound" && gemini) {
        toGemini({ realtimeInput: { audio: { data: audio.twilioToGemini(m.media.payload).toString("base64"), mimeType: "audio/pcm;rate=16000" } } });
      } else if ((m.event === "mark" && m.mark?.name === "bye") || m.event === "stop") {
        end();
      }
    });
    twilio.addEventListener("close", end);
    twilio.addEventListener("error", end);
  }
}
