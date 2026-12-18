// ---- Business settings: edit these ----
const CFG={currency:"AUD",locale:"en-AU",phone:"+61425298365",phoneDisplay:"0425 298 365",whatsapp:"61425298365",ownerEmail:"mainactm01@gmail.com",pickups:[],geoapifyKey:"",ownerHash:"owner",adminIdleMinutes:30,adminMaxHours:8,timezone:"Australia/Melbourne",open:"08:00",close:"18:00"};
// ownerEmail: email address to use as the approver/owner notification recipient during testing.
// This setting identifies the intended recipient; it does not send email until an email provider is connected.
// geoapifyKey: optional free key from geoapify.com for more reliable place suggestions (leave "" to use the free Photon service)
// timezone, open, close: business time zone and opening hours (pickups are offered every 30 minutes within opening hours)
// adminIdleMinutes / adminMaxHours: the owner is logged out after this many idle minutes, or this many hours in total
// ownerHash: the owner login opens at yoursite.com/#owner. Change "owner" to your own secret word.
// pickups: optional list of your own branches, e.g. ["Airport","City centre"]
// phone = full international number with +; whatsapp = same digits without +
const SUPABASE_URL="https://xlyjdsmbnufrtslrifdt.supabase.co",SUPABASE_KEY="sb_publishable_QU7Ly-yYL7L34J53fc8i0g__DmoebB7";
