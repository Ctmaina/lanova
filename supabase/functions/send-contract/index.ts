import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://ctmaina.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    // 1. Verify caller is the logged-in Admin
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    const ownerEmail = (Deno.env.get("OWNER_EMAIL") || "").trim().toLowerCase();
    const callerEmail = (user?.email || "").trim().toLowerCase();

    if (authErr || !user || !ownerEmail || callerEmail !== ownerEmail) {
      return new Response(
        JSON.stringify({
          error: `Forbidden: signed in as "${callerEmail || "unknown"}", expected OWNER_EMAIL "${ownerEmail || "not set"}"`,
        }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // 2. Fetch booking using service_role
    const { bookingId } = await req.json();
    if (!bookingId) throw new Error("Missing bookingId in request body");

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: b, error } = await supabase
      .from("bookings")
      .select("*")
      .eq("id", bookingId)
      .single();

    if (error || !b) {
      throw new Error(
        error
          ? `DB error: ${error.message} (code: ${error.code})`
          : `Booking not found for id: ${bookingId}`
      );
    }

    if (b.status !== "pending") {
      throw new Error(`Contract already processed (status: ${b.status})`);
    }

    // 3. Create unguessable token with 48-hour expiry
    const signToken = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const rawSiteUrl = Deno.env.get("SITE_URL") || "https://ctmaina.github.io/lanova";
    const siteUrl = rawSiteUrl.replace(/\/+$/, "");
    const signLink = `${siteUrl}/sign.html?token=${signToken}`;

    const { error: updateErr } = await supabase
      .from("bookings")
      .update({
        status: "contract_sent",
        sign_token: signToken,
        sign_token_expires_at: expiresAt,
      })
      .eq("id", bookingId);

    if (updateErr) {
      throw new Error(`Failed to update booking: ${updateErr.message} (code: ${updateErr.code})`);
    }

    // Temporarily lock vehicle if vehicle_id exists
    if (b.vehicle_id) {
      await supabase
        .from("vehicles")
        .update({ status: "reserved" })
        .eq("id", b.vehicle_id);
    }

    // 4. Send email via Resend
    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Lanova Pty Ltd <onboarding@resend.dev>",
        to: [b.email],
        subject: `Action Required: Sign Your Rental Agreement (${b.ref})`,
        html: `
          <p>Hi ${b.name},</p>
          <p>Your booking request <b>${b.ref}</b> has been approved.</p>
          <p>Please review and electronically sign your Lanova Car Rental Agreement using the secure link below (expires in 48 hours). <b>A payment link will only be sent after your contract is signed.</b></p>
          <p><a href="${signLink}" style="display:inline-block;padding:12px 20px;background:#E8B13A;color:#14110A;text-decoration:none;border-radius:8px;font-weight:bold;">Review &amp; Sign Contract</a></p>
          <p style="color:#666;font-size:13px;">If the button doesn't work, copy this link: ${signLink}</p>
        `,
      }),
    });

    if (!emailRes.ok) throw new Error("Failed to send signing email: " + await emailRes.text());

    return new Response(JSON.stringify({ ok: true, signLink }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});