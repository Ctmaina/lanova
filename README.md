# Lanova Pty Ltd: car rental and sales website

A plain HTML, CSS and JavaScript website. No build step and no npm needed. Supabase provides the car list, photos and the owner login.

## Folder guide
- `index.html`: the page structure
- `css/styles.css`: all styling
- `js/config.js`: business settings (currency, phone, WhatsApp, hours, time zone) and the Supabase URL and public key
- `js/api.js`: the backend connection. Every call to Supabase (cars, photos, login, availability, bookings) lives here
- `js/app.js`: the page's behaviour (display, search, filters, admin screens)
- `images/`: banner and About photos
- `database/`: SQL to run in Supabase (`schema.sql` first)
- `supabase/functions/notify-booking/`: optional WhatsApp/SMS alert function (not needed while bookings go through WhatsApp)
- `docs/`: setup notes

## Run it locally (VS Code)
Install the "Live Server" extension, right-click `index.html`, choose "Open with Live Server".

## Publish
Upload the whole folder (not just `index.html`) to GitHub Pages, Cloudflare Pages or Netlify.

## Owner login
Go to your site address followed by `/#owner` (the word is set by `ownerHash` in `js/config.js`).

## Pages
The site is one HTML file that behaves like several pages. Each section in `index.html` has a `data-view` name (home, cars, about, contact, admin), and `route()` in `js/app.js` decides what is visible. Home (no `#`) shows the whole long page. Any other address after the `#` (for example `index.html#about`) shows only that section.
