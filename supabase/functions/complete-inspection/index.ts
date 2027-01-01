import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17.7.0";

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
    const bondPaymentIntentId =
      b.bond_payment_intent_id || b.stripe_payment_intent_id || null;
    let refundId: string | null = b.bond_refund_id || null;
    let bondRefunded = Boolean(b.bond_refund_id);
    let subscriptionCancelled = false;
    let refundWarning: string | null = null;

    if (!stripeKey) {
      return json({ error: "STRIPE_SECRET_KEY is not configured." }, 500);
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2024-12-18.acacia" });

    // Cancel weekly billing whether the inspection passes or fails
    if (b.stripe_subscription_id) {
      try {
        await stripe.subscriptions.cancel(b.stripe_subscription_id);
        subscriptionCancelled = true;
      } catch (subErr) {
        console.error("Subscription cancel warning:", subErr);
      }
    } else {
      console.warn(`No stripe_subscription_id on booking ${ref}`);
    }

    // Only refund the bond when the inspection passes
    if (passed) {
      if (refundId) {
        console.log(`Bond already refunded (${refundId}) for booking ${ref}`);
      } else if (!bondPaymentIntentId) {
        refundWarning = "No bond/stripe payment intent ID found on booking.";
        console.warn(`${refundWarning} (ref: ${ref})`);
      } else {
        const refund = await stripe.refunds.create({
          payment_intent: bondPaymentIntentId,
          amount: Math.round(bondAmount * 100),
          reason: "requested_by_customer",
        });
        refundId = refund.id;
        bondRefunded = true;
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
        ...(bondRefunded && refundId
          ? {
              bond_refunded_amount: bondAmount,
              bond_refunded_at: nowIso,
              bond_refund_id: refundId,
            }
          : {}),
      })
      .eq("id", b.id);

    if (updErr) return json({ error: updErr.message }, 500);

    return json({
      ok: true,
      status: passed ? "completed" : "inspection_failed",
      refund_id: refundId,
      bond_refunded: bondRefunded,
      bond_refunded_amount: bondRefunded ? bondAmount : 0,
      subscription_cancelled: subscriptionCancelled,
      ...(refundWarning ? { warning: refundWarning } : {}),
    });
  } catch (err) {
    console.error("Inspection update failed:", err);
    return json({ error: err instanceof Error ? err.message : "Inspection update failed" }, 500);
  }
});