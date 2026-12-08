// node live_models.cjs   Lists Gemini models that support real-time (Live API) audio on the free key. Key read here, never printed.
const fs = require("fs");
const key = (fs.readFileSync("C:/Users/User/projects/_ops/credentials.md", "utf8").match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=300&key=${key}`)
  .then((r) => r.json())
  .then((j) => console.log((j.models || []).filter((m) => (m.supportedGenerationMethods || []).some((g) => /bidi/i.test(g))).map((m) => m.name.replace("models/", "") + " [" + m.supportedGenerationMethods.join(",") + "]").join("\n")));
