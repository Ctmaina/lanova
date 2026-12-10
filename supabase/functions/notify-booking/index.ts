// Alerts the owner when a booking or enquiry is saved (Supabase Database Webhook on INSERT into public.bookings).
// NOTIFY_CHANNEL=whatsapp (WhatsApp Business Platform / Cloud API, template message) or sms (Twilio or Africa's Talking).

const env = (k: string) => Deno.env.get(k) ?? "";
const money = (n: unknown) =>
  new Intl.NumberFormat(env("LOCALE") || "en-US", { style: "currency", currency: env("CURRENCY") || "USD", maximumFractionDigits: 0 }).format(Number(n || 0));
const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 120);

// Numbers starting with + are kept. Others get DEFAULT_COUNTRY_CODE (e.g. 61 or 1) and lose a leading 0.
function e164(raw: string): string {
  const t = raw.trim(), d = t.replace(/\D/g, "");
  if (t.startsWith("+")) return "+" + d;
  if (t.startsWith("00")) return "+" + d.slice(2);
  return "+" + env("DEFAULT_COUNTRY_CODE").replace(/\D/g, "") + d.replace(/^0+/, "");
}

// WhatsApp message to the owner. Business-initiated messages must use an approved template,
// so the whole alert is sent as the single variable {{1}} of that template.
async function whatsapp(to: string, text: string) {
  const res = await fetch(`https://graph.facebook.com/${env("WA_API_VERSION") || "v23.0"}/${env("WA_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: e164(to).replace("+", ""),
      type: "template",
      template: {
        name: env("WA_TEMPLATE"),
        language: { code: env("WA_TEMPLATE_LANG") || "en" },
        components: [{ type: "body", parameters: [{ type: "text", text: text.slice(0, 900) }] }],
      },
    }),
  });
  if (!res.ok) throw new Error("WhatsApp failed " + res.status + " " + await res.text());
}

async function sms(to: string, message: string) {
  const number = e164(to);
  let res: Response;
  if (env("SMS_PROVIDER") === "africastalking") {
    const host = env("AT_SANDBOX") === "true" ? "api.sandbox.africastalking.com" : "api.africastalking.com";
    const body = new URLSearchParams({ username: env("AT_USERNAME"), to: number, message });
    if (env("AT_SENDER")) body.set("from", env("AT_SENDER"));
    res = await fetch(`https://${host}/version1/messaging`, {
      method: "POST",
      headers: { apiKey: env("AT_API_KEY"), Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
  } else {
    const sid = env("TWILIO_SID");
    const body = new URLSearchParams({ To: number, Body: message });
    if (env("TWILIO_MESSAGING_SERVICE")) body.set("MessagingServiceSid", env("TWILIO_MESSAGING_SERVICE"));
    else body.set("From", env("TWILIO_FROM"));
    res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(`${sid}:${env("TWILIO_TOKEN")}`), "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
  }
  if (!res.ok) console.error("SMS failed", res.status, await res.text());
}

Deno.serve(async (req) => {
  if (!env("WEBHOOK_SECRET") || req.headers.get("x-webhook-secret") !== env("WEBHOOK_SECRET")) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { type, record: r } = await req.json();
  if (type !== "INSERT" || !r) return new Response("ignored");

  const alert = r.kind === "enquiry"
    ? `Enquiry ${r.ref}: ${clean(r.car_name)} (${money(r.price)}). ${clean(r.name)}, ${clean(r.phone)}. ${clean(r.msg)}`
    : `Booking ${r.ref}: ${clean(r.car_name)}, pickup ${r.from_date} ${String(r.pickup_time ?? "").slice(0, 5)} to ${r.to_date} (${r.days} days, ${money(r.total)}). ${clean(r.name)}, ${clean(r.phone)}.`;

  try {
    if ((env("NOTIFY_CHANNEL") || "sms") === "whatsapp") {
      try {
        await whatsapp(env("OWNER_PHONE"), alert);
      } catch (e) {
        console.error(e);
        if (env("SMS_FALLBACK") === "true") await sms(env("OWNER_PHONE"), "New " + alert);
      }
    } else {
      await sms(env("OWNER_PHONE"), "New " + alert);
    }
    if (env("CUSTOMER_SMS") === "true" && r.kind === "booking") {
      await sms(r.phone, `Hi ${clean(r.name)}, your booking ${r.ref} for the ${clean(r.car_name)} (${r.from_date} ${String(r.pickup_time ?? "").slice(0, 5)} to ${r.to_date}) is confirmed. Total ${money(r.total)}, payable at pickup. Questions? Call ${env("BUSINESS_PHONE")}`);
    }
  } catch (e) {
    console.error("notify error", e);
  }
  return new Response("ok");
});
