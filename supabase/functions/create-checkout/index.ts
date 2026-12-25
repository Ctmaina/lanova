import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
      apiVersion: "2024-12-18.acacia",
    });
    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const siteUrl = (Deno.env.get("SITE_URL") || "https://ctmaina.github.io/lanova").replace(/\/$/, "");

    const { ref } = await req.json();
    if (!ref) return json({ error: "Missing booking ref" }, 400);

    const { data: b, error } = await sb
      .from("bookings")
      .select("*")
      .eq("ref", ref)
      .maybeSingle();

    if (error || !b) return json({ error: "Booking not found" }, 404);

    const weeklyCents = Math.round(Number(b.weekly_rate || 180) * 100);
    const bondCents = Math.round(Number(b.bond || 200) * 100);

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: b.email,
      line_items: [
        {
          price_data: {
            currency: "aud",
            product_data: { name: `Weekly Rental – ${b.car_name || "Vehicle"} (${ref})` },
            unit_amount: weeklyCents,
            recurring: { interval: "week" },
          },
          quantity: 1,
        },
        {
          price_data: {
            currency: "aud",
            product_data: { name: `Refundable Security Bond (${ref})` },
            unit_amount: bondCents,
          },
          quantity: 1,
        },
      ],
      metadata: { booking_ref: ref, booking_id: String(b.id) },
      subscription_data: { metadata: { booking_ref: ref } },
      success_url: `${siteUrl}/?paid=${encodeURIComponent(ref)}`,
      cancel_url: `${siteUrl}/?cancelled=${encodeURIComponent(ref)}`,
    });

    return json({ ok: true, url: session.url, session_id: session.id });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Stripe checkout error" }, 500);
  }
});