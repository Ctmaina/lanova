// ============================================================
// api.js: everything that talks to the backend (Supabase).
// The rest of the site (app.js) only calls the functions below.
// The database design is in /database, the alert function in /supabase.
// ============================================================
const sb=window.supabase?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY):(()=>{const q={select:()=>q,order:()=>q,then:r=>r({data:null,error:{message:'offline'}})};return{auth:{getSession:async()=>({data:{session:null}}),signInWithPassword:async()=>({error:{message:'offline'}}),signOut:async()=>{}},from:()=>q,rpc:async()=>({data:null,error:{message:'offline'}}),channel:()=>({on(){return this},subscribe(){}})}})();
const toBk=r=>({id:r.id,data:()=>({[r.ref]:{id:r.id,status:r.status,kind:r.kind,ref:r.ref,car:r.car_name,loc:r.loc,from:r.from_date,pickupTime:r.pickup_time,to:r.to_date,total:r.total,price:r.price,name:r.name,phone:r.phone,email:r.email,msg:r.msg,street:r.street,suburb:r.suburb,state:r.state,postcode:r.postcode,dlNumber:r.dl_number,licencePath:r.licence_path,bond:r.bond,weeklyRate:r.weekly_rate,weeks:r.weeks,at:Date.parse(r.created_at)}})});
const sbDB={collection:n=>({
  onSnapshot(ok,bad){const load=async()=>{const {data,error}=await sb.from(n).select("*").order("created_at",{ascending:false});if(error)return bad&&bad(error);ok({docs:data.map(r=>n==="bookings"?toBk(r):{id:r.id,data:()=>r})})};window["_reload_"+n]=load;load();sb.channel("rt-"+n).on("postgres_changes",{event:"*",schema:"public",table:n},load).subscribe()},
  async add(d){const {error}=await sb.from(n).insert(d);if(error)throw error;window["_reload_"+n]&&window["_reload_"+n]()}}),
  doc:p=>{const [n,id]=p.split("/");return{async update(d){const {error}=await sb.from(n).update(d).eq("id",id);if(error)throw error;window["_reload_"+n]&&window["_reload_"+n]()},async delete(){const {error}=await sb.from(n).delete().eq("id",id);if(error)throw error;window["_reload_"+n]&&window["_reload_"+n]()}}}};

async function saveBooking(rec){const {error}=await sb.from('bookings').insert({kind:rec.kind||'booking',ref:rec.ref,car_id:rec.carId,loc:rec.loc||null,from_date:rec.from||null,pickup_time:rec.pickupTime||null,to_date:rec.to||null,name:rec.name,phone:rec.phone,email:rec.email||null,msg:rec.msg||null,status:'pending',street:rec.street||null,suburb:rec.suburb||null,state:rec.state||null,postcode:rec.postcode||null,dl_number:rec.dlNumber||null,licence_path:rec.licensePath||null,bond:rec.bond||null,weekly_rate:rec.weeklyRate||null,weeks:rec.weeks||null});if(error)throw error}

const api={
  getSession:async()=>(await sb.auth.getSession()).data.session,
  signIn:(email,password)=>sb.auth.signInWithPassword({email,password}),
  signOut:()=>sb.auth.signOut(),
  // ids of cars already booked between two dates (no customer details are returned)
  takenCars:async(from,to)=>{const {data}=await sb.rpc('taken_cars',{p_from:from,p_to:to});return data||[]},
  // uploads a car photo and returns its public web address
  uploadPhoto:async f=>{
    if(!f||!f.size)throw new Error('The selected photo is empty. Please choose it again.');
    // app.js compresses photos before this call; keep a hard safety check here too.
    if(f.size>5*1024*1024)throw new Error('Photo is still larger than 5 MB after compression. Please choose another image.');
    const path=Date.now()+'-'+crypto.randomUUID()+'.jpg';
    const {error}=await sb.storage.from('car-photos').upload(path,f,{contentType:'image/jpeg',cacheControl:'31536000',upsert:false});
    if(error)throw new Error('Supabase photo upload failed: '+(error.message||'Check the car-photos bucket and its upload permissions.'));
    const {data}=sb.storage.from('car-photos').getPublicUrl(path);
    if(!data||!data.publicUrl)throw new Error('The photo uploaded but its public URL could not be created. Check the car-photos bucket settings.');
    return data.publicUrl
  },
  uploadLicence:async(f,ref)=>{const ext=(f.name.split('.').pop()||'bin').replace(/[^a-z0-9]/gi,'');const path=ref+'/'+crypto.randomUUID()+'.'+ext;const {error}=await sb.storage.from('licence-documents').upload(path,f,{contentType:f.type,upsert:false});if(error)throw error;return path},
  licenceUrl:async(path)=>{const {data,error}=await sb.storage.from('licence-documents').createSignedUrl(path,120);if(error)throw error;return data.signedUrl},
  saveBooking,
  db:sbDB
};
