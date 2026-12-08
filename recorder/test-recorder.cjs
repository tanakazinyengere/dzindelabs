// node test-recorder.cjs   End-to-end check of the recording page with Chrome's fake microphone at a 360px phone width:
// fills the form, records two clips, keeps them, and confirms they were saved. Removes the test speaker's files afterwards.
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { createRequire } = require("module");
const { chromium } = createRequire("C:/Users/User/projects/squeakyp/package.json")("playwright");
const REC = path.join(__dirname, "recordings");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const server = spawn("node", ["dev.cjs"], { cwd: __dirname, stdio: "ignore", env: { ...process.env, PORT: "8791" } });
  let browser, speakerId, ok = true;
  const check = (name, pass) => { ok = ok && pass; console.log(pass ? "ok  " : "FAIL", name); };
  try {
    for (let i = 0; i < 20; i++) { try { if ((await fetch("http://127.0.0.1:8791/")).ok) break; } catch {} await sleep(300); }
    browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, permissions: ["microphone"] });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:8791/");
    check("start disabled before consent", await page.locator("#start").isDisabled());
    await page.fill("#name", "Test Reader");
    await page.selectOption("#lang", "shona");
    await page.check("#consent");
    await page.click("#start");
    await page.waitForSelector("#studio:not(.hidden)");
    const first = await page.inputValue("#text");
    check("first sentence shown", first.length > 3);
    for (let n = 0; n < 2; n++) {
      await page.click("#rec"); await sleep(1500); await page.click("#rec");
      await page.waitForSelector("#keep:not(.hidden)");
      if (n === 1) await page.fill("#text", "Edited by the reader.");
      await page.click("#keep");
      await page.waitForFunction((k) => document.getElementById("kept").textContent === String(k), n + 1);
    }
    await page.selectOption("#switchLang", "ndebele");
    await page.waitForFunction(() => document.getElementById("kept").textContent === "0");
    const nd = await page.inputValue("#text");
    check("switching language loads the Ndebele script", nd.length > 3 && nd !== first);
    await page.click("#rec"); await sleep(1200); await page.click("#rec");
    await page.waitForSelector("#keep:not(.hidden)"); await page.click("#keep");
    await page.waitForFunction(() => document.getElementById("kept").textContent === "1");
    await page.selectOption("#switchLang", "shona");
    await page.waitForFunction(() => document.getElementById("kept").textContent === "2");
    check("switching back resumes Shona where it stopped", (await page.inputValue("#text")) !== first);
    speakerId = await page.evaluate(() => localStorage.getItem("speakerId"));
    const clips = fs.readFileSync(path.join(REC, "clips.jsonl"), "utf8").trim().split("\n").map(JSON.parse).filter((c) => c.speakerId === speakerId);
    check("three clips saved with audio (2 Shona, 1 Ndebele)", clips.length === 3 && clips.filter((c) => c.lang === "ndebele").length === 1 && clips.every((c) => fs.statSync(path.join(REC, c.file)).size > 1000));
    check("reader's edit kept alongside the original", clips[1].text === "Edited by the reader." && clips[1].original !== clips[1].text);
    check("consent recorded", fs.readFileSync(path.join(REC, "speakers.jsonl"), "utf8").includes(speakerId));
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    check("fits a 360px phone", !wide);
    check("no page errors", errors.length === 0);
  } catch (e) { ok = false; console.log("FAIL", e.message); }
  finally {
    if (browser) await browser.close();
    server.kill();
    if (speakerId) {
      fs.rmSync(path.join(REC, speakerId), { recursive: true, force: true });
      for (const f of ["clips.jsonl", "speakers.jsonl"]) {
        const p = path.join(REC, f);
        if (fs.existsSync(p)) fs.writeFileSync(p, fs.readFileSync(p, "utf8").split("\n").filter((l) => l && !l.includes(speakerId)).map((l) => l + "\n").join(""));
      }
    }
  }
  console.log(ok ? "recording page works" : "recording page has problems");
  process.exit(ok ? 0 : 1);
})();
