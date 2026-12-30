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
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return json({ error: "Owner authentication required." }, 401);
    }

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Verify caller has a valid owner session
    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userErr } = await sb.auth.getUser(token);
    if (userErr || !userData?.user) {
      return json({ error: "Invalid or expired owner session." }, 401);
    }

    const { ref, passed, checks, notes } = await req.json();
    if (!ref) return json({ error: "Missing booking ref." }, 400);

    const { data: b, error: findErr } = await sb
      .from("bookings")
      .select("*")
      .eq("ref", ref)
      .maybeSingle();

    if (findErr || !b) return json({ error: "Booking not found." }, 404);

    const bondAmount = Number(b.bond || 200);
    let refundId: string | null = b.bond_refund_id || null;
    let subscriptionCancelled = false;

    if (passed && stripeKey) {
      const stripe = new Stripe(stripeKey, { apiVersion: "2024-12-18.acacia" });

      if (b.stripe_subscription_id) {
        await stripe.subscriptions.cancel(b.stripe_subscription_id);
        subscriptionCancelled = true;
      }

      if (b.bond_payment_intent_id && !refundId) {
        const refund = await stripe.refunds.create({
          payment_intent: b.bond_payment_intent_id,
          amount: Math.round(bondAmount * 100),
          reason: "requested_by_customer",
        });
        refundId = refund.id;
      }
    }

    const nowIso = new Date().toISOString();
    const { error: updErr } = await sb
      .from("bookings")
      .update({
        status: passed ? "completed" : "inspection_failed",
        inspection_status: passed ? "passed" : "failed",
        inspection_data: checks,
        inspection_notes: notes || "",
        inspected_at: nowIso,
        ...(passed
          ? {
              bond_refunded_amount: bondAmount,
              bond_refunded_at: nowIso,
              ...(refundId ? { bond_refund_id: refundId } : {}),
            }
          : {}),
      })
      .eq("id", b.id);

    if (updErr) return json({ error: updErr.message }, 500);

    return json({
      ok: true,
      status: passed ? "completed" : "inspection_failed",
      refund_id: refundId,
      bond_refunded_amount: passed ? bondAmount : 0,
      subscription_cancelled: subscriptionCancelled,
    });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Inspection update failed" }, 500);
  }
});