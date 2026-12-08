## Inspiration
Call almost any automated phone line in Zimbabwe and it speaks English. If it tries Shona or Ndebele, it gets the sounds wrong:
- the Ndebele clicks in a name like *Ncube* go flat;
- the whistled *sv* and *zv* of Shona disappear;
- Zimbabwean Ndebele comes out as South African Zulu.

Voice AI that truly speaks a language, accent included, has mostly been built by the world's largest companies, and only for the world's largest languages. We started Dzinde Labs to build it from the roots for the languages people in Zimbabwe actually speak at home. A clinic is where getting this right matters most. A misheard name breaks a booking, and a misunderstood symptom can be dangerous.

## What it does
Dzinde Labs answers a clinic's phone line in **ChiShona, Zimbabwean (Northern) isiNdebele or English**, and switches when the caller switches. In real time it:
- **books appointments.** It reads the name, day and time back and waits for a "yes", because click names are easy to mishear. Then it gives the caller a reference number.
- **answers questions** about hours, location, services and fees, using only facts from the clinic's own data. It never makes them up.
- **recognises emergencies.** Chest pain, trouble breathing, heavy bleeding, convulsions, danger signs in pregnancy or a baby who won't feed all get immediate guidance to call 994 or go to the nearest hospital, and the call is flagged for a nurse.
- **never diagnoses** and never suggests medicines.

Behind the hotline is the actual product: a voice engine for African languages that companies can plug into their own lines. Interviews come next: an agent that calls candidates and interviews them in their language.

## How we built it
- **Twilio Media Streams** carries the call audio both ways over a WebSocket. Our Node.js server converts 8 kHz mu-law audio to the 16 kHz PCM a real-time speech model expects, and converts 24 kHz speech back for the phone line.
- A **Gemini real-time session** per call listens, reasons and speaks, with tool calls for booking, clinic facts, emergencies and hanging up. Barge-in is handled: when the caller talks over the agent, we send Twilio a `clear` and the agent stops.
- Each call gets a **one-time ticket**, and Twilio request signatures are checked, so only real calls can open a session.
- **Hosted on Cloudflare Workers.** Each call gets its own Durable Object that holds the Twilio stream and the speech model's socket for the whole call, so the demo line runs without a server of our own.
- **Our own voice.** We built a consent-first recording page where native speakers read clinic sentences, fix the wording if it isn't how they'd say it, and keep or redo each take. A training pipeline turns those recordings into a dataset and fine-tunes an open Shona/Ndebele VITS voice on a free GPU.
- **Keeping Ndebele Ndebele.** We gathered Zimbabwean Ndebele reference text (school textbooks, the Ndebele Constitution, linguistics research on Ndebele and Zulu) and compare it with Zulu text. That gives us a guard that catches Zulu words and forms before they reach a caller. For example, Zimbabwean Ndebele says *tshaya* where Zulu says *shaya*, *labo* ("with them") where Zulu says *nabo*, and *linjani* where Zulu says *ninjani*. Every rule is checked by counting how often it appears in Zimbabwean texts against Zulu text, and native speakers' corrections go in on top. On our first benchmark (Zulu words slipped into real Zimbabwean Ndebele sentences) the guard catches 98.5% of them.
- **Measuring pronunciation by ear.** An independent listener transcribes the agent's phone-quality audio, and we compare it with what the agent meant to say. That turned "the Shona sounds off" into numbers and specific words: on 8 kHz phone audio the stock voice was understood at 60–65% of words, lost the whistled *zv* (heard *zimwe* for *zvimwe*) and dropped the day of a booking. Those are the targets our own voice is trained on.
- A **pretend-call test** plays recorded callers into the agent exactly the way Twilio does, so we could test end to end without spending call credit.

## Challenges we ran into
- **Zulu leaking into Ndebele.** Models trained mostly on South African text "correct" Zimbabwean Ndebele into Zulu. Native-speaker review caught it, and we now check output against Zimbabwean sources.
- **Clicks on an 8 kHz phone line.** Clicks are short bursts of noise, the first thing phone audio squashes. Our tests showed a click name heard as something else, which is why the agent confirms names.
- **Gender assumptions.** Ndebele and Shona have respectful titles, but a phone agent can't see who it's talking to. We made "use the caller's name, never assume a title" a hard rule.
- **Getting set up from Zimbabwe.** SMS verification codes didn't reliably arrive on Zimbabwean numbers, so account set-up took other ways to verify.

## Accomplishments that we're proud of
- End-to-end calls in **both Shona and Ndebele**: the agent greeted the caller, understood a spoken request, booked the appointment and read back the reference.
- A recording and training pipeline that turns native speakers into the source of the voice, with consent built in from the first screen.

## What we learned
Pronunciation is not polish; it is trust. Callers decide in the first second whether the line "speaks their language". We also learned that language data has politics and history: Zimbabwean Ndebele is its own language with its own standard, and it deserves to be treated that way.

## What's next for Dzinde Labs
- Switch the agent's speech to the **Dzinde voice** trained on our speakers' recordings.
- Grow the recorder into a paid community program for native speakers across Zimbabwe.
- Offer a **developer API and paid plans**: hotlines, reminders, surveys and interviews in Shona and Ndebele, then more African languages.

---

## Additional info answers (for the Devpost form; not part of the public story)

- **Track:** Track 1: The Voice AI Agent. **New or existing:** New (built from 1 December 2026). **Submitter type:** Individual. **Affiliation:** does not work for Twilio.
- **Repository:** https://github.com/tanakazinyengere/dzindelabs (MIT licence).
- **Architectural diagram:** docs/architecture.png (source docs/architecture.svg).
- **Main technology requirement:** Twilio Programmable Voice and Media Streams. A Twilio phone number's voice webhook calls `POST /voice`; the server checks Twilio's request signature and answers with TwiML `<Connect><Stream>` and a one-time ticket. Twilio Media Streams then carries the caller's 8 kHz mu-law audio over a WebSocket to our Node.js server and plays the agent's speech back. We use the Media Streams `clear` message for barge-in (the agent stops when the caller talks) and a `mark` to hang up after the goodbye.
- **Hosted agent:** https://dzindelabs.tanakazinyengere2.workers.dev (Cloudflare Workers, one Durable Object per call). A pretend call against it greets, answers in Ndebele and books (reference DZ2427).
- **Still needed before Submit:** public YouTube demo (under 3 minutes, a live call) and the phone number judges can call (Twilio number with its voice webhook set to `https://dzindelabs.tanakazinyengere2.workers.dev/voice`).
