# Dzinde Labs

**Voice AI that speaks Zimbabwe's languages properly.** Dzinde Labs builds real-time voice agents for ChiShona and Zimbabwean (Northern) isiNdebele that sound like the people who speak them, with the Ndebele clicks, the Shona whistled sibilants and a Zimbabwean accent.

Our first agent is a **clinic phone line**. Patients call a normal phone number and speak Shona, Ndebele or English. The agent books appointments, answers questions about the clinic and recognises emergencies, all in the caller's own language and in real time.

Built for the [Twilio Voice AI Hackathon](https://twilio.devpost.com/) (Track 1: The Voice AI Agent).

## Why this matters

Most voice AI stops at the world's biggest languages. Shona and Ndebele are spoken by millions of people, yet mainstream voices either don't support them or speak them with the wrong sounds:
- clicks (c, q, x, gc, gq, gx, nc, nq, nx) come out flattened;
- Shona sv and zv lose their whistle;
- Zimbabwean Ndebele gets mixed up with South African Zulu.

For a clinic, being misunderstood isn't a style problem. It can mean a wrong name on a booking or a missed danger sign.

Dzinde Labs treats pronunciation as the product:
- **Listening:** speech recognition that handles code-switching between Shona, Ndebele and English.
- **Speaking:** our own voice, fine-tuned on consented recordings from native speakers.
- **Language guard:** keeps Zimbabwean Ndebele Ndebele and not Zulu. It is built from Zimbabwean school texts, the Ndebele Constitution and linguistics research.

The same engine becomes an API that businesses plug into their own hotlines, and later into interviews (an agent that calls a candidate and interviews them in their language).

## How it works

```
 Caller (any phone)
      │  PSTN
      ▼
 Twilio number ──► POST /voice ──► TwiML <Connect><Stream>
      │                                   │ one-time ticket
      ▼  Media Streams (8 kHz mu-law, both ways)
 agent/server.cjs ── mu-law ⇄ PCM, 8 ⇄ 16/24 kHz ──► Gemini real-time session
      │   barge-in: caller talks → Twilio "clear"          │ listens, thinks, speaks
      │   tools: book_appointment · clinic_info ·          │ (next: speaks through
      │          urgent_care · end_call                    │  the Dzinde voice)
      ▼
 calls/<CallSid>.jsonl transcript · appointments.jsonl
```

- **`agent/`** is the phone agent. Twilio Media Streams bridges to a real-time speech model, so callers hear a reply in about a second and can interrupt it. Clinic facts come only from `clinic.json`, so the agent can't invent them. It never diagnoses or suggests medicine. Danger signs trigger emergency guidance (994 ambulance) and flag the call. It reads bookings back before confirming, because click names are easy to mishear.
- **`recorder/`** is a phone-friendly consent and recording page. Native speakers read clinic sentences, correct the wording if it isn't how they would say it, and keep or redo each take. Readers can switch between ChiShona and isiNdebele.
- **`train/`** turns recordings into a voice dataset and fine-tunes an open Shona or Ndebele VITS voice on a free Kaggle GPU (`kaggle_run.py push|status|pull`).
- **`voicelab/`** holds the listening tests. The same clinic lines are read by every candidate voice, scored by native speakers, and checked by transcribing them back (intelligibility).
- **`research/`** holds the Ndebele and Zulu reference corpora and tools that keep our Ndebele Zimbabwean.

## Run it

```bash
cd agent && npm install
GEMINI_API_KEY=... node server.cjs            # listens on :8795
node test-call.cjs shona                      # a pretend phone call: no Twilio credit used
```

To take real calls:
1. Expose the server over HTTPS, for example with a Cloudflare tunnel, or deploy the hosted version below.
2. Set your Twilio number's voice webhook to `https://<host>/voice`.
3. Set `TWILIO_AUTH_TOKEN` so that only Twilio-signed requests can start a call.

### Hosted on Cloudflare Workers

`agent/worker/` runs the same agent on the Cloudflare Workers free plan: one Durable Object per call holds the Twilio
stream and the Gemini Live socket. The demo runs at `https://dzindelabs.tanakazinyengere2.workers.dev`.

```bash
cd agent/worker && npm install
npx wrangler secret put GEMINI_API_KEY        # and TWILIO_AUTH_TOKEN
npm run deploy
AGENT_URL=https://<your worker> node ../test-call.cjs ndebele   # pretend call against the hosted agent
```

## Data, consent and licences

- **Code:** MIT (see `LICENSE`).
- **Recordings:** never included in this repo. Every reader agrees to a consent statement before recording, and recordings stay private.
- **Voices:** the voices we fine-tune start from the Open Bible VITS checkpoints, which are CC-BY-SA 4.0. Any published voice model derived from them keeps that licence.
- **Reference texts:** textbooks and the Constitution are used only as local reference and are not redistributed.
