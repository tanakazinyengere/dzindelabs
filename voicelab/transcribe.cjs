// node transcribe.cjs <wav> [<wav>...]   Asks Gemini (free key, read inside this script, never printed) to write down
// exactly what is said in each clip, so we can check whether a voice read extra words. Prints the transcript only.
const fs = require("fs");
const creds = fs.readFileSync("C:/Users/User/projects/_ops/credentials.md", "utf8");
const key = (creds.match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
const MODEL = process.env.MODEL || "gemini-3.8-flash";
(async () => {
  for (const file of process.argv.slice(2)) {
    const body = { contents: [{ parts: [
      { inlineData: { mimeType: "audio/wav", data: fs.readFileSync(file).toString("base64") } },
      { text: "Write down exactly what is spoken in this audio, word for word, in the language spoken. Output only the transcript." }
    ] }] };
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    console.log(file.split(/[\\/]/).slice(-2).join("/") + ":", j.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || ("status " + r.status + " " + (j.error?.message || "").slice(0, 100)));
  }
})();
