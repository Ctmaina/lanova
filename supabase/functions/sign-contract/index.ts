import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://ctmaina.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

async function sha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    // 1. GET: Load contract details for sign.html
    if (req.method === "GET") {
      const token = new URL(req.url).searchParams.get("token");
      if (!token) throw new Error("Missing signing token");

      const { data: b, error } = await supabase
        .from("bookings")
        .select("ref,name,email,phone,street,suburb,state,postcode,dl_number,card_number,from_date,pickup_time,to_date,weekly_rate,weeks,bond,status,contract_signed_at,contract_hash,payment_link_url,sign_token_expires_at")
        .eq("sign_token", token)
        .single();

      if (error || !b) throw new Error("Invalid or expired signing link");
      if (b.sign_token_expires_at && new Date(b.sign_token_expires_at) < new Date()) {
        throw new Error("This signing link has expired. Please contact Lanova for a new link.");
      }

      return new Response(JSON.stringify({ booking: b }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. POST: Seal signature with SHA-256 & trigger Stripe payment link
    if (req.method === "POST") {
      const { token, signatureData, agreedName } = await req.json();
      if (!token || !signatureData || !agreedName) {
        throw new Error("Signature and full name are required");
      }

      const { data: b, error } = await supabase
        .from("bookings")
        .select("*")
        .eq("sign_token", token)
        .single();

      if (error || !b) throw new Error("Invalid signing token");
      if (b.sign_token_expires_at && new Date(b.sign_token_expires_at) < new Date()) {
        throw new Error("This signing link has expired. Please contact Lanova for a new link.");
      }
      if (b.status !== "contract_sent") {
        throw new Error("This contract has already been signed or is no longer active.");
      }

      const signedAt = new Date().toISOString();
      const signerIp = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
      const totalAUD = Number(b.bond || 0) + Number(b.weekly_rate || 0) * Number(b.weeks || 1);

      const canonicalSnapshot = JSON.stringify({
        ref: b.ref,
        hirer: b.name,
        dl_number: b.dl_number,
        card_number: b.card_number,
        address: `${b.street}, ${b.suburb} ${b.state} ${b.postcode}`,
        from_date: b.from_date,
        to_date: b.to_date,
        weekly_rate: b.weekly_rate,
        weeks: b.weeks,
        bond: b.bond,
        total_initial_aud: totalAUD,
        signed_by_name: agreedName,
        signature_data: signatureData,
        signed_at: signedAt,
        signer_ip: signerIp,
      });

      const contractHash = await sha256(canonicalSnapshot);

      await supabase
        .from("bookings")
        .update({
          status: "contract_signed",
          contract_signed_at: signedAt,
          contract_hash: contractHash,
          signer_ip: signerIp,
          signature_data: signatureData,
        })
        .eq("id", b.id);

      const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
        apiVersion: "2023-10-16",
      });
      const siteUrl = Deno.env.get("SITE_URL") || "https://ctmaina.github.io/lanova";

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: b.email,
        line_items: [
          {
            price_data: {
              currency: "aud",
              unit_amount: Math.round(totalAUD * 100),
              product_data: {
                name: `Lanova Rental (${b.ref})`,
                description: `${b.from_date} to ${b.to_date} (includes refundable bond)`,
              },
            },
            quantity: 1,
          },
        ],
        metadata: { booking_id: b.id, ref: b.ref },
        success_url: `${siteUrl}/?payment=success`,
        cancel_url: `${siteUrl}/?payment=cancelled`,
      });

      await supabase
        .from("bookings")
        .update({
          status: "payment_link_sent",
          payment_link_url: session.url,
          payment_session_id: session.id,
        })
        .eq("id", b.id);

      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "Lanova Pty Ltd <onboarding@resend.dev>",
          to: [b.email, Deno.env.get("OWNER_EMAIL")!],
          subject: `Contract Signed (${b.ref}) — Complete Payment to Confirm`,
          html: `
            <h2>Rental Agreement Signed</h2>
            <p>Hi ${b.name}, your rental agreement <b>${b.ref}</b> has been cryptographically signed and locked.</p>
            <p><a href="${session.url}" style="display:inline-block;padding:12px 20px;background:#E8B13A;color:#14110A;text-decoration:none;border-radius:8px;font-weight:bold;">Complete Payment (AUD $${totalAUD})</a></p>
            <hr>
            <p style="font-size:12px;color:#555;">
              <b>Cryptographic Audit Certificate</b><br>
              Ref: ${b.ref}<br>
              Signed by: ${agreedName}<br>
              Signed at (UTC): ${signedAt}<br>
              Signer IP: ${signerIp}<br>
              SHA-256 Hash: <code>${contractHash}</code>
            </p>
          `,
        }),
      });

      return new Response(
        JSON.stringify({ ok: true, contractHash, paymentUrl: session.url }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});