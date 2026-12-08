# Twilio Voice AI Hackathon: Shona + Ndebele clinic voice agent

Working folder name only. The project and repo name are still to be agreed with the owner.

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

## 4. Fine-tuning (free GPU)
- Start from the Open Bible VITS checkpoints, which already pronounce the sounds, then fine-tune on our clinic recordings to get a warm, conversational Zimbabwean accent instead of a Bible-reading style.
- GPU: Kaggle (free T4, about 30 h a week) or Google Colab free. A fine-tune takes a few hours.
- VITS runs faster than real time on a normal CPU, so hosting stays free.
- Licence note: a voice fine-tuned from the CC-BY-SA Open Bible checkpoint must stay CC-BY-SA if we ever publish the model file. We don't need to publish it: the business sells API access to the voice, and the hackathon only needs the code to be open source. Voices trained from scratch on our own recordings have no share-alike condition.
- Automatic check: transcribe the synthetic audio back to text with a Shona or Ndebele recogniser and compare it to the script (intelligibility score), plus the native-speaker score.

## 5. Phone agent
- Twilio ConversationRelay only speaks with Google, Amazon or ElevenLabs voices, so it can't use our own voice. We use **Media Streams** instead (fully allowed in the hackathon): call audio goes to our server, which does speech → text → Gemini (clinic logic) → our voice → back to the caller.
- Clinic logic covers greeting, language choice (Shona, Ndebele, English), symptom questions, opening hours, booking a visit, and red-flag symptoms that send the caller to emergency care. It doesn't diagnose.
- Judges can dial the number or trigger an outbound call to themselves, which is also the interview mode.

## 6. Twilio credit rules
- Everything is tested in text first; phone calls only for final checks and the demo recording.
- A balance check before and after every call session; usage alert at $10.
- Release the number after judging (16 Feb 2027).

## Owner to-dos
1. Twilio $25 promo form: needs date of birth, Devpost profile link, Twilio Account SID, agreeing to Twilio terms, and an ID + selfie check by Didit.
2. Listen to the test video and score each line.
3. Find native speakers (Shona + Ndebele) willing to record the clinic script with a signed consent. The recording page will be ready.
