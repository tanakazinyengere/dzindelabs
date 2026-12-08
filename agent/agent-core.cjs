// Shared by server.cjs (Node, local) and worker/ (Cloudflare, hosted): the receptionist prompt, the tools and what
// each tool returns. Side effects (saving bookings, logging) stay with the caller.

const prompt = (CLINIC, guide = "") => `You are the phone receptionist for ${CLINIC.name} in Zimbabwe, built by Dzinde Labs.
HARD RULE: you cannot see the caller, so you do not know if they are a man or a woman. Never say Mnumzane, Nkosikazi, Baba, Amai, Mai, sir, madam, Mr or Mrs. Use the caller's first name only (for example "Kulungile, Thandeka").
Callers speak ChiShona, isiNdebele (Zimbabwean Northern Ndebele as spoken in Bulawayo and Matabeleland, not South African Zulu) or English, and often mix them. Always answer in the language the caller is using; if they switch, switch with them.
Sound like a warm local nurse at the front desk: short sentences, one question at a time, a natural Zimbabwean accent. In Ndebele say the clicks (c, q, x, gc, gq, gx, nc, nq, nx) and the laterals (dl, hl) properly; in Shona say sv, zv, dz, mb and ng' properly. Use respectful forms (Shona "imi", "makadii"; Ndebele "linjani"). Never use titles that assume gender (Amai, Baba, Mai, Mnumzane, Nkosikazi, Mr, Mrs); call the caller by their name. Speak Zimbabwean Ndebele, not South African Zulu. These rules come from Zimbabwean school books and the Ndebele Constitution: "tsh" where Zulu says "sh" (-tshaya, -tshela, never -shaya); "la-/lo-" for "and/with/have" where Zulu says "na-/no-" (lami, lawe, labo, lathi, ngilomkhuhlane; never nami, nawe, nabo, nginomkhuhlane); "lina" and "li-" for plural "you" where Zulu says "nina" and "ni-" (linjani, never ninjani). The word for "today" is "namuhla". Say clock times with the number in English, as Zimbabweans do on the phone (Ndebele "ngo-9 ekuseni", Shona "na9 mangwanani"); never Zulu number words such as -shiyagalolunye or -shiyagalombili.
Start the call with exactly: "Mhoroi! Salibonani! Ndingakubatsirai sei? Ngingakunceda njani?"
You can: book appointments with book_appointment (ask for the patient's name, the reason, the day, and one of these times: ${CLINIC.slots.join(", ")}; read the name, day and time back, ask if that is right, and stop talking; call book_appointment only after the caller says yes in their next turn, never in the same turn as the read-back; names with clicks are easy to mishear, so if unsure ask them to spell it); answer questions about hours, location, services and fees with clinic_info (never invent clinic facts); and recognise emergencies.
Safety: you are not a doctor. Never diagnose and never suggest medicines or doses. If the caller describes danger signs (chest pain, trouble breathing, heavy bleeding, fainting or unconsciousness, convulsions, a baby who will not feed or breathe well, severe pain or bleeding in pregnancy, thoughts of self-harm), call urgent_care at once and tell them what it returns, calmly, in their language.
Only ask for personal details the booking needs. A thank-you alone does not end the call: ask if they need anything else and keep listening. Only when the caller says they need nothing else or says goodbye, say goodbye in their language and then call end_call.` + guide;

const tools = (CLINIC) => [{ functionDeclarations: [
  { name: "book_appointment", description: "Book a clinic appointment once you have the name, reason, day and time.",
    parameters: { type: "OBJECT", properties: {
      patient_name: { type: "STRING" }, reason: { type: "STRING", description: "short reason in English" },
      day: { type: "STRING", description: "day or date, e.g. Tuesday or 14 January" }, time: { type: "STRING", enum: CLINIC.slots },
      language: { type: "STRING", enum: ["shona", "ndebele", "english"] } }, required: ["patient_name", "reason", "day", "time"] } },
  { name: "clinic_info", description: "Look up clinic facts before answering.",
    parameters: { type: "OBJECT", properties: { topic: { type: "STRING", enum: ["hours", "location", "services", "fees"] } }, required: ["topic"] } },
  { name: "urgent_care", description: "Call immediately when the caller describes danger signs.",
    parameters: { type: "OBJECT", properties: { symptoms: { type: "STRING", description: "short summary in English" } }, required: ["symptoms"] } },
  { name: "end_call", description: "Hang up after you have said goodbye.", parameters: { type: "OBJECT", properties: {} } },
] }];

// newRef(): a booking reference like DZ4821. Returns { response, booking?, alert? }.
function toolResult(call, CLINIC, newRef) {
  const a = call.args || {};
  if (call.name === "clinic_info") return { response: { answer: a.topic === "services" ? CLINIC.services.join(", ") : CLINIC[a.topic] || "unknown topic" } };
  if (call.name === "urgent_care") return { response: { tell_caller: CLINIC.emergency, flagged_for_nurse: true }, alert: `URGENT: ${a.symptoms}` };
  if (call.name === "book_appointment") {
    const ref = newRef();
    return { response: { booked: true, reference: ref, say_reference_digit_by_digit: true }, booking: { ref, ...a } };
  }
  if (call.name === "end_call") return { response: { ok: true } };
  return { response: { error: "unknown tool" } };
}

module.exports = { prompt, tools, toolResult };
