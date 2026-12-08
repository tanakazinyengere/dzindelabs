// node dev.cjs   Local version of the recording page: serves public/ on http://127.0.0.1:8790 and saves clips to
// recordings/<speakerId>/<lineId>.<ext> with recordings/clips.jsonl and recordings/speakers.jsonl. No dependencies.
const http = require("http");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "public");
const REC = path.join(__dirname, "recordings");
fs.mkdirSync(REC, { recursive: true });
const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".js": "text/javascript", ".wav": "audio/wav" };
// Translator chat: forwarded to the private Dzinde engine (python -m dzinde.review). Optional: without it the
// recorder still works and the chat says the engine is offline.
const ENGINE = new URL(process.env.ENGINE_URL || "http://127.0.0.1:8799");
const ENGINE_ROUTES = { "/api/translate": "/translate", "/api/translate/feedback": "/feedback", "/api/say": "/say" };
function toEngine(route, body, res) {
  const req = http.request({ host: ENGINE.hostname, port: ENGINE.port, path: route, method: "POST", timeout: 180000,
    headers: { "content-type": "application/json", "content-length": body.length } }, (r) => {
    res.writeHead(r.statusCode, { "content-type": r.headers["content-type"] || "application/json" });
    r.pipe(res);
  });
  req.on("timeout", () => req.destroy(new Error("timeout")));
  req.on("error", () => { if (!res.headersSent) json(res, 503, { error: "The Dzinde engine is offline. Start it with: python -m dzinde.review" }); });
  req.end(body);
}
const SAFE = /^[A-Za-z0-9_-]{1,64}$/;
const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };

function multipart(buf, boundary) {
  const parts = {}, sep = Buffer.from("--" + boundary);
  let start = buf.indexOf(sep) + sep.length;
  while (start > sep.length - 1) {
    const end = buf.indexOf(sep, start);
    if (end < 0) break;
    const part = buf.subarray(start + 2, end - 2);
    const headEnd = part.indexOf("\r\n\r\n");
    const head = part.subarray(0, headEnd).toString();
    const name = (head.match(/name="([^"]+)"/) || [])[1];
    const filename = (head.match(/filename="([^"]+)"/) || [])[1];
    const body = part.subarray(headEnd + 4);
    if (name) parts[name] = filename ? { filename, data: body } : body.toString("utf8");
    start = end + sep.length;
  }
  return parts;
}

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    if (req.method === "POST" && ENGINE_ROUTES[url.pathname]) return toEngine(ENGINE_ROUTES[url.pathname], body, res);
    if (req.method === "POST" && url.pathname === "/api/speaker") {
      const s = JSON.parse(body.toString() || "{}");
      if (!SAFE.test(s.id || "") || !s.name || !s.consent) return json(res, 400, { error: "missing consent or name" });
      fs.appendFileSync(path.join(REC, "speakers.jsonl"), JSON.stringify({ ...s, at: new Date().toISOString() }) + "\n");
      return json(res, 200, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/clip") {
      const boundary = (req.headers["content-type"] || "").split("boundary=")[1];
      const p = multipart(body, boundary || "");
      if (!SAFE.test(p.speakerId || "") || !SAFE.test(p.lineId || "") || !p.audio) return json(res, 400, { error: "bad clip" });
      const ext = (path.extname(p.audio.filename) || ".webm").replace(/[^.a-z0-9]/g, "");
      const dir = path.join(REC, p.speakerId);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, p.lineId + ext), p.audio.data);
      fs.appendFileSync(path.join(REC, "clips.jsonl"), JSON.stringify({ speakerId: p.speakerId, lang: p.lang, lineId: p.lineId, original: p.original, text: p.text, seconds: Number(p.seconds), file: `${p.speakerId}/${p.lineId}${ext}`, at: new Date().toISOString() }) + "\n");
      return json(res, 200, { ok: true });
    }
    const file = path.join(ROOT, path.normalize(url.pathname === "/" ? "/index.html" : url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
}).listen(Number(process.env.PORT || 8790), "127.0.0.1", () => console.log("recorder on http://127.0.0.1:" + (process.env.PORT || 8790)));
