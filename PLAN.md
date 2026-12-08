# Dzinde Labs: Shona + Ndebele voice agents (Twilio Voice AI Hackathon)

Project name **Dzinde Labs** (approved by the owner 8 Dec 2026). The folder name `twilio-voice-hackathon` is a working name; the public repo will be `dzinde-labs`.

- **Track 1** (Voice AI Agent). Deadline 25 Jan 2027, 5 pm PT.
- **Demo:** a clinic hotline that answers in Shona and Ndebele, in proper Zimbabwean accents.
- **Business:** the same voice engine sold as an API. Companies plug it into their own hotlines and interviews (an agent that calls candidates and interviews them in their language). The bigger picture is always-available African-language conversation agents.

## 1. Listening test (now, no Twilio credit)
`voicelab/` reads the same 10 clinic lines aloud. They target the hard sounds: Shona sv, zv, dz, mb, pf, nw; Ndebele c, x, nx, gc, dl, hl. Every available engine reads them:

| Engine | Languages | Licence | Notes |
|---|---|---|---|
| Gemini 3.8 Flash TTS (free key) | both (asked to try) | API terms | Not officially trained on Shona or Ndebele. Tests whether "big AI" already copes. |
| Meta MMS-TTS `mms-tts-sna` | Shona | CC-BY-NC | Can't be sold. Reference only. |
| VITS Open Bible Shona / Ndebele (`multilingual-tts`) | both (Northern Ndebele = Zimbabwe) | CC-BY-SA 4.0 | Commercial use allowed with attribution. Best starting point to train from. |

`voicelab/make_video.py` puts them into one captioned video so a native speaker can score each line 1-5.

## 2. Training data: licensed only
| Source | What it gives | Licence |
|---|---|---|
| Open Bible audio + text (`davidguzmanr/open-bible-resources`) | Hours of aligned Shona and Northern Ndebele speech | CC-BY-SA |
| Google FLEURS `sn_zw`, `zu_za`, `xh_za` | Many speakers reading; used to test speech recognition and accents | CC-BY 4.0 |
| NCHLT isiZulu / isiXhosa (SADiLaR) | Clicks, which share Ndebele's spelling: c, q, x, gc, gx, dl, hl | CC-BY 3.0 |
| **Our own recordings** | Native Zimbabwean speakers (Harare Shona, Bulawayo Ndebele) reading a clinic script, recorded with consent through a recording page | Ours: this is the moat |

**Not YouTube or songs.** Downloading breaks YouTube's terms. The voices belong to real people who didn't agree. Singing distorts speech. And the hackathon rules and any bank or clinic buyer will ask where the data came from. Consented recordings fix the accent problem better anyway, because they are the exact voice and the exact domain.

About 1-2 hours of clean speech per voice is enough to fine-tune: roughly 600-1,000 short sentences.

## 3. Pronunciation layer (ours, no GPU needed)
- Text clean-up before speaking: numbers, times, dates, doses ("5 mg", "08:30") become proper Shona or Ndebele words. Code-switched English words (clinic, fivha, panado) get spelled for the voice.
- A dictionary of names, places and medicines, checked by native speakers.
- A regression set of hard-sound sentences, rated by a native speaker after every training run.

## 4. Fine-tuning (free GPU, owner's own data)
- Start from the Open Bible VITS checkpoints, which already pronounce the sounds, then fine-tune on the owner's and consented readers' recordings (`recorder/`) to get the Dzinde voice: warm, conversational, a proper Zimbabwean accent. Gemini's voice can't be trained or copied (Google's terms), so the stamp comes from our recordings.
- `train/prepare.py` → `train/kaggle_run.py push --lang ndebele --data ndebele` uploads a private dataset and starts a private GPU notebook on Kaggle; `status`, then `pull` downloads the checkpoint and the test-line samples.
- GPU: Kaggle (free T4, about 30 h a week; needs a phone-verified account and an API token in `~/.kaggle/access_token`). The PC has no GPU and too little memory to train.
- VITS runs faster than real time on a normal CPU, so hosting stays free.
- Licence note: a voice fine-tuned from the CC-BY-SA Open Bible checkpoint must stay CC-BY-SA if we ever publish the model file. We don't need to publish it: the business sells API access to the voice, and the hackathon only needs the code to be open source. Voices trained from scratch on our own recordings have no share-alike condition.
- Automatic check: transcribe the synthetic audio back to text with a Shona or Ndebele recogniser and compare it to the script (intelligibility score), plus the native-speaker score.

## 5. Phone agent (`agent/`, working)
- **Now:** Twilio **Media Streams** → `agent/server.cjs` → Gemini real-time (Live) model `gemini-3.8-live`, voice Kore (the owner's pick from the listening test). One live session per call does listening, thinking and speaking, so replies come back in about a second, and callers can interrupt (barge-in clears Twilio's audio).
- Tools: `book_appointment` (reads the details back, waits for a yes, gives a DZ reference), `clinic_info` (facts only from `clinic.json`), `urgent_care` (danger signs → 994 ambulance guidance, flagged), `end_call`.
- Safety: never diagnoses or suggests medicine; never guesses gender titles; Zimbabwean Ndebele words over Zulu ones.
- `node agent/test-call.cjs shona|ndebele` plays a recorded caller into the agent exactly as Twilio would, without spending Twilio credit. On 8 Dec both languages booked an appointment end to end. It also showed the real problem we are solving: "Ncube" was heard as "Nuse" (the click was lost).
- **Next:** swap the speaking part to our own fine-tuned voice (Gemini answers in text, our voice speaks it), once the trained voice beats Gemini in the listening test. ConversationRelay can't use our own voice, which is why it is Media Streams.
- Public URL for the call: a free Cloudflare tunnel or Worker; set the Twilio number's voice webhook to `https://<host>/voice` and `TWILIO_AUTH_TOKEN` so only Twilio can start calls.
- Judges can dial the number. Outbound calls (interview mode) come later.

## 6. Twilio credit rules
- Everything is tested in text first; phone calls only for final checks and the demo recording.
- A balance check before and after every call session; usage alert at $10.
- Release the number after judging (16 Feb 2027).

## Owner to-dos
1. Twilio $25 promo form: needs date of birth, Devpost profile link, Twilio Account SID, agreeing to Twilio terms, and an ID + selfie check by Didit.
2. Listen to the test video and score each line.
3. Find native speakers (Shona + Ndebele) willing to record the clinic script with a signed consent. The recording page will be ready.
