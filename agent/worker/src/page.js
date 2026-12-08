// The page judges see at the demo URL. PHONE and VIDEO come from the Worker's vars once they exist.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function page(env) {
  const phone = env.PHONE ? esc(env.PHONE) : "";
  const tel = phone.replace(/[^+\d]/g, "");
  const video = env.VIDEO ? esc(env.VIDEO) : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dzinde Labs: a clinic phone line in ChiShona and Zimbabwean Ndebele</title>
<meta name="description" content="Call a clinic phone agent that speaks ChiShona and Zimbabwean Ndebele: it books visits, answers questions and recognises emergencies.">
<style>
  :root { --ink: #13241e; --soft: #46594f; --line: #d5ddd9; --bg: #f6f8f7; --accent: #1f6b4f; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background: var(--bg); }
  main { max-width: 680px; margin: 0 auto; padding: 40px 20px 56px; }
  h1 { font-size: clamp(1.9rem, 6vw, 2.6rem); line-height: 1.1; letter-spacing: -0.02em; margin: 0 0 12px; }
  h2 { font-size: 1.1rem; margin: 36px 0 10px; }
  p, li { color: var(--soft); max-width: 62ch; }
  .lead { font-size: 1.125rem; color: var(--ink); }
  .call { display: block; margin: 28px 0 8px; padding: 18px 20px; border-radius: 14px; background: var(--accent); color: #fff; text-decoration: none; }
  .call small { display: block; opacity: 0.85; font-size: 0.9rem; }
  .call strong { display: block; font-size: clamp(1.4rem, 7vw, 1.9rem); letter-spacing: 0.01em; overflow-wrap: anywhere; }
  ol, ul { padding-left: 1.2em; }
  q { color: var(--ink); font-style: italic; overflow-wrap: anywhere; }
  .lang { display: inline-block; min-width: 4.8em; font-weight: 600; color: var(--ink); }
  .links a { color: var(--accent); font-weight: 600; margin-right: 18px; overflow-wrap: anywhere; }
  footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid var(--line); font-size: 0.9rem; }
</style>
</head>
<body>
<main>
  <h1>Dzinde Labs</h1>
  <p class="lead">A clinic phone line that speaks ChiShona and Zimbabwean Ndebele the way Zimbabweans do, clicks and all. It books visits, answers questions about the clinic and recognises emergencies, live on a normal phone call.</p>
  ${phone ? `<a class="call" href="tel:${tel}"><small>Call the demo clinic</small><strong>${phone}</strong></a>` : ""}
  <h2>Things to try on the call</h2>
  <ol>
    <li>Book a visit.<br>
      <span class="lang">Shona</span> <q>Ndinoda kubhuka nguva yekuona chiremba neChipiri na9 mangwanani.</q><br>
      <span class="lang">Ndebele</span> <q>Ngicela ukubhukha isikhathi sokubona udokotela ngoLwesibili ngo-9 ekuseni.</q><br>
      Give your name. The agent reads the details back, waits for your yes and gives you a reference number.</li>
    <li>Ask about opening hours, fees or services. Answers come only from the clinic's own information.</li>
    <li>Describe a danger sign, such as chest pain or trouble breathing. It tells you to call 994 or go to hospital, and flags the call for a nurse.</li>
    <li>Switch language mid-call, or talk over it: it follows you and stops to listen. Say goodbye and it hangs up.</li>
  </ol>
  <h2>How it works</h2>
  <p>Twilio Media Streams carries the call audio to an agent running on Cloudflare Workers, one Durable Object per call. The agent bridges the call to a real-time Gemini voice, with tools for booking, clinic facts, emergencies and hanging up. A private word library keeps its Ndebele Zimbabwean rather than South African Zulu.</p>
  <p class="links"><a href="https://github.com/tanakazinyengere/dzindelabs">Code on GitHub</a>${video ? `<a href="${video}">Demo video</a>` : ""}</p>
  <footer><p>This is a demo clinic with made-up details. Please don't share real health information on the call.</p></footer>
</main>
</body>
</html>`;
}
