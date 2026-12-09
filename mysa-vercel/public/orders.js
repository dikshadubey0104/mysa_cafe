const checkout=document.querySelector('#checkout');
const tracker=document.querySelector('#tracker');
const basketButton=document.querySelector('#basket');
const params=new URLSearchParams(location.search);
const test=params.get('order-test');
let config={sold:[],live:false};
let basket=new Map();
let ticket=null, sound=null, readyAlerted=false, wantSound=false;
const money=amount=>'₹'+amount;

const escapeText=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(url,data){
 const response=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
 const value=await response.json();
 if(!response.ok)throw Object.assign(Error(value.error||'Try again.'),{status:response.status});
 return value;
}
function orderAvailable(){
 return !config.paused&&(config.test||config.live&&config.open);
}
let submitting=false;
async function refreshMenu(){
 try{
  const next=await api('/api/menu'+(test?'?test='+encodeURIComponent(test):''));
  const changed=JSON.stringify(next)!==JSON.stringify(config);
  config=next;
  document.querySelector('#hours').textContent=(config.paused?'Orders paused':config.open?'Open now':'Order hours')+' · 11:30 a.m.–10 p.m.';
  document.querySelector('#test-label').hidden=!config.test;
  if(changed){render();updateBasket()}
 }catch{}
}
function orderControl(row,group){
 const id=photoIndex.get(row);
 if(config.sold.includes(id))return '<span class="sold">Sold out</span>';
 if(!(config.test||config.live))return '';
 const options=group==='Pizza'?sizes:group==='Sandwiches'?['Single','Full']:['Pasta','Noodles'].includes(group)?['Veg','Chicken']:row[1].includes('/')?['Half','Full']:[''];
 const prices=(group==='Pizza'?row.slice(2):row[1].split(' / ')).map(Number);
 const name=group==='Pizza'?row[1]+(row[0]==='White sauce & fresh cream'?' (white sauce)':''):row[0];
 return '<div class="add-controls" data-id="'+id+'" data-name="'+escapeText(name)+'" data-pizza="'+(group==='Pizza')+'">'+(options.length>1?'<select aria-label="Choose option">'+options.map((v,i)=>'<option value="'+i+'" data-option="'+escapeText(v)+'" data-price="'+prices[i]+'" '+(group==='Pizza'&&i===size?'selected':'')+'>'+v+' · '+money(prices[i])+'</option>').join('')+'</select>':'<input type="hidden" data-price="'+prices[0]+'" value="0">')+quantityMarkup(id,group==='Pizza'?size:0,name)+'</div>';
}
function quantityMarkup(id,variant,name){
 const qty=basket.get(id+':'+variant)?.qty||0;
 const item=escapeText(name);
 return '<button type="button" data-quantity="1" data-first aria-label="Add '+item+'"'+(qty?' hidden':'')+'>＋ Add</button>'+
  '<div class="quantity-stepper"'+(qty?'':' hidden')+'>'+
  '<button type="button" data-quantity="-1" aria-label="Remove one '+item+'">−</button>'+
  '<output aria-label="'+item+' quantity" aria-live="polite">'+qty+'</output>'+
  '<button type="button" data-quantity="1" aria-label="Add one '+item+'"'+(qty>=20?' disabled':'')+'>+</button></div>';
}
function selectedVariant(card){
 return Number(card.querySelector('select,input').value);
}
function syncQuantity(card){
 const qty=basket.get(card.dataset.id+':'+selectedVariant(card))?.qty||0;
 const add=card.querySelector('[data-first]');
 const stepper=card.querySelector('.quantity-stepper');
 const insideFocus=card.contains(document.activeElement);
 add.hidden=!!qty;
 stepper.hidden=!qty;
 stepper.querySelector('output').textContent=qty;
 const plus=stepper.querySelector('[data-quantity="1"]');
 plus.disabled=qty>=20;
 if(insideFocus&&document.activeElement.closest('[hidden]')&&!plus.disabled)(qty?plus:add).focus({preventScroll:true});
}
const cards=document.querySelector('#results');
cards.addEventListener('change',event=>{
 const card=event.target.closest('.add-controls');
 if(card)syncQuantity(card);
});
cards.addEventListener('click',event=>{
 const button=event.target.closest('[data-quantity]');
 if(!button)return;
 const card=button.closest('.add-controls');
 const input=card.querySelector('select,input'),option=input.selectedOptions?.[0]||input;
 const id=Number(card.dataset.id),variant=selectedVariant(card),key=id+':'+variant;
 const qty=Math.min(20,(basket.get(key)?.qty||0)+Number(button.dataset.quantity));
 if(qty>0)basket.set(key,{id,variant,name:card.dataset.name,option:option.dataset.option,pizza:card.dataset.pizza==='true',price:Number(option.dataset.price),qty});
 else basket.delete(key);
 updateBasket();
});
function updateBasket(){
 document.querySelectorAll('.add-controls').forEach(syncQuantity);
 const entries=[...basket.entries()];
 const subtotal=entries.reduce((n,[,l])=>n+l.qty*l.price,0);
 const pizza=entries.reduce((n,[,l])=>n+(l.pizza?l.qty:0),0);
 const other=entries.reduce((n,[,l])=>n+(l.pizza?0:l.qty),0);
 const packaging=checkout.elements.mode.value==='dine-in'||!entries.length?0:config.packaging==='highest'?pizza?20:10:pizza*20+(config.packaging==='per-item'?other*10:other?10:0);
 basketButton.hidden=!entries.length;
 basketButton.textContent='View basket · '+money(subtotal);
 document.querySelector('#cart-lines').innerHTML=entries.map(([k,l])=>'<div class="cart-line"><span>'+escapeText(l.name)+(l.option?' · '+escapeText(l.option):'')+'<br>'+money(l.price*l.qty)+'</span><div><button type="button" data-key="'+k+'" data-delta="-1" aria-label="Remove one">−</button> '+l.qty+' <button type="button" data-key="'+k+'" data-delta="1" aria-label="Add one">+</button></div></div>').join('');
 document.querySelector('#checkout-total').textContent='Subtotal '+money(subtotal)+(packaging?' · Packaging '+money(packaging):'')+' · Total '+money(subtotal+packaging);
 document.querySelector('#place').disabled=!entries.length||!orderAvailable()||submitting;
 document.querySelector('#order-window').textContent=orderAvailable()?'':config.paused?'Orders are paused. Please check with staff.':'Orders are accepted from 11:30 a.m. to 10 p.m.';
}
basketButton.onclick=()=>document.querySelector('#order-dialog').showModal();
document.querySelector('#cart-lines').onclick=event=>{
 const b=event.target.closest('[data-key]');
 if(!b)return;
 const line=basket.get(b.dataset.key);
 line.qty=Math.min(20,line.qty+Number(b.dataset.delta));
 if(!line.qty)basket.delete(b.dataset.key);
 updateBasket();
};
checkout.elements.mode.onchange=updateBasket;
let submitToken=null;
checkout.onsubmit=async event=>{
 event.preventDefault();
 if(submitting||!orderAvailable())return;
 submitting=true;
 const place=document.querySelector('#place'),error=document.querySelector('#order-error');
 place.disabled=true;error.textContent='';
 try{
  submitToken ||= crypto.randomUUID();
  const order=await api('/api/orders',{...Object.fromEntries(new FormData(checkout)),test,token:submitToken,items:[...basket.values()].map(({id,variant,qty})=>({id,variant,qty}))});
  ticket=submitToken;submitToken=null;readyAlerted=false;wantSound=false;
  document.querySelector('#ready-alert').disabled=false;
  document.querySelector('#alert-status').textContent='Keep this page open to see live updates.';
  checkout.elements.note.value='';
  try{localStorage.setItem('mysa-order',ticket)}catch{}
  const trackingUrl=new URL(location.href);trackingUrl.searchParams.set('ticket',ticket);trackingUrl.hash='tracker';history.replaceState(null,'',trackingUrl);
  basket.clear();updateBasket();document.querySelector('#order-dialog').close();
  displayTicket(order);tracker.scrollIntoView();
 }catch(e){error.textContent=e.message}
 finally{submitting=false;updateBasket()}
};
function displayTicket(order){
 tracker.hidden=false;
 document.querySelector('#ticket-number').textContent='#'+(order.daily_number??order.number);
 document.querySelector('#ticket-reference').textContent='Order ID · MYSA-'+order.number;
 document.querySelector('#ticket-name').textContent=order.name;
 const note=document.querySelector('#ticket-note');
 note.hidden=!order.note;
 note.querySelector('span').textContent=order.note;
 const fulfilled=['ready','complete'].includes(order.status);
 const cancelled=order.status==='cancelled';
 const unpaid=order.payment_state==='unpaid';
 const messages={
  awaiting_payment:'Order sent. Waiting for the café to accept it.',
  placed:'Order sent. Waiting for the café to accept it.',
  assembling:'Order accepted. The kitchen is preparing it.',
  ready:order.mode==='takeaway'?'Order #'+(order.daily_number??order.number)+' is ready for pickup.':'Order #'+(order.daily_number??order.number)+' is ready to serve.',
  complete:'Enjoy your order. Feel free to order more.',
  cancelled:'The café cancelled this order.'
 };
 const message=document.querySelector('#ticket-message');
 const text=messages[order.status]||'';
 if(message.textContent!==text)message.textContent=text;
 document.querySelector('#ticket-total').textContent=order.mode+' · '+money(order.total)+(order.is_test?' · Test order':'');
 const reached=fulfilled?2:order.status==='assembling'?1:0;
 const progress=document.querySelector('#ticket-stages');
 progress.hidden=cancelled;
 progress.innerHTML=['Order sent','Accepted & preparing',order.mode==='takeaway'?'Ready to collect':'Ready to serve'].map((label,i)=>'<li class="'+(i<=reached?'reached':'')+'">'+label+'</li>').join('');
 const payment=document.querySelector('#ticket-payment');
 payment.hidden=cancelled||!fulfilled;
 payment.textContent=order.is_test?'Test order · no payment is due.':order.payment_state==='paid'?'Payment received. Thank you.':order.payment_state==='credit'?'Payment on credit.':unpaid?(order.mode==='takeaway'?'Pay at the counter when you collect.':'Pay at the counter when you’re finished.'):'Speak with staff about payment if needed.';
 document.querySelector('#ready-alert').hidden=cancelled||fulfilled;
 document.querySelector('#alert-status').hidden=cancelled||fulfilled;
 if(wantSound&&fulfilled&&!readyAlerted){readyAlerted=true;playChime(sound);document.title='Order #'+(order.daily_number??order.number)+' is ready · Mysa Café'}
}
function playChime(ctx){
 if(!ctx)return;
 const tone=ctx.createOscillator();const level=ctx.createGain();tone.frequency.value=720;level.gain.value=.075;tone.connect(level);level.connect(ctx.destination);tone.start();tone.stop(ctx.currentTime+.4);
}
document.querySelector('#ready-alert').onclick=async event=>{
 const button=event.currentTarget;
 const status=document.querySelector('#alert-status');
 const Audio=window.AudioContext||window.webkitAudioContext;
 try{if(Audio){sound ||= new Audio();await sound.resume();wantSound=true}}catch{}
 if(!config.pushKey||!('serviceWorker' in navigator)||!('PushManager' in window)){
  status.textContent=/iPhone|iPad/.test(navigator.userAgent)?'On iPhone, tap Share, add Mysa to your Home Screen, then open it from there. Keep this order page open for the ready sound.':'Keep this page open for the ready sound.';
  return;
 }
 try{
  const permission=await Notification.requestPermission();
  if(permission!=='granted')throw Error('Notifications are off. Keep this page open for the ready sound.');
  await navigator.serviceWorker.register('/sw.js');
  const reg=await navigator.serviceWorker.ready;
  const key=config.pushKey.replaceAll('-','+').replaceAll('_','/');
  const bytes=Uint8Array.from(atob(key.padEnd(Math.ceil(key.length/4)*4,'=')),c=>c.charCodeAt(0));
  const subscription=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
  await api('/api/ready-alert',{token:ticket,endpoint:subscription.endpoint});
  status.textContent='Ready alert on.';
  button.disabled=true;
 }catch(error){status.textContent=error.message}
};
document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
try{ticket=params.get('ticket')||localStorage.getItem('mysa-order')}catch{}
let pollingTicket;
async function pollTicket(){
 const current=ticket;
 if(!current||document.hidden||pollingTicket===current)return;
 pollingTicket=current;
 try{
  const order=await api('/api/orders/'+current);
  if(current===ticket)displayTicket(order);
 }catch(error){
  if(current===ticket)document.querySelector('#ticket-message').textContent=error.status===404?'This order link is unavailable. Check with staff if you already placed the order.':'Reconnecting to live order updates…';
 }finally{if(pollingTicket===current)pollingTicket=null}
}
document.addEventListener('visibilitychange',pollTicket);
window.addEventListener('online',pollTicket);
render();refreshMenu();pollTicket();
setInterval(refreshMenu,12000);
setInterval(pollTicket,2500);
