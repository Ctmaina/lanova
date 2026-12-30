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

function fmtAUD(val: unknown): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
  }).format(n);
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
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Palette
  const navy = rgb(0.06, 0.09, 0.16);
  const gold = rgb(0.91, 0.69, 0.23);
  const slateBg = rgb(0.96, 0.97, 0.98);
  const border = rgb(0.82, 0.85, 0.89);
  const ink = rgb(0.09, 0.11, 0.15);
  const muted = rgb(0.39, 0.45, 0.52);
  const white = rgb(1, 1, 1);

  const pageW = 595;
  const pageH = 842; // A4
  const margin = 42;
  const contentWidth = pageW - margin * 2;
  const bottomLimit = 52;

  const refLabel = String(b.ref || b.id);
  const name = String(b.name || "Customer");
  const email = String(b.email || "N/A");
  const phone = String(b.phone || "N/A");
  const carName = String(b.car_name || "Vehicle");
  const rego = String(b.rego || b.registration || "As listed at pickup");
  const fromDate = String(b.from_date || "N/A");
  const pickupTime = b.pickup_time ? ` at ${String(b.pickup_time).slice(0, 5)}` : "";
  const toDate = String(b.to_date || "N/A");
  const dlNumber = String(b.dl_number || "N/A");
  const cardNumber = String(b.card_number || "N/A");
  const state = String(b.state || "Victoria");
  const address =
    [b.street, b.suburb, b.state, b.postcode].filter(Boolean).join(", ") || "N/A";

  const weeklyNum = b.weekly_rate ?? b.price;
  const bondNum = b.bond ?? 200;
  const totalNum =
    b.total ?? (Number(weeklyNum) > 0 ? Number(weeklyNum) + Number(bondNum) : null);

  const weeklyRate = weeklyNum != null ? `AUD ${fmtAUD(weeklyNum)} / week` : "As agreed";
  const bond = `AUD ${fmtAUD(bondNum)}`;
  const total = totalNum != null ? `AUD ${fmtAUD(totalNum)}` : "N/A";
  const signedDateAU = new Date(signedAt).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const issuedDate = new Date(signedAt).toUTCString();

  // Multi-page helpers
  let page = pdfDoc.addPage([pageW, pageH]);
  let y = pageH - margin;

  function drawHeaderBanner(firstPage: boolean) {
    if (firstPage) {
      const headerH = 74;
      page.drawRectangle({ x: 0, y: pageH - headerH, width: pageW, height: headerH, color: navy });
      page.drawRectangle({ x: 0, y: pageH - headerH - 3, width: pageW, height: 3, color: gold });

      page.drawText("LANOVA PTY LTD", { x: margin, y: pageH - 34, size: 18, font: bold, color: white });
      page.drawText("CAR RENTAL AGREEMENT", { x: margin, y: pageH - 53, size: 10, font: bold, color: gold });

      const rightMeta = [
        "Melbourne, Victoria, Australia",
        "Tel: 0425 298 365",
        "Email: lanovaptyltd@gmail.com",
      ];
      let metaY = pageH - 28;
      for (const line of rightMeta) {
        const tw = font.widthOfTextAtSize(line, 8.5);
        page.drawText(line, { x: pageW - margin - tw, y: metaY, size: 8.5, font, color: rgb(0.8, 0.84, 0.9) });
        metaY -= 12;
      }
      y = pageH - headerH - 20;
    } else {
      page.drawRectangle({ x: 0, y: pageH - 30, width: pageW, height: 30, color: navy });
      page.drawRectangle({ x: 0, y: pageH - 32, width: pageW, height: 2, color: gold });
      page.drawText(`LANOVA PTY LTD  —  CAR RENTAL AGREEMENT  (REF: ${refLabel})`, {
        x: margin,
        y: pageH - 19,
        size: 8,
        font: bold,
        color: white,
      });
      y = pageH - 48;
    }
  }

  function ensureSpace(needed: number) {
    if (y - needed < bottomLimit) {
      page = pdfDoc.addPage([pageW, pageH]);
      drawHeaderBanner(false);
    }
  }

  function drawSectionHeading(title: string) {
    ensureSpace(26);
    page.drawText(title, { x: margin, y, size: 9.5, font: bold, color: navy });
    y -= 4;
    page.drawLine({ start: { x: margin, y }, end: { x: pageW - margin, y }, thickness: 0.75, color: gold });
    y -= 12;
  }

  function drawSubHeading(title: string) {
    ensureSpace(18);
    y -= 3;
    page.drawText(title, { x: margin, y, size: 8.5, font: bold, color: ink });
    y -= 11;
  }

  function drawClause(text: string, indent = 0) {
    const maxChars = Math.floor((contentWidth - indent) / 4.25);
    const lines = wrapText(text, maxChars);
    for (const ln of lines) {
      ensureSpace(11);
      page.drawText(ln, {
        x: margin + indent,
        y,
        size: 7.7,
        font,
        color: rgb(0.18, 0.21, 0.26),
      });
      y -= 10;
    }
    y -= 1.5;
  }

  // ---- PAGE 1 ----
  drawHeaderBanner(true);

  // Agreement Summary Grid (4 columns)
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
    const cx = margin + i * colW + 8;
    if (i > 0) {
      page.drawLine({
        start: { x: margin + i * colW, y: y - 6 },
        end: { x: margin + i * colW, y: y - summaryH + 6 },
        thickness: 0.5,
        color: border,
      });
    }
    page.drawText(col.label, { x: cx, y: y - 16, size: 6.8, font: bold, color: muted });
    page.drawText(col.value.slice(0, 22), { x: cx, y: y - 31, size: 8.5, font: bold, color: ink });
  });
  y -= summaryH + 16;

  // 1. Registered Operator & 2. Rentee / 3. Vehicle Boxes
  drawSectionHeading("1. REGISTERED OPERATOR DETAILS");
  const opRows: [string, string][] = [
    ["Name:", "LANOVA PTY LTD"],
    ["Address:", "Melbourne, Victoria, Australia"],
    ["Contact:", "0425 298 365"],
    ["Email:", "lanovaptyltd@gmail.com"],
  ];
  for (const [k, v] of opRows) {
    ensureSpace(12);
    page.drawText(k, { x: margin, y, size: 8, font: bold, color: muted });
    page.drawText(v, { x: margin + 70, y, size: 8, font, color: ink });
    y -= 11;
  }
  y -= 6;

  drawSectionHeading("2. RENTEE DETAILS  &  3. VEHICLE DETAILS");
  const gap = 12;
  const boxW = (contentWidth - gap) / 2;
  const boxH = 104;
  ensureSpace(boxH + 10);

  // Left: Rentee
  page.drawRectangle({ x: margin, y: y - boxH, width: boxW, height: boxH, color: white, borderColor: border, borderWidth: 0.75 });
  page.drawRectangle({ x: margin, y: y - 18, width: boxW, height: 18, color: slateBg });
  page.drawText("2. RENTEE DETAILS", { x: margin + 8, y: y - 12, size: 7.8, font: bold, color: navy });

  const renteeRows: [string, string][] = [
    ["Name:", name.slice(0, 30)],
    ["Address:", address.slice(0, 32)],
    ["Phone:", phone],
    ["Licence No:", dlNumber],
    ["Card No:", cardNumber],
    ["Email:", email.slice(0, 32)],
  ];
  let ly = y - 31;
  for (const [k, v] of renteeRows) {
    page.drawText(k, { x: margin + 8, y: ly, size: 7.6, font: bold, color: muted });
    page.drawText(v, { x: margin + 60, y: ly, size: 7.6, font, color: ink });
    ly -= 12;
  }

  // Right: Vehicle
  const rx = margin + boxW + gap;
  page.drawRectangle({ x: rx, y: y - boxH, width: boxW, height: boxH, color: white, borderColor: border, borderWidth: 0.75 });
  page.drawRectangle({ x: rx, y: y - 18, width: boxW, height: 18, color: slateBg });
  page.drawText("3. VEHICLE DETAILS", { x: rx + 8, y: y - 12, size: 7.8, font: bold, color: navy });

  const vehRows: [string, string][] = [
    ["Vehicle:", carName.slice(0, 30)],
    ["Registration:", rego.slice(0, 30)],
    ["Pickup:", `${fromDate}${pickupTime}`],
    ["Next Billing:", toDate],
    ["State:", state],
    ["Initial Total:", total],
  ];
  let ry = y - 31;
  for (const [k, v] of vehRows) {
    page.drawText(k, { x: rx + 8, y: ry, size: 7.6, font: bold, color: muted });
    page.drawText(v, { x: rx + 66, y: ry, size: 7.6, font, color: ink });
    ry -= 12;
  }
  y -= boxH + 10;

  drawClause("NOTE: The parties choose the above stated addresses as their physical addresses at which legal proceedings may be instituted.");
  y -= 4;

  // 3. Rental Fee / Cost Table
  drawSectionHeading("3. RENTAL FEE / COST");
  drawClause(
    `The Rentee hereby agrees to pay the Owner for use of the Vehicle as follows: Fees: ${weeklyRate} (Including GST). Refundable Bond: ${bond}. Initial Total Due: ${total}. Fuel: Rentee shall pay/is required to pay for the use of fuel. An extra amount will be added to the Excess according to age. Here is the list of charges involved in this rental agreement for the service:`
  );

  const charges: [string, string][] = [
    ["3.1 Standard Excess For Rentee", "$2,000.00"],
    ["3.2 Additional to 3.1 Age Excess if under 25 Years of age", "$500.00"],
    ["3.3 Additional to 3.2 - Unlisted Drivers Excess", "$5,000.00"],
    ["3.4 Admin Fees", "$165.00"],
    ["3.5 Rego Recovery Fees Daily Charges", "$8.80"],
    ["3.6 Road Side Assistance Daily Charges", "$11.00"],
    ["3.7 Cleaning Fees", "$110.00"],
    ["3.8 Excess Reduction Daily Charges", "$44.00"],
  ];

  for (const [label, amt] of charges) {
    ensureSpace(14);
    page.drawRectangle({ x: margin, y: y - 12, width: contentWidth, height: 13, color: white, borderColor: border, borderWidth: 0.4 });
    page.drawText(label, { x: margin + 6, y: y - 9, size: 7.6, font, color: ink });
    const aw = font.widthOfTextAtSize(amt, 7.6);
    page.drawText(amt, { x: pageW - margin - 6 - aw, y: y - 9, size: 7.6, font: bold, color: ink });
    y -= 13;
  }
  y -= 6;
  drawClause("All Prices Are Inclusive of GST. Insurance will only cover Victoria.");
  drawClause(`RENTAL PERIOD: Starting Date: ${fromDate}${pickupTime}  |  Initial Term End / Next Billing Date: ${toDate}`);
  drawClause("RETURN OF VEHICLE: This is an ongoing weekly rental that renews every 7 days until the Rentee returns the vehicle to the pick-up location and it passes return inspection.");
  drawClause("NOTE: THE CAR MUST BE FULL OF FUEL ON RETURN. FAILURE TO DO SO WILL INCUR A FILLING CHARGE OF $20 + FUEL COST PER LITRE.");
  y -= 6;

  // ---- TERMS AND CONDITIONS (VERBATIM) ----
  drawSectionHeading("TERMS AND CONDITIONS OF SERVICE");

  drawSubHeading("1. DEFINITIONS AND INTERPRETATION:");
  drawClause("1.1 In this Agreement:");
  drawClause("1.1.1 Clause headings are for the purposes of convenience and reference only and shall not be used in the interpretation of any of the provisions of this Agreement;", 10);
  drawClause("1.1.2 The parties shall, wherever necessary and appropriate, be referred to by their defined designations as in 1.2 below;", 10);
  drawClause("1.1.3 A reference to:", 10);
  drawClause("1.1.3.1 one gender shall include the other gender;", 20);
  drawClause("1.1.3.2 the singular shall include the plural and vice versa;", 20);
  drawClause("1.1.3.3 a natural person shall include corporate or unincorporated entities and vice versa;", 20);
  drawClause("1.1.3.4 all of the schedules and/or annexures are incorporated herein and shall have the same force and effect as if they were set out in the body of this Agreement;", 20);
  drawClause("1.1.3.5 words and/or expressions defined in this Agreement shall bear the same meanings in any schedules and/or annexures hereto which do not contain their own defined words and/or expressions;", 20);
  drawClause("1.1.3.6 where a period consisting of a number of days is prescribed, it shall be determined by excluding the first and including the last day;", 20);
  drawClause("1.1.3.7 where the day upon or by which any act is required to be performed is a Saturday, Sunday, or public holiday in Victoria, the parties shall be deemed to have intended that such act be performed upon or by the first day thereafter which is not a Saturday, Sunday or a public holiday;", 20);
  drawClause("1.1.3.8 where an expression has been defined (whether in 1.2 below or elsewhere in this Agreement) and such definition contains a provision conferring rights or imposing obligations on any party, effect shall be given to that provision as if it were a substantive provision contained in the body of this Agreement;", 20);
  drawClause("1.1.3.9 if figures are referred to in numbers and words, the words shall prevail in the event of any conflict between the two;", 20);
  drawClause("1.1.3.10 words and/or expressions defined in this Agreement shall, unless the application of such word and/or expression is specifically limited to that clause, bear the meaning so assigned to it;", 20);
  drawClause("1.1.3.11 the contra proferentem rule shall not apply and accordingly, none of the provisions hereof shall be construed against or interpreted to the disadvantage of the party responsible for the drafting or preparation of such provision;", 20);
  drawClause("1.1.3.12 the eiusdem generis rule shall not apply, and whenever a provision is followed by the word \"including\" and specific examples, such examples shall not be construed so as to limit the ambit of the provision concerned;", 20);
  drawClause("1.1.3.13 a reference to any statutory enactment shall be construed as a reference to that enactment as at the signature date and as amended or re-enacted from time to time thereafter;", 20);
  drawClause("1.1.3.14 unless specifically provided to the contrary, all amounts referred to in this Agreement are inclusive of GST;", 20);
  drawClause("1.1.3.15 the expiration or termination of this Agreement shall not affect such of its provisions as expressly provide that they will continue to apply after such expiration or termination or which of necessity must continue to apply after such expiration or termination;", 20);
  drawClause("1.1.3.16 any communication which is required to be \"in writing\" shall include a communication which is written or produced by any substitute for writing or which is partly written and partly so produced, and shall include printing, typewriting, electronic mail or any form of electronic communication.", 20);

  drawClause("1.2 In this Agreement, unless clearly inconsistent with or otherwise indicated by the context, with cognate expressions having corresponding meanings:");
  drawClause("1.2.1 \"Agreement\" or \"this Agreement\" means this Vehicle Rental Agreement concluded between the Rentor and the Rentee;", 10);
  drawClause("1.2.2 \"Base Rental\" means the weekly rental payable for the use and enjoyment of the Vehicle, inclusive of limited Damage and Loss Liability Waivers, and the monthly tracker and immobilizer fee but excluding the rental payments for any Additional Rental Benefits;", 10);
  drawClause("1.2.3 \"Delivery Date\" means the date upon which the Rentee takes delivery of the Vehicle;", 10);
  drawClause("1.2.4 \"Early Termination\" means the termination of the Agreement prior to the Expiry Date;", 10);
  drawClause("1.2.5 \"Early Termination Settlement\" means the figure payable as a result of an Early Termination. In circumstances where the vehicle is damaged beyond repair, it shall be an amount equal to the difference between the net present value of the remaining rentals due plus 2% and the vehicle's post-accident value plus 10% of the remaining rentals due as at the date of Early Termination. In all other circumstances giving rise to Early Termination, it shall be the net present value of the remaining rentals due less the trade value of the Vehicle plus 10% of the value of the remaining rentals due as at the date of Early Termination;", 10);
  drawClause("1.2.6 \"Fair Value\" means the value of the Vehicle from time to time determined by reference to the mean average between the trade value and the retail value contained in the most recent listings on popular online car sale portals;", 10);
  drawClause("1.2.7 \"Damage and Loss Liability Waivers\" means the amount by which the Rentee's liability in the case of accident damage to or loss of the vehicle through theft will be limited subject to the terms and conditions of this Agreement;", 10);
  drawClause("1.2.8 \"Road Traffic Laws\" means the road rules developed by the National Transport Commission, Victorian Government Road Laws and any supplementary or replacement legislation together with all applicable state and municipal road traffic by-laws and regulations;", 10);
  drawClause("1.2.9 \"Vehicle\" means the motor Vehicle described in Section 3 hereto;", 10);
  drawClause("1.2.10 \"Rentor\" means Lanova Pty Ltd, who rents a vehicle to a rentee;", 10);
  drawClause("1.2.11 \"Rentee\" means the person who rents a vehicle from the Rentor.", 10);

  drawSubHeading("2. DURATION");
  drawClause("This Agreement shall be deemed to have commenced on the date of delivery of the Vehicle to the Rentee and shall remain in force until the Expiry Date as reflected above (continuing on a weekly basis until returned and inspection is completed).");

  drawSubHeading("3. OWNERSHIP");
  drawClause("3.1 The Rentor shall at all times remain the owner of the vehicle. The Rentor may inspect the Vehicle at any reasonable time wherever it may be kept. The Rentee warrants that when it is not being used, the Vehicle shall be kept at the Rentee's address recorded in Section 2. The Rentee undertakes that in the event of a change of address, it shall forthwith notify the Rentor thereof in writing and any failure to do so shall be deemed to be a material breach of this Agreement.");
  drawClause("3.2 The Rentee shall use and operate the Vehicle in compliance with the Road Traffic Laws;");
  drawClause("3.3 The Rentee shall not:");
  drawClause("3.3.1 use or permit the Vehicle to be used for any commercial enterprise or activities unless permitted to do so with the Rentor's prior written consent;", 10);
  drawClause("3.3.2 cause or allow the Vehicle to be neglected, abused, damaged, modified either in terms of its body or its components, tamper with, remove or replace any of the Vehicle's components, or use the Vehicle or allow it to be used for any purpose for which it is not designed or intended to be used or used in circumstances such that there may be an increased risk of danger or a loss or damage or undue wear and tear;", 10);
  drawClause("3.3.3 drive or allow the Vehicle to be driven recklessly and/or negligently or in contravention of any road or traffic regulations;", 10);
  drawClause("3.3.4 convey any materials or articles in the Vehicle which may cause damage to its upholstery or any other part of the Vehicle;", 10);
  drawClause("3.3.5 drive or permit any other person to drive the Vehicle whilst under the influence of alcohol, strong medication or any unlawful drugs;", 10);
  drawClause("3.3.6 allow the Vehicle to be in any area such as an unrest area, where there is or could be an increased risk that the Vehicle may be damaged through civil disturbance, social or economic protest or any act associated with the foregoing;", 10);
  drawClause("3.3.7 permit any unauthorised person to drive the Vehicle during the period of this Agreement;", 10);
  drawClause("3.3.8 permit the Vehicle to leave the borders of the State of Victoria without the written consent of the Rentor first having been given;", 10);
  drawClause("3.3.9 The Rentee shall at all times exercise due care, to the extent that the Rentee will:", 10);
  drawClause("3.3.10 take all reasonable precautions to safeguard the Vehicle against any loss, harm or damage;", 20);
  drawClause("3.3.11 pay all costs of fuel, oil and other consumables that may be required to keep the Vehicle in good working order;", 20);
  drawClause("3.3.12 allow the Rentor and/or its servants and/or its agents all reasonable rights of access to the Vehicle and if called upon to do so, disclose to the Rentor the Vehicle's locality, kilometres on the odometer and the state of the Vehicle, at any time;", 20);
  drawClause("3.3.13 The Rentee shall ensure that:", 10);
  drawClause("3.3.14 whenever the Vehicle is left parked or unattended, all doors and windows are locked and the alarm/immobilizer device is activated;", 20);
  drawClause("3.3.15 the doors of the Vehicle are locked and the keys to the Vehicle are in the Rentee's possession.", 20);

  drawSubHeading("4. VEHICLE MAINTENANCE");
  drawClause("4.1 The Rentee shall exercise that degree of care necessary to maintain the Vehicle in a good and roadworthy condition, using the same degree of care as would ordinarily be exercised if the Vehicle belonged to the Rentee;");
  drawClause("4.2 The Rentee shall not remove or tamper with the tracking system or immobilizer fitted to the Vehicle or render same inoperable;");
  drawClause("4.3 The Rentee shall ensure that the Vehicle is serviced as prescribed by the manufacturer, acknowledging in this regard that all costs of service including the cost of tyres, fuel, oil and consumables are for the Rentee's account. Service and maintenance of the Vehicle must be carried out by a manufacturer approved dealer or a dealer approved by the Rentor;");
  drawClause("4.4 All parts and accessories that are replaced or added to the Vehicle during the rental period shall become the Rentor's property and the Rentee shall not be entitled to be compensated therefor;");
  drawClause("4.5 The Rentee shall abide by the manufacturer's specifications in regard to the Vehicle and shall not change or alter any aspect of the Vehicle without the Rentor's prior written consent to do so;");
  drawClause("4.6 Where the Rentee fails to submit the Vehicle for its recommended service timeously and the maintenance or service plan is terminated, the Rentee shall be responsible for and shall pay to the Rentor, on demand, any cost associated with re-instating the maintenance and/or service plan together with an administration fee of $500.");

  drawSubHeading("5. LIMITATION ON TRAVEL");
  drawClause("5.1 The maximum distance that the Rentee may travel in the Vehicle each week is unlimited kilometres (\"the maximum limit\");");
  drawClause("5.2 Where the distance travelled exceeds any agreed maximum limit, the Rentee shall be liable to the Rentor for an additional $0.00 rental per kilometre for each kilometre or part thereof exceeding the maximum limit;");
  drawClause("5.3 The odometer on the Vehicle shall be deemed to accurately record the distance travelled by the Rentee provided that where the Rentee contends that the odometer has malfunctioned, the Rentee shall be required to immediately notify the Rentor thereof. The tracking system installed in the Vehicle may be used by the Rentor to verify the distance travelled by the Rentee;");
  drawClause("5.4 The amount owing for the distance travelled in excess of the maximum limit (if any) shall be calculated on the Expiry Date or upon Early Termination, whichever occurs first, and paid when the Vehicle is returned to the Rentor.");

  drawSubHeading("6. COLLISION DAMAGE, THEFT OR TOTAL LOSS");
  drawClause("6.1 The Rentee shall immediately, but in any event within a period of no later than 24 hours:");
  drawClause("6.1.1 notify the Rentor by telephone and in writing of any accident in which the Vehicle has been involved or of any theft of the Vehicle;", 10);
  drawClause("6.1.2 report such an accident or theft to Victoria Police and immediately provide the Police case reference number to the Rentor;", 10);
  drawClause("6.1.3 where possible, obtain the name and address of all parties involved in the accident and any witnesses to the accident;", 10);
  drawClause("6.1.4 not acknowledge responsibility or liability for the accident or release any party from any potential liability, nor settle any claim or potential claim against or by any party, nor accept any disclaimed liability.", 10);
  drawClause("6.2 Where the Vehicle is unable to be driven after an accident, the Rentee shall permit only a tow truck authorised by the Rentor or the Rentor's insurer to remove the Vehicle;");
  drawClause("6.3 The Rentee shall be responsible for any amount in excess of the Damage and Loss Liability Waivers as referred to in Section 3;");
  drawClause("6.4 Any accidental damage to the Vehicle shall be repaired by a panelbeater or other appropriate service provider or technician approved by the Rentor;");
  drawClause("6.5 Where the damage to the Vehicle is of such a nature that the cost of repair exceeds the value of the Vehicle, the Rentee shall be liable for the difference between the Fair Value of the Vehicle and the compensation paid by the Rentor's insurer for the Vehicle;");
  drawClause("6.6 Similarly, where the damage to the Vehicle may not render the Vehicle a write-off but the Vehicle suffers damage that affects its Fair Value, the Rentee shall be responsible for the difference between the actual value of the Vehicle after the accident, as determined by an expert, and the Fair Value thereof;");
  drawClause("6.7 Subject to the provisions of clauses 6.5 and 6.6 above, the Rentor, at its sole discretion and once the Rentor has been compensated for its loss aforementioned, may provide to the Rentee a replacement Vehicle of similar value and specifications where the Rentee's Vehicle is damaged beyond repair. The Rentee may accept the replacement Vehicle or elect to exercise the right to Early Termination of the Agreement.");

  drawSubHeading("7. FINES AND PENALTIES");
  drawClause("7.1 The Rentee shall be responsible for fines and penalties imposed for road traffic offences provided that the Rentee shall pay the fine or penalty imposed together with an administrative fee of $10 for each fine or penalty, upon demand by the Rentor;");
  drawClause("7.2 In circumstances where the Rentee receives 12 or more traffic fines or penalties during a 12-month cycle this shall be deemed to be a material breach of the Agreement, and the Rentor shall be entitled, at its discretion, to terminate this Agreement forthwith;");
  drawClause("7.3 The Rentee shall pay all road tolls levied, provided that where the Rentee does not pay such toll or does not subscribe for an e-toll tag, then any such tolls that become payable by the Rentor shall be paid by the Rentee together with an administration fee of $10 for each toll claim, upon demand by the Rentor.");

  drawSubHeading("8. DAMAGE AND LOSS LIABILITY WAIVER");
  drawClause("8.1 The Rentee's liability in the case of accident damage or loss through theft is limited by the Damage and Loss Liability Waivers and the Rentee will only be liable for the amount in excess of the Damage and Loss Liability Waivers as referred to in Section 3;");
  drawClause("8.2 The Rentee shall provide to the Rentor all the information which might be relevant to the Damage and Loss Liability Waivers;");
  drawClause("8.3 Where the Damage and Loss Liability Waivers do not include cover for windscreens or tyres, the Rentee shall be liable for the cost of repairing and replacing the windscreen, any other glass and the tyres fitted to the Vehicle during the term of this Agreement;");
  drawClause("8.4 The Rentee shall be responsible for any damage or loss to the vehicle where a claim is repudiated on one or more of the general conditions or exceptions under the Rentor's Insurance Policy and where the Rentee is the cause of the repudiation.");

  drawSubHeading("9. RETURN OF THE VEHICLE");
  drawClause("9.1 At the conclusion of this Agreement or upon its termination for any reason, the Rentee shall return the Vehicle to the Rentor, together with the keys, accessories, instruction books (if any), the service and warranty books and the spare wheel;");
  drawClause("9.2 The Rentor shall conduct a 7-point inspection of the Vehicle (starts and drives well, no missing parts, no broken parts, spare parts present, no new scratches or dents, clean and tidy, fully fuelled) and once satisfied that the Vehicle has been returned in good order and all keys, accessories, instruction books (if any), service and warranty books and the spare wheel have been returned, the Rentor shall return the security bond / deposit to the Rentee;");
  drawClause("9.3 Where the Rentor is required to effect any repairs to the Vehicle or replace accessories, keys or the spare wheel, fair wear and tear excluded, this shall be for the Rentee's account and the Rentor shall request payment from the Rentee or deduct these costs from the security bond / deposit, provided that when the deposit is insufficient, these costs may be charged to the Rentee's credit card and/or bank account;");
  drawClause("9.4 The Vehicle must be returned promptly upon the Expiry Date. Where the Vehicle is not returned on the expiry date the Rentor shall charge the Rentee the applicable rental plus an additional penalty equal to 20% of the aforesaid rental;");
  drawClause("9.5 It is recorded that this Agreement is a rental agreement only and as such the Rentee will not assume ownership of the Vehicle upon the expiry of this Agreement nor is the Rentor under any obligation to offer the Vehicle for sale to the Rentee.");

  drawSubHeading("10. AREA OF USE");
  drawClause("All vehicles must remain within the State of Victoria. All waivers will be void due to breach of contract should vehicles not remain in the State of Victoria. Rentor vehicles are NOT permitted on unsealed roads or four-wheel drive tracks. Our vehicles are only permitted on sealed bitumen roads.");

  drawSubHeading("11. INDEMNITIES");
  drawClause("The Rentee hereby indemnifies the Rentor and holds it harmless against:");
  drawClause("11.1 Any road traffic fines, penalties or levies imposed by any Road Traffic or Municipal authority;", 10);
  drawClause("11.2 Any claims of whatsoever nature, by any third party as a result of any incident involving or which relates to the Vehicle or the Rentee's use thereof, and where such claim is not covered by the Vehicle's insurance policy.", 10);

  drawSubHeading("12. GENERAL");
  drawClause("12.1 This Agreement constitutes the whole Agreement between the parties relating to the subject matter hereof.");
  drawClause("12.2 No amendment or consensual cancellation of this Agreement or any provision or term thereof or of any Agreement or other document issued or executed pursuant to or in terms of this Agreement and no settlement of any disputes arising under this Agreement and no extension of time, waiver or relaxation or suspension of any of the provisions or terms of this Agreement shall be binding unless recorded in a written document signed by the parties. Any such extension, waiver or relaxation or suspension which is so given or made shall be strictly construed as relating strictly to the matter in respect whereof it was made or given.");
  drawClause("12.3 No extension of time or waiver or relaxation of any of the provisions or terms of this Agreement shall operate as an estoppel against any party in respect of its rights under this Agreement, nor shall it operate so as to preclude such party thereafter from exercising its rights strictly in accordance with this Agreement.");
  drawClause("12.4 No party shall be bound by any express or implied term, representation, warranty, promise or the like not recorded herein, whether it induced the contract and/or whether it was negligent or not.");

  drawSubHeading("13. CONSENT TO JURISDICTION");
  drawClause("The parties hereby consent to the non-exclusive jurisdiction of Victoria in respect of any and all proceedings arising under or by virtue of this Agreement whether in respect of damages or otherwise, despite the subject matter and/or cause of action which would otherwise have been beyond such court's jurisdiction.");

  drawSubHeading("14. ACKNOWLEDGEMENT");
  drawClause(`The Rentee acknowledges that they have read and understand the terms and conditions of this Agreement and have no objection thereto. Dated: ${signedDateAU}`);

  // ---- EXECUTION & ELECTRONIC SIGNATURE SEAL ----
  const sigBoxH = 128;
  y -= 10;
  ensureSpace(sigBoxH + 10);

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
  page.drawText("EXECUTION & ELECTRONIC VERIFICATION SEAL", {
    x: margin + 10,
    y: y - 14,
    size: 8.5,
    font: bold,
    color: white,
  });

  // Left side: Rentee signature
  page.drawText("RENTEE SIGNATURE", { x: margin + 12, y: y - 38, size: 7.5, font: bold, color: muted });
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
      page.drawText("[Electronic signature recorded]", { x: margin + 12, y: y - 66, size: 8.5, font, color: muted });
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
  page.drawText("Signed At (UTC):", { x: vrX, y: y - 86, size: 7.5, font: bold, color: muted });
  page.drawText(issuedDate, { x: vrX, y: y - 98, size: 7.8, font, color: ink });
  page.drawText("Lanova Pty Ltd — Authorised Digital Record", { x: vrX, y: y - 114, size: 7.5, font, color: muted });

  // ---- FOOTERS ON ALL PAGES ----
  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    p.drawLine({ start: { x: margin, y: 36 }, end: { x: pageW - margin, y: 36 }, thickness: 0.5, color: border });
    p.drawText(`Lanova Pty Ltd  |  Booking Ref: ${refLabel}  |  Verification: ${shortCode}`, {
      x: margin,
      y: 23,
      size: 7.5,
      font,
      color: muted,
    });
    const pgText = `Page ${idx + 1} of ${pages.length}`;
    p.drawText(pgText, {
      x: pageW - margin - font.widthOfTextAtSize(pgText, 7.5),
      y: 23,
      size: 7.5,
      font,
      color: muted,
    });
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
                    <tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:8px 0;color:#64748B;"><strong>Weekly Rate</strong></td><td style="padding:8px 0;text-align:right;">${b.weekly_rate ? `AUD ${fmtAUD(b.weekly_rate)} / week` : "N/A"}</td></tr>
                    <tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:8px 0;color:#64748B;"><strong>Refundable Bond</strong></td><td style="padding:8px 0;text-align:right;">${b.bond ? `AUD ${fmtAUD(b.bond)}` : "AUD $200.00"}</td></tr>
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