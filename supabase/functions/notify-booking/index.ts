import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const OWNER_EMAIL = Deno.env.get("OWNER_EMAIL") ?? "lanovaptyltd@gmail.com";
const ADMIN_URL = Deno.env.get("ADMIN_URL") ?? "https://ctmaina.github.io/lanova/#admin";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";

serve(async (req) => {
  // Optional security check: only runs if you set WEBHOOK_SECRET
  if (WEBHOOK_SECRET && req.headers.get("x-webhook-secret") !== WEBHOOK_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const payload = await req.json();
    const b = payload.record ?? payload;

    const ref = b.ref ?? b.reference ?? "New Booking";
    const customer = b.name ?? b.customer_name ?? b.full_name ?? "Customer";
    const email = b.email ?? "N/A";
    const phone = b.phone ?? "N/A";
    const vehicle = b.car_name ?? b.vehicle ?? b.car_id ?? "Vehicle";
    const pickup = b.from_date ?? b.pickup_date ?? "TBC";

    const html = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0E1114;color:#F2F4F5;border-radius:12px;">
        <h2 style="margin:0 0 12px;color:#E8B13A;">New Pending Booking Request</h2>
        <p style="margin:0 0 16px;color:#9AA5AD;">A customer has submitted a booking request and is waiting for your review and contract.</p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:22px;font-size:14px;">
          <tr><td style="padding:6px 0;color:#9AA5AD;">Reference</td><td style="padding:6px 0;font-weight:700;">${ref}</td></tr>
          <tr><td style="padding:6px 0;color:#9AA5AD;">Customer</td><td style="padding:6px 0;">${customer}</td></tr>
          <tr><td style="padding:6px 0;color:#9AA5AD;">Email / Phone</td><td style="padding:6px 0;">${email} · ${phone}</td></tr>
          <tr><td style="padding:6px 0;color:#9AA5AD;">Vehicle</td><td style="padding:6px 0;">${vehicle}</td></tr>
          <tr><td style="padding:6px 0;color:#9AA5AD;">Pickup Date</td><td style="padding:6px 0;">${pickup}</td></tr>
        </table>
        <a href="${ADMIN_URL}" style="display:inline-block;background:#E8B13A;color:#14110A;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:8px;">
          Open Admin Panel &amp; Approve
        </a>
        <p style="margin:18px 0 0;font-size:12px;color:#9AA5AD;">
          Or copy this link: <a href="${ADMIN_URL}" style="color:#E8B13A;">${ADMIN_URL}</a>
        </p>
      </div>
    `;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Lanova Bookings <onboarding@resend.dev>",
        to: [OWNER_EMAIL],
        subject: `New Pending Booking: ${ref} (${vehicle})`,
        html,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      return new Response(JSON.stringify({ error: data }), { status: res.status });
    }

    return new Response(JSON.stringify({ ok: true, id: data.id }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});