import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://ctmaina.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1];
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function generateContractPdf(
  b: Record<string, any>,
  signatureBytes: Uint8Array,
  signedAtIso: string
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 50;
  let y = height - 55;

  // Gold top accent bar & header
  page.drawRectangle({ x: 0, y: height - 10, width, height: 10, color: rgb(0.91, 0.69, 0.23) });
  page.drawText("LANOVA PTY LTD", { x: margin, y, size: 18, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
  page.drawText(`REF: ${b.ref || b.id}`, {
    x: width - margin - 140,
    y: y + 2,
    size: 10,
    font: fontBold,
    color: rgb(0.3, 0.3, 0.3),
  });
  y -= 16;
  page.drawText("Vehicle Rental & Fleet Services", { x: margin, y, size: 10, font, color: rgb(0.4, 0.4, 0.4) });
  y -= 18;
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 1.5, color: rgb(0.1, 0.1, 0.1) });
  y -= 30;

  page.drawText("SIGNED VEHICLE RENTAL AGREEMENT", { x: margin, y, size: 14, font: fontBold });
  y -= 26;

  // Flexible field mapping so any column naming works cleanly
  const rows: [string, string][] = [
    ["Renter Name", String(b.name || b.full_name || "—")],
    ["Email Address", String(b.email || "—")],
    ["Phone", String(b.phone || b.phone_number || "—")],
    ["Vehicle", String(b.vehicle || b.car || b.vehicle_name || "—")],
    [
      "Rental Period",
      `${b.pickup_date || b.start_date || "—"} to ${b.return_date || b.end_date || "—"}`,
    ],
    ["Total Rental Fee", String(b.total_amount || b.total || b.price || "—")],
    ["Signed At (UTC)", signedAtIso],
  ];

  for (const [label, value] of rows) {
    page.drawRectangle({
      x: margin,
      y: y - 6,
      width: width - margin * 2,
      height: 22,
      borderColor: rgb(0.85, 0.85, 0.85),
      borderWidth: 0.7,
    });
    page.drawText(label, { x: margin + 8, y: y + 1, size: 9.5, font: fontBold, color: rgb(0.25, 0.25, 0.25) });
    page.drawText(value, { x: margin + 170, y: y + 1, size: 9.5, font, color: rgb(0.1, 0.1, 0.1) });
    y -= 22;
  }

  y -= 20;

  const clauses = [
    "1. USE OF VEHICLE: The Renter agrees to operate the vehicle strictly in accordance with all traffic laws and solely for lawful purposes. Subleasing, racing, or driving under the influence is prohibited.",
    "2. CONDITION & RETURN: The Renter acknowledges receiving the vehicle in good condition and agrees to return it on time in the same condition, normal wear and tear excepted.",
    "3. INSURANCE & LIABILITY: The Renter is responsible for any damage, theft, fines, or tolls incurred during the rental period, subject to applicable coverage terms.",
    "4. ELECTRONIC EXECUTION: Both parties agree that this electronically signed document constitutes a legally binding Vehicle Rental Agreement.",
  ];

  for (const text of clauses) {
    const words = text.split(" ");
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(test, 9.5) > width - margin * 2) {
        page.drawText(line, { x: margin, y, size: 9.5, font, color: rgb(0.15, 0.15, 0.15) });
        y -= 14;
        line = w;
      } else {
        line = test;
      }
    }
    if (line) {
      page.drawText(line, { x: margin, y, size: 9.5, font, color: rgb(0.15, 0.15, 0.15) });
      y -= 22;
    }
  }

  y -= 16;
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 1, color: rgb(0.1, 0.1, 0.1) });
  y -= 22;

  page.drawText("RENTER SIGNATURE:", { x: margin, y, size: 10, font: fontBold });
  y -= 10;
  try {
    const pngImg = await pdfDoc.embedPng(signatureBytes);
    const dims = pngImg.scaleToFit(200, 75);
    page.drawImage(pngImg, { x: margin, y: y - dims.height, width: dims.width, height: dims.height });
    y -= dims.height + 10;
  } catch {
    y -= 20;
    page.drawText("[Electronic Signature Attached]", { x: margin, y, size: 9, font });
    y -= 18;
  }

  page.drawLine({ start: { x: margin, y }, end: { x: margin + 220, y }, thickness: 0.8, color: rgb(0.3, 0.3, 0.3) });
  y -= 13;
  page.drawText(`${b.name || b.full_name || "Renter"}  |  Signed on ${signedAtIso}`, {
    x: margin,
    y,
    size: 8.5,
    font,
    color: rgb(0.4, 0.4, 0.4),
  });

  return await pdfDoc.save();
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    // GET: Load booking details for sign.html (select("*") avoids column-name mismatch errors)
    if (req.method === "GET") {
      const url = new URL(req.url);
      const token = url.searchParams.get("token");
      if (!token) throw new Error("Missing token");

      const { data: b, error } = await supabase
        .from("bookings")
        .select("*")
        .eq("sign_token", token)
        .single();

      if (error || !b) {
        throw new Error(error ? `DB error: ${error.message} (code: ${error.code})` : "Invalid signing link");
      }
      if (b.status !== "contract_sent") {
        throw new Error(`This contract has already been processed (status: ${b.status}).`);
      }
      if (b.sign_token_expires_at && new Date(b.sign_token_expires_at) < new Date()) {
        throw new Error("This signing link has expired.");
      }

      // Only return safe display fields to the browser (never return sign_token or internal keys)
      const safeBooking = {
        id: b.id,
        ref: b.ref || b.id,
        name: b.name || b.full_name || "—",
        email: b.email || "—",
        phone: b.phone || b.phone_number || "—",
        vehicle: b.vehicle || b.car || b.vehicle_name || "—",
        pickup_date: b.pickup_date || b.start_date || "—",
        return_date: b.return_date || b.end_date || "—",
        total_amount: b.total_amount || b.total || b.price || "—",
        status: b.status,
      };

      return new Response(JSON.stringify({ booking: safeBooking }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // POST: Sign contract, generate PDF, hash it, mark vehicle rented, email both Owner & Client
    if (req.method === "POST") {
      const { token, signature } = await req.json();
      if (!token || !signature) throw new Error("Missing token or signature");

      const { data: b, error } = await supabase
        .from("bookings")
        .select("*")
        .eq("sign_token", token)
        .single();

      if (error || !b) {
        throw new Error(error ? `DB error: ${error.message} (code: ${error.code})` : "Invalid signing link");
      }
      if (b.status !== "contract_sent") {
        throw new Error(`Contract already processed (status: ${b.status}).`);
      }
      if (b.sign_token_expires_at && new Date(b.sign_token_expires_at) < new Date()) {
        throw new Error("Signing link has expired.");
      }

      const signedAt = new Date().toISOString();
      const sigBytes = dataUrlToBytes(signature);
      const pdfBytes = await generateContractPdf(b, sigBytes, signedAt);
      const contractHash = await sha256Hex(pdfBytes);
      const pdfBase64 = base64Encode(pdfBytes);
      const filename = `Lanova-Agreement-${b.ref || b.id}.pdf`;

      const { error: upErr } = await supabase
        .from("bookings")
        .update({
          status: "signed",
          signature_data: signature,
          signed_at: signedAt,
          contract_hash: contractHash,
        })
        .eq("id", b.id);

      if (upErr) throw new Error(`DB update failed: ${upErr.message}`);

      // Mark vehicle as 'rented' if vehicle_id exists on the booking
      if (b.vehicle_id) {
        await supabase
          .from("vehicles")
          .update({ status: "rented" })
          .eq("id", b.vehicle_id);
      }

      // Send downloadable PDF to BOTH Client and Owner via Resend
      const resendKey = Deno.env.get("RESEND_API_KEY")!;
      const ownerEmail = Deno.env.get("OWNER_EMAIL")!;
      const recipients = Array.from(new Set([b.email, ownerEmail].filter(Boolean)));

      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "Lanova Pty Ltd <onboarding@resend.dev>",
          to: recipients,
          subject: `Signed Rental Agreement (${b.ref || b.id}) — PDF Copy`,
          html: `
            <p>Hi ${b.name || b.full_name || "Customer"},</p>
            <p>The Lanova Vehicle Rental Agreement (<b>${b.ref || b.id}</b>) has been electronically signed and sealed.</p>
            <p>A downloadable PDF copy is attached to this email for both your records and Lanova Pty Ltd.</p>
            <p style="color:#666;font-size:12px;">SHA-256 Verification Hash: <code>${contractHash}</code></p>
          `,
          attachments: [
            {
              filename,
              content: pdfBase64,
            },
          ],
        }),
      });

      if (!emailRes.ok) {
        console.error("Resend PDF email failed:", await emailRes.text());
      }

      return new Response(
        JSON.stringify({ ok: true, contractHash, paymentUrl: b.stripe_payment_url || null }),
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