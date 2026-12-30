import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

serve(async (req) => {
  try {
    const payload = await req.json();
    const b = payload.record || payload;

    if (!b || b.kind !== "booking" || b.status !== "pending") {
      return new Response(JSON.stringify({ ok: true, skipped: true }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const ref = b.ref || b.id || "N/A";
    const car = b.car_name || b.car || "Vehicle";
    const name = b.name || "Customer";
    const phone = b.phone || "—";
    const pickup = `${b.from_date || "—"}${b.pickup_time ? ` at ${String(b.pickup_time).slice(0, 5)}` : ""}`;
    const total = b.total != null ? `$${Number(b.total).toFixed(2)}` : "—";
    const rawSiteUrl = Deno.env.get("SITE_URL") || "https://ctmaina.github.io/lanova";
    const adminUrl = `${rawSiteUrl.replace(/\/+$/, "")}/#admin`;

    const topic = (Deno.env.get("NTFY_TOPIC") || "").trim();
    if (!topic) throw new Error("Missing NTFY_TOPIC secret");

    const msg =
      `Car: ${car}\n` +
      `Customer: ${name} (${phone})\n` +
      `Pickup: ${pickup}\n` +
      `Total: ${total}\n` +
      `Approve: ${adminUrl}`;

    const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers: {
        Title: `New Pending Booking: ${ref}`,
        Priority: "high",
        Click: adminUrl,
      },
      body: msg,
    });

    if (!res.ok) throw new Error(`ntfy failed: ${await res.text()}`);

    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});