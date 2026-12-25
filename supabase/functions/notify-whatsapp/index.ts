import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { ref, car, name, phone, email, from, to, total } = body;

    const ownerPhone = (Deno.env.get("OWNER_WHATSAPP") || "254757888507").replace(/\D/g, "");
    const apiKey = Deno.env.get("CALLMEBOT_API_KEY") || "";

    const message = [
      `🚗 *New Lanova Booking Request*`,
      `Ref: ${ref || "N/A"}`,
      `Vehicle: ${car || "N/A"}`,
      `Customer: ${name || "N/A"}`,
      `Phone: ${phone || "N/A"}`,
      `Email: ${email || "N/A"}`,
      `Dates: ${from || "N/A"} → ${to || "N/A"}`,
      `Est. Total: AUD $${total || "N/A"}`,
      `Open your Admin panel to review & approve.`,
    ].join("\n");

    if (!apiKey) {
      return new Response(
        JSON.stringify({
          ok: false,
          note: "CALLMEBOT_API_KEY not set yet. Message formatted successfully.",
          preview: message,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
      ownerPhone
    )}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url);
    const text = await res.text();

    return new Response(JSON.stringify({ ok: res.ok, response: text }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Failed" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});