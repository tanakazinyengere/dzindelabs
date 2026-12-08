// Phone audio helpers: Twilio sends and expects 8 kHz G.711 mu-law; Gemini takes 16 kHz and returns 24 kHz 16-bit PCM.

const BIAS = 0x84, CLIP = 32635;

function muLawEncodeSample(s) {
  const sign = (s >> 8) & 0x80;
  if (sign) s = -s;
  if (s > CLIP) s = CLIP;
  s += BIAS;
  let exp = 7;
  for (let mask = 0x4000; (s & mask) === 0 && exp > 0; exp--, mask >>= 1);
  const mant = (s >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | mant) & 0xff;
}

function muLawDecodeSample(u) {
  u = ~u & 0xff;
  const sign = u & 0x80, exp = (u >> 4) & 0x07, mant = u & 0x0f;
  const s = (((mant << 3) + BIAS) << exp) - BIAS;
  return sign ? -s : s;
}

const DECODE = new Int16Array(256).map((_, i) => muLawDecodeSample(i));

// mu-law bytes (8 kHz) -> Int16Array (8 kHz)
const muLawToPcm = (buf) => Int16Array.from(buf, (b) => DECODE[b]);
// Int16Array (8 kHz) -> mu-law bytes
const pcmToMuLaw = (pcm) => Buffer.from(Array.from(pcm, muLawEncodeSample));

// 8 kHz -> 16 kHz by linear interpolation.
function up2(pcm) {
  const out = new Int16Array(pcm.length * 2);
  for (let i = 0; i < pcm.length; i++) {
    const a = pcm[i], b = i + 1 < pcm.length ? pcm[i + 1] : a;
    out[2 * i] = a; out[2 * i + 1] = (a + b) >> 1;
  }
  return out;
}

// 24 kHz -> 8 kHz: average each group of 3 (a crude low-pass that is enough for a phone line).
function down3(pcm) {
  const n = Math.floor(pcm.length / 3), out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = (pcm[3 * i] + pcm[3 * i + 1] + pcm[3 * i + 2]) / 3;
  return out;
}

const int16FromBytes = (buf) => new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + (buf.length & ~1)));
const bytesFromInt16 = (pcm) => Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);

// Twilio mu-law payload (base64) -> 16 kHz PCM bytes for Gemini
const twilioToGemini = (b64) => bytesFromInt16(up2(muLawToPcm(Buffer.from(b64, "base64"))));
// Gemini 24 kHz PCM bytes -> mu-law bytes for Twilio
const geminiToTwilio = (buf) => pcmToMuLaw(down3(int16FromBytes(buf)));

function wav(pcmBytes, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcmBytes.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcmBytes.length, 40);
  return Buffer.concat([h, pcmBytes]);
}

module.exports = { muLawToPcm, pcmToMuLaw, up2, down3, int16FromBytes, bytesFromInt16, twilioToGemini, geminiToTwilio, wav };
