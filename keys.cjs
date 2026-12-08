// Where scripts get the Gemini key: the GEMINI_API_KEY environment variable, or a local file named in .env.local
// (KEY_FILE=<path>, a Markdown file with a `GEMINI_API_KEY` entry). .env.local is git-ignored. Keys are never printed.
const fs = require("fs");
const path = require("path");

function geminiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  const local = path.join(__dirname, ".env.local");
  const file = fs.existsSync(local) && (fs.readFileSync(local, "utf8").match(/^KEY_FILE=(.+)$/m) || [])[1];
  const key = file && fs.existsSync(file.trim()) && (fs.readFileSync(file.trim(), "utf8").match(/`GEMINI_API_KEY`[^`]*`([^`]+)`/) || [])[1];
  if (!key) throw new Error("No Gemini key: set GEMINI_API_KEY or KEY_FILE in .env.local");
  return key;
}

module.exports = { geminiKey };
