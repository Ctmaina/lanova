import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17.7.0";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2024-12-18.acacia",
});

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

Deno.serve(async (req) => {
  const sig = req.headers.get("stripe-signature");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;
  if (!sig) return new Response("Missing signature", { status: 400 });

  let event: Stripe.Event;
  try {
    const body = await req.text();
    event = await stripe.webhooks.constructEventAsync(body, sig, webhookSecret);
  } catch (err) {
    return new Response(`Webhook Error: ${(err as Error).message}`, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const bookingId = session.metadata?.booking_id || null;
    const ref =
      session.client_reference_id ||
      session.metadata?.booking_ref ||
      session.metadata?.ref ||
      null;
    const amountPaid = session.amount_total ? session.amount_total / 100 : null;

    if ((bookingId || ref) && session.payment_status === "paid") {
      // Save subscription ID so complete-inspection can cancel weekly billing
      const subscriptionId: string | null =
        typeof session.subscription === "string"
          ? session.subscription
          : session.subscription?.id ?? null;

      let paymentIntentId: string | null =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id ?? null;

      // In subscription mode, payment_intent lives on the first invoice
      if (!paymentIntentId && session.invoice) {
        const invoiceId =
          typeof session.invoice === "string"
            ? session.invoice
            : session.invoice.id;
        try {
          const invoice = await stripe.invoices.retrieve(invoiceId);
          paymentIntentId =
            typeof invoice.payment_intent === "string"
              ? invoice.payment_intent
              : invoice.payment_intent?.id ?? null;
        } catch (err) {
          console.error("Failed to retrieve invoice:", err);
        }
      }

      const query = supabase.from("bookings").update({
        status: "paid",
        amount_paid: amountPaid,
        paid_at: new Date().toISOString(),
        stripe_session_id: session.id,
        stripe_subscription_id: subscriptionId,
        stripe_payment_intent_id: paymentIntentId,
        bond_payment_intent_id: paymentIntentId,
      });

      const { error } = bookingId
        ? await query.eq("id", bookingId)
        : await query.eq("ref", ref);

      if (error) {
        console.error("DB Error:", error.message);
        return new Response(`DB Error: ${error.message}`, { status: 500 });
      }
    }
  }

  if (event.type === "charge.refunded") {
    const charge = event.data.object as Stripe.Charge;
    const paymentIntentId =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id;
    const refundedAmount = (charge.amount_refunded || 0) / 100;

    if (paymentIntentId) {
      const { error } = await supabase
        .from("bookings")
        .update({
          bond_refunded_amount: refundedAmount,
          bond_refunded_at: new Date().toISOString(),
        })
        .eq("stripe_payment_intent_id", paymentIntentId);

      if (error) {
        console.error("DB Error:", error.message);
        return new Response(`DB Error: ${error.message}`, { status: 500 });
      }
    }
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { "Content-Type": "application/json" },
  });
});