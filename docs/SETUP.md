> **Where things live in this project:** business settings are in `js/config.js` (the `CFG` block and your Supabase URL and key); `MIN_LEAD_HOURS` and the rest of the logic are in `js/app.js`; the SQL files are in `database/`; the alert function is in `supabase/functions/notify-booking/`; all Supabase calls from the site are in `js/api.js`. Where the notes below say "`index.html`", read `js/config.js` for settings.

# Setting up Lanova Pty Ltd on Supabase

1. Create a free project at supabase.com.
2. Open SQL Editor, paste all of `schema.sql`, and run it. This creates the tables, the double-booking rule, the access rules and the photo storage.
3. Go to Authentication > Users and add yourself (email and password). Then go to Authentication > Sign In / Providers and turn OFF new sign-ups, so only you can log in.
4. Go to Project Settings > API. Copy the Project URL and the `anon` public key. Open `index.html` and replace `YOUR-PROJECT` in `SUPABASE_URL` and `YOUR-ANON-KEY` in `SUPABASE_KEY`. Never use the `service_role` key here.
5. Upload the `index.html` file to a host (Netlify, Vercel or Cloudflare Pages all accept a simple drag and drop), then point your domain at it.
6. Open your site, go to your site address followed by `/#owner` (for example `yoursite.com/#owner`) to open the hidden owner login, then add or edit cars in the Admin section. There is no login link on the public page. Change the `ownerHash` word in the settings block to your own secret word, and use a strong password (turn on two-factor authentication in Supabase if offered).

## Already ran schema.sql before?
Run `update-availability.sql` once in the SQL Editor. It adds the function the booking page uses to show which cars are taken for the chosen dates.

## Business settings
At the top of the script in `index.html`, edit the `CFG` block: currency (e.g. USD, EUR, KES), locale (e.g. en-US, en-GB), your phone with the + and country code, how the phone should be displayed, and your WhatsApp number (digits only, with country code). Prices, labels and links all follow it. Prices in the sample cars (`schema.sql`) are plain numbers, so change them to suit your currency.

## Pickup location search
The pickup box is a free search over places worldwide: customers type a city, suburb, street or landmark and suggestions appear after 3 letters. They can also type any address that is not suggested. The ◎ button next to the box fills in their current location (they must allow it). Suggestions come from free OpenStreetMap-based services, tried in turn (Photon, then Nominatim, then Open-Meteo), so the text typed is sent to them and they are meant for light use. For a busy site, add a free key from geoapify.com in `geoapifyKey` for more reliable results. You can still list your own branches in `CFG.pickups` (empty by default).

### If place suggestions do not appear
- Open the site from your own hosting (or by double-clicking `index.html` on your computer). Inside a preview window, such as the one in a chat app, requests to other websites are blocked, so no suggestions can load there.
- You will now see a message ("Suggestions are unavailable right now") instead of nothing when the lookup fails.
- For the most reliable results, create a free key at geoapify.com and paste it into `geoapifyKey` in the settings block at the top of the script.

## Pickup date and time
Customers choose a pickup date and a pickup time (every 30 minutes within opening hours). Times that have already passed are not offered, and same-day pickups are allowed. To require notice, set `MIN_LEAD_HOURS` in `index.html` (for example 24) and change the interval in the SQL function to match. Already ran `schema.sql` earlier? Run `update-pickup-time.sql` once. To change the time zone or opening hours, edit `timezone`, `open` and `close` in the settings block of `index.html` and the matching values in the SQL function.

## Completing bookings (owner)
In the Admin section, each active booking has **Mark completed** and **Cancel** (enquiries have **Mark handled** and **Dismiss**). Finished items move into a "Completed and cancelled" list, where you can delete them one by one or use **Clear all history**. Completed and cancelled bookings free the car's dates again, so a car returned early can be booked straight away. Already ran `schema.sql`? Run `update-bookings-status.sql` once.

## When creating the Supabase project
On the "Create a new project" screen, under Data access keep **Enable Data API** ticked. Ticking **Enable RLS on new tables automatically** is a good safety habit. `schema.sql` already grants the permissions the site needs, so you do not have to tick "Grant API access to new tables automatically".

## Supabase keys
Supabase now shows a **Publishable key** (starts with `sb_publishable_`) under Project Settings > API Keys. Use that in `js/config.js` as `SUPABASE_KEY`. Never use the **Secret key** (`sb_secret_`). The page loads a recent supabase-js version so the new key format works.

## Several photos per car
Each car can have up to 10 photos (front, rear, sides, interior, boot). In Admin, choose several files at once, remove any photo, or pick "Make cover" to set the first one. Customers browse them in the vehicle window. Already ran `schema.sql`? Run `database/update-car-photos.sql` once in the Supabase SQL Editor before using this.

## Keeping the free Supabase project awake
Free Supabase projects are paused when they get too little activity over a week. `.github/workflows/keepalive.yml` makes three small read requests every 6 hours through GitHub Actions so that does not happen. Check the Actions tab on GitHub now and then to make sure it is still running green. Paid Supabase plans are never paused, so this file can be removed after upgrading.


## Customer booking request workflow (new)
Run `database/booking-workflow-migration.sql` once in Supabase SQL Editor after the original schema and car-photo migration. The vehicle detail window now has **Proceed to Booking**. Customers submit their name, contact details, Australian address, driver-licence number and an image/PDF licence document. Requests are saved as **pending** for owner review; they are not automatically confirmed or charged. Licence uploads use a private `licence-documents` bucket. Do not make that bucket public.

The booking request currently calculates the proposed amount as AUD $180 per week plus a refundable AUD $200 bond (rounded up to whole rental weeks). The displayed total is an estimate pending the final rental agreement. The card number, expiry and CVV are deliberately not collected or stored by this website.

**Important: external services still need to be connected before taking real bookings.** This update does not yet send customer email/contract documents, provide electronic signatures, take Visa payments, or automate bond refunds/weekly recurring charges. Those steps require a chosen e-sign provider and payment provider (for example Stripe), server-side Supabase Edge Functions/webhooks, verified email delivery, and the business's API credentials. Do not advertise the full workflow as live until these integrations and the rental agreement have been reviewed and tested.
