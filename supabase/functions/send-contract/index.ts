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

    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!
    );
    const { data: { user }, error: authErr } = await userClient.auth.getUser(token);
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

    // Block approval if another booking for this vehicle is already active
    const activeStatuses = [
      "approved",
      "contract_sent",
      "signed",
      "contract_signed",
      "payment_link_sent",
      "paid",
      "paid_confirmed",
      "confirmed",
      "rented",
      "inspection_failed",
    ];

    let conflictQuery = supabase
      .from("bookings")
      .select("ref, status")
      .neq("id", bookingId)
      .in("status", activeStatuses)
      .eq("kind", "booking");

    if (b.car_id) {
      conflictQuery = conflictQuery.eq("car_id", b.car_id);
    } else if (b.car_name) {
      conflictQuery = conflictQuery.eq("car_name", b.car_name);
    }

    const { data: conflicts, error: conflictErr } = await conflictQuery.limit(1);
    if (conflictErr) {
      throw new Error(`Could not check vehicle availability: ${conflictErr.message}`);
    }
    if (conflicts && conflicts.length > 0) {
      throw new Error(
        `Cannot approve: ${b.car_name || "This vehicle"} already has an active booking (${conflicts[0].ref}, status: ${conflicts[0].status}).`
      );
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

    // 4. Send formal email via Resend with Royal Cobalt action button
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
          <div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:600px;margin:0 auto;border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;">
            <div style="background:#0F172A;padding:20px 28px;border-bottom:3px solid #E8B13A;">
              <div style="font-size:18px;font-weight:700;letter-spacing:0.12em;color:#FFFFFF;text-transform:uppercase;">Lanova Pty Ltd</div>
              <div style="font-size:12px;color:#CBD5E1;margin-top:4px;">Melbourne, Victoria &middot; Vehicle Rental Agreement</div>
            </div>
            <div style="padding:28px;">
              <p style="margin:0 0 14px;font-size:15px;">Hi ${b.name},</p>
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">
                Your booking request <strong>${b.ref}</strong> has been approved. Please review and electronically sign your Lanova Car Rental Agreement using the secure link below.
              </p>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.5;color:#4B5563;">
                This signing link expires in <strong>48 hours</strong>. A payment link will only be issued after your contract is signed.
              </p>
              <p style="margin:0 0 24px;">
                <a href="${signLink}"
                   style="display:inline-block;padding:13px 26px;background:#1D4ED8;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:15px;font-weight:700;letter-spacing:0.01em;">
                  Review &amp; Sign Contract
                </a>
              </p>
              <p style="margin:0;color:#6B7280;font-size:12px;word-break:break-all;">
                If the button does not work, copy and paste this link into your browser:<br />${signLink}
              </p>
            </div>
            <div style="background:#F8FAFC;padding:14px 28px;border-top:1px solid #E5E7EB;font-size:12px;color:#64748B;">
              Lanova Pty Ltd &middot; Melbourne, VIC &middot; 0425 298 365
            </div>
          </div>
        `,
      }),
    });

    if (!emailRes.ok) throw new Error("Failed to send signing email: " + await emailRes.text());

    return new Response(JSON.stringify({ ok: true, signLink }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});