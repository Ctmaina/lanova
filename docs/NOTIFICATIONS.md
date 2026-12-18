# Booking and enquiry alerts (WhatsApp, with SMS as a backup)

**Testing approver email:** `mainactm01@gmail.com` is set as the intended owner/approver notification recipient in `js/config.js` (`CFG.ownerEmail`). This is separate from the customer's email address. The current notification function in this project sends WhatsApp/SMS alerts; setting `ownerEmail` alone does not send email. To receive actual email alerts, connect an email provider and configure its server-side credentials in Supabase secrets.

Every new booking or enquiry sends an alert to the owner's phone. WhatsApp is the main channel; SMS still works as an alternative or fallback.

## How WhatsApp alerts work (and the catch)
Automatic WhatsApp messages come from the **WhatsApp Business Platform (Cloud API)** run by Meta. A business can only start a conversation with an **approved message template**, so the alert is sent through one template whose variable holds the booking details. Things to know before you start:
- You need a Meta (Facebook) Business account and a WhatsApp Business Platform app at developers.facebook.com.
- The number that sends the alerts must be registered with the Cloud API. **A number already used in the normal WhatsApp or WhatsApp Business app can't be used in both places.** Use a separate number for alerts, or ask the client first. Meta also gives a free test number for trying things out.
- Meta charges per message and its pricing changes, so check it for your country. Owner alerts are low volume.
- Templates need Meta's approval (usually quick).

## 1. Set up WhatsApp (Meta)
1. Create a WhatsApp Business Platform app and add a phone number. Note the **Phone number ID**.
2. Create a permanent **access token** (a System User token in Business Settings).
3. Create a message template, category **Utility**, name `new_booking_alert`, language English, with this body:
   `New booking alert from your website: {{1}}`
   and any example text for {{1}}. Wait until it shows Approved.
4. While testing with Meta's test number, add the owner's phone as an allowed recipient.

## 2. Deploy (Supabase CLI, from this folder)

    supabase login
    supabase link --project-ref YOUR-PROJECT-REF
    supabase secrets set NOTIFY_CHANNEL=whatsapp \
      WA_PHONE_NUMBER_ID=xxxx WA_TOKEN=xxxx WA_TEMPLATE=new_booking_alert WA_TEMPLATE_LANG=en \
      OWNER_PHONE=+61425298365 DEFAULT_COUNTRY_CODE=61 CURRENCY=AUD LOCALE=en-AU \
      WEBHOOK_SECRET=make-up-a-long-random-string
    supabase functions deploy notify-booking --no-verify-jwt

`WA_API_VERSION` defaults to v23.0. If Meta retires that version, set it to the current one from Meta's docs.

Optional backup: add `SMS_FALLBACK=true` and SMS credentials (below) so an SMS is sent if WhatsApp fails.

## 3. Connect it to the bookings table
Dashboard > Database > Webhooks > Create hook: table `bookings`, event **Insert**, type Supabase Edge Functions, function `notify-booking`, and an HTTP header `x-webhook-secret` with the same value as `WEBHOOK_SECRET`.

## 4. Test
Make a test booking. The owner's WhatsApp should get the alert in seconds; if not, check Edge Functions > notify-booking > Logs.

## SMS instead (or as a backup)
Set `NOTIFY_CHANNEL=sms` (or leave it unset) and add either Twilio (`TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM`) or Africa's Talking (`SMS_PROVIDER=africastalking`, `AT_USERNAME`, `AT_API_KEY`, `AT_SANDBOX=true` while testing). `CUSTOMER_SMS=true` also texts customers a confirmation (each SMS costs money), and needs `BUSINESS_PHONE`.

Keep all keys in Supabase secrets, never in `index.html`.
