// ============================================================
// app.js: the page itself (display, search, filters, admin screens).
// All backend calls go through api.js.
// ============================================================
const DEFAULTS=[
{id:1,name:'Toyota Vitz',type:'Economy',seats:5,gear:'Automatic',bags:2,price:3500},
{id:2,name:'Mazda Demio',type:'Economy',seats:5,gear:'Manual',bags:2,price:3200},
{id:3,name:'Toyota Axio',type:'Economy',seats:5,gear:'Automatic',bags:3,price:4500},
{id:4,name:'Toyota RAV4',type:'SUV',seats:5,gear:'Automatic',bags:4,price:9000},
{id:5,name:'Subaru Forester',type:'SUV',seats:5,gear:'Automatic',bags:4,price:8500},
{id:6,name:'Toyota Land Cruiser Prado',type:'SUV',seats:7,gear:'Automatic',bags:5,price:16000},
{id:7,name:'Toyota Hiace',type:'Van',seats:14,gear:'Manual',bags:8,price:12000},
{id:8,name:'Mercedes C-Class',type:'Premium',seats:5,gear:'Automatic',bags:3,price:18000}];
let UID=null,CARS=DEFAULTS,DB=null,ADMIN=false,ALL=[],editId=null,editImg='',editImgs=[],delArm=null;
const esc=x=>String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=s=>document.querySelector(s);
const fmt=n=>new Intl.NumberFormat(CFG.locale,{style:'currency',currency:CFG.currency,maximumFractionDigits:0}).format(n);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const MIN_LEAD_HOURS=0;// earliest pickup = next available slot from now. Set e.g. 24 to require a day's notice
const BH=(typeof CFG!=='undefined'?CFG:{}),TZ=BH.timezone||'Australia/Melbourne',OPEN=BH.open||'08:00',CLOSE=BH.close||'18:00';
const SLOTS=[];{let [h,m]=OPEN.split(':').map(Number);const [ch,cm]=CLOSE.split(':').map(Number);while(h*60+m<ch*60+cm){SLOTS.push(String(h).padStart(2,'0')+':'+String(m).padStart(2,'0'));m+=30;if(m>=60){h++;m-=60}}}
const lab=t=>{let [h,m]=t.split(':').map(Number);const ap=h>=12?'pm':'am';h=h%12||12;return h+':'+String(m).padStart(2,'0')+' '+ap};
const bizNow=()=>new Date(new Date().toLocaleString('en-US',{timeZone:TZ}));
function minPickup(){const e=bizNow();e.setHours(e.getHours()+MIN_LEAD_HOURS);let date=iso(e),t=String(e.getHours()).padStart(2,'0')+':'+String(e.getMinutes()).padStart(2,'0');if(!SLOTS.some(x=>x>=t)){e.setDate(e.getDate()+1);date=iso(e);t='00:00'}return{date,t}}
const earliestText=()=>{const mp=minPickup();return mp.date+' at '+lab(SLOTS.find(x=>x>=mp.t)||SLOTS[0])};
function fillTimes(){const mp=minPickup(),f=$('#from').value;const opts=SLOTS.filter(t=>f>mp.date||(f===mp.date&&t>=mp.t));const cur=$('#ptime').value;$('#ptime').innerHTML=opts.map(t=>`<option value="${t}">${lab(t)}</option>`).join('');if(opts.includes(cur))$('#ptime').value=cur}
const mp0=minPickup(),first=new Date(mp0.date+'T00:00'),tmr=new Date(first);tmr.setDate(tmr.getDate()+3);
$('#from').value=mp0.date;$('#from').min=mp0.date;$('#to').value=iso(tmr);$('#to').min=mp0.date;fillTimes();
const flt={auto:false,cheap:false};
function days(){if($('#from').value<$('#from').min||!$('#ptime').value)return 0;const a=new Date($('#from').value),b=new Date($('#to').value);const n=Math.round((b-a)/86400000);return isNaN(n)||n<1?0:n}
const WA=CFG.whatsapp;const waLink=t=>'https://wa.me/'+WA+'?text='+encodeURIComponent(t);
let MODE='rent',TAKEN=new Set();
async function loadTaken(){TAKEN=new Set();if(DB&&MODE==='rent'&&days()){try{TAKEN=new Set(await api.takenCars($('#from').value,$('#to').value))}catch(e){}}render()}
function setMode(m){MODE=m;document.querySelectorAll('.tab').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));$('#search').classList.toggle('sale',m==='sale');loadTaken()}
document.addEventListener('click',e=>{const a=e.target.closest('[data-m]');if(a)setMode(a.dataset.m)});
let PAGE=12,shown=12,lastSig='';
function render(){
  const d=days(),t=$('#type').value,sale=MODE==='sale';
    const q=$('#q').value.trim().toLowerCase();
  const brands=[...new Set(CARS.filter(c=>(c.mode||'rent')===MODE).map(c=>String(c.name).split(' ')[0]))].sort();
  const bs=$('#brand'),bk=MODE+'|'+brands.join(',');
  if(bs.dataset.b!==bk){const cur=bs.value;bs.innerHTML='<option value="">All brands</option>'+brands.map(b=>`<option>${esc(b)}</option>`).join('');bs.value=brands.includes(cur)?cur:'';bs.dataset.b=bk}
  const brand=bs.value;
  let list=CARS.filter(c=>(c.mode||'rent')===MODE&&(t==='All'||c.type===t)&&(!flt.auto||c.gear==='Automatic')&&(!q||String(c.name).toLowerCase().includes(q))&&(!brand||String(c.name).split(' ')[0]===brand));
  if(flt.cheap)list=[...list].sort((a,b)=>a.price-b.price);
  const sig=[MODE,t,q,brand,flt.auto,flt.cheap].join('|');if(sig!==lastSig){shown=PAGE;lastSig=sig}
  const total=list.length;list=list.slice(0,shown);
  $('#summary').textContent=sale?`${total} car${total===1?'':'s'} for sale`:(d?`${total} cars for ${d} day${d>1?'s':''}`:(($('#from').value<$('#from').min||!$('#ptime').value)?'Choose a pickup date and time that has not passed. Earliest available: '+earliestText():'Choose a return date after pickup'));
  $('#grid').innerHTML=list.length?list.map(c=>{
    const pic=c.img?`<img class="cimg" src="${c.img}" alt="${c.name}" loading="lazy" decoding="async">`:`<svg role="img" aria-label="${c.name}"><use href="#car"/></svg>`;
    const LOC=typeof CFG!=='undefined'?CFG.locale:'en-KE',T=a=>a.filter(Boolean).map(x=>`<span class="tag">${x}</span>`).join('');
    const spec=sale?T([c.year,c.km?Number(c.km).toLocaleString(LOC)+' km':'',c.fuel||'Petrol',c.gear]):T([c.seats+' seats',c.gear]);
    const foot=sale?`<div><div class="price">${fmt(c.price)}</div><div class="total">${c.type} · ${c.seats} seats</div></div><button class="btn" data-v="${c.id}">View</button>`:`<div><div class="price">${fmt(c.price)} <small>/ day</small></div><div class="total">${TAKEN.has(c.id)?'Not available for these dates':(d?fmt(c.price*d)+' total':'Pick dates')}</div></div><button class="btn" data-v="${c.id}">View</button>`;
    return `<article class="car"><div class="pic">${pic}<span class="badge">${c.type}</span>${c.images&&c.images.length>1?'<span class="pcount">'+c.images.length+' photos</span>':''}${(!sale&&typeof TAKEN!=='undefined'&&TAKEN.has(c.id))?'<span class="badge taken">Booked for these dates</span>':''}</div><div class="body"><h3>${c.name}</h3><div class="tags">${spec}</div><div class="foot">${foot}</div></div></article>`}).join(''):'<div class="empty">No cars match these filters. Try another type or turn off a filter.</div>';
  $('#moreWrap').innerHTML=total>list.length?`<button class="btn line" id="more">Show more (${total-list.length} more)</button>`:'';
  window.revealScan&&window.revealScan();
}
['from','to','type'].forEach(id=>$('#'+id).addEventListener('change',()=>{if(id==='from'){fillTimes();$('#to').min=$('#from').value;if($('#to').value<=$('#from').value){const n=new Date($('#from').value);n.setDate(n.getDate()+1);$('#to').value=iso(n)}}loadTaken()}));
$('#chips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;const k=b.dataset.f;flt[k]=!flt[k];b.setAttribute('aria-pressed',flt[k]);render()});
$('#q').addEventListener('input',render);$('#brand').addEventListener('change',render);
$('#moreWrap').addEventListener('click',e=>{if(e.target.closest('#more')){shown+=PAGE;render()}});
$('#grid').addEventListener('click',e=>{const b=e.target.closest('button[data-v]');if(b)openView(b.dataset.v)});
function close(){$('#modal').classList.remove('open')}
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')close()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
function openView(id){
  const c=CARS.find(x=>String(x.id)===id);if(!c)return;
  const sale=(c.mode||'rent')==='sale',d=days(),tk=typeof TAKEN!=='undefined'&&TAKEN.has(c.id),lc=typeof CFG!=='undefined'?CFG.locale:'en-KE';
  const imgs=(c.images&&c.images.length)?c.images:(c.img?[c.img]:[]);
  const pic=imgs.length?`<div class="gal"><img class="gimg" id="gimg" src="${imgs[0]}" alt="${c.name}, photo 1 of ${imgs.length}">${imgs.length>1?`<button type="button" class="gnav prev" aria-label="Previous photo">‹</button><button type="button" class="gnav next" aria-label="Next photo">›</button><span class="gcount" id="gcount">1 / ${imgs.length}</span>`:''}</div>${imgs.length>1?`<div class="gthumbs">${imgs.map((u,i)=>`<button type="button" data-g="${i}" aria-label="Show photo ${i+1}"${i?'':' aria-current="true"'}><img src="${u}" alt="" loading="lazy"></button>`).join('')}</div>`:''}`:`<div class="pic" style="border-radius:10px"><svg role="img" aria-label="${c.name}"><use href="#car"/></svg></div>`;
  const spec=sale?[c.year||'',c.km?Number(c.km).toLocaleString(lc)+' km':'',c.fuel||'Petrol',c.gear,c.type,c.seats+' seats'].filter(Boolean).join(' · '):`${c.type} · ${c.seats} seats · ${c.gear}`;
  let rows,msg,ok=true,note='';const PH=typeof CFG!=='undefined'?CFG.phone:'+61425298365';
  if(sale){rows=`<div><span>Price</span><span>${fmt(c.price)}</span></div>`;msg=`Hi Lanova, I’m interested in the ${c.name}${c.year?' ('+c.year+')':''} listed for ${fmt(c.price)}. Is it still available?`}
  else{
    const pl=$('#loc').value.trim().slice(0,200);
    if(!d){ok=false;note='Choose valid pickup and return dates in the search first.'}
    else if(tk){ok=false;note='This vehicle is not available for those dates. Try other dates.'}
    rows=`<div><span>${fmt(c.price)} per day</span><span>${d?d+' day'+(d>1?'s':''):'—'}</span></div>`+(d?`<div><span>Pickup</span><span>${esc(pl||'To be confirmed')}, ${$('#from').value} at ${lab($('#ptime').value)}</span></div><div><span>Return</span><span>${$('#to').value}</span></div><div class="t"><span>Estimated total</span><span>${fmt(c.price*d)}</span></div>`:'');
    msg=`Hi Lanova, I’d like to book the ${c.name} from ${$('#from').value} at ${lab($('#ptime').value)} to ${$('#to').value} (${d} day${d>1?'s':''}, ${fmt(c.price*d)}). Pickup location: ${pl||'to be confirmed'}.`;
  }
  $('#sheet').innerHTML=`<h2 id="mt">${c.name}</h2>${pic}<p class="specs">${spec}</p><div class="rows">${rows}</div>${note?`<p class="err" role="alert">${note}</p>`:''}<p class="specs">${sale?'Tap below to message us on WhatsApp about this car.':'Tap below to send your booking request on WhatsApp. We’ll confirm availability and the next steps there.'}</p><div class="actions"><button class="btn ghost" id="x">Close</button><a class="btn line" href="tel:${PH}">Call now</a>${sale?`<a class="btn" style="background:#25D366;color:#0B2A17" target="_blank" rel="noopener" href="${waLink(msg)}">Enquire on WhatsApp</a>`:(ok?`<button class="btn" id="proceedBooking">Proceed to Booking</button>`:'<button class="btn" disabled>Proceed to Booking</button>')}</div>`;
  $('#modal').classList.add('open');$('#x').onclick=close;
  if(!sale&&ok)$('#proceedBooking').onclick=()=>openBook(id);
  if(imgs.length>1){
    let gi=0;
    const show=i=>{gi=(i+imgs.length)%imgs.length;$('#gimg').src=imgs[gi];$('#gimg').alt=`${c.name}, photo ${gi+1} of ${imgs.length}`;$('#gcount').textContent=`${gi+1} / ${imgs.length}`;document.querySelectorAll('.gthumbs button').forEach((b,k)=>{b.setAttribute('aria-current',String(k===gi));if(k===gi)b.scrollIntoView({inline:'nearest',block:'nearest'})})};
    $('.gal .prev').onclick=()=>show(gi-1);$('.gal .next').onclick=()=>show(gi+1);
    document.querySelectorAll('.gthumbs button').forEach(b=>b.onclick=()=>show(+b.dataset.g));
    const g=$('.gal');let sx=0;
    g.addEventListener('touchstart',e=>{sx=e.touches[0].clientX},{passive:true});
    g.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>40)show(gi+(dx<0?1:-1))});
    if(window._galKey)document.removeEventListener('keydown',window._galKey);
    window._galKey=e=>{if(!$('#modal').classList.contains('open'))return;if(e.key==='ArrowLeft')show(gi-1);if(e.key==='ArrowRight')show(gi+1)};
    document.addEventListener('keydown',window._galKey);
  }
}
function openEnquiry(id){
  const c=CARS.find(x=>String(x.id)===id);if(!c)return;
  $('#sheet').innerHTML=`<h2 id="mt">Enquire about the ${c.name}</h2><div class="rows"><div><span>Price</span><span>${fmt(c.price)}</span></div></div>
  <label>Full name <input id="n" autocomplete="name"></label>
  <label>Phone number <input id="p" type="tel" autocomplete="tel" placeholder="Include country code"></label>
  <label>Message (optional) <input id="q" maxlength="200" placeholder="e.g. I’d like to view it on Saturday"></label>
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn ghost" id="x">Cancel</button><button class="btn sun" id="ok">Send enquiry</button></div>`;
  $('#modal').classList.add('open');$('#n').focus();$('#x').onclick=close;
  $('#ok').onclick=()=>{
    const n=$('#n').value.trim(),p=$('#p').value.replace(/\D/g,'');
    if(n.length<2)return $('#err').textContent='Enter your full name.';
    if(p.length<7)return $('#err').textContent='Enter a phone number with at least 7 digits.';
    const ref='EN-'+Math.random().toString(36).slice(2,7).toUpperCase();
    const done=()=>{$('#sheet').innerHTML=`<h2>Enquiry sent</h2><div class="ref">${ref}</div><p>Thanks, ${esc(n)}. We’ll call you about the ${c.name} soon.</p><div class="actions"><a class="btn line" target="_blank" rel="noopener" href="${waLink(`Hi, my enquiry reference is ${ref} about the ${c.name}.`)}">Message us on WhatsApp</a><button class="btn" id="d">Done</button></div>`;$('#d').onclick=close};
    const rec={kind:'enquiry',ref,car:c.name,carId:String(c.id),price:c.price,name:n,phone:p,msg:$('#q').value.trim().slice(0,200),at:Date.now()};
    if(DB&&UID){$('#ok').disabled=true;saveBooking(rec).then(done,()=>{$('#ok').disabled=false;$('#err').textContent='We could not send your enquiry. Please call us.'})}else done();
  };
}
function openBook(id){
  const c=CARS.find(x=>String(x.id)===id);if(!c)return;
  const d=days(),weeks=Math.ceil(d/7),bond=200,weekly=180,estimate=bond+weeks*weekly;
  if(!d)return openView(id);
  if(TAKEN.has(c.id))return openView(id);
  $('#sheet').innerHTML=`<h2 id="mt">Proceed to booking</h2><p class="specs">${esc(c.name)} · ${$('#from').value} to ${$('#to').value} (${d} days)</p>
  <div class="rows"><div><span>Weekly rental (${weeks} week${weeks===1?'':'s'})</span><b>AUD $${weekly*weeks}</b></div><div><span>Refundable bond</span><b>AUD $${bond}</b></div><div class="t"><span>Estimated initial amount</span><b>AUD $${estimate}</b></div></div>
  <p class="specs">The bond is refundable after the vehicle is returned, subject to the rental agreement. The final amount and any applicable terms will be confirmed before payment.</p>
  <div class="booking-fields">
  <label>First name <input id="bk_first" autocomplete="given-name" required></label><label>Middle name(s) <input id="bk_middle" autocomplete="additional-name"></label><label>Last name <input id="bk_last" autocomplete="family-name" required></label>
  <label>Phone number <input id="bk_phone" type="tel" autocomplete="tel" required></label><label>Email address <input id="bk_email" type="email" autocomplete="email" required></label>
  <label class="full">Street address <input id="bk_street" autocomplete="street-address" required></label><label>Suburb <input id="bk_suburb" autocomplete="address-level2" required></label><label>State <select id="bk_state" required><option value="">Select state</option><option>Victoria</option><option>New South Wales</option><option>Queensland</option><option>South Australia</option><option>Western Australia</option><option>Tasmania</option><option>ACT</option><option>Northern Territory</option></select></label><label>Postcode <input id="bk_postcode" inputmode="numeric" maxlength="4" autocomplete="postal-code" required></label>
  <label>Driver licence number <input id="bk_dl" required></label><label class="full">Upload driver's licence (image or PDF) <input id="bk_file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required><small class="specs">Accepted: JPG, PNG, WEBP or PDF. Your licence document is sensitive and must be stored privately.</small></label>
  </div><p class="err" id="err" role="alert"></p><p class="specs">By submitting, you are requesting a booking only. LANOVA must review it and send the rental agreement. No card details are collected here.</p>
  <div class="actions"><button class="btn ghost" id="x" type="button">Cancel</button><button class="btn sun" id="ok" type="button">Submit booking request</button></div>`;
  $('#modal').classList.add('open');$('#bk_first').focus();$('#x').onclick=close;
  $('#ok').onclick=async()=>{
    const val=id=>$('#bk_'+id).value.trim(),first=val('first'),last=val('last'),phone=val('phone'),email=val('email'),file=$('#bk_file').files[0],postcode=val('postcode');
    if(!first||!last)return $('#err').textContent='Enter your first and last names.';
    if(phone.replace(/\D/g,'').length<8)return $('#err').textContent='Enter a valid phone number.';
    if(!/^\S+@\S+\.\S+$/.test(email))return $('#err').textContent='Enter a valid email address.';
    if(!val('street')||!val('suburb')||!val('state')||!/^\d{4}$/.test(postcode))return $('#err').textContent='Complete your Australian address and 4-digit postcode.';
    if(!val('dl'))return $('#err').textContent='Enter your driver licence number.';
    if(!file||!(/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type))||file.size>8*1024*1024)return $('#err').textContent='Upload a JPG, PNG, WEBP or PDF licence file (maximum 8 MB).';
    if(!DB||!UID)return $('#err').textContent='Online booking is not configured yet. Please contact LANOVA to request this vehicle.';
    const mp=minPickup(),f=$('#from').value,t=$('#ptime').value;if(f<mp.date||(f===mp.date&&t<mp.t))return $('#err').textContent='That pickup time has passed. Choose a later time.';
    const btn=$('#ok');btn.disabled=true;btn.textContent='Submitting…';
    try{
      const ref='LN-'+Math.random().toString(36).slice(2,8).toUpperCase();
      const licensePath=await api.uploadLicence(file,ref);
      const fullName=[first,val('middle'),last].filter(Boolean).join(' ');
      const rec={ref,car:c.name,carId:String(c.id),loc:$('#loc').value.trim().slice(0,200),from:$('#from').value,pickupTime:$('#ptime').value,to:$('#to').value,days:d,total:estimate,price:weekly,name:fullName,phone,email,street:val('street'),suburb:val('suburb'),state:val('state'),postcode,dlNumber:val('dl'),licensePath,bond,weeklyRate:weekly,weeks,kind:'booking'};
      await saveBooking(rec);
      $('#sheet').innerHTML=`<h2>Booking request received</h2><div class="ref">${ref}</div><p>Thank you, ${esc(fullName)}. Your request for the ${esc(c.name)} has been submitted. It is <b>pending owner review</b> and is not yet confirmed.</p><p class="specs">LANOVA will review your details and contact you about the rental agreement and next steps. No payment has been taken.</p><div class="actions"><button class="btn" id="d">Done</button></div>`;$('#d').onclick=close;
    }catch(err){btn.disabled=false;btn.textContent='Submit booking request';$('#err').textContent=err&&err.message?`Could not submit: ${err.message}`:'We could not submit the request. Please try again or contact LANOVA.'}
  };
}

function norm(d){const x=d.data()||{};const T=['Economy','SUV','Van','Premium'];
  const imgs=(Array.isArray(x.images)?x.images:[]).filter(u=>typeof u==='string'&&u.startsWith(SUPABASE_URL+'/storage/')).slice(0,10);const cov=typeof x.img==='string'&&x.img.startsWith(SUPABASE_URL+'/storage/')?x.img:'';if(!imgs.length&&cov)imgs.push(cov);
  return {id:d.id,images:imgs,name:String(x.name||'Vehicle').replace(/[<>&"']/g,'').slice(0,60),type:T.includes(x.type)?x.type:'Economy',seats:Math.max(1,+x.seats||5),bags:Math.max(0,+x.bags||0),gear:x.gear==='Manual'?'Manual':'Automatic',price:Math.max(0,+x.price||0),available:x.available!==false,mode:x.mode==='sale'?'sale':'rent',year:Math.max(0,+x.year||0),km:Math.max(0,+x.km||0),fuel:['Petrol','Diesel','Hybrid','Electric'].includes(x.fuel)?x.fuel:'Petrol',img:imgs[0]||''}}
function adminRender(){
  if(!ADMIN)return;
  $('#alist').innerHTML=ALL.length?ALL.map(c=>`<div class="row ${c.available?'':'off'}"><span><b>${c.name}</b> <small>${c.mode==='sale'?'For sale':'For rent'} · ${c.type} · ${c.seats} seats · ${c.gear} · ${fmt(c.price)}${c.mode==='sale'?'':'/day'}${c.available?'':' · hidden'}</small></span><span><button class="btn line" data-a="tog" data-id="${esc(c.id)}">${c.available?'Hide':'Show'}</button> <button class="btn line" data-a="edit" data-id="${esc(c.id)}">Edit</button> <button class="btn line" data-a="del" data-id="${esc(c.id)}">${delArm===c.id?'Click again to delete':'Delete'}</button></span></div>`).join(''):'<p class="specs">No vehicles yet. Fill in the form above and choose Add vehicle.</p>';
}
function adminMode(){const s=$('#a_mode').value==='sale';document.querySelectorAll('.adm .saleonly').forEach(e=>e.hidden=!s);document.querySelectorAll('.adm .rentonly2').forEach(e=>e.hidden=s);$('#a_plabel').textContent=s?'Sale price ('+CFG.currency+')':'Price per day ('+CFG.currency+')'}
let photoPreviewUrls=[];
function thumbsDraw(){
  photoPreviewUrls.forEach(u=>URL.revokeObjectURL(u));photoPreviewUrls=[];
  const files=[...($('#a_img')?.files||[])];
  const saved=editImgs.map((u,i)=>`<div class="th${i?'':' cover'}"><img src="${esc(u)}" alt="Saved photo ${i+1}"><div>${i?`<button type="button" class="btn line" data-t="cover" data-i="${i}">Make cover</button> `:'<small>Cover</small> '}<button type="button" class="btn line" data-t="del" data-i="${i}">Remove</button></div></div>`).join('');
  const pending=files.map((f,i)=>{const url=URL.createObjectURL(f);photoPreviewUrls.push(url);return `<div class="th"><img src="${url}" alt="Selected photo ${i+1}"><div><small>New photo ${i+1}</small> <button type="button" class="btn line" data-t="file-del" data-i="${i}">Remove</button></div></div>`}).join('');
  $('#a_thumbs').innerHTML=saved+pending+`<p class="specs" style="width:100%;margin:0">${editImgs.length+files.length} of 10 photos selected${editImgs.length+files.length?' · First photo is the cover':''}</p>`;
}
function clearForm(){editId=null;editImg='';editImgs=[];$('#a_img').value='';thumbsDraw();['a_name','a_price','a_year','a_km'].forEach(i=>$('#'+i).value='');$('#a_seats').value=5;$('#a_bags').value=2;$('#a_save').textContent='Add vehicle';$('#aerr').textContent='';$('#a_mode').value='rent';adminMode()}
let BK=[],bkArm=null;
function bookRender(snap){BK=snap.docs.flatMap(d=>Object.values(d.data()||{})).filter(b=>b&&b.ref).sort((a,b)=>(b.at||0)-(a.at||0));bkDraw()}
function bkRow(b,hist){
  const enq=b.kind==='enquiry';
  const det=enq?'Enquiry · '+esc(b.msg||'No message'):esc(b.from)+(b.pickupTime?' '+esc(String(b.pickupTime).slice(0,5)):'')+' to '+esc(b.to)+' · '+esc(b.loc);
  const btn=hist?`<button class="btn line" data-b="del" data-id="${esc(b.id)}">${bkArm===b.id?'Click again to delete':'Delete'}</button>`:`${b.status==='pending'?`<button class="btn" data-b="approve" data-id="${esc(b.id)}">Approve request</button>`:''} <button class="btn line" data-b="done" data-id="${esc(b.id)}">${enq?'Mark handled':'Mark completed'}</button> <button class="btn line" data-b="cancel" data-id="${esc(b.id)}">${enq?'Dismiss':'Reject / cancel'}</button>`;
  return `<div class="row"><span><b>${esc(b.ref)}</b> · ${esc(b.car)}${hist?' · <b>'+esc(b.status)+'</b>':''} <small>${det}</small></span><span>${esc(b.name)} · <a href="tel:${esc(String(b.phone).replace(/\D/g,''))}">${esc(b.phone)}</a>${b.email?' · '+esc(b.email):''}${b.street?' · '+esc([b.street,b.suburb,b.state,b.postcode].filter(Boolean).join(', ')):''}${b.dlNumber?' · DL: '+esc(b.dlNumber):''} · ${fmt(+b.total||+b.price||0)} ${b.licencePath?`<button class="btn line" data-b="licence" data-id="${esc(b.id)}">View licence</button>`:''} ${btn}</span></div>`}
function bkDraw(){
  const wasOpen=$('#blist details')&&$('#blist details').open;
  const act=BK.filter(b=>['pending','approved','confirmed'].includes(b.status)),his=BK.filter(b=>!['pending','approved','confirmed'].includes(b.status));
  $('#blist').innerHTML=(act.length?act.map(b=>bkRow(b,false)).join(''):'<p class="specs">No active bookings or enquiries.</p>')+(his.length?`<details style="margin-top:18px"${wasOpen?' open':''}><summary>Completed and cancelled (${his.length})</summary>${his.map(b=>bkRow(b,true)).join('')}<p><button class="btn line" data-b="clear">${bkArm==='all'?'Click again to delete all':'Clear all history'}</button></p></details>`:'');
}
async function shrink(f){
  if(!f||!f.type||!f.type.startsWith('image/'))return f;
  let bmp;
  try{bmp=await createImageBitmap(f)}catch(e){throw new Error('This image could not be opened for compression. Please choose a JPG, PNG or WEBP photo.')}
  try{
    let w=bmp.width,h=bmp.height;
    const maxSide=1600,scale=Math.min(1,maxSide/Math.max(w,h));w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('Your browser could not prepare this photo. Try another browser.');
    // Use a white background so transparent PNGs remain clean when converted to JPEG.
    for(let pass=0;pass<5;pass++){
      canvas.width=w;canvas.height=h;ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(bmp,0,0,w,h);
      for(const quality of [.82,.72,.62,.52]){
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
        if(blob&&blob.size<=1500*1024){const base=(f.name||'vehicle-photo').replace(/\.[^.]+$/,'');return new File([blob],base+'.jpg',{type:'image/jpeg',lastModified:Date.now()})}
      }
      w=Math.max(640,Math.round(w*.75));h=Math.max(480,Math.round(h*.75));
    }
    throw new Error('This photo could not be compressed enough. Please choose a smaller photo.');
  }finally{bmp.close&&bmp.close()}
}
function initAdmin(){
  $('#adminLink').hidden=false;$('#adminLinkM').hidden=false;route(false);
  DB.collection('bookings').onSnapshot(bookRender,()=>{});
  $('#blist').addEventListener('click',async e=>{
    const b=e.target.closest('button[data-b]');if(!b)return;const id=b.dataset.id,a=b.dataset.b;
    try{
      if(a==='licence'){const item=BK.find(x=>x.id===id);if(item&&item.licencePath){const url=await api.licenceUrl(item.licencePath);window.open(url,'_blank','noopener')}return}
      if(a==='approve')await DB.doc('bookings/'+id).update({status:'approved'});
      else if(a==='done'||a==='cancel')await DB.doc('bookings/'+id).update({status:a==='done'?'completed':'cancelled'});
      else if(a==='del'){if(bkArm===id){bkArm=null;await DB.doc('bookings/'+id).delete()}else{bkArm=id;bkDraw()}}
      else if(a==='clear'){if(bkArm==='all'){bkArm=null;for(const x of BK.filter(x=>x.status!=='confirmed'))await DB.doc('bookings/'+x.id).delete()}else{bkArm='all';bkDraw()}}
    }catch(err){$('#aerr').textContent='That change did not save. Try again.'}
  });
  $('#a_img').addEventListener('change',()=>{const files=[...$('#a_img').files];if(editImgs.length+files.length>10){$('#aerr').textContent='You can add up to 10 photos per vehicle.';$('#a_img').value=''}else $('#aerr').textContent='';thumbsDraw()});
  $('#a_thumbs').addEventListener('click',e=>{const b=e.target.closest('button[data-t]');if(!b)return;const i=+b.dataset.i;if(b.dataset.t==='del')editImgs.splice(i,1);else if(b.dataset.t==='cover'){const [u]=editImgs.splice(i,1);editImgs.unshift(u)}else if(b.dataset.t==='file-del'){const dt=new DataTransfer(),files=[...$('#a_img').files];files.forEach((f,k)=>{if(k!==i)dt.items.add(f)});$('#a_img').files=dt.files}thumbsDraw()});
  $('#a_clear').onclick=clearForm;$('#a_mode').onchange=adminMode;adminMode();
  $('#alist').addEventListener('click',async e=>{
    const b=e.target.closest('button[data-a]');if(!b)return;const id=b.dataset.id,c=ALL.find(x=>x.id===id);if(!c)return;
    try{
      if(b.dataset.a==='tog')await DB.doc('cars/'+id).update({available:!c.available});
      else if(b.dataset.a==='edit'){editId=id;editImg=c.img;editImgs=[...(c.images||[])];thumbsDraw();$('#a_mode').value=c.mode;$('#a_year').value=c.year||'';$('#a_km').value=c.km||'';$('#a_fuel').value=c.fuel;adminMode();$('#a_name').value=c.name;$('#a_type').value=c.type;$('#a_seats').value=c.seats;$('#a_gear').value=c.gear;$('#a_bags').value=c.bags;$('#a_price').value=c.price;$('#a_save').textContent='Save changes';$('#a_name').focus()}
      else if(delArm===id){delArm=null;await DB.doc('cars/'+id).delete()}
      else{delArm=id;adminRender()}
    }catch(err){$('#aerr').textContent='That change did not save. Try again.'}
  });
  $('#a_save').onclick=async()=>{
    const name=$('#a_name').value.trim(),price=+$('#a_price').value;
    if(name.length<2)return $('#aerr').textContent='Enter the vehicle name.';
    if(!(price>0))return $('#aerr').textContent='Enter a price per day above 0.';
    $('#a_save').disabled=true;$('#aerr').textContent='';
    try{
      const files=[...$('#a_img').files];const imgs=[...editImgs];
      if(imgs.length+files.length>10)throw new Error('max');
      for(const file of files){imgs.push(await api.uploadPhoto(await shrink(file)))}
      const img=imgs[0]||'';
      const data={name,mode:$('#a_mode').value,year:+$('#a_year').value||0,km:+$('#a_km').value||0,fuel:$('#a_fuel').value,type:$('#a_type').value,seats:+$('#a_seats').value||5,gear:$('#a_gear').value,bags:+$('#a_bags').value||0,price,img,images:imgs,available:true};
      if(editId){const {available,...rest}=data;await DB.doc('cars/'+editId).update(rest)}else await DB.collection('cars').add(data);
      clearForm();
    }catch(err){$('#aerr').textContent=err&&err.message==='max'?'You can add up to 10 photos per vehicle.':'Could not save: '+(err&&err.message?err.message:'Please try again.')}
    $('#a_save').disabled=false;
  };
}
// ---- Admin session limits ----
// Logs the owner out after a period of inactivity and after a maximum session length (settings in config.js).
// This protects a forgotten, logged-in device. Supabase's own session limits (Pro plan) enforce it on the server too.
const adminLS={get:k=>{try{return +localStorage.getItem(k)||0}catch(e){return 0}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}},del:k=>{try{localStorage.removeItem(k)}catch(e){}}};
async function endAdmin(msg){
  try{await api.signOut()}catch(e){}
  adminLS.del('lanovaAdminStart');adminLS.del('lanovaAdminLast');
  try{sessionStorage.setItem('lanovaNotice',msg)}catch(e){}
  location.reload();
}
function showNotice(){
  let m='';try{m=sessionStorage.getItem('lanovaNotice')||'';sessionStorage.removeItem('lanovaNotice')}catch(e){}
  if(!m)return;
  const d=document.createElement('div');d.setAttribute('role','status');d.textContent=m;
  d.style.cssText='position:fixed;top:72px;left:50%;transform:translateX(-50%);z-index:40;background:var(--panel);color:var(--ink);border:1px solid var(--accent);border-radius:10px;padding:12px 18px;max-width:90vw;box-shadow:0 8px 24px rgba(0,0,0,.3)';
  document.body.appendChild(d);setTimeout(()=>d.remove(),9000);
}
function adminTimers(){
  const idleMin=CFG.adminIdleMinutes||30,maxH=CFG.adminMaxHours||8,IDLE=idleMin*60000,MAX=maxH*3600000;
  const now=Date.now();
  if(!adminLS.get('lanovaAdminStart'))adminLS.set('lanovaAdminStart',now);
  if(!adminLS.get('lanovaAdminLast'))adminLS.set('lanovaAdminLast',now);
  const expired=()=>{const n=Date.now();return n-adminLS.get('lanovaAdminStart')>MAX?'Your admin session reached its '+maxH+'-hour limit. Please log in again.':n-adminLS.get('lanovaAdminLast')>IDLE?'You were logged out after '+idleMin+' minutes of inactivity.':''};
  const check=()=>{const m=expired();if(m)endAdmin(m);return !!m};
  if(check())return;
  let t,lastBump=0;
  const arm=()=>{clearTimeout(t);t=setTimeout(check,Math.min(IDLE,MAX)/4)};
  const bump=()=>{const n=Date.now();if(n-lastBump<10000)return;lastBump=n;adminLS.set('lanovaAdminLast',n)};
  ['click','keydown','touchstart','scroll','mousemove'].forEach(e=>addEventListener(e,bump,{passive:true}));
  setInterval(check,30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
}

function openLogin(){
  $('#sheet').innerHTML=`<h2 id="mt">Owner login</h2><label>Email <input id="le" type="email" autocomplete="username"></label><label>Password <input id="lp" type="password" autocomplete="current-password"></label><p class="err" id="err" role="alert"></p><div class="actions"><button class="btn ghost" id="x">Cancel</button><button class="btn sun" id="ok">Log in</button></div>`;
  $('#modal').classList.add('open');$('#le').focus();$('#x').onclick=close;
  $('#ok').onclick=async()=>{const {error}=await api.signIn($('#le').value.trim(),$('#lp').value);if(error)return $('#err').textContent='Wrong email or password.';try{localStorage.setItem('lanovaAdminStart',Date.now());localStorage.setItem('lanovaAdminLast',Date.now())}catch(e){}location.reload()};
}
$('#logout').onclick=async()=>{await api.signOut();adminLS.del('lanovaAdminStart');adminLS.del('lanovaAdminLast');location.reload()};
function checkOwnerHash(){if(location.hash!=='#'+(CFG.ownerHash||'owner'))return;history.replaceState(null,'',location.pathname+location.search+(currentPage==='home'?'':'#'+currentPage));if(ADMIN)location.hash='#admin';else openLogin()}
window.addEventListener('hashchange',checkOwnerHash);
showNotice();
(async()=>{try{
  ADMIN=!!(await api.getSession());if(ADMIN)adminTimers();UID='web';DB=sbDB;
  checkOwnerHash();
  CARS=[];render();
  DB.collection('cars').onSnapshot(sn=>{ALL=sn.docs.map(norm).sort((a,b)=>a.price-b.price);CARS=ALL.filter(c=>c.available);loadTaken();adminRender()},()=>{CARS=DEFAULTS;render()});
  if(ADMIN)initAdmin();
}catch(e){CARS=DEFAULTS;render()}})();
(function(){
  const inp=$('#loc'),ul=$('#locList'),btn=$('#locBtn');let items=[],act=-1,timer,ctl;
  const rec=()=>{try{return JSON.parse(localStorage.getItem('recentLocs')||'[]')}catch(e){return[]}};
  const saveRec=v=>{try{localStorage.setItem('recentLocs',JSON.stringify([v,...rec().filter(x=>x!==v)].slice(0,5)))}catch(e){}};
  const own=q=>CFG.pickups.filter(p=>!q||p.toLowerCase().includes(q.toLowerCase())).map(p=>({t:p,s:'Our pickup option',v:p}));
  const base=()=>[...own(''),...rec().map(v=>({t:v,s:'Recent',v}))];
  const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const CITIES=("Nairobi|Kenya;Mombasa|Kenya;Kisumu|Kenya;Nakuru|Kenya;Eldoret|Kenya;Nyeri|Kenya;Thika|Kenya;Kampala|Uganda;Entebbe|Uganda;Dar es Salaam|Tanzania;Arusha|Tanzania;Zanzibar|Tanzania;Dodoma|Tanzania;Kigali|Rwanda;Addis Ababa|Ethiopia;Djibouti|Djibouti;Mogadishu|Somalia;Khartoum|Sudan;Juba|South Sudan;Cairo|Egypt;Alexandria|Egypt;Tunis|Tunisia;Algiers|Algeria;Casablanca|Morocco;Marrakesh|Morocco;Rabat|Morocco;Tripoli|Libya;Lagos|Nigeria;Abuja|Nigeria;Accra|Ghana;Abidjan|Ivory Coast;Dakar|Senegal;Bamako|Mali;Kinshasa|DR Congo;Luanda|Angola;Lusaka|Zambia;Harare|Zimbabwe;Maputo|Mozambique;Johannesburg|South Africa;Cape Town|South Africa;Durban|South Africa;Pretoria|South Africa;Windhoek|Namibia;Gaborone|Botswana;Antananarivo|Madagascar;Port Louis|Mauritius;"+
  "Dubai|United Arab Emirates;Abu Dhabi|United Arab Emirates;Doha|Qatar;Riyadh|Saudi Arabia;Jeddah|Saudi Arabia;Kuwait City|Kuwait;Muscat|Oman;Manama|Bahrain;Amman|Jordan;Beirut|Lebanon;Tel Aviv|Israel;Jerusalem|Israel;Istanbul|Turkey;Ankara|Turkey;Tehran|Iran;Baghdad|Iraq;"+
  "Mumbai|India;Delhi|India;Bengaluru|India;Chennai|India;Kolkata|India;Hyderabad|India;Karachi|Pakistan;Lahore|Pakistan;Islamabad|Pakistan;Dhaka|Bangladesh;Colombo|Sri Lanka;Kathmandu|Nepal;Bangkok|Thailand;Phuket|Thailand;Hanoi|Vietnam;Ho Chi Minh City|Vietnam;Singapore|Singapore;Kuala Lumpur|Malaysia;Jakarta|Indonesia;Bali|Indonesia;Manila|Philippines;Hong Kong|China;Shanghai|China;Beijing|China;Shenzhen|China;Guangzhou|China;Taipei|Taiwan;Seoul|South Korea;Busan|South Korea;Tokyo|Japan;Osaka|Japan;Kyoto|Japan;Almaty|Kazakhstan;Tashkent|Uzbekistan;"+
  "London|United Kingdom;Manchester|United Kingdom;Birmingham|United Kingdom;Edinburgh|United Kingdom;Glasgow|United Kingdom;Dublin|Ireland;Paris|France;Lyon|France;Marseille|France;Nice|France;Berlin|Germany;Munich|Germany;Frankfurt|Germany;Hamburg|Germany;Amsterdam|Netherlands;Rotterdam|Netherlands;Brussels|Belgium;Luxembourg|Luxembourg;Zurich|Switzerland;Geneva|Switzerland;Vienna|Austria;Prague|Czechia;Warsaw|Poland;Krakow|Poland;Budapest|Hungary;Bucharest|Romania;Sofia|Bulgaria;Athens|Greece;Rome|Italy;Milan|Italy;Venice|Italy;Naples|Italy;Madrid|Spain;Barcelona|Spain;Seville|Spain;Valencia|Spain;Lisbon|Portugal;Porto|Portugal;Copenhagen|Denmark;Stockholm|Sweden;Oslo|Norway;Helsinki|Finland;Reykjavik|Iceland;Moscow|Russia;Saint Petersburg|Russia;Kyiv|Ukraine;Belgrade|Serbia;Zagreb|Croatia;"+
  "New York|United States;Los Angeles|United States;Chicago|United States;Houston|United States;Miami|United States;San Francisco|United States;Seattle|United States;Boston|United States;Washington, D.C.|United States;Las Vegas|United States;Atlanta|United States;Dallas|United States;Denver|United States;Orlando|United States;Toronto|Canada;Vancouver|Canada;Montreal|Canada;Calgary|Canada;Ottawa|Canada;Mexico City|Mexico;Cancun|Mexico;Guadalajara|Mexico;Havana|Cuba;Kingston|Jamaica;Panama City|Panama;San Jose|Costa Rica;Bogota|Colombia;Medellin|Colombia;Lima|Peru;Quito|Ecuador;Caracas|Venezuela;Santiago|Chile;Buenos Aires|Argentina;Montevideo|Uruguay;Sao Paulo|Brazil;Rio de Janeiro|Brazil;Brasilia|Brazil;"+
  "Sydney|Australia;Melbourne|Australia;Brisbane|Australia;Perth|Australia;Adelaide|Australia;Canberra|Australia;Auckland|New Zealand;Wellington|New Zealand;Christchurch|New Zealand;Suva|Fiji").split(';').map(x=>{const [c,k]=x.split('|');return{t:c,s:k,v:c+', '+k,n:norm(c+' '+k),c:norm(c)}});
  const offline=q=>{const n=norm(q);return CITIES.filter(x=>x.n.includes(n)).sort((a,b)=>(b.c.startsWith(n))-(a.c.startsWith(n))).slice(0,6)};
  const place=f=>{const p=(f&&f.properties)||{};const main=p.name||[p.housenumber,p.street].filter(Boolean).join(' ');const rest=[p.name&&p.street?p.street:'',p.city||p.town||p.village||p.county,p.state,p.country].filter(Boolean).join(', ');const v=[main,rest].filter(Boolean).join(', ');return v?{t:main||rest,s:main?rest:'',v}:null};
  const placeG=f=>{const p=(f&&f.properties)||{};const v=p.formatted;return v?{t:p.address_line1||v,s:p.address_line2||'',v}:null};
  function show(list){items=list;act=-1;inp.removeAttribute('aria-activedescendant');ul.innerHTML=list.map((it,i)=>`<li role="option" id="lo${i}" data-i="${i}" aria-selected="false"${it.dis?' aria-disabled="true"':''}>${esc(it.t)}${it.s?`<small>${esc(it.s)}</small>`:''}</li>`).join('');ul.hidden=!list.length;inp.setAttribute('aria-expanded',String(!ul.hidden))}
  function hide(){ul.hidden=true;inp.setAttribute('aria-expanded','false')}
  function locate(){
    if(!navigator.geolocation)return show([{t:'Location is not available on this device',s:'Type your address instead',dis:1}]);
    show([{t:'Finding your location…',s:'',dis:1}]);
    navigator.geolocation.getCurrentPosition(async pos=>{
      const {latitude:la,longitude:lo}=pos.coords;
      try{const k=CFG.geoapifyKey;const r=await fetch(k?`https://api.geoapify.com/v1/geocode/reverse?lat=${la}&lon=${lo}&apiKey=${k}`:`https://photon.komoot.io/reverse?lat=${la}&lon=${lo}`);const j=await r.json();const f=(k?placeG:place)((j.features||[])[0]);inp.value=f?f.v:la.toFixed(5)+', '+lo.toFixed(5);saveRec(inp.value);hide()}
      catch(e){inp.value=la.toFixed(5)+', '+lo.toFixed(5);hide()}
    },()=>show([{t:'Location permission was denied',s:'Type your address instead',dis:1}]),{timeout:10000});
  }
  function pick(i){const it=items[i];if(!it||it.dis)return;inp.value=it.v;saveRec(it.v);hide()}
  function mark(i){[...ul.children].forEach((li,k)=>li.setAttribute('aria-selected',String(k===i)));act=i;if(ul.children[i]){ul.children[i].scrollIntoView({block:'nearest'});inp.setAttribute('aria-activedescendant','lo'+i)}}
  const J=async(url,sig)=>{const r=await fetch(url,{signal:sig});if(!r.ok)throw new Error('http '+r.status);return r.json()};
  const dedupe=a=>{const seen=new Set();return a.filter(x=>x&&x.v&&!seen.has(x.v)&&seen.add(x.v))};
  // Worldwide search: Photon first, then Nominatim, then Open-Meteo (all free, OpenStreetMap-based). A Geoapify key replaces them.
  async function fetchPlaces(q,sig){
    const key=CFG.geoapifyKey,e=encodeURIComponent(q);
    if(key)return dedupe(((await J(`https://api.geoapify.com/v1/geocode/autocomplete?limit=8&text=${e}&apiKey=${key}`,sig)).features||[]).map(placeG));
    const tries=[
      async()=>dedupe(((await J(`https://photon.komoot.io/api/?limit=8&q=${e}`,sig)).features||[]).map(place)),
      async()=>dedupe((await J(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&q=${e}`,sig)).map(x=>{const p=String(x.display_name||'').split(', ');return{t:p[0],s:p.slice(1).join(', '),v:x.display_name}})),
      async()=>dedupe(((await J(`https://geocoding-api.open-meteo.com/v1/search?name=${e}&count=8&language=en&format=json`,sig)).results||[]).map(x=>({t:x.name,s:[x.admin1,x.country].filter(Boolean).join(', '),v:[x.name,x.admin1,x.country].filter(Boolean).join(', ')})))
    ];
    let ok=false;
    for(const t of tries){try{const r=await t();ok=true;if(r.length)return r}catch(err){if(err.name==='AbortError')throw err}}
    if(!ok)throw new Error('offline');
    return [];
  }
  async function search(q){
    if(ctl)ctl.abort();ctl=new AbortController();let timedOut=false;
    const to=setTimeout(()=>{timedOut=true;ctl.abort()},7000);
    try{
      const res=await fetchPlaces(q,ctl.signal);
      show([...own(q),...(res.length?res:[{t:'No matching places found',s:'You can still type the full address',dis:1}])]);
    }catch(e){
      if(e.name==='AbortError'&&!timedOut)return;
      const off=offline(q);
      show([...own(q),...off,{t:off.length?'Showing popular cities only':'No suggestions available',s:'Live search could not load. You can type the full address.',dis:1}]);
    }finally{clearTimeout(to)}
  }
  inp.addEventListener('input',()=>{clearTimeout(timer);const q=inp.value.trim();if(q.length<3)show(q?own(q):base());else timer=setTimeout(()=>search(q),300)});
  inp.addEventListener('focus',()=>{if(!inp.value.trim())show(base())});
  inp.addEventListener('blur',()=>setTimeout(hide,120));
  btn.addEventListener('mousedown',e=>e.preventDefault());
  btn.addEventListener('click',locate);
  inp.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const n=items.length;if(n)mark(e.key==='ArrowDown'?(act+1)%n:(act-1+n)%n)}
    else if(e.key==='Enter'&&!ul.hidden&&act>=0){e.preventDefault();pick(act)}
    else if(e.key==='Escape')hide();
  });
  ul.addEventListener('mousedown',e=>e.preventDefault());
  ul.addEventListener('click',e=>{const li=e.target.closest('li[data-i]');if(li)pick(+li.dataset.i)});
})();
document.querySelectorAll('[data-ph]').forEach(e=>e.textContent=CFG.phoneDisplay);
document.querySelectorAll('a[href^="tel:"]').forEach(a=>a.href='tel:'+CFG.phone);
document.querySelectorAll('a[href^="https://wa.me/"]:not(.wlink)').forEach(a=>a.href=waLink('Hello, I have a question about renting or buying a car.'));
(function(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches||!('IntersectionObserver' in window)){window.revealScan=()=>{};return}
  const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.1,rootMargin:'0px 0px -30px 0px'});
  const SEL='.hero .wrap > *, .head, .search, .tabs, .toolbar, .step, .info > div, .map, #about .wrap > *, .car';
  window.revealScan=()=>{let i=0;document.querySelectorAll(SEL).forEach(el=>{if(el.classList.contains('seen'))return;el.classList.add('rv','seen');el.style.transitionDelay=(i++%5)*70+'ms';io.observe(el)})};
  document.documentElement.classList.add('js-rv');
  window.revealScan();
})();
// ---- Pages ----
// The site is one HTML file, but only one section ("page") is visible at a time.
// The part of the address after the # decides which one: #cars, #about, #contact, #admin (nothing = home).
const PAGE_TITLES={home:document.title,cars:'Cars | Lanova Pty Ltd',about:'About us | Lanova Pty Ltd',contact:'Contact | Lanova Pty Ltd',admin:'Admin | Lanova Pty Ltd'};
const PAGE_ALIAS={'':'home',top:'home',home:'home',fleet:'cars',cars:'cars',about:'about',contact:'contact',admin:'admin'};
let currentPage='home';
const menuBtn=$('#menuBtn'),mnav=$('#mnav');
function closeMenu(){mnav.hidden=true;menuBtn.setAttribute('aria-expanded','false')}
function route(scrollTop){
  const h=location.hash.replace('#','');
  if(h!==(CFG.ownerHash||'owner'))currentPage=PAGE_ALIAS[h]||'home';   // the secret owner address keeps the current page
  if(currentPage==='admin'&&!ADMIN)currentPage='home';                  // the admin page is only for the logged-in owner
  // Home is the complete landing page: hero, fleet, about and contact all
  // remain in the document so visitors can scroll through the whole website.
  // The other navigation items open focused, section-only views.
  document.querySelectorAll('[data-view]').forEach(el=>{
    const isPublicSection=['home','cars','about','contact'].includes(el.dataset.view);
    el.hidden=currentPage==='home'
      ? !isPublicSection
      : el.dataset.view!==currentPage;
  });
  const footer=document.getElementById('siteFooter');
  if(footer)footer.hidden=currentPage!=='home';
  document.querySelectorAll('[data-nav]').forEach(l=>{if(l.dataset.nav===currentPage)l.setAttribute('aria-current','page');else l.removeAttribute('aria-current')});
  document.title=PAGE_TITLES[currentPage];
  closeMenu();
  if(scrollTop)window.scrollTo({top:0,behavior:'instant'});
  if(window.revealScan)window.revealScan();
}
menuBtn.addEventListener('click',()=>{const open=mnav.hidden;mnav.hidden=!open;menuBtn.setAttribute('aria-expanded',String(open))});
document.addEventListener('click',e=>{if(!e.target.closest('nav'))closeMenu()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()});
window.addEventListener('hashchange',()=>route(true));
route(false);
(function(){const root=document.documentElement,btn=document.getElementById('theme'),mq=matchMedia('(prefers-color-scheme: light)');
let t=null;try{t=localStorage.getItem('theme')}catch(e){}
const cur=()=>t||(mq.matches?'light':'dark');
function apply(){if(t)root.setAttribute('data-theme',t);const l=cur()==='light';btn.textContent=l?'☾':'☀';btn.setAttribute('aria-label',l?'Switch to dark theme':'Switch to light theme')}
btn.onclick=()=>{t=cur()==='light'?'dark':'light';try{localStorage.setItem('theme',t)}catch(e){}apply()};
apply();})();
render();
