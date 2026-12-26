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

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if ((current + (current ? " " : "") + w).length <= maxChars) {
      current += (current ? " " : "") + w;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function generateContractPdfBase64(
  b: Record<string, unknown>,
  signedAt: string,
  shortCode: string,
  signatureData: string
): Promise<string> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]); // A4
  const { width, height } = page.getSize();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Palette
  const navy = rgb(0.06, 0.09, 0.16);       // #0F172A
  const gold = rgb(0.91, 0.69, 0.23);       // #E8B13A
  const slateBg = rgb(0.96, 0.97, 0.98);    // #F5F7FA
  const border = rgb(0.82, 0.85, 0.89);     // #D1D9E3
  const ink = rgb(0.09, 0.11, 0.15);        // #171C26
  const muted = rgb(0.39, 0.45, 0.52);      // #64748B
  const white = rgb(1, 1, 1);

  const margin = 42;
  const contentWidth = width - margin * 2;

  const refLabel = String(b.ref || b.id);
  const name = String(b.name || "Customer");
  const email = String(b.email || "N/A");
  const phone = String(b.phone || "N/A");
  const carName = String(b.car_name || "Vehicle");
  const fromDate = String(b.from_date || "N/A");
  const pickupTime = b.pickup_time ? ` at ${String(b.pickup_time).slice(0, 5)}` : "";
  const dlNumber = String(b.dl_number || "N/A");
  const cardNumber = String(b.card_number || "N/A");
  const address =
    [b.street, b.suburb, b.state, b.postcode].filter(Boolean).join(", ") || "N/A";
  const weeklyRate = b.weekly_rate ? `AUD $${b.weekly_rate} / week` : "As agreed";
  const bond = b.bond ? `AUD $${b.bond}` : "AUD $200.00";
  const total = b.total ? `AUD $${b.total}` : "N/A";
  const issuedDate = new Date(signedAt).toUTCString();

  // ---- 1. Formal Navy Letterhead Banner ----
  const headerH = 74;
  page.drawRectangle({ x: 0, y: height - headerH, width, height: headerH, color: navy });
  page.drawRectangle({ x: 0, y: height - headerH - 3, width, height: 3, color: gold });

  page.drawText("LANOVA PTY LTD", {
    x: margin,
    y: height - 34,
    size: 18,
    font: bold,
    color: white,
  });
  page.drawText("VEHICLE RENTAL AGREEMENT", {
    x: margin,
    y: height - 53,
    size: 10,
    font: bold,
    color: gold,
  });

  // Right-aligned company contact
  const rightMeta = [
    "Melbourne, Victoria, Australia",
    "Tel: 0425 298 365",
    "Email: lanovaptyltd@gmail.com",
  ];
  let metaY = height - 28;
  for (const line of rightMeta) {
    const tw = font.widthOfTextAtSize(line, 8.5);
    page.drawText(line, {
      x: width - margin - tw,
      y: metaY,
      size: 8.5,
      font,
      color: rgb(0.8, 0.84, 0.9),
    });
    metaY -= 12;
  }

  let y = height - headerH - 22;

  // ---- 2. Agreement Summary Grid (4 columns) ----
  const summaryH = 44;
  page.drawRectangle({
    x: margin,
    y: y - summaryH,
    width: contentWidth,
    height: summaryH,
    color: slateBg,
    borderColor: border,
    borderWidth: 0.75,
  });

  const colW = contentWidth / 4;
  const summaryCols = [
    { label: "BOOKING REF", value: refLabel },
    { label: "VEHICLE", value: carName },
    { label: "WEEKLY RATE", value: weeklyRate },
    { label: "SECURITY BOND", value: bond },
  ];
  summaryCols.forEach((col, i) => {
    const cx = margin + i * colW + 10;
    if (i > 0) {
      page.drawLine({
        start: { x: margin + i * colW, y: y - 6 },
        end: { x: margin + i * colW, y: y - summaryH + 6 },
        thickness: 0.5,
        color: border,
      });
    }
    page.drawText(col.label, { x: cx, y: y - 16, size: 7, font: bold, color: muted });
    page.drawText(col.value.slice(0, 24), { x: cx, y: y - 31, size: 9, font: bold, color: ink });
  });

  y -= summaryH + 18;

  // ---- 3. Parties Boxes (Lessor & Hirer side-by-side) ----
  const gap = 12;
  const boxW = (contentWidth - gap) / 2;
  const boxH = 112;

  // Left: Owner / Lessor
  page.drawRectangle({
    x: margin,
    y: y - boxH,
    width: boxW,
    height: boxH,
    color: white,
    borderColor: border,
    borderWidth: 0.75,
  });
  page.drawRectangle({ x: margin, y: y - 20, width: boxW, height: 20, color: slateBg });
  page.drawText("1. OWNER / LESSOR", { x: margin + 10, y: y - 13, size: 8, font: bold, color: navy });

  const lessorRows = [
    ["Entity:", "Lanova Pty Ltd"],
    ["Location:", "Melbourne, VIC, Australia"],
    ["Phone:", "0425 298 365"],
    ["Email:", "lanovaptyltd@gmail.com"],
    ["Pickup:", `${fromDate}${pickupTime}`],
    ["Est. Initial:", total],
  ];
  let ly = y - 34;
  for (const [k, v] of lessorRows) {
    page.drawText(k, { x: margin + 10, y: ly, size: 8, font: bold, color: muted });
    page.drawText(v, { x: margin + 62, y: ly, size: 8, font, color: ink });
    ly -= 13;
  }

  // Right: Hirer / Lessee
  const rx = margin + boxW + gap;
  page.drawRectangle({
    x: rx,
    y: y - boxH,
    width: boxW,
    height: boxH,
    color: white,
    borderColor: border,
    borderWidth: 0.75,
  });
  page.drawRectangle({ x: rx, y: y - 20, width: boxW, height: 20, color: slateBg });
  page.drawText("2. HIRER / LESSEE", { x: rx + 10, y: y - 13, size: 8, font: bold, color: navy });

  const hirerRows = [
    ["Name:", name.slice(0, 30)],
    ["Email:", email.slice(0, 32)],
    ["Phone:", phone],
    ["Address:", address.slice(0, 32)],
    ["Licence No:", dlNumber],
    ["Card No:", cardNumber],
  ];
  let hy = y - 34;
  for (const [k, v] of hirerRows) {
    page.drawText(k, { x: rx + 10, y: hy, size: 8, font: bold, color: muted });
    page.drawText(v, { x: rx + 62, y: hy, size: 8, font, color: ink });
    hy -= 13;
  }

  y -= boxH + 20;

  // ---- 4. Numbered Formal Clauses ----
  page.drawText("3. KEY TERMS & CONDITIONS", {
    x: margin,
    y,
    size: 9.5,
    font: bold,
    color: navy,
  });
  y -= 5;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 0.75,
    color: gold,
  });
  y -= 14;

  const clauses = [
    {
      title: "3.1 Rental Period & Weekly Billing.",
      body: `The Hirer agrees to pay the weekly rental rate (${weeklyRate}) in advance until the vehicle is returned to Lanova Pty Ltd and passes the return inspection. Weekly billing continues automatically until cleared.`,
    },
    {
      title: "3.2 Security Bond & Return Inspection.",
      body: `A refundable security bond (${bond}) is held during the rental period. Upon return, the vehicle must pass Lanova's 7-point inspection (starts/drives well, no missing parts, no broken parts, spare parts present, no new scratches/dents, clean and tidy, and fully fuelled). Passing releases the bond refund; any issues hold the bond pending resolution.`,
    },
    {
      title: "3.3 Permitted Use & Road Laws.",
      body: "The vehicle may only be driven by the named Hirer holding a valid driver licence. The Hirer must comply with all Victorian and Australian road laws, and is solely responsible for tolls, traffic infringements, parking fines, and any excess or damage occurring during the hire.",
    },
    {
      title: "3.4 Condition of Return & Cancellation.",
      body: "The vehicle must be returned in the same clean, roadworthy condition with a full tank of fuel. Late returns, missing accessories, or unapproved extensions may incur additional daily or weekly charges. Notice of return must be coordinated during Melbourne depot business hours (08:00-18:00).",
    },
  ];

  for (const c of clauses) {
    page.drawText(c.title, { x: margin, y, size: 8.5, font: bold, color: ink });
    y -= 12;
    const wrapped = wrapText(c.body, 96);
    for (const ln of wrapped) {
      page.drawText(ln, { x: margin, y, size: 8.2, font, color: rgb(0.22, 0.25, 0.3) });
      y -= 11;
    }
    y -= 7;
  }

  y -= 6;

  // ---- 5. Boxed Execution & Electronic Signature Block ----
  const sigBoxH = 128;
  page.drawRectangle({
    x: margin,
    y: y - sigBoxH,
    width: contentWidth,
    height: sigBoxH,
    color: slateBg,
    borderColor: border,
    borderWidth: 0.75,
  });
  page.drawRectangle({ x: margin, y: y - 22, width: contentWidth, height: 22, color: navy });
  page.drawText("4. EXECUTION & ELECTRONIC VERIFICATION SEAL", {
    x: margin + 10,
    y: y - 14,
    size: 8.5,
    font: bold,
    color: white,
  });

  // Left side: Hirer signature
  page.drawText("HIRER SIGNATURE", { x: margin + 12, y: y - 38, size: 7.5, font: bold, color: muted });
  if (signatureData.startsWith("data:image/png;base64,")) {
    try {
      const pngBytes = base64ToUint8(signatureData);
      if (pngBytes) {
        const pngImage = await pdfDoc.embedPng(pngBytes);
        const dims = pngImage.scaleToFit(210, 56);
        page.drawImage(pngImage, {
          x: margin + 12,
          y: y - 44 - dims.height,
          width: dims.width,
          height: dims.height,
        });
      }
    } catch (_) {
      page.drawText("[Electronic signature recorded]", {
        x: margin + 12,
        y: y - 66,
        size: 8.5,
        font,
        color: muted,
      });
    }
  }
  page.drawLine({
    start: { x: margin + 12, y: y - 102 },
    end: { x: margin + 240, y: y - 102 },
    thickness: 0.75,
    color: ink,
  });
  page.drawText(`Signed by: ${name}`, { x: margin + 12, y: y - 114, size: 8, font, color: ink });

  // Right side: Electronic verification details
  const vrX = margin + 270;
  page.drawLine({
    start: { x: vrX - 14, y: y - 32 },
    end: { x: vrX - 14, y: y - sigBoxH + 12 },
    thickness: 0.5,
    color: border,
  });
  page.drawText("ELECTRONIC SEAL", { x: vrX, y: y - 38, size: 7.5, font: bold, color: muted });
  page.drawText("Status: ELECTRONICALLY SIGNED", { x: vrX, y: y - 54, size: 8.2, font: bold, color: rgb(0.08, 0.45, 0.25) });
  page.drawText(`Verification Code: ${shortCode}`, { x: vrX, y: y - 70, size: 8.2, font: bold, color: ink });
  page.drawText(`Signed At (UTC):`, { x: vrX, y: y - 86, size: 7.5, font: bold, color: muted });
  page.drawText(issuedDate, { x: vrX, y: y - 98, size: 7.8, font, color: ink });
  page.drawText("Lanova Pty Ltd — Authorised Digital Record", { x: vrX, y: y - 114, size: 7.5, font, color: muted });

  // ---- 6. Footer ----
  page.drawLine({
    start: { x: margin, y: 36 },
    end: { x: width - margin, y: 36 },
    thickness: 0.5,
    color: border,
  });
  page.drawText(`Lanova Pty Ltd  |  Booking Ref: ${refLabel}  |  Verification: ${shortCode}`, {
    x: margin,
    y: 23,
    size: 7.5,
    font,
    color: muted,
  });
  const pgText = "Page 1 of 1";
  page.drawText(pgText, {
    x: width - margin - font.widthOfTextAtSize(pgText, 7.5),
    y: 23,
    size: 7.5,
    font,
    color: muted,
  });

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

      if ((b.status === "signed" || b.status === "payment_link_sent") && b.contract_hash) {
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

      // Automatically create Stripe Checkout payment link
      let paymentUrl = "";
      try {
        const checkoutRes = await fetch(`${supabaseUrl}/functions/v1/create-checkout`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceRoleKey}`,
            apikey: serviceRoleKey,
          },
          body: JSON.stringify({ ref: refLabel }),
        });
        const checkoutData = await checkoutRes.json();
        if (checkoutRes.ok && checkoutData.url) {
          paymentUrl = checkoutData.url;
          await sb
            .from("bookings")
            .update({ status: "payment_link_sent" })
            .eq("id", b.id);
        } else {
          console.error("create-checkout returned error:", checkoutData);
        }
      } catch (e) {
        console.error("Failed to auto-create Stripe checkout link:", e);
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
            subject: `Signed Rental Agreement & Payment Link – ${refLabel}`,
            html: `
              <div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:600px;margin:0 auto;border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;">
                <div style="background:#0F172A;padding:20px 28px;border-bottom:3px solid #E8B13A;">
                  <div style="font-size:18px;font-weight:700;letter-spacing:0.12em;color:#FFFFFF;text-transform:uppercase;">Lanova Pty Ltd</div>
                  <div style="font-size:12px;color:#CBD5E1;margin-top:4px;">Signed Rental Agreement &middot; Ref: ${refLabel}</div>
                </div>
                <div style="padding:28px;">
                  <p style="margin:0 0 14px;font-size:15px;">This confirms your rental agreement was electronically signed and sealed. Your formal PDF copy is attached for your records.</p>
                  <table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;">
                    <tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:8px 0;color:#64748B;"><strong>Hirer</strong></td><td style="padding:8px 0;text-align:right;">${b.name || "Customer"} (${b.email})</td></tr>
                    <tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:8px 0;color:#64748B;"><strong>Vehicle</strong></td><td style="padding:8px 0;text-align:right;">${b.car_name || "Vehicle"}</td></tr>
                    <tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:8px 0;color:#64748B;"><strong>Pickup</strong></td><td style="padding:8px 0;text-align:right;">${b.from_date || "N/A"}${b.pickup_time ? ` at ${String(b.pickup_time).slice(0, 5)}` : ""}</td></tr>
                    <tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:8px 0;color:#64748B;"><strong>Weekly Rate</strong></td><td style="padding:8px 0;text-align:right;">${b.weekly_rate ? `AUD $${b.weekly_rate} / week` : "N/A"}</td></tr>
                    <tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:8px 0;color:#64748B;"><strong>Refundable Bond</strong></td><td style="padding:8px 0;text-align:right;">${b.bond ? `AUD $${b.bond}` : "AUD $200"}</td></tr>
                    <tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:8px 0;color:#64748B;"><strong>Signed At (UTC)</strong></td><td style="padding:8px 0;text-align:right;">${new Date(signedAt).toUTCString()}</td></tr>
                    <tr><td style="padding:8px 0;color:#64748B;"><strong>Verification Code</strong></td><td style="padding:8px 0;text-align:right;font-weight:700;">${shortCode}</td></tr>
                  </table>
                  ${
                    paymentUrl
                      ? `<p style="margin:24px 0 12px;">
                           <a href="${paymentUrl}" style="background:#1D4ED8;color:#FFFFFF;padding:13px 26px;text-decoration:none;border-radius:6px;font-size:15px;font-weight:700;display:inline-block;letter-spacing:0.01em;">
                             Pay Weekly Rental &amp; $200 Bond
                           </a>
                         </p>
                         <p style="font-size:12px;color:#6B7280;word-break:break-all;margin:0 0 18px;">Or copy this link: ${paymentUrl}</p>`
                      : `<p style="color:#B45309;font-size:14px;">Your payment link could not be generated automatically. Please contact us to complete payment.</p>`
                  }
                  <p style="margin:0;font-size:13px;color:#4B5563;">Please keep this email and the attached PDF for your records.</p>
                </div>
                <div style="background:#F8FAFC;padding:14px 28px;border-top:1px solid #E5E7EB;font-size:12px;color:#64748B;">
                  Lanova Pty Ltd &middot; Melbourne, VIC &middot; 0425 298 365
                </div>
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
              payment_url: paymentUrl || null,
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
        payment_url: paymentUrl || null,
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