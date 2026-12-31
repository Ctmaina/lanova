// ============================================================
// app.js: the page itself (display, search, filters, admin dashboard).
// All backend calls go through api.js.
// ============================================================
const DEFAULTS=[
{id:1,name:'Toyota Vitz',type:'Economy',seats:5,gear:'Automatic',price:3500},
{id:2,name:'Mazda Demio',type:'Economy',seats:5,gear:'Manual',price:3200},
{id:3,name:'Toyota Axio',type:'Economy',seats:5,gear:'Automatic',price:4500},
{id:4,name:'Toyota RAV4',type:'SUV',seats:5,gear:'Automatic',price:9000},
{id:5,name:'Subaru Forester',type:'SUV',seats:5,gear:'Automatic',price:8500},
{id:6,name:'Toyota Land Cruiser Prado',type:'SUV',seats:7,gear:'Automatic',price:16000},
{id:7,name:'Toyota Hiace',type:'Van',seats:14,gear:'Manual',price:12000},
{id:8,name:'Mercedes C-Class',type:'Premium',seats:5,gear:'Automatic',price:18000}];
let UID=null,CARS=DEFAULTS,DB=null,ADMIN=false,ALL=[],editId=null,editImg='',editImgs=[],delArm=null;
const esc=x=>String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=s=>document.querySelector(s);
const fmt=n=>new Intl.NumberFormat(CFG.locale||'en-AU',{style:'currency',currency:CFG.currency||'AUD',maximumFractionDigits:0}).format(n);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const MIN_LEAD_HOURS=0;
const BH=(typeof CFG!=='undefined'?CFG:{}),TZ=BH.timezone||'Australia/Melbourne',OPEN=BH.open||'08:00',CLOSE=BH.close||'18:00';
const SLOTS=[];{let [h,m]=OPEN.split(':').map(Number);const [ch,cm]=CLOSE.split(':').map(Number);while(h*60+m<ch*60+cm){SLOTS.push(String(h).padStart(2,'0')+':'+String(m).padStart(2,'0'));m+=30;if(m>=60){h++;m-=60}}}
const lab=t=>{let [h,m]=t.split(':').map(Number);const ap=h>=12?'pm':'am';h=h%12||12;return h+':'+String(m).padStart(2,'0')+' '+ap};
const bizNow=()=>new Date(new Date().toLocaleString('en-US',{timeZone:TZ}));
function minPickup(){const e=bizNow();e.setHours(e.getHours()+MIN_LEAD_HOURS);let date=iso(e),t=String(e.getHours()).padStart(2,'0')+':'+String(e.getMinutes()).padStart(2,'0');if(!SLOTS.some(x=>x>=t)){e.setDate(e.getDate()+1);date=iso(e);t='00:00'}return{date,t}}
const earliestText=()=>{const mp=minPickup();return mp.date+' at '+lab(SLOTS.find(x=>x>=mp.t)||SLOTS[0])};
function fillTimes(){const mp=minPickup(),f=$('#from').value;const opts=SLOTS.filter(t=>f>mp.date||(f===mp.date&&t>=mp.t));const cur=$('#ptime').value;$('#ptime').innerHTML=opts.map(t=>`<option value="${t}">${lab(t)}</option>`).join('');if(opts.includes(cur))$('#ptime').value=cur}
const mp0=minPickup();
$('#from').value=mp0.date;$('#from').min=mp0.date;fillTimes();
const flt={auto:false,cheap:false};
function hasValidPickup(){return $('#from').value>=$('#from').min&&!!$('#ptime').value}
function getReturnDate(){const d=new Date($('#from').value+'T00:00');d.setDate(d.getDate()+7);return iso(d)}
const weeklyPrice=c=>c.price;
const WA=CFG.whatsapp;const waLink=t=>'https://wa.me/'+WA+'?text='+encodeURIComponent(t);
let MODE='rent',TAKEN=new Set(),SOLD=new Set();

async function loadTaken(){
  TAKEN=new Set();
  SOLD=new Set();
  if(DB){
    try{
      if(typeof sb!=='undefined'&&sb.rpc){
        const {data,error}=await sb.rpc('get_taken_cars');
        if(!error&&Array.isArray(data)){
          data.forEach(r=>{if(r&&r.car_id)TAKEN.add(String(r.car_id));});
        }
      }
      const snap=await DB.collection('bookings').get();
      const active=new Set(['pending','approved','contract_sent','signed','contract_signed','payment_link_sent','paid','paid_confirmed','confirmed','rented','inspection_failed']);
      snap.docs.forEach(d=>{
        const row=d.data()||{};
        const items=row.carId||row.car_id||row.status?[row]:Object.values(row);
        items.forEach(b=>{
          if(!b)return;
          const cid=b.carId||b.car_id;
          const st=String(b.status||'').toLowerCase();
          const kind=String(b.kind||'booking').toLowerCase();
          if(cid&&kind==='sale'&&st!=='cancelled'){
            SOLD.add(String(cid));
          }else if(cid&&active.has(st)){
            TAKEN.add(String(cid));
          }
        });
      });
    }catch(e){console.error('loadTaken error:',e);}
  }
  render();
  if(window.admDashboardUpdate)window.admDashboardUpdate();
}

function setMode(m){MODE=m;document.querySelectorAll('.tab').forEach(b=>{if(b.dataset.m)b.setAttribute('aria-pressed',b.dataset.m===m)});$('#search').classList.toggle('sale',m==='sale');loadTaken()}
document.addEventListener('click',e=>{const a=e.target.closest('[data-m]');if(a)setMode(a.dataset.m)});
let PAGE=12,shown=12,lastSig='';

function render(){
  const okDate=hasValidPickup(),t=$('#type').value,sale=MODE==='sale';
  const q=$('#q').value.trim().toLowerCase();
  const pool=sale?ALL.filter(c=>c.mode==='sale'):CARS.filter(c=>(c.mode||'rent')==='rent');
  const brands=[...new Set(pool.map(c=>String(c.name).split(' ')[0]))].sort();
  const bs=$('#brand'),bk=MODE+'|'+brands.join(',');
  if(bs.dataset.b!==bk){const cur=bs.value;bs.innerHTML='<option value="">All brands</option>'+brands.map(b=>`<option>${esc(b)}</option>`).join('');bs.value=brands.includes(cur)?cur:'';bs.dataset.b=bk}
  const brand=bs.value;
  let list=pool.filter(c=>(t==='All'||c.type===t)&&(!flt.auto||c.gear==='Automatic')&&(!q||String(c.name).toLowerCase().includes(q))&&(!brand||String(c.name).split(' ')[0]===brand));
  if(flt.cheap)list=[...list].sort((a,b)=>a.price-b.price);
  const sig=[MODE,t,q,brand,flt.auto,flt.cheap].join('|');if(sig!==lastSig){shown=PAGE;lastSig=sig}
  const total=list.length;list=list.slice(0,shown);
  $('#summary').textContent=sale?`${total} car${total===1?'':'s'} for sale`:(okDate?`${total} car${total===1?'':'s'} listed (weekly rates)`:'Choose a pickup date and time that has not passed. Earliest available: '+earliestText());
  $('#grid').innerHTML=list.length?list.map(c=>{
    const isSold=sale&&(SOLD.has(String(c.id))||c.available===false);
    const isTaken=!sale&&TAKEN.has(String(c.id));
    const weekly=weeklyPrice(c);
    const pic=c.img?`<img class="cimg" src="${c.img}" alt="${c.name}" loading="lazy" decoding="async">`:`<svg role="img" aria-label="${c.name}"><use href="#car"/></svg>`;
    const LOC=typeof CFG!=='undefined'?CFG.locale:'en-AU',T=a=>a.filter(Boolean).map(x=>`<span class="tag">${x}</span>`).join('');
    const spec=sale?T([c.year,c.km?Number(c.km).toLocaleString(LOC)+' km':'',c.fuel||'Petrol',c.gear]):T([c.seats+' seats',c.gear]);
    const statusBadge=sale
      ?(isSold
          ?'<span class="badge taken">Sold / Unavailable</span>'
          :'<span class="badge" style="left:auto;right:10px;background:#16a34a;color:#fff">Available</span>')
      :(isTaken
          ?'<span class="badge taken">Booked / Unavailable</span>'
          :'<span class="badge" style="left:auto;right:10px;background:#16a34a;color:#fff">Available</span>');
    const foot=sale
      ?`<div><div class="price">${fmt(c.price)}</div><div class="total">${isSold?'Sold / Unavailable':c.type+' · '+c.seats+' seats'}</div></div><button class="btn" data-v="${c.id}">${isSold?'Sold':'View'}</button>`
      :`<div><div class="price">${fmt(weekly)} <small>/ week</small></div><div class="total">${isTaken?'Currently unavailable':'Weekly rate'}</div></div><button class="btn" data-v="${c.id}">View</button>`;
    return `<article class="car${isSold?' off':''}"><div class="pic">${pic}<span class="badge">${c.type}</span>${c.images&&c.images.length>1?'<span class="pcount">'+c.images.length+' photos</span>':''}${statusBadge}</div><div class="body"><h3>${c.name}</h3><div class="tags">${spec}</div><div class="foot">${foot}</div></div></article>`}).join(''):'<div class="empty">No cars match these filters. Try another type or turn off a filter.</div>';
  $('#moreWrap').innerHTML=total>list.length?`<button class="btn line" id="more">Show more (${total-list.length} more)</button>`:'';
  window.revealScan&&window.revealScan();
}

['from','ptime','type'].forEach(id=>{const el=$('#'+id);if(el)el.addEventListener('change',()=>{if(id==='from')fillTimes();loadTaken()})});
$('#chips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;const k=b.dataset.f;flt[k]=!flt[k];b.setAttribute('aria-pressed',flt[k]);render()});
$('#q').addEventListener('input',render);$('#brand').addEventListener('change',render);
$('#moreWrap').addEventListener('click',e=>{if(e.target.closest('#more')){shown+=PAGE;render()}});
$('#grid').addEventListener('click',e=>{const b=e.target.closest('button[data-v]');if(b)openView(b.dataset.v)});
function close(){$('#modal').classList.remove('open')}
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')close()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});

function openView(id){
  const c=ALL.find(x=>String(x.id)===id)||CARS.find(x=>String(x.id)===id);if(!c)return;
  const sale=(c.mode||'rent')==='sale',okDate=hasValidPickup(),weekly=weeklyPrice(c);
  const isSold=sale&&(SOLD.has(String(c.id))||c.available===false);
  const tk=!sale&&TAKEN.has(String(c.id));
  const lc=typeof CFG!=='undefined'?CFG.locale:'en-AU';
  const imgs=(c.images&&c.images.length)?c.images:(c.img?[c.img]:[]);
  const pic=imgs.length?`<div class="gal"><img class="gimg" id="gimg" src="${imgs[0]}" alt="${c.name}, photo 1 of ${imgs.length}">${imgs.length>1?`<button type="button" class="gnav prev" aria-label="Previous photo">‹</button><button type="button" class="gnav next" aria-label="Next photo">›</button><span class="gcount" id="gcount">1 / ${imgs.length}</span>`:''}</div>${imgs.length>1?`<div class="gthumbs">${imgs.map((u,i)=>`<button type="button" data-g="${i}" aria-label="Show photo ${i+1}"${i?'':' aria-current="true"'}><img src="${u}" alt="" loading="lazy"></button>`).join('')}</div>`:''}`:`<div class="pic" style="border-radius:10px"><svg role="img" aria-label="${c.name}"><use href="#car"/></svg></div>`;
  const spec=sale?[c.year||'',c.km?Number(c.km).toLocaleString(lc)+' km':'',c.fuel||'Petrol',c.gear,c.type,c.seats+' seats'].filter(Boolean).join(' · '):`${c.type} · ${c.seats} seats · ${c.gear}`;
  let rows,msg,ok=true,note='';const PH=typeof CFG!=='undefined'?CFG.phone:'+61425298365';
  if(sale){
    if(isSold){ok=false;note='This vehicle has been sold / is currently unavailable.'}
    rows=`<div><span>Price</span><span>${fmt(c.price)}</span></div>`;
    msg=`Hi Lanova, I’m interested in the ${c.name}${c.year?' ('+c.year+')':''} listed for ${fmt(c.price)}. Is it still available?`;
  }else{
    if(!okDate){ok=false;note='Choose a valid pickup date and time in the search first.'}
    else if(tk){ok=false;note='This vehicle is currently booked / unavailable.'}
    rows=`<div><span>Weekly rate</span><span>${fmt(weekly)} / week</span></div>`+(okDate?`<div><span>Pickup</span><span>${$('#from').value} at ${lab($('#ptime').value)}</span></div><div class="t"><span>First week rental</span><span>${fmt(weekly)}</span></div>`:'');
    msg=`Hi Lanova, I’d like to book the ${c.name} starting ${$('#from').value} at ${lab($('#ptime').value)} (${fmt(weekly)} / week).`;
  }
  const ctaBtn=sale
    ?(isSold?'<button class="btn" disabled>Sold / Unavailable</button>':`<a class="btn" style="background:#25D366;color:#0B2A17" target="_blank" rel="noopener" href="${waLink(msg)}">Enquire on WhatsApp</a>`)
    :(ok?`<button class="btn" id="proceedBooking">Proceed to Booking</button>`:'<button class="btn" disabled>Booked / Unavailable</button>');
  $('#sheet').innerHTML=`<h2 id="mt">${c.name}</h2>${pic}<p class="specs">${spec}</p><div class="rows">${rows}</div>${note?`<p class="err" role="alert">${note}</p>`:''}<p class="specs">${sale?(isSold?'Browse our other vehicles for similar options.':'Tap below to message us on WhatsApp about this car.'):'Tap below to proceed with your booking request.'}</p><div class="actions"><button class="btn ghost" id="x">Close</button><a class="btn line" href="tel:${PH}">Call now</a>${ctaBtn}</div>`;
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
  if(!hasValidPickup()||TAKEN.has(String(c.id)))return openView(id);
  const weekly=weeklyPrice(c),bond=200,estimate=weekly+bond,retDate=getReturnDate();
  $('#sheet').innerHTML=`<h2 id="mt">Proceed to booking</h2><p class="specs">${esc(c.name)} · Pickup ${$('#from').value} at ${lab($('#ptime').value)}</p>
  <div class="rows"><div><span>Weekly rental (1 week)</span><b>${fmt(weekly)}</b></div><div><span>Refundable bond</span><b>${fmt(bond)}</b></div><div class="t"><span>Estimated initial amount</span><b>${fmt(estimate)}</b></div></div>
  <p class="specs">The bond is refundable after the vehicle is returned and passes inspection, subject to the rental agreement. The final amount and any applicable terms will be confirmed before payment.</p>
  <div class="booking-fields">
  <label>First name <input id="bk_first" autocomplete="given-name" required></label><label>Middle name(s) <input id="bk_middle" autocomplete="additional-name"></label><label>Last name <input id="bk_last" autocomplete="family-name" required></label>
  <label>Phone number <input id="bk_phone" type="tel" autocomplete="tel" required></label><label>Email address <input id="bk_email" type="email" autocomplete="email" required></label>
  <label class="full">Street address <input id="bk_street" autocomplete="street-address" required></label><label>Suburb <input id="bk_suburb" autocomplete="address-level2" required></label><label>State <select id="bk_state" required><option value="">Select state</option><option>Victoria</option><option>New South Wales</option><option>Queensland</option><option>South Australia</option><option>Western Australia</option><option>Tasmania</option><option>ACT</option><option>Northern Territory</option></select></label><label>Postcode <input id="bk_postcode" inputmode="numeric" maxlength="4" autocomplete="postal-code" required></label>
  <label>Driver licence number <input id="bk_dl" required></label>
  <label>Licence Card Number (back of licence) <input id="bk_card" value="P" placeholder="P..." autocomplete="off" required><small class="specs">Victorian driver licence card number (starts with P).</small></label>
  <label class="full">Upload driver's licence (image or PDF) <input id="bk_file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required><small class="specs">Accepted: JPG, PNG, WEBP or PDF. Your licence document is sensitive and must be stored privately.</small></label>
  </div><p class="err" id="err" role="alert"></p><p class="specs">By submitting, you are requesting a booking only. LANOVA must review it and send the rental agreement. No payment link is sent until the contract is signed.</p>
  <div class="actions"><button class="btn ghost" id="x" type="button">Cancel</button><button class="btn sun" id="ok" type="button">Submit booking request</button></div>`;
  $('#modal').classList.add('open');$('#bk_first').focus();$('#x').onclick=close;

  const cardEl=$('#bk_card');
  const keepP=()=>{const rest=cardEl.value.replace(/^p/i,'');cardEl.value='P'+rest;};
  cardEl.addEventListener('input',keepP);
  cardEl.addEventListener('keydown',e=>{if((e.key==='Backspace'||e.key==='Delete')&&cardEl.selectionStart<=1&&cardEl.selectionEnd<=1){e.preventDefault();}});
  cardEl.addEventListener('focus',()=>{if(!cardEl.value.startsWith('P'))keepP();if(cardEl.selectionStart===0)cardEl.setSelectionRange(cardEl.value.length,cardEl.value.length);});

  $('#ok').onclick=async()=>{
    const val=id=>$('#bk_'+id).value.trim(),first=val('first'),last=val('last'),phone=val('phone'),email=val('email'),file=$('#bk_file').files[0],postcode=val('postcode'),cardNumber=val('card');
    if(!first||!last)return $('#err').textContent='Enter your first and last names.';
    if(phone.replace(/\D/g,'').length<8)return $('#err').textContent='Enter a valid phone number.';
    if(!/^\S+@\S+\.\S+$/.test(email))return $('#err').textContent='Enter a valid email address.';
    if(!val('street')||!val('suburb')||!val('state')||!/^\d{4}$/.test(postcode))return $('#err').textContent='Complete your Australian address and 4-digit postcode.';
    if(!val('dl'))return $('#err').textContent='Enter your driver licence number.';
    if(!cardNumber||cardNumber.length<2||!cardNumber.startsWith('P'))return $('#err').textContent='Enter your Victorian driver licence card number starting with P.';
    if(!file||!(/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type))||file.size>8*1024*1024)return $('#err').textContent='Upload a JPG, PNG, WEBP or PDF licence file (maximum 8 MB).';
    if(!DB||!UID)return $('#err').textContent='Online booking is not configured yet. Please contact LANOVA to request this vehicle.';
    const mp=minPickup(),f=$('#from').value,t=$('#ptime').value;if(f<mp.date||(f===mp.date&&t<mp.t))return $('#err').textContent='That pickup time has passed. Choose a later time.';
    const btn=$('#ok');btn.disabled=true;btn.textContent='Submitting…';
    try{
      const ref='LN-'+Math.random().toString(36).slice(2,8).toUpperCase();
      const licensePath=await api.uploadLicence(file,ref);
      const fullName=[first,val('middle'),last].filter(Boolean).join(' ');
      const rec={ref,car:c.name,carId:String(c.id),from:$('#from').value,pickupTime:$('#ptime').value,to:retDate,total:estimate,price:weekly,name:fullName,phone,email,street:val('street'),suburb:val('suburb'),state:val('state'),postcode,dlNumber:val('dl'),cardNumber,licensePath,bond,weeklyRate:weekly,weeks:1,kind:'booking'};
      await saveBooking(rec);
      $('#sheet').innerHTML=`<h2>Booking request received</h2><div class="ref">${ref}</div><p>Thank you, ${esc(fullName)}. Your request for the ${esc(c.name)} has been submitted. It is <b>pending owner review</b> and is not yet confirmed.</p><p class="specs">LANOVA will review your details and email your rental agreement for e-signing. A payment link will only be sent after the contract is signed.</p><div class="actions"><button class="btn" id="d">Done</button></div>`;$('#d').onclick=close;
    }catch(err){btn.disabled=false;btn.textContent='Submit booking request';$('#err').textContent=err&&err.message?`Could not submit: ${err.message}`:'We could not submit the request. Please try again or contact LANOVA.'}
  };
}

function norm(d){const x=d.data()||{};const T=['Economy','SUV','Van','Premium'];
  const imgs=(Array.isArray(x.images)?x.images:[]).filter(u=>typeof u==='string'&&u.startsWith(SUPABASE_URL+'/storage/')).slice(0,10);const cov=typeof x.img==='string'&&x.img.startsWith(SUPABASE_URL+'/storage/')?x.img:'';if(!imgs.length&&cov)imgs.push(cov);
  return {id:d.id,images:imgs,name:String(x.name||'Vehicle').replace(/[<>&"']/g,'').slice(0,60),type:T.includes(x.type)?x.type:'Economy',seats:Math.max(1,+x.seats||5),gear:x.gear==='Manual'?'Manual':'Automatic',price:Math.max(0,+x.price||0),available:x.available!==false,mode:x.mode==='sale'?'sale':'rent',year:Math.max(0,+x.year||0),km:Math.max(0,+x.km||0),fuel:['Petrol','Diesel','Hybrid','Electric'].includes(x.fuel)?x.fuel:'Petrol',img:imgs[0]||''}}

function adminRender(){
  if(!ADMIN)return;
  $('#alist').innerHTML=ALL.length?ALL.map(c=>{
    const isSold=c.mode==='sale'&&(SOLD.has(String(c.id))||!c.available);
    return `<div class="row ${c.available&&!isSold?'':'off'}"><span><b>${c.name}</b> <small>${c.mode==='sale'?'For sale':'For rent'} · ${c.type} · ${c.seats} seats · ${c.gear} · ${fmt(c.price)}${c.mode==='sale'?'':'/week'}${isSold?' · SOLD':(c.available?'':' · hidden')}</small></span><span>${c.mode==='sale'&&!isSold?`<button class="btn ok" data-a="sold" data-id="${esc(c.id)}">Mark as Sold</button> `:''}<button class="btn line" data-a="tog" data-id="${esc(c.id)}">${c.available?'Hide':'Show'}</button> <button class="btn line" data-a="edit" data-id="${esc(c.id)}">Edit</button> <button class="btn line" data-a="del" data-id="${esc(c.id)}">${delArm===c.id?'Click again to delete':'Delete'}</button></span></div>`;
  }).join(''):'<p class="specs">No vehicles yet. Fill in the form above and choose Add vehicle.</p>';
  if(window.admDashboardUpdate)window.admDashboardUpdate();
}

function adminMode(){const s=$('#a_mode').value==='sale';document.querySelectorAll('.adm .saleonly').forEach(e=>e.hidden=!s);document.querySelectorAll('.adm .rentonly2').forEach(e=>e.hidden=s);$('#a_plabel').textContent=s?'Sale price ('+CFG.currency+')':'Price per week ('+CFG.currency+')'}
let photoPreviewUrls=[];
function thumbsDraw(){
  photoPreviewUrls.forEach(u=>URL.revokeObjectURL(u));photoPreviewUrls=[];
  const files=[...($('#a_img')?.files||[])];
  const saved=editImgs.map((u,i)=>`<div class="th${i?'':' cover'}"><img src="${esc(u)}" alt="Saved photo ${i+1}"><div>${i?`<button type="button" class="btn line" data-t="cover" data-i="${i}">Make cover</button> `:'<small>Cover</small> '}<button type="button" class="btn line" data-t="del" data-i="${i}">Remove</button></div></div>`).join('');
  const pending=files.map((f,i)=>{const url=URL.createObjectURL(f);photoPreviewUrls.push(url);return `<div class="th"><img src="${url}" alt="Selected photo ${i+1}"><div><small>New photo ${i+1}</small> <button type="button" class="btn line" data-t="file-del" data-i="${i}">Remove</button></div></div>`}).join('');
  $('#a_thumbs').innerHTML=saved+pending+`<p class="specs" style="width:100%;margin:0">${editImgs.length+files.length} of 10 photos selected${editImgs.length+files.length?' · First photo is the cover':''}</p>`;
}
function clearForm(){editId=null;editImg='';editImgs=[];$('#a_img').value='';thumbsDraw();['a_name','a_price','a_year','a_km'].forEach(i=>$('#'+i).value='');$('#a_seats').value=5;$('#a_save').textContent='Add vehicle';$('#aerr').textContent='';$('#a_mode').value='rent';adminMode()}

const STATUS_LABELS={
  pending:'Pending review',
  approved:'Approved',
  contract_sent:'Contract sent',
  signed:'Contract signed',
  contract_signed:'Contract signed',
  payment_link_sent:'Payment link sent',
  paid:'Payment complete',
  paid_confirmed:'Payment complete',
  confirmed:'Payment complete',
  rented:'Rented / Active',
  inspection_failed:'Inspection failed',
  completed:'Completed',
  cancelled:'Cancelled'
};
function statusBadgeInfo(b){
  const isSale=String(b.kind||'booking').toLowerCase()==='sale';
  const sRaw=String(b.status||'pending').toLowerCase();
  if(isSale)return {cls:'completed',label:'Sold'};
  const cls=(sRaw==='paid_confirmed'||sRaw==='confirmed')?'paid':esc(sRaw);
  const label=esc(STATUS_LABELS[sRaw]||sRaw.replace(/_/g,' '));
  return {cls,label};
}

let BK=[],bkArm=null;
function bookRender(snap){BK=snap.docs.flatMap(d=>Object.values(d.data()||{})).filter(b=>b&&b.ref).sort((a,b)=>(b.at||0)-(a.at||0));bkDraw();if(window.admDashboardUpdate)window.admDashboardUpdate()}

function bkRow(b,hist){
  const kind=String(b.kind||'booking').toLowerCase();
  const enq=kind==='enquiry',isSale=kind==='sale';
  const det=isSale?'Car sale':(enq?'Enquiry · '+esc(b.msg||'No message'):'Pickup '+esc(b.from)+(b.pickupTime?' at '+esc(String(b.pickupTime).slice(0,5)):''));
  const sRaw=String(b.status||'pending').toLowerCase();
  const badge=statusBadgeInfo(b);
  const paidAmt=Number(b.amountPaid||0);
  const refundAmt=Number(b.bondRefundedAmount||0);
  const netAmt=Math.max(0,paidAmt-refundAmt);
  const estAmt=Number(b.total||b.price||0);
  const moneyLabel=paidAmt>0
    ?`Paid: <b>${fmt(paidAmt)}</b>${refundAmt>0?` · Refunded: ${fmt(refundAmt)} · Net: <b>${fmt(netAmt)}</b>`:''}`
    :`Est: <b>${fmt(estAmt)}</b>`;
  const canInspect=!enq&&!isSale&&['approved','contract_sent','signed','contract_signed','payment_link_sent','paid','paid_confirmed','confirmed','rented','inspection_failed'].includes(sRaw);
  const btn=hist
    ? `<button class="btn line" data-b="del" data-id="${esc(b.id)}">${bkArm===b.id?'Click again to delete':'Delete'}</button>`
    : `${sRaw==='pending'&&!enq&&!isSale?`<button class="btn" data-b="approve" data-id="${esc(b.id)}">Approve &amp; send contract</button>`:''} ${canInspect?`<a class="btn line" href="inspection.html?ref=${encodeURIComponent(b.ref)}" target="_blank" rel="noopener">Return inspection</a>`:''} <button class="btn line" data-b="done" data-id="${esc(b.id)}">${enq?'Mark handled':'Mark completed'}</button> <button class="btn line" data-b="cancel" data-id="${esc(b.id)}">${enq?'Dismiss':'Reject / cancel'}</button>`;
  return `<div class="row"><span><b>${esc(b.ref)}</b> · ${esc(b.car)} · <span class="sbadge ${badge.cls}">${badge.label}</span> <small>${det}</small></span><span>${esc(b.name)}${b.phone?` · <a href="tel:${esc(String(b.phone).replace(/\D/g,''))}">${esc(b.phone)}</a>`:''}${b.email?' · '+esc(b.email):''}${b.street?' · '+esc([b.street,b.suburb,b.state,b.postcode].filter(Boolean).join(', ')):''}${b.dlNumber?' · DL: '+esc(b.dlNumber):''}${b.cardNumber?' · Licence Card: '+esc(b.cardNumber):''} · ${moneyLabel} ${b.licencePath?`<button class="btn line" data-b="licence" data-id="${esc(b.id)}">View licence</button>`:''} ${btn}</span></div>`;
}

function bkDraw(){
  const wasOpen=$('#blist details')&&$('#blist details').open;
  const q=($('#bkSearch')?.value||'').trim().toLowerCase();
  const f=($('#bkFilter')?.value)||'all';
  const k=($('#bkKind')?.value)||'all';
  const filtered=BK.filter(b=>{
    const s=String(b.status||'pending').toLowerCase();
    const kind=String(b.kind||'booking').toLowerCase();
    if(k!=='all'&&kind!==k)return false;
    if(f!=='all'&&s!==f)return false;
    if(!q)return true;
    return [b.ref,b.car,b.name,b.email,b.phone,s,kind].some(v=>String(v||'').toLowerCase().includes(q));
  });
  const activeStatuses=['pending','approved','contract_sent','signed','contract_signed','payment_link_sent','paid','paid_confirmed','confirmed','rented','inspection_failed'];
  const act=filtered.filter(b=>activeStatuses.includes(String(b.status||'pending').toLowerCase())),his=filtered.filter(b=>!activeStatuses.includes(String(b.status||'pending').toLowerCase()));
  $('#blist').innerHTML=(act.length?act.map(b=>bkRow(b,false)).join(''):'<p class="specs">No active bookings or enquiries match your filter.</p>')+(his.length?`<details style="margin-top:18px"${wasOpen||f==='completed'||f==='cancelled'||k==='sale'?' open':''}><summary>Completed, sold and cancelled (${his.length})</summary>${his.map(b=>bkRow(b,true)).join('')}<p><button class="btn line" data-b="clear">${bkArm==='all'?'Click again to delete all':'Clear all history'}</button></p></details>`:'');
}

async function shrink(f){
  if(!f||!f.type||!f.type.startsWith('image/'))throw new Error('Please choose a valid vehicle image.');
  let bitmap,objectUrl;
  try{
    if('createImageBitmap' in window) bitmap=await createImageBitmap(f);
    else {objectUrl=URL.createObjectURL(f);bitmap=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('This image format could not be read.'));im.src=objectUrl})}
    const scale=Math.min(1,1600/bitmap.width,1600/bitmap.height),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Image compression is unavailable in this browser.');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    let quality=.82,blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    while(blob&&blob.size>1.8*1024*1024&&quality>.52){quality-=.08;blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality))}
    if(!blob)throw new Error('Could not compress this image. Please try another photo.');
    if(blob.size>2*1024*1024)throw new Error('This photo is unusually large. Please choose a smaller image.');
    return new File([blob],f.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg',lastModified:Date.now()});
  }finally{if(bitmap&&bitmap.close)bitmap.close();if(objectUrl)URL.revokeObjectURL(objectUrl)}
}

function openMarkSold(c){
  $('#sheet').innerHTML=`<h2 id="mt">Mark as Sold: ${esc(c.name)}</h2>
  <p class="specs">This will mark the vehicle as <b>Sold / Unavailable</b> on the public Cars page and record the sale in your dashboard and reports.</p>
  <label>Buyer full name <input id="sl_name" autocomplete="name" required></label>
  <label>Buyer phone <input id="sl_phone" type="tel" autocomplete="tel"></label>
  <label>Buyer email <input id="sl_email" type="email" autocomplete="email"></label>
  <label>Final sale price (${CFG.currency}) <input id="sl_price" type="number" min="0" step="100" value="${+c.price||0}" required></label>
  <p class="err" id="err" role="alert"></p>
  <div class="actions"><button class="btn ghost" id="x" type="button">Cancel</button><button class="btn ok" id="sl_ok" type="button">Confirm Sale</button></div>`;
  $('#modal').classList.add('open');$('#sl_name').focus();$('#x').onclick=close;
  $('#sl_ok').onclick=async()=>{
    const name=$('#sl_name').value.trim(),phone=$('#sl_phone').value.trim(),email=$('#sl_email').value.trim(),price=+$('#sl_price').value;
    if(name.length<2)return $('#err').textContent='Enter the buyer’s full name.';
    if(!(price>0))return $('#err').textContent='Enter a valid sale price.';
    const btn=$('#sl_ok');btn.disabled=true;btn.textContent='Saving…';
    try{
      const ref='SL-'+Math.random().toString(36).slice(2,8).toUpperCase();
      const rec={kind:'sale',status:'completed',ref,car:c.name,carId:String(c.id),price,total:price,amount_paid:price,bond_refunded_amount:0,name,phone,email,at:Date.now()};
      await DB.collection('bookings').add(rec);
      await DB.doc('cars/'+c.id).update({available:false});
      SOLD.add(String(c.id));
      render();
      adminRender();
      close();
    }catch(err){
      btn.disabled=false;btn.textContent='Confirm Sale';
      $('#err').textContent=err&&err.message?err.message:'Could not record sale. Please try again.';
    }
  };
}

function initAdmin(){
  $('#adminLink').hidden=false;$('#adminLinkM').hidden=false;route(false);
  DB.collection('bookings').onSnapshot(snap=>{bookRender(snap);loadTaken()},()=>{});

  const handleBookingClick=async e=>{
    const b=e.target.closest('button[data-b]');if(!b)return;const id=b.dataset.id,a=b.dataset.b;
    try{
      if(a==='licence'){const item=BK.find(x=>x.id===id);if(item&&item.licencePath){const url=await api.licenceUrl(item.licencePath);window.open(url,'_blank','noopener')}return}
      if(a==='approve'){
        b.disabled=true;
        b.textContent='Sending contract…';
        await api.sendContract(id);
        const item=BK.find(x=>x.id===id);
        const cid=item&&(item.carId||item.car_id);
        if(cid)TAKEN.add(String(cid));
        render();
        window._reload_bookings&&window._reload_bookings();
        await loadTaken();
      }
      else if(a==='done'||a==='cancel'){await DB.doc('bookings/'+id).update({status:a==='done'?'completed':'cancelled'});await loadTaken()}
      else if(a==='del'){if(bkArm===id){bkArm=null;await DB.doc('bookings/'+id).delete()}else{bkArm=id;bkDraw()}}
      else if(a==='clear'){if(bkArm==='all'){bkArm=null;for(const x of BK.filter(x=>x.status!=='confirmed'))await DB.doc('bookings/'+x.id).delete()}else{bkArm='all';bkDraw()}}
    }catch(err){
      console.error('Booking action error:',err);
      const msg=err&&err.message?err.message:'That change did not save. Try again.';
      if(a==='approve'){b.disabled=false;b.textContent='Approve & send contract';alert(msg);}
      if($('#aerr'))$('#aerr').textContent=msg;
    }
  };
  $('#blist').addEventListener('click',handleBookingClick);
  $('#admRecent')?.addEventListener('click',handleBookingClick);

  $('#a_img').addEventListener('change',()=>{const files=[...$('#a_img').files];if(editImgs.length+files.length>10){$('#aerr').textContent='You can add up to 10 photos per vehicle.';$('#a_img').value=''}else $('#aerr').textContent='';thumbsDraw()});
  $('#a_thumbs').addEventListener('click',e=>{const b=e.target.closest('button[data-t]');if(!b)return;const i=+b.dataset.i;if(b.dataset.t==='del')editImgs.splice(i,1);else if(b.dataset.t==='cover'){const [u]=editImgs.splice(i,1);editImgs.unshift(u)}else if(b.dataset.t==='file-del'){const dt=new DataTransfer(),files=[...$('#a_img').files];files.forEach((f,k)=>{if(k!==i)dt.items.add(f)});$('#a_img').files=dt.files}thumbsDraw()});
  $('#a_clear').onclick=clearForm;$('#a_mode').onchange=adminMode;adminMode();
  $('#alist').addEventListener('click',async e=>{
    const b=e.target.closest('button[data-a]');if(!b)return;const id=b.dataset.id,c=ALL.find(x=>x.id===id);if(!c)return;
    try{
      if(b.dataset.a==='tog')await DB.doc('cars/'+id).update({available:!c.available});
      else if(b.dataset.a==='sold')return openMarkSold(c);
      else if(b.dataset.a==='edit'){editId=id;editImg=c.img;editImgs=[...(c.images||[])];thumbsDraw();$('#a_mode').value=c.mode;$('#a_year').value=c.year||'';$('#a_km').value=c.km||'';$('#a_fuel').value=c.fuel;adminMode();$('#a_name').value=c.name;$('#a_type').value=c.type;$('#a_seats').value=c.seats;$('#a_gear').value=c.gear;$('#a_price').value=c.price;$('#a_save').textContent='Save changes';$('#a_name').focus()}
      else if(delArm===id){delArm=null;await DB.doc('cars/'+id).delete()}
      else{delArm=id;adminRender()}
    }catch(err){$('#aerr').textContent=err&&err.message?err.message:'That change did not save. Try again.'}
  });
  $('#a_save').onclick=async()=>{
    const name=$('#a_name').value.trim(),price=+$('#a_price').value;
    if(name.length<2)return $('#aerr').textContent='Enter the vehicle name.';
    if(!(price>0))return $('#aerr').textContent='Enter a price per week above 0.';
    $('#a_save').disabled=true;$('#aerr').textContent='';
    try{
      const files=[...$('#a_img').files];const imgs=[...editImgs];
      if(imgs.length+files.length>10)throw new Error('max');
      for(let i=0;i<files.length;i++){
        $('#a_save').textContent=`Compressing photo ${i+1} of ${files.length}…`;
        const compressed=await shrink(files[i]);
        $('#a_save').textContent=`Uploading photo ${i+1} of ${files.length}…`;
        imgs.push(await api.uploadPhoto(compressed));
      }
      const img=imgs[0]||'';
      const data={name,mode:$('#a_mode').value,year:+$('#a_year').value||0,km:+$('#a_km').value||0,fuel:$('#a_fuel').value,type:$('#a_type').value,seats:+$('#a_seats').value||5,gear:$('#a_gear').value,price,img,images:imgs,available:true};
      if(editId){const {available,...rest}=data;await DB.doc('cars/'+editId).update(rest)}else await DB.collection('cars').add(data);
      clearForm();
    }catch(err){
      console.error('Vehicle save/upload error:',err);
      $('#aerr').textContent=err&&err.message==='max'
        ? 'You can add up to 10 photos per vehicle.'
        : (err&&err.message ? err.message : 'Could not save vehicle. Check console for details.');
    }
    $('#a_save').disabled=false;$('#a_save').textContent=editId?'Save changes':'Add vehicle';
  };
}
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
  let lastBump=0;
  const bump=()=>{const n=Date.now();if(n-lastBump<10000)return;lastBump=n;adminLS.set('lanovaAdminLast',n)};
  ['click','keydown','touchstart','scroll','mousemove'].forEach(e=>addEventListener(e,bump,{passive:true}));
  setInterval(check,30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
}
const LOGIN_LIMIT=5,LOGIN_LOCK_MS=15*60*1000;
function loginState(){try{return JSON.parse(localStorage.getItem('lanovaLoginGuard')||'{"attempts":0,"until":0}')}catch(e){return{attempts:0,until:0}}}
function saveLoginState(v){try{localStorage.setItem('lanovaLoginGuard',JSON.stringify(v))}catch(e){}}
function openPasswordReset(){
  $('#sheet').innerHTML=`<h2 id="mt">Set a new admin password</h2><label>New password <input id="newAdminPassword" type="password" autocomplete="new-password" minlength="8"></label><label>Confirm new password <input id="confirmAdminPassword" type="password" autocomplete="new-password" minlength="8"></label><p class="err" id="err" role="alert"></p><div class="actions"><button class="btn sun" id="saveAdminPassword">Update password</button></div>`;
  $('#modal').classList.add('open');$('#newAdminPassword').focus();
  $('#saveAdminPassword').onclick=async()=>{const a=$('#newAdminPassword').value,b=$('#confirmAdminPassword').value;if(a.length<8)return $('#err').textContent='Use at least 8 characters.';if(a!==b)return $('#err').textContent='The passwords do not match.';$('#saveAdminPassword').disabled=true;const {error}=await api.updatePassword(a);if(error){$('#saveAdminPassword').disabled=false;return $('#err').textContent='Could not update the password. The reset link may have expired; request a new one.'}$('#sheet').innerHTML='<h2>Password updated</h2><p>Your admin password has been changed. You can now log in with the new password.</p><div class="actions"><button class="btn" id="resetDone">Continue</button></div>';$('#resetDone').onclick=()=>{close();openLogin()}};
}
function openLogin(){
  $('#sheet').innerHTML=`<h2 id="mt">Owner login</h2><label>Email <input id="le" type="email" autocomplete="username"></label><label>Password <input id="lp" type="password" autocomplete="current-password"></label><p><a href="#" id="forgotAdmin">Forgot password?</a></p><p class="err" id="err" role="alert"></p><div class="actions"><button class="btn ghost" id="x">Cancel</button><button class="btn sun" id="ok">Log in</button></div>`;
  $('#modal').classList.add('open');$('#le').focus();$('#x').onclick=close;
  const guard=loginState(),remaining=Math.max(0,guard.until-Date.now());
  if(remaining>0){$('#ok').disabled=true;$('#err').textContent='Too many failed attempts. Try again in '+Math.ceil(remaining/60000)+' minutes.'}
  $('#forgotAdmin').onclick=async e=>{e.preventDefault();const email=$('#le').value.trim();if(!/^\S+@\S+\.\S+$/.test(email))return $('#err').textContent='Enter your admin email address first.';$('#forgotAdmin').textContent='Sending reset link…';$('#forgotAdmin').style.pointerEvents='none';let error=null;try{({error}=await api.resetPassword(email))}catch(e){error=e}$('#forgotAdmin').textContent='Forgot password?';$('#forgotAdmin').style.pointerEvents='';$('#err').textContent=error?'Could not send the reset email. Check Supabase email and redirect settings.':'If the email is registered, a password-reset link will be sent.'};
  $('#ok').onclick=async()=>{const g=loginState();if(g.until>Date.now())return $('#err').textContent='Too many failed attempts. Please wait before trying again.';$('#ok').disabled=true;$('#err').textContent='Checking login…';const {error}=await api.signIn($('#le').value.trim(),$('#lp').value);if(error){g.attempts=(g.attempts||0)+1;if(g.attempts>=LOGIN_LIMIT){g.attempts=0;g.until=Date.now()+LOGIN_LOCK_MS;saveLoginState(g);$('#err').textContent='Five unsuccessful attempts. Login is paused for 15 minutes.'}else{saveLoginState(g);$('#err').textContent='Wrong email or password. '+(LOGIN_LIMIT-g.attempts)+' attempts remaining.'}$('#ok').disabled=g.until>Date.now();return}saveLoginState({attempts:0,until:0});try{localStorage.setItem('lanovaAdminStart',Date.now());localStorage.setItem('lanovaAdminLast',Date.now())}catch(e){}location.reload()};
}
$('#logout').onclick=async()=>{await api.signOut();adminLS.del('lanovaAdminStart');adminLS.del('lanovaAdminLast');location.reload()};
function checkOwnerHash(){if(location.hash!=='#'+(CFG.ownerHash||'owner'))return;history.replaceState(null,'',location.pathname+location.search+(currentPage==='home'?'':'#'+currentPage));if(ADMIN)location.hash='#admin';else openLogin()}
window.addEventListener('hashchange',checkOwnerHash);
showNotice();
if(typeof sb!=='undefined'&&sb.auth&&sb.auth.onAuthStateChange)sb.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY')openPasswordReset()});
(async()=>{try{
  ADMIN=!!(await api.getSession());if(ADMIN)adminTimers();UID='web';DB=sbDB;
  checkOwnerHash();
  CARS=[];render();
  DB.collection('cars').onSnapshot(sn=>{ALL=sn.docs.map(norm).sort((a,b)=>a.price-b.price);CARS=ALL.filter(c=>c.available);loadTaken();adminRender()},()=>{CARS=DEFAULTS;render()});
  if(typeof sb!=='undefined'&&sb.channel){
    sb.channel('bookings-availability')
      .on('postgres_changes',{event:'*',schema:'public',table:'bookings'},()=>{loadTaken()})
      .subscribe();
  }
  if(ADMIN)initAdmin();
}catch(e){CARS=DEFAULTS;render()}})();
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
const PAGE_TITLES={home:document.title,cars:'Cars | Lanova Pty Ltd',about:'About us | Lanova Pty Ltd',contact:'Contact | Lanova Pty Ltd',admin:'Admin | Lanova Pty Ltd'};
const PAGE_ALIAS={'':'home',top:'home',home:'home',fleet:'cars',cars:'cars',about:'about',contact:'contact',admin:'admin'};
let currentPage='home';
const menuBtn=$('#menuBtn'),mnav=$('#mnav');
function closeMenu(){mnav.hidden=true;menuBtn.setAttribute('aria-expanded','false')}
function route(scrollTop){
  const h=location.hash.replace('#','');
  if(h!==(CFG.ownerHash||'owner'))currentPage=PAGE_ALIAS[h]||'home';
  if(currentPage==='admin'&&!ADMIN)currentPage='home';
  document.querySelectorAll('[data-view]').forEach(el=>{
    const isPublicSection=['home','cars','about','contact'].includes(el.dataset.view);
    el.hidden=currentPage==='home' ? !isPublicSection : el.dataset.view!==currentPage;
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

// ---- Admin Dashboard Tabs, KPIs, Charts & Reports (Rentals + Sales) ----
let _revChart=null,_statChart=null;
function admSwitchTab(name){
  document.querySelectorAll('.adm-tab').forEach(b=>{
    const on=b.dataset.admtab===name;
    b.setAttribute('aria-selected',String(on));
    b.setAttribute('aria-pressed',String(on));
  });
  document.querySelectorAll('.adm-pane').forEach(p=>p.hidden=p.dataset.admpane!==name);
  if(name==='overview'||name==='reports')admDashboardUpdate();
}
document.addEventListener('click',e=>{
  const t=e.target.closest('.adm-tab');if(t)return admSwitchTab(t.dataset.admtab);
  const g=e.target.closest('[data-go-tab]');if(g)return admSwitchTab(g.dataset.goTab);
});

function netEarnedAmount(b, revStatuses){
  const paid = Number(b.amountPaid || 0);
  const refunded = Number(b.bondRefundedAmount || 0);
  const s = String(b.status || '').toLowerCase();
  if (paid > 0) return Math.max(0, paid - refunded);
  if (revStatuses.has(s) && String(b.kind || 'booking').toLowerCase() === 'sale') return Number(b.total || b.price || 0);
  return 0;
}

function getFilteredReport(){
  const kind=($('#repKind')?.value)||'all';
  const range=($('#repRange')?.value)||'all';
  const st=($('#repStatus')?.value)||'all';
  const now=Date.now();
  const startOfMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1).getTime();
  return BK.filter(b=>{
    const bKind=String(b.kind||'booking').toLowerCase();
    if(kind!=='all'&&bKind!==kind)return false;
    const ts=b.at||(b.from?new Date(b.from+'T00:00').getTime():0);
    if(range==='30'&&ts<now-30*864e5)return false;
    if(range==='90'&&ts<now-90*864e5)return false;
    if(range==='month'&&ts<startOfMonth)return false;
    const s=String(b.status||'pending').toLowerCase();
    if(st==='paid_completed'&&!['paid','paid_confirmed','confirmed','rented','completed'].includes(s))return false;
    if(st==='active'&&!['pending','approved','contract_sent','signed','contract_signed','payment_link_sent','paid','paid_confirmed','confirmed','rented','inspection_failed'].includes(s))return false;
    if(st==='pending'&&s!=='pending')return false;
    if(st==='cancelled'&&s!=='cancelled')return false;
    return true;
  });
}

function downloadCsvReport(rows){
  const cols=['Ref','Type','Status','Customer','Phone','Email','Vehicle','Pickup / Sale Date','Pickup Time','Weekly Rate','Estimated Total (AUD)','Amount Paid (AUD)','Bond Refunded (AUD)','Net Earned (AUD)','DL Number'];
  const escCsv=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const revStatuses=new Set(['paid','paid_confirmed','confirmed','rented','completed']);
  const lines=[cols.join(',')];
  rows.forEach(b=>{
    const kind=String(b.kind||'booking').toLowerCase();
    const dateStr=b.from||(b.at?iso(new Date(b.at)):'');
    const paid=Number(b.amountPaid||0);
    const refAmt=Number(b.bondRefundedAmount||0);
    const net=netEarnedAmount(b,revStatuses);
    lines.push([
      b.ref,kind,b.status||'pending',b.name,b.phone,b.email,b.car,
      dateStr,b.pickupTime||'',kind==='sale'?'':(b.weeklyRate||b.price||''),b.total||b.price||0,paid,refAmt,net,b.dlNumber||''
    ].map(escCsv).join(','));
  });
  const blob=new Blob([lines.join('\r\n')],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=`Lanova-Report-${iso(new Date())}.csv`;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function printReport(rows){
  const revStatuses=new Set(['paid','paid_confirmed','confirmed','rented','completed']);
  const total=rows.reduce((s,b)=>s+netEarnedAmount(b,revStatuses),0);
  const trs=rows.map(b=>{
    const badge=statusBadgeInfo(b);
    return `<tr><td>${esc(b.ref)}</td><td>${esc(String(b.kind||'booking').toUpperCase())}</td><td>${esc(b.car)}</td><td>${esc(b.name)}</td><td>${esc(b.from||(b.at?iso(new Date(b.at)):'—'))}</td><td>${badge.label}</td><td style="text-align:right">${fmt(netEarnedAmount(b,revStatuses))}</td></tr>`;
  }).join('');
  const w=window.open('','_blank');
  if(!w)return;
  w.document.write(`<!doctype html><html><head><title>Lanova Report</title><style>body{font-family:Arial,sans-serif;padding:28px;color:#111}h1{margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:18px;font-size:13px}th,td{border:1px solid #d1d5db;padding:8px;text-align:left}th{background:#0F172A;color:#fff}.meta{color:#555;font-size:13px;margin-bottom:16px}.sum{font-weight:bold;font-size:15px;margin-top:14px;text-align:right}</style></head><body><h1>Lanova Pty Ltd — Sales &amp; Rental Report</h1><div class="meta">Generated: ${new Date().toLocaleString('en-AU',{timeZone:TZ})} (Melbourne time) · ${rows.length} record(s)</div><table><thead><tr><th>Ref</th><th>Type</th><th>Vehicle</th><th>Customer</th><th>Date</th><th>Status</th><th style="text-align:right">Net Earned</th></tr></thead><tbody>${trs||'<tr><td colspan="7">No records match the selected filters.</td></tr>'}</tbody></table><div class="sum">Net Earned Total: ${fmt(total)}</div></body></html>`);
  w.document.close();w.focus();setTimeout(()=>w.print(),250);
}

window.admDashboardUpdate=function(){
  if(!ADMIN||!$('#kpiRev'))return;
  const revStatuses=new Set(['paid','paid_confirmed','confirmed','rented','completed']);
  const activeStatuses=new Set(['pending','approved','contract_sent','signed','contract_signed','payment_link_sent','paid','paid_confirmed','confirmed','rented','inspection_failed']);

  const rentRev=BK.filter(b=>String(b.kind||'booking').toLowerCase()==='booking').reduce((s,b)=>s+netEarnedAmount(b,revStatuses),0);
  const saleRows=BK.filter(b=>String(b.kind||'').toLowerCase()==='sale'&&revStatuses.has(String(b.status||'').toLowerCase()));
  const saleRev=saleRows.reduce((s,b)=>s+netEarnedAmount(b,revStatuses),0);
  const totalRev=rentRev+saleRev;

  const activeCount=BK.filter(b=>String(b.kind||'booking').toLowerCase()==='booking'&&activeStatuses.has(String(b.status||'').toLowerCase())).length;
  const pendingCount=BK.filter(b=>String(b.status||'pending').toLowerCase()==='pending').length;
  const rentFleet=ALL.filter(c=>(c.mode||'rent')==='rent');
  const availFleet=rentFleet.filter(c=>c.available&&!TAKEN.has(String(c.id))).length;
  const forSaleCount=ALL.filter(c=>c.mode==='sale'&&c.available&&!SOLD.has(String(c.id))).length;

  $('#kpiRev').textContent=fmt(totalRev);
  if($('#kpiRentRev'))$('#kpiRentRev').textContent=fmt(rentRev);
  if($('#kpiSaleRev'))$('#kpiSaleRev').textContent=fmt(saleRev);
  if($('#kpiSaleCount'))$('#kpiSaleCount').textContent=`${saleRows.length} vehicle${saleRows.length===1?'':'s'} sold`;
  $('#kpiActive').textContent=String(activeCount);
  $('#kpiPending').textContent=String(pendingCount);
  $('#kpiFleet').textContent=`${availFleet} / ${rentFleet.length}`;
  if($('#kpiForSale'))$('#kpiForSale').textContent=String(forSaleCount);

  const rec=$('#admRecent');
  if(rec)rec.innerHTML=BK.slice(0,5).map(b=>bkRow(b,!['pending','approved','contract_sent','signed','contract_signed','payment_link_sent','paid','paid_confirmed','confirmed','rented','inspection_failed'].includes(String(b.status||'pending').toLowerCase()))).join('')||'<p class="specs">No bookings or sales yet.</p>';

  const rRows=getFilteredReport();
  const rTotal=rRows.reduce((s,b)=>s+netEarnedAmount(b,revStatuses),0);
  const rDone=rRows.filter(b=>String(b.status||'').toLowerCase()==='completed').length;
  if($('#repCount'))$('#repCount').textContent=String(rRows.length);
  if($('#repTotal'))$('#repTotal').textContent=fmt(rTotal);
  if($('#repAvg'))$('#repAvg').textContent=fmt(rRows.length?Math.round(rTotal/rRows.length):0);
  if($('#repDone'))$('#repDone').textContent=String(rDone);
  if($('#repPreview')){
    $('#repPreview').innerHTML=rRows.length
      ? `<div style="overflow-x:auto"><table class="rep-table"><thead><tr><th>Ref</th><th>Type</th><th>Vehicle</th><th>Customer</th><th>Date</th><th>Status</th><th style="text-align:right">Net Earned</th></tr></thead><tbody>${rRows.slice(0,50).map(b=>{const badge=statusBadgeInfo(b);return `<tr><td><b>${esc(b.ref)}</b></td><td>${esc(String(b.kind||'booking').toUpperCase())}</td><td>${esc(b.car)}</td><td>${esc(b.name)}</td><td>${esc(b.from||(b.at?iso(new Date(b.at)):'—'))}</td><td><span class="sbadge ${badge.cls}">${badge.label}</span></td><td style="text-align:right">${fmt(netEarnedAmount(b,revStatuses))}</td></tr>`}).join('')}</tbody></table></div>`
      : '<p class="specs">No records match these report filters.</p>';
  }

  if(typeof Chart==='undefined')return;
  const labels=[],rentByMonth=[],saleByMonth=[];
  const now=new Date();
  for(let i=5;i>=0;i--){
    const d=new Date(now.getFullYear(),now.getMonth()-i,1);
    const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    labels.push(d.toLocaleString('en-AU',{month:'short'}));
    const inM=BK.filter(b=>{
      const ts=b.at||(b.from?new Date(b.from+'T00:00').getTime():0);
      if(!ts)return false;
      const bd=new Date(ts);
      return bd.getFullYear()+'-'+String(bd.getMonth()+1).padStart(2,'0')===key;
    });
    rentByMonth.push(inM.filter(b=>String(b.kind||'booking').toLowerCase()==='booking').reduce((s,b)=>s+netEarnedAmount(b,revStatuses),0));
    saleByMonth.push(inM.filter(b=>String(b.kind||'').toLowerCase()==='sale').reduce((s,b)=>s+netEarnedAmount(b,revStatuses),0));
  }
  const rc=$('#chartRevenue');
  if(rc){
    if(_revChart)_revChart.destroy();
    _revChart=new Chart(rc,{type:'bar',data:{labels,datasets:[{label:'Net Rental Earnings (AUD)',data:rentByMonth,backgroundColor:'rgba(37,99,235,.8)',borderRadius:6},{label:'Car Sales Revenue (AUD)',data:saleByMonth,backgroundColor:'rgba(232,177,58,.9)',borderRadius:6}]},options:{responsive:true,maintainAspectRatio:false,scales:{y:{beginAtZero:true,grid:{color:'rgba(148,163,184,.18)'}}},plugins:{legend:{position:'bottom'}}}});
  }
  const sc=$('#chartStatus');
  if(sc){
    const buckets={Pending:0,Contract:0,'Payment link sent':0,'Paid / Active':0,'Completed / Sold':0,Cancelled:0};
    BK.forEach(b=>{
      const s=String(b.status||'pending').toLowerCase();
      if(s==='pending')buckets.Pending++;
      else if(['approved','contract_sent','signed','contract_signed'].includes(s))buckets.Contract++;
      else if(s==='payment_link_sent')buckets['Payment link sent']++;
      else if(['paid','paid_confirmed','confirmed','rented'].includes(s))buckets['Paid / Active']++;
      else if(s==='completed')buckets['Completed / Sold']++;
      else buckets.Cancelled++;
    });
    if(_statChart)_statChart.destroy();
    _statChart=new Chart(sc,{type:'doughnut',data:{labels:Object.keys(buckets),datasets:[{data:Object.values(buckets),backgroundColor:['#E8B13A','#2563EB','#F97316','#16A34A','#64748B','#DC2626'],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,cutout:'64%',plugins:{legend:{position:'bottom'}}}});
  }
};

$('#repKind')?.addEventListener('change',()=>window.admDashboardUpdate());
$('#repRange')?.addEventListener('change',()=>window.admDashboardUpdate());
$('#repStatus')?.addEventListener('change',()=>window.admDashboardUpdate());
$('#repCsvBtn')?.addEventListener('click',()=>downloadCsvReport(getFilteredReport()));
$('#repPrintBtn')?.addEventListener('click',()=>printReport(getFilteredReport()));
$('#quickReportBtn')?.addEventListener('click',()=>{admSwitchTab('reports');downloadCsvReport(getFilteredReport())});
$('#bkKind')?.addEventListener('change',bkDraw);
$('#bkSearch')?.addEventListener('input',bkDraw);
$('#bkFilter')?.addEventListener('change',bkDraw);

// ---- Stripe Payment Return Modals (?paid=REF / ?cancelled=REF) ----
(function checkStripeReturn(){
  const params=new URLSearchParams(location.search);
  const paidRef=params.get('paid');
  const cancelledRef=params.get('cancelled');
  if(!paidRef&&!cancelledRef)return;

  if(paidRef){
    $('#sheet').innerHTML=`<h2 id="mt" style="color:var(--ok)">Payment received... Thank you!</h2>
    <div class="ref">${esc(paidRef)}</div>
    <p>Your booking with <strong>Lanova Pty Ltd</strong> is confirmed.</p>
    <div class="rows">
      <div><span>Status</span><span style="color:var(--ok);font-weight:700">Paid / Confirmed</span></div>
      <div><span>Pickup location</span><span>24 Central Road, Hampton Park</span></div>
      <div><span>Questions?</span><span>${esc(CFG.phoneDisplay||'0425 298 365')}</span></div>
    </div>
    <p class="specs">We have received your payment and will be in touch shortly with any pickup details.</p>
    <div class="actions"><a class="btn line" target="_blank" rel="noopener" href="${waLink(`Hi Lanova, I just completed payment for booking ${paidRef}.`)}">WhatsApp us</a><button class="btn" id="closeStripeModal" type="button">Back to home</button></div>`;
  }else{
    $('#sheet').innerHTML=`<h2 id="mt" style="color:var(--warn)">Payment not completed</h2>
    <p>Your checkout for reference <strong>${esc(cancelledRef)}</strong> was cancelled. No payment has been taken.</p>
    <p class="specs">If you ran into an issue or want to finish your booking, please reach out to us and we’ll be happy to help.</p>
    <div class="actions"><a class="btn line" target="_blank" rel="noopener" href="${waLink(`Hi Lanova, I need help completing payment for booking ${cancelledRef}.`)}">WhatsApp us</a><button class="btn" id="closeStripeModal" type="button">Back to home</button></div>`;
  }
  $('#modal').classList.add('open');
  $('#closeStripeModal').onclick=close;
  history.replaceState(null,'',location.pathname+location.hash);
})();