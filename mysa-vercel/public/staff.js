const login=document.querySelector('#login'),panel=document.querySelector('#staff-panel'),queue=document.querySelector('#queue');
const feedback=document.querySelector('#staff-error'),stock=document.querySelector('#stock'),filter=document.querySelector('#stock-search');
const dateInput=document.querySelector('#report-date'),creditDialog=document.querySelector('#credit-dialog'),creditForm=document.querySelector('#credit-form');
const items=Object.entries(menu).flatMap(([group,rows])=>rows.map(r=>({group,name:group==='Pizza'?r[1]:r[0],label:group==='Pizza'?r[1]+' · '+r[0]:r[0]+' · '+group})));
const catalog=items.map(item=>item.label);
const escapeText=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>'₹'+Number(value).toLocaleString('en-IN');
let key=sessionStorage.getItem('mysa-staff')||'',state,seenOrders=null,audio=null,view='orders',report,creditNumber,reportRequest=0,deleted=[];
const stageByStatus={placed:0,awaiting_payment:0,assembling:1,ready:2,complete:3};
function orderProgress(order){
 const takeaway=order.mode==='takeaway';
 const stage=stageByStatus[order.status];
 if(order.deleted_at)return '<div class="order-state state-closed">Deleted</div>';
 if(order.status==='cancelled')return '<div class="order-state state-closed">Cancelled</div>';
 const labels=['New order','Accepted · Preparing',takeaway?'Ready for pickup':'Ready to serve',takeaway?'Collected':'Served'];
 const steps=['New','Preparing','Ready',takeaway?'Collected':'Served'];
 return '<div class="order-state state-'+stage+'">'+labels[stage]+'</div>'+
  '<ol class="order-progress" aria-label="Order progress">'+steps.map((label,index)=>
   '<li class="'+(index<stage?'done':index===stage?'current':'pending')+'"'+(index===stage?' aria-current="step"':'')+
   '><span aria-hidden="true">'+(index<stage?'✓':index+1)+'</span>'+label+'</li>').join('')+'</ol>';
}
const payments={paid:'Paid',credit:'On credit',unpaid:'Payment due',legacy:'Previous payment unrecorded'};
async function call(data,reportDate,endpoint){
 const url=endpoint || (reportDate==='deleted'?'/api/staff/deleted':reportDate?'/api/staff/report?date='+encodeURIComponent(reportDate):'/api/staff');
 const response=await fetch(url,{method:data?'POST':'GET',headers:{'X-Mysa-Staff-Key':key,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
 const value=await response.json();
 if(!response.ok)throw Error(value.error);
 return value;
}
function stockList(){
 const term=filter.value.trim().toLowerCase();
 stock.innerHTML=catalog.map((name,id)=>name.toLowerCase().includes(term)?'<div class="cart-line"><span>'+escapeText(name)+'</span><button data-item="'+id+'">'+(state.config.sold.includes(id)?'Restore availability':'Mark sold out')+'</button></div>':'').join('');
}
function orderButton(order,action,label){
 return '<button type="button" class="order-action-'+action+'" data-order="'+order.number+'" data-action="'+action+'">'+label+'</button>';
}
const orderTime=new Intl.DateTimeFormat('en-IN',{
 timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true
});
const orderReference=order=>'MYSA-'+order.number;
const orderLabel=order=>'#'+(order.daily_number??order.number);
function orderCard(order){
 const total=order.subtotal+order.packaging;
 const next={placed:'Accept & start preparing',awaiting_payment:'Accept & start preparing',assembling:'Mark ready',ready:order.mode==='takeaway'?'Mark collected':'Mark served'}[order.status];
 const cancel=next&&(order.payment_state==='unpaid'||order.payment_state==='legacy'&&order.status==='awaiting_payment');
 const settle=order.status==='complete'&&order.payment_state!=='paid';
 const actions=order.deleted_at?orderButton(order,'restore','Restore order'):(next?orderButton(order,'advance',next):'')+(cancel?orderButton(order,'cancel','Cancel order'):'')+
  (settle?orderButton(order,'paid','Record payment')+orderButton(order,'credit',order.credit_due?'Edit credit due date':'Save as credit'):'')+orderButton(order,'delete','Delete order');
 const due=order.payment_state==='credit'?' · Due '+escapeText(order.credit_due):'';
 const isNew=!order.deleted_at&&stageByStatus[order.status]===0;
 return '<article class="staff-order'+(isNew?' staff-order-new':'')+'"><h3>'+escapeText(order.name)+(order.is_test?' · Test':'')+'</h3>'+
  '<p class="order-meta"><strong>Order '+orderLabel(order)+'</strong> · '+(order.mode==='takeaway'?'Takeaway':'Dine-in')+' · '+money(total)+'</p>'+
  orderProgress(order)+
  '<p>Order ID · '+orderReference(order)+'</p><p>Placed '+orderTime.format(order.created_at)+' IST</p>'+
  (order.status==='cancelled'?'':'<p>'+payments[order.payment_state]+due+'</p>')+
  '<ul>'+JSON.parse(order.lines).map(l=>'<li>'+l.qty+' × '+escapeText(l.name)+((l.category||(items[l.id]?.name===l.name||l.pizza?items[l.id]?.group:''))?' · '+escapeText(l.category||items[l.id]?.group):'')+(l.option?' · '+escapeText(l.option):'')+'</li>').join('')+'</ul>'+
  (order.mobile?'<p>Mobile '+escapeText(order.mobile)+'</p>':'')+(order.note?'<p>Kitchen note · '+escapeText(order.note)+'</p>':'')+
  (actions?'<div class="staff-actions">'+actions+'</div>':'')+'</article>';
}
function updateCards(element,orders,empty){
 const html=orders.map(orderCard).join('')||'<p>'+empty+'</p>';
 if(element.dataset.last!==html){element.innerHTML=html;element.dataset.last=html}
}
function reportTable(caption,heads,rows){
 return '<div class="report-table"><table><caption>'+caption+'</caption><thead><tr>'+heads.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+
  (rows.length?'':'<tr><td colspan="'+heads.length+'">No records for this date.</td></tr>')+'</tbody></table></div>';
}
function salesChart(totals){
 const max=Math.max(1,...totals.flatMap(day=>[day.sales,day.received]));
 const dateLabel=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
 const rows=totals.map(day=>{
  const date=dateLabel.format(new Date(day.date+'T00:00:00Z'));
  const bars=[['received','Money received',day.received],['served','Served order value',day.sales]].map(([kind,label,value])=>
   '<div class="sales-series"><meter class="'+kind+'" min="0" max="'+max+'" value="'+value+'" aria-label="'+label+' for '+date+'"></meter><span>'+money(value)+'</span></div>'
  ).join('');
  return '<div class="sales-day"><time datetime="'+day.date+'">'+date+'</time><div>'+bars+'</div></div>';
 }).join('');
 return '<section class="sales-chart" aria-label="Seven-day sales chart"><h3>Seven-day sales</h3><p class="sales-legend"><span>Money received</span><span>Served order value</span></p>'+rows+'</section>';
}
async function loadReport(){
 const id=++reportRequest;
 if(view==='deleted'){
  try{
   const data=await call(null,'deleted');
   if(id!==reportRequest)return;
   deleted=data.orders;
   updateCards(document.querySelector('#deleted-list'),deleted,'No deleted orders.');
  }catch(error){if(id===reportRequest)feedback.textContent=error.message}
  return;
 }
 const date=view==='credit'?state.today:dateInput.value;
 if(!date)return;
 try{
  const data=await call(null,date);
  if(id!==reportRequest)return;
  report=data;
  document.querySelector('#credit-outstanding').textContent=money(data.credits.reduce((sum,o)=>sum+o.subtotal+o.packaging,0))+' outstanding across '+data.credits.length+' orders';
  updateCards(document.querySelector('#credit-list'),data.credits,'No open credit orders.');
  if(view!=='report')return;
  const day=data.totals.at(-1);
  document.querySelector('#daily-metrics').innerHTML=[['Money received',money(day.received)],['Served order value',money(day.sales)],['Orders served',data.served],['Orders cancelled',data.cancelled]].map(([label,v])=>'<div><span>'+label+'</span><strong>'+v+'</strong></div>').join('');
  document.querySelector('#report-tables').innerHTML=
   salesChart(data.totals)+'<details><summary>View daily figures as a table</summary>'+
   reportTable('Last seven days',['Date','Served order value','Money received'],data.totals.map(d=>[escapeText(d.date),money(d.sales),money(d.received)]))+'</details>'+
   reportTable('Bestsellers for '+escapeText(data.date),['Dish','Units','Orders'],data.top.map(r=>[escapeText(r.name),r.units,r.orders]))+
   reportTable('Payments recorded on '+escapeText(data.date),['Order','Order ID','Guest','Received'],data.payments.map(r=>[orderLabel(r),orderReference(r),escapeText(r.name),money(r.total)]));
  updateCards(document.querySelector('#history-list'),data.history,'No orders were placed on this date.');
 }catch(error){if(id===reportRequest)feedback.textContent=error.message}
}
let refreshing=null, mutating=false;
function refresh(){
 if(!key)return;
 return refreshing ||= fetchQueue().finally(()=>{refreshing=null});
}
async function fetchQueue(){
 try{
  const previousDay=state?.today;
  state=await call();feedback.textContent='';login.hidden=true;panel.hidden=false;
  const newOrders=state.orders.filter(o=>stageByStatus[o.status]===0);
  if(seenOrders&&newOrders.some(o=>!seenOrders.has(o.number)))playOrderSound();
  seenOrders ??= new Set();
  newOrders.forEach(o=>seenOrders.add(o.number));
  document.querySelector('#pause').textContent=state.config.paused?'Resume orders':'Pause orders';
  document.querySelector('#mode').textContent=state.config.live?'Live orders · 11:30 a.m.–10 p.m. IST':'Test mode · sample orders only.';
  dateInput.max=state.today;
  if(!dateInput.value||dateInput.value===previousDay)dateInput.value=state.today;
  const queueOrders=[...newOrders,...state.orders.filter(o=>stageByStatus[o.status]!==0)];
  updateCards(queue,queueOrders,'New orders and unpaid served orders will appear here.');
  const sold=JSON.stringify(state.config.sold);
  if(stock.dataset.last!==sold){stock.dataset.last=sold;stockList()}
 }catch(e){feedback.textContent=e.message;if(panel.hidden)sessionStorage.removeItem('mysa-staff')}
}
login.onsubmit=async e=>{e.preventDefault();key=login.elements.key.value.trim();await refresh();if(!panel.hidden){sessionStorage.setItem('mysa-staff',key);login.reset()}};
async function act(data){
 if(mutating)return;
 mutating=true;
 try{
  await refreshing;
  await call(data);
 }finally{
  await refresh();
  mutating=false;
 }
 if(view!=='orders')await loadReport();
}
async function run(data){try{await act(data)}catch(e){feedback.textContent=e.message}}
panel.onclick=e=>{
 const tab=e.target.closest('[data-view]');
 if(tab){
  view=tab.dataset.view;
  panel.querySelectorAll('[data-view]').forEach(b=>{b.setAttribute('aria-pressed',String(b===tab));document.querySelector('#'+b.dataset.view+'-view').hidden=b!==tab});
  if(view!=='orders')loadReport();
  return;
 }
 const b=e.target.closest('[data-order]');
 if(!b)return;
 const number=Number(b.dataset.order);
 const order=[...state.orders,...(report?.history||[]),...(report?.credits||[]),...deleted].find(o=>o.number===number);
 if(!order)return;
 const action=b.dataset.action;
 if(action==='credit'){
  creditNumber=number;
  creditForm.elements.due.min=state.today;
  const nextWeek=new Date(Date.parse(state.today+'T12:00:00Z')+7*86400000).toISOString().slice(0,10);
  creditForm.elements.due.value=order.credit_due>=state.today?order.credit_due:nextWeek;
  document.querySelector('#credit-order').textContent=orderLabel(order)+' · '+order.name+' · '+money(order.subtotal+order.packaging);
  document.querySelector('#credit-error').textContent='';
  creditDialog.showModal();
 }else if(action==='delete'){
  if(confirm('Delete order '+orderLabel(order)+'? It will be excluded from sales and credit totals.'))run({action,number});
 }else if(action==='restore'){
  run({action,number});
 }else if(action==='advance'||confirm(action==='cancel'?'Cancel order '+orderLabel(order)+'?':'Record '+money(order.subtotal+order.packaging)+' received for order '+orderLabel(order)+'?')){
  run({action,number,status:order.status});
 }
};
creditForm.onsubmit=async e=>{
 e.preventDefault();
 const btn=creditForm.querySelector('[type=submit]');
 btn.disabled=true;
 try{await act({action:'credit',number:creditNumber,due:creditForm.elements.due.value});creditDialog.close()}
 catch(err){document.querySelector('#credit-error').textContent=err.message}
 finally{btn.disabled=false}
};
document.querySelector('#credit-close').onclick=()=>creditDialog.close();
dateInput.onchange=loadReport;
stock.onclick=e=>{const b=e.target.closest('[data-item]');if(b){const item=Number(b.dataset.item);run({action:'stock',item,sold:!state.config.sold.includes(item)})}};
filter.oninput=stockList;
document.querySelector('#pause').onclick=()=>run({action:'pause',paused:!state.config.paused});
document.querySelector('#logout').onclick=()=>{sessionStorage.removeItem('mysa-staff');location.reload()};
function playOrderSound(){
 if(audio?.state!=='running')return;
 const tone=audio.createOscillator(),volume=audio.createGain();
 volume.gain.value=.11;tone.frequency.value=650;
 tone.connect(volume);volume.connect(audio.destination);tone.start();tone.stop(audio.currentTime+.55);
}
document.querySelector('#sound').onclick=async e=>{
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;
  audio ||= new Audio();
  await audio.resume();
  playOrderSound();
  e.target.textContent='Dashboard sound on';
 }catch{feedback.textContent='Enable background alerts for phone notifications.'}
};
function refreshVisible(){
 if(!document.hidden&&!mutating)refresh();
}
refreshVisible();
document.addEventListener('visibilitychange',refreshVisible);
window.addEventListener('online',refreshVisible);
setInterval(refreshVisible,3000);
setInterval(()=>{if(state&&!document.hidden&&!mutating&&view!=='orders')loadReport()},15000);

const pushStatus=document.querySelector('#staff-push-status');
const pushButtons=document.querySelectorAll('[id^="staff-push-"]:is(button)');
for(const button of pushButtons)button.onclick=async()=>{
 const action=button.id.slice('staff-push-'.length);
 let subscription;
 for(const control of pushButtons)control.disabled=true;
 try{
  if(!state?.staffPushKey)throw Error('Background alerts are unavailable on this deployment.');
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('Open this dashboard in Chrome on Android to enable alerts.');
  if(action==='enable'&&await Notification.requestPermission()!=='granted')throw Error('Allow site and Chrome notifications in your phone settings, then try again.');
  const registration=await navigator.serviceWorker.register('/staff-sw.js',{scope:'/staff'});
  if(!registration.active){
   const worker=registration.installing||registration.waiting;
   if(worker)await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Refresh the dashboard and try again.')),10000);
    const activated=()=>{
     if(worker.state==='activated'){clearTimeout(timer);resolve()}
     if(worker.state==='redundant'){clearTimeout(timer);reject(Error('Refresh the dashboard and try again.'))}
    };
    worker.addEventListener('statechange',activated);
    activated();
   });
  }
  subscription=await registration.pushManager.getSubscription();
  if(action==='enable'&&!subscription){
   const bytes=Uint8Array.from(atob(state.staffPushKey.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
   subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
  }
  if(!subscription)throw Error('Enable background alerts on this phone first.');
  await call({action,endpoint:subscription.endpoint},null,'/api/staff/push');
  if(action==='disable')await subscription.unsubscribe();
  pushStatus.textContent={enable:'Background alerts are on for this phone.',test:'Test alert sent. Check your notifications.',disable:'Background alerts are off for this phone.'}[action];
 }catch(error){pushStatus.textContent=error.message}
 finally{for(const control of pushButtons)control.disabled=false}
};
