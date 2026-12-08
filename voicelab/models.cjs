// node models.cjs   Lists the Gemini text model names available on the free key (key read here, never printed).
const fs = require("fs");
const key = (fs.readFileSync("C:/Users/User/projects/_ops/credentials.md", "utf8").match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${key}`)
  .then((r) => r.json())
  .then((j) => console.log((j.models || []).map((m) => m.name.replace("models/", "")).filter((n) => /flash|pro/.test(n) && !/tts|image|live|audio|embed/.test(n)).join("  ")));
