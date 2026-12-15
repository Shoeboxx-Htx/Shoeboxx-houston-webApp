import "server-only";

/**
 * Optional text messages through Twilio's REST API. Off until these are set:
 *   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM (an E.164 number or a
 *   Messaging Service SID "MG…").
 * Only for transactional texts the customer asked for at the counter (their
 * receipt). Marketing texts need a logged SMS opt-in (TCPA) and STOP wording.
 * Never throws — returns whether the text was accepted.
 */
export function smsConfigured(): boolean {
  return !!(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    process.env.TWILIO_FROM?.trim()
  );
}

export async function sendSms(toE164: string, body: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM?.trim();
  if (!sid || !token || !from) return false;
  if (!/^\+[1-9]\d{7,14}$/.test(toE164)) return false;

  const form = new URLSearchParams({ To: toE164, Body: body.slice(0, 1200) });
  if (from.startsWith("MG")) form.set("MessagingServiceSid", from);
  else form.set("From", from);

  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("[sms] send failed", res.status, await res.text().catch(() => ""));
      return false;
    }
    return true;
  } catch (err) {
    console.error("[sms] send failed:", err);
    return false;
  }
}
