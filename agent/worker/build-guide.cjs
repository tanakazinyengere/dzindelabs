// node build-guide.cjs   Copies the Ndebele-not-Zulu word guide from the private Dzinde engine into src/guide.json
// (git-ignored) so the deployed agent speaks with it. Without the engine the agent runs with an empty guide.
const fs = require("fs");
const path = require("path");
const engine = process.env.ENGINE_DIR || path.join(__dirname, "..", "..", "..", "dzindelabs-engine");
let g = { rules: [], words: [] };
try { g = JSON.parse(fs.readFileSync(path.join(engine, "export", "ndebele-guide.json"), "utf8")); } catch {}
fs.writeFileSync(path.join(__dirname, "src", "guide.json"), JSON.stringify({ rules: g.rules || [], words: g.words || [] }));
console.log(`guide: ${(g.rules || []).length + (g.words || []).length} lines`);
