// ============================================================
// api.js: everything that talks to the backend (Supabase).
// The rest of the site (app.js) only calls the functions below.
// The database design is in /database, the alert function in /supabase.
// ============================================================
const sb=window.supabase?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY):(()=>{const q={select:()=>q,order:()=>q,then:r=>r({data:null,error:{message:'offline'}})};return{auth:{getSession:async()=>({data:{session:null}}),signInWithPassword:async()=>({error:{message:'offline'}}),signOut:async()=>{}},from:()=>q,rpc:async()=>({data:null,error:{message:'offline'}}),functions:{invoke:async()=>({data:null,error:{message:'offline'}})},channel:()=>({on(){return this},subscribe(){}})}})();

const toBk=r=>({
  id:r.id,
  data:()=>({
    [r.ref]:{
      id:r.id,
      status:r.status,
      kind:r.kind,
      ref:r.ref,
      car:r.car_name,
      loc:r.loc,
      from:r.from_date,
      pickupTime:r.pickup_time,
      to:r.to_date,
      total:r.total,
      price:r.price,
      name:r.name,
      phone:r.phone,
      email:r.email,
      msg:r.msg,
      street:r.street,
      suburb:r.suburb,
      state:r.state,
      postcode:r.postcode,
      dlNumber:r.dl_number,
      cardNumber:r.card_number,
      licencePath:r.licence_path,
      bond:r.bond,
      weeklyRate:r.weekly_rate,
      weeks:r.weeks,
      contractEnvelopeId:r.contract_envelope_id,
      contractSignedAt:r.contract_signed_at,
      paymentLinkUrl:r.payment_link_url,
      amountPaid:r.amount_paid,
      bondRefundedAmount:r.bond_refunded_amount,
      bondRefundedAt:r.bond_refunded_at,
      paidAt:r.paid_at,
      stripeSessionId:r.stripe_session_id,
      stripePaymentIntentId:r.stripe_payment_intent_id,
      inspectionStatus:r.inspection_status,
      at:Date.parse(r.created_at)
    }
  })
});

const sbDB={
  collection:n=>({
    onSnapshot(ok,bad){
      const load=async()=>{
        const {data,error}=await sb.from(n).select("*").order("created_at",{ascending:false});
        if(error)return bad&&bad(error);
        ok({docs:data.map(r=>n==="bookings"?toBk(r):{id:r.id,data:()=>r})});
      };
      window["_reload_"+n]=load;
      load();
      sb.channel("rt-"+n).on("postgres_changes",{event:"*",schema:"public",table:n},load).subscribe();
    },
    async add(d){
      const {error}=await sb.from(n).insert(d);
      if(error)throw error;
      window["_reload_"+n]&&window["_reload_"+n]();
    }
  }),
  doc:p=>{
    const [n,id]=p.split("/");
    return{
      async update(d){
        const {error}=await sb.from(n).update(d).eq("id",id);
        if(error)throw error;
        window["_reload_"+n]&&window["_reload_"+n]();
      },
      async delete(){
        const {error}=await sb.from(n).delete().eq("id",id);
        if(error)throw error;
        window["_reload_"+n]&&window["_reload_"+n]();
      }
    };
  }
};

async function saveBooking(rec){
  const weekly = Number(rec.weeklyRate ?? rec.price ?? 0) || null;
  const bond = Number(rec.bond ?? 0) || null;
  const total = Number(rec.total ?? (weekly != null ? weekly + (bond || 0) : 0)) || null;

  const {error}=await sb.from('bookings').insert({
    kind:rec.kind||'booking',
    ref:rec.ref,
    car_id:rec.carId,
    loc:rec.loc||null,
    from_date:rec.from||null,
    pickup_time:rec.pickupTime||null,
    to_date:rec.to||null,
    name:rec.name,
    phone:rec.phone,
    email:rec.email||null,
    msg:rec.msg||null,
    status:'pending',
    street:rec.street||null,
    suburb:rec.suburb||null,
    state:rec.state||null,
    postcode:rec.postcode||null,
    dl_number:rec.dlNumber||null,
    card_number:rec.cardNumber||null,
    licence_path:rec.licensePath||null,
    bond,
    weekly_rate:weekly,
    price:weekly,
    total,
    amount_paid:0,
    bond_refunded_amount:0,
    inspection_status:'pending',
    weeks:rec.weeks||null
  });
  if(error)throw error;
}

const api={
  getSession:async()=>(await sb.auth.getSession()).data.session,
  signIn:(email,password)=>sb.auth.signInWithPassword({email,password}),
  signOut:()=>sb.auth.signOut(),
  resetPassword:(email)=>sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname}),
  updatePassword:(password)=>sb.auth.updateUser({password}),
  takenCars:async(from,to)=>{
    const {data,error}=await sb.rpc('taken_cars',{p_from:from,p_to:to});
    if(!error&&Array.isArray(data))return data.map(String);

    const {data:rows}=await sb
      .from('bookings')
      .select('car_id')
      .in('status',['pending','approved','contract_sent','signed','contract_signed','payment_link_sent','paid','paid_confirmed','confirmed','rented','inspection_failed'])
      .lt('from_date',to)
      .gt('to_date',from);
    return (rows||[]).map(r=>String(r.car_id)).filter(Boolean);
  },
  sendContract: async (bookingId) => {
    const { data: { session } } = await sb.auth.getSession();
    if (!session?.access_token) {
      throw new Error("You are not signed in. Please log out and sign back in.");
    }
    const { data, error } = await sb.functions.invoke('send-contract', {
      body: { bookingId },
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    if (error) {
      let msg = error.message || 'Failed to send contract.';
      try {
        const body = await error.context?.json?.();
        if (body && body.error) msg = body.error;
      } catch (_) {}
      throw new Error(msg);
    }
    return data;
  },
  uploadPhoto: async f => {
    if (!f || !f.size) throw new Error("Please select a valid photo.");
    if (f.size > 20 * 1024 * 1024) throw new Error("Photo exceeds the 20 MB maximum upload limit.");
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(f.type)) throw new Error("Please upload a JPEG, PNG or WebP image.");
    const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[f.type];
    const path = `${crypto.randomUUID()}.${extension}`;
    const { error } = await sb.storage.from("car-photos").upload(path, f, {
      contentType: f.type,
      cacheControl: "31536000",
      upsert: false
    });
    if (error) throw new Error("Photo upload failed: " + error.message);
    const { data } = sb.storage.from("car-photos").getPublicUrl(path);
    if (!data || !data.publicUrl) throw new Error("Photo uploaded, but its URL could not be retrieved.");
    return data.publicUrl;
  },
  uploadLicence: async (f, ref) => {
    const ext = (f.name.split('.').pop() || 'bin').replace(/[^a-z0-9]/gi, '');
    const path = ref + '/' + crypto.randomUUID() + '.' + ext;
    const { error } = await sb.storage.from('licence-documents').upload(path, f, {
      contentType: f.type,
      upsert: false
    });
    if (error) throw error;
    return path;
  },
  licenceUrl: async (path) => {
    const { data, error } = await sb.storage.from('licence-documents').createSignedUrl(path, 120);
    if (error) throw error;
    return data.signedUrl;
  },
  saveBooking,
  db: sbDB
};