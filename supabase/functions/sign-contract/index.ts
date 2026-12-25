import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function makeShortCode(refLabel: string, fullHash: string): string {
  const short = fullHash.slice(0, 8).toUpperCase();
  return `${refLabel}-${short.slice(0, 4)}-${short.slice(4, 8)}`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(dataUrl: string): Uint8Array | null {
  const parts = dataUrl.split(",");
  if (parts.length < 2) return null;
  const bin = atob(parts[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function generateContractPdfBase64(
  b: Record<string, unknown>,
  signedAt: string,
  shortCode: string,
  signatureData: string
): Promise<string> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const refLabel = String(b.ref || b.id);
  const name = String(b.name || "Customer");
  const email = String(b.email || "");
  const phone = String(b.phone || "");
  const carName = String(b.car_name || "Vehicle");
  const fromDate = String(b.from_date || "N/A");
  const pickupTime = b.pickup_time ? ` at ${String(b.pickup_time).slice(0, 5)}` : "";
  const dlNumber = String(b.dl_number || "N/A");
  const cardNumber = String(b.card_number || "N/A");
  const address = [b.street, b.suburb, b.state, b.postcode]
    .filter(Boolean)
    .join(", ");

  let y = 780;
  const drawLine = (label: string, value: string) => {
    page.drawText(label, { x: 50, y, size: 11, font: bold, color: rgb(0.15, 0.15, 0.15) });
    page.drawText(value, { x: 200, y, size: 11, font, color: rgb(0.2, 0.2, 0.2) });
    y -= 22;
  };

  page.drawText("LANOVA PTY LTD", { x: 50, y, size: 20, font: bold, color: rgb(0.06, 0.07, 0.08) });
  y -= 22;
  page.drawText("SIGNED CAR RENTAL AGREEMENT", { x: 50, y, size: 13, font: bold, color: rgb(0.75, 0.55, 0.12) });
  y -= 30;

  page.drawLine({ start: { x: 50, y }, end: { x: 545, y }, thickness: 1, color: rgb(0.85, 0.85, 0.85) });
  y -= 28;

  drawLine("Booking Reference:", refLabel);
  drawLine("Vehicle:", carName);
  drawLine("Hirer Name:", name);
  drawLine("Email:", email);
  drawLine("Phone:", phone);
  drawLine("Address:", address || "N/A");
  drawLine("Driver Licence:", dlNumber);
  drawLine("Licence Card Number:", cardNumber);
  drawLine("Pickup:", `${fromDate}${pickupTime}`);
  drawLine("Weekly Rate:", b.weekly_rate ? `AUD $${b.weekly_rate} / week` : "N/A");
  drawLine("Refundable Bond:", b.bond ? `AUD $${b.bond}` : "N/A");
  drawLine("Estimated Initial Total:", b.total ? `AUD $${b.total}` : "N/A");

  y -= 10;
  page.drawLine({ start: { x: 50, y }, end: { x: 545, y }, thickness: 1, color: rgb(0.85, 0.85, 0.85) });
  y -= 28;

  page.drawText("ELECTRONIC SIGNATURE & SEAL", { x: 50, y, size: 12, font: bold, color: rgb(0.1, 0.1, 0.1) });
  y -= 20;
  page.drawText(`Signed At (UTC): ${new Date(signedAt).toUTCString()}`, { x: 50, y, size: 10, font, color: rgb(0.3, 0.3, 0.3) });
  y -= 18;
  page.drawText(`Verification Code: ${shortCode}`, { x: 50, y, size: 10, font: bold, color: rgb(0.15, 0.15, 0.15) });
  y -= 25;

  if (signatureData.startsWith("data:image/png;base64,")) {
    try {
      const pngBytes = base64ToUint8(signatureData);
      if (pngBytes) {
        const pngImage = await pdfDoc.embedPng(pngBytes);
        const dims = pngImage.scaleToFit(240, 80);
        page.drawImage(pngImage, {
          x: 50,
          y: y - dims.height,
          width: dims.width,
          height: dims.height,
        });
      }
    } catch (_) {
      page.drawText("[Electronic signature recorded in database]", { x: 50, y: y - 20, size: 10, font });
    }
  }

  const pdfBytes = await pdfDoc.save();
  return uint8ToBase64(pdfBytes);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const resendApiKey = Deno.env.get("RESEND_API_KEY")!;
    const ownerEmail = (Deno.env.get("OWNER_EMAIL") || "").trim().toLowerCase();
    const isSandbox = (Deno.env.get("RESEND_SANDBOX_MODE") || "true").toLowerCase() !== "false";

    const sb = createClient(supabaseUrl, serviceRoleKey);

    if (req.method === "GET") {
      const url = new URL(req.url);
      const token = url.searchParams.get("token")?.trim();
      if (!token) return json({ error: "Missing signing token." }, 400);

      const { data: booking, error } = await sb
        .from("bookings")
        .select("*")
        .eq("sign_token", token)
        .maybeSingle();

      if (error) return json({ error: `DB lookup failed: ${error.message}` }, 500);
      if (!booking) return json({ error: "Invalid or expired signing link." }, 404);

      return json({ booking });
    }

    if (req.method === "POST") {
      const url = new URL(req.url);
      const body = await req.json();
      const token = String(body.token || url.searchParams.get("token") || "").trim();
      const signatureData = String(
        body.signature_data || body.signature || body.signatureData || ""
      ).trim();

      if (!token || !signatureData) {
        return json({ error: "Missing token or signature." }, 400);
      }

      const { data: b, error: findErr } = await sb
        .from("bookings")
        .select("*")
        .eq("sign_token", token)
        .maybeSingle();

      if (findErr) return json({ error: `DB lookup failed: ${findErr.message}` }, 500);
      if (!b) return json({ error: "Invalid signing link." }, 404);

      const refLabel = String(b.ref || b.id);

      if (b.status === "signed" && b.contract_hash) {
        const shortCode = makeShortCode(refLabel, b.contract_hash);
        return json({
          ok: true,
          already_signed: true,
          verification_code: shortCode,
          contract_hash: b.contract_hash,
          signed_at: b.signed_at,
        });
      }

      const signedAt = new Date().toISOString();
      const sealPayload = JSON.stringify({
        booking_id: b.id,
        ref: refLabel,
        email: b.email,
        name: b.name,
        from_date: b.from_date,
        to_date: b.to_date,
        signed_at: signedAt,
        signature_preview: signatureData.slice(0, 64),
      });
      const contractHash = await sha256Hex(sealPayload);
      const shortCode = makeShortCode(refLabel, contractHash);

      const { error: updErr } = await sb
        .from("bookings")
        .update({
          status: "signed",
          signature_data: signatureData,
          signed_at: signedAt,
          contract_hash: contractHash,
        })
        .eq("id", b.id);

      if (updErr) {
        return json({ error: `DB update failed: ${updErr.message}` }, 500);
      }

      const pdfBase64 = await generateContractPdfBase64(b, signedAt, shortCode, signatureData);

      const candidateList = isSandbox ? [b.email] : [b.email, ownerEmail];
      const recipients = Array.from(
        new Set(
          candidateList
            .map((e) => String(e || "").trim().toLowerCase())
            .filter((e) => e.includes("@"))
        )
      );

      if (resendApiKey && recipients.length > 0) {
        const emailRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: "Lanova Pty Ltd <onboarding@resend.dev>",
            to: recipients,
            subject: `Signed Rental Agreement – ${refLabel}`,
            html: `
              <div style="font-family: Georgia, serif; color: #1a1a1a; max-width: 600px;">
                <h2 style="margin-bottom: 4px;">Lanova Car Rental Agreement (Signed)</h2>
                <p style="color: #555; margin-top: 0;">Reference: <strong>${refLabel}</strong></p>
                <p>This confirms your agreement was electronically signed and sealed. Your signed PDF copy is attached.</p>
                <ul>
                  <li><strong>Hirer:</strong> ${b.name || "Customer"} (${b.email})</li>
                  <li><strong>Vehicle:</strong> ${b.car_name || "Vehicle"}</li>
                  <li><strong>Pickup:</strong> ${b.from_date || "N/A"}${b.pickup_time ? ` at ${String(b.pickup_time).slice(0, 5)}` : ""}</li>
                  <li><strong>Weekly Rate:</strong> ${b.weekly_rate ? `AUD $${b.weekly_rate} / week` : "N/A"}</li>
                  <li><strong>Signed At:</strong> ${new Date(signedAt).toUTCString()}</li>
                  <li><strong>Verification Code:</strong> <strong>${shortCode}</strong></li>
                </ul>
                <p>Keep this email and attached PDF for your records.</p>
              </div>
            `,
            attachments: [
              {
                filename: `Lanova-Agreement-${refLabel}.pdf`,
                content: pdfBase64,
              },
            ],
          }),
        });

        if (!emailRes.ok) {
          const errText = await emailRes.text();
          return json(
            {
              error: `Contract signed in DB, but Resend email failed: ${errText}`,
              verification_code: shortCode,
              contract_hash: contractHash,
              signed_at: signedAt,
            },
            502
          );
        }
      }

      return json({
        ok: true,
        verification_code: shortCode,
        contract_hash: contractHash,
        signed_at: signedAt,
      });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      500
    );
  }
});