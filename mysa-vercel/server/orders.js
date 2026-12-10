import { ledgerRoute } from './ledger.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
const menu=JSON.parse(readFileSync(new URL('../public/data.js',import.meta.url),'utf8').trim().replace(/^const menu=/,'').replace(/;$/,''));
const catalog=Object.entries(menu).flatMap(([category,rows])=>rows.map(row=>{
 const pizza=category==='Pizza';
 const options=pizza?['8″ thick crust','10″ thick crust','9″ thin crust','11″ thin crust']:
 category==='Sandwiches'?['Single','Full']:['Pasta','Noodles'].includes(category)?['Veg','Chicken']:row[1].includes('/')?['Half','Full']:[''];
 return {category,name:pizza?row[1]+(row[0]==='White sauce & fresh cream'?' (white sauce)':''):row[0],pizza,options,prices:(pizza?row.slice(2):row[1].split(' / ')).map(Number)};
}));
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(message,status=400)=>json({error:message},status);
const offset=330*60_000;
const day=86_400_000;
const indiaDate=(time=Date.now())=>new Date(time+offset).toISOString().slice(0,10);
function dateStart(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
 const start=Date.parse(value+'T00:00:00+05:30');
 return Number.isFinite(start)&&indiaDate(start)===value?start:NaN;
}
// Orders keep their database ID. The daily number includes cancelled and deleted
// orders so an issued number is never reused, and separates test from live orders.
const dayStart='(orders.created_at - ((orders.created_at + '+offset+') % '+day+'))';
const dailyNumber='(SELECT COUNT(*)::integer FROM orders AS earlier WHERE earlier.created_at >= '+dayStart+
 ' AND earlier.created_at < '+dayStart+' + '+day+' AND earlier.is_test=orders.is_test AND earlier.number<=orders.number) AS daily_number';
const staffFields='number,name,mobile,note,mode,payment,lines,subtotal,packaging,status,created_at,is_test,payment_state,paid_at,credit_due,deleted_at,'+dailyNumber;
function withinHours(){
 const time=new Date(Date.now()+offset);
 const minutes=time.getUTCHours()*60+time.getUTCMinutes();
 return minutes>=690&&minutes<1320;
}
async function authenticated(request,env){
 if(!env.STAFF_KEY)return false;
 const secret=request.headers.get('X-Mysa-Staff-Key')||request.headers.get('Authorization')?.replace(/^Bearer /,'')||'';
 const a=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret)));
 const b=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.STAFF_KEY)));
 return timingSafeEqual(a,b);
}
async function options(db,env){
 const row=await db.prepare("SELECT ARRAY(SELECT item FROM sold_out ORDER BY item) AS sold, (SELECT value FROM settings WHERE key='paused') AS paused").first();
 return {sold:row.sold,paused:row.paused==='1',open:withinHours(),live:env.ORDER_MODE==='live',pushKey:env.PUSH_PRIVATE&&env.PUSH_SUBJECT?env.PUSH_PUBLIC||null:null,packaging:env.PACKAGING_RULE||'order-plus-pizza'};
}
function receipt(row){
 const {number,daily_number,name,note,mode,payment,status,subtotal,packaging,is_test,payment_state}=row;
 return {number,daily_number,name,note,mode,payment,status,subtotal,packaging,is_test,payment_state,total:subtotal+packaging};
}
const encode64=value=>btoa(String.fromCharCode(...value)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const encodeJson=data=>encode64(new TextEncoder().encode(JSON.stringify(data)));
function pushEndpoint(value){
 try{
  const url=new URL(value);
  const host=url.hostname;
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&value.length<=2000&&
   (host==='fcm.googleapis.com'||host.endsWith('.push.apple.com')||host.endsWith('.push.services.mozilla.com')||host==='updates.push.services.mozilla.com'||host.endsWith('.notify.windows.com'));
 }catch{return false}
}
async function sendReady(env,db,token){
 if(!env.PUSH_PRIVATE||!env.PUSH_PUBLIC||!env.PUSH_SUBJECT)return;
 const {results}=await db.prepare('SELECT endpoint FROM ready_push WHERE order_token=? LIMIT 8').bind(token).all();
 await Promise.allSettled(results.map(async ({endpoint})=>{
  const result=await sendPush(endpoint,env.PUSH_PRIVATE,env.PUSH_PUBLIC,env.PUSH_SUBJECT);
  if(result.ok||result.status===404||result.status===410)await db.prepare('DELETE FROM ready_push WHERE order_token=? AND endpoint=?').bind(token,endpoint).run();
 }));
}
async function sendPush(endpoint,privateKey,publicKey,subject){
 const key=await crypto.subtle.importKey('jwk',JSON.parse(privateKey),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const claim=encodeJson({typ:'JWT',alg:'ES256'})+'.'+encodeJson({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:subject});
 const signature=encode64(new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(claim))));
 return fetch(endpoint,{method:'POST',headers:{Authorization:'vapid t='+claim+'.'+signature+', k='+publicKey,TTL:'120',Urgency:'high'},redirect:'error',signal:AbortSignal.timeout(7000)});
}
const staffPushKey=env=>env.STAFF_PUSH_PRIVATE&&env.STAFF_PUSH_PUBLIC||null;
async function deliverStaffPush(db,env,key,endpoint){
 const result=await sendPush(endpoint,env.STAFF_PUSH_PRIVATE,env.STAFF_PUSH_PUBLIC,'https://mysacafe.vercel.app');
 if(result.status===404||result.status===410)await db.prepare('DELETE FROM settings WHERE key=? AND value=?').bind(key,endpoint).run();
 if(!result.ok&&result.status!==404&&result.status!==410)console.warn('Staff push provider rejected alert:',result.status);
 return result.ok;
}
async function notifyStaff(db,env){
 const {results}=await db.prepare("SELECT key,value FROM settings WHERE key LIKE 'staff-push:%'").all();
 await Promise.allSettled(results.map(({key,value})=>deliverStaffPush(db,env,key,value)));
}
async function staffReport(db,date){
 const start=dateStart(date);
 if(!Number.isFinite(start))return fail('Choose a valid report date.');
 const end=start+day;
 const weekStart=start-6*day;
 const [history, trend, paid, credits]=await db.batch([
  db.prepare('SELECT '+staffFields+' FROM orders WHERE deleted_at IS NULL AND is_test=0 AND created_at>=? AND created_at<? ORDER BY number DESC').bind(start,end),
  db.prepare("SELECT created_at,subtotal+packaging AS total FROM orders WHERE deleted_at IS NULL AND is_test=0 AND status='complete' AND created_at>=? AND created_at<?").bind(weekStart,end),
  db.prepare("SELECT number,name,paid_at,subtotal+packaging AS total,"+dailyNumber+" FROM orders WHERE deleted_at IS NULL AND is_test=0 AND payment_state='paid' AND paid_at>=? AND paid_at<? ORDER BY paid_at DESC").bind(weekStart,end),
  db.prepare("SELECT "+staffFields+" FROM orders WHERE deleted_at IS NULL AND is_test=0 AND payment_state='credit' AND status!='cancelled' ORDER BY credit_due,number").bind()
 ]);
 const totals=Array.from({length:7},(_,i)=>({date:indiaDate(weekStart+i*day),sales:0,received:0}));
 for(const row of trend.results)totals[Math.floor((row.created_at-weekStart)/day)].sales+=row.total;
 for(const row of paid.results)totals[Math.floor((row.paid_at-weekStart)/day)].received+=row.total;
 const top=new Map();
 const dayOrders=history.results;
 for(const order of dayOrders.filter(row=>row.status==='complete')){
  const seen=new Set();
  for(const line of JSON.parse(order.lines)){
   const item=catalog[line.id];
   const label=item?item.category+' · '+item.name:line.name;
   const entry=top.get(line.id)||{name:label,units:0,orders:0};
   entry.units+=line.qty;
   if(!seen.has(line.id))entry.orders++;
   seen.add(line.id);
   top.set(line.id,entry);
  }
 }
 return json({date,today:indiaDate(),totals,
  history:dayOrders,credits:credits.results,
  payments:paid.results.filter(row=>row.paid_at>=start),
  served:dayOrders.filter(row=>row.status==='complete').length,
  cancelled:dayOrders.filter(row=>row.status==='cancelled').length,
  top:[...top.values()].sort((a,b)=>b.units-a.units||b.orders-a.orders||a.name.localeCompare(b.name)).slice(0,10)});
}
async function changeOrder(db,env,ctx,body){
 const {action,number}=body;
 if(!Number.isInteger(number)||number<1)return fail('Choose an order.');
 const row=await db.prepare('SELECT status,mode,token,payment_state FROM orders WHERE number=? AND deleted_at IS NULL').bind(number).first();
 if(!row)return fail('Order not found.',404);
 let r;
 if(action==='advance'){
  const next={awaiting_payment:'assembling',placed:'assembling',assembling:'ready',ready:'complete'}[row.status];
  if(!next||row.status!==body.status)return fail('This order changed. Refresh and review it.',409);
  r=await db.prepare('UPDATE orders SET status=? WHERE number=? AND deleted_at IS NULL AND status=?').bind(next,number,row.status).run();
  if(r.meta.changes&&next==='ready')ctx.waitUntil(sendReady(env,db,row.token));
 }else if(action==='cancel'){
  r=await db.prepare("UPDATE orders SET status='cancelled' WHERE number=? AND deleted_at IS NULL AND status=? AND status IN ('placed','awaiting_payment','assembling','ready') AND (payment_state='unpaid' OR (payment_state='legacy' AND status='awaiting_payment'))").bind(number,body.status).run();
 }else if(action==='credit'){
  if(!Number.isFinite(dateStart(body.due))||body.due<indiaDate())return fail('Choose today or a future credit due date.');
  r=await db.prepare("UPDATE orders SET payment_state='credit', credit_due=? WHERE number=? AND deleted_at IS NULL AND status='complete' AND payment_state IN ('unpaid','credit','legacy')").bind(body.due,number).run();
 }else if(action==='paid'){
  r=await db.prepare("UPDATE orders SET payment_state='paid', paid_at=? WHERE number=? AND deleted_at IS NULL AND status='complete' AND payment_state IN ('unpaid','credit','legacy')").bind(Date.now(),number).run();
 }
 return r?.meta.changes?json({ok:true}):fail('This order changed or the action is no longer available.',409);
}
async function api(request,env,path,ctx){
 const db=env.DB;
 if(path==='/api/ready-alert'&&request.method==='POST'){
  const {token,endpoint}=await request.json();
  if(!env.PUSH_PUBLIC||!pushEndpoint(endpoint)||!token)return fail('Push alerts are unavailable on this device.');
  const order=await db.prepare('SELECT status FROM orders WHERE token=? AND deleted_at IS NULL').bind(token).first();
  if(!order||['ready','complete','cancelled'].includes(order.status))return fail('Your order is already ready or closed.',409);
  await db.prepare('INSERT INTO ready_push(order_token,endpoint) SELECT ?,? WHERE (SELECT COUNT(*) FROM ready_push WHERE order_token=?)<8 ON CONFLICT DO NOTHING').bind(token,endpoint,token).run();
  return json({ok:true});
 }
 if(path==='/api/menu'&&request.method==='GET'){
  const config=await options(db,env);
  return json({...config,test:!!env.ORDER_TEST_CODE&&new URL(request.url).searchParams.get('test')===env.ORDER_TEST_CODE});
 }
 if(path.startsWith('/api/staff')){
  if(!await authenticated(request,env))return fail('Enter the staff access key.',401);
  if(path==='/api/staff/ledger')return await ledgerRoute(request,db,env.MYSA_LEDGER_REGULARS);
  if(path==='/api/staff/push'&&request.method==='POST'){
   if(!staffPushKey(env))return fail('Background alerts are unavailable.',503);
   const {action,endpoint}=await request.json();
   if(typeof endpoint!=='string'||!pushEndpoint(endpoint))return fail('This device could not register for alerts.');
   const key='staff-push:'+createHash('sha256').update(endpoint).digest('hex');
   if(action==='disable'){
    await db.prepare('DELETE FROM settings WHERE key=?').bind(key).run();
    return json({ok:true});
   }
   if(action==='enable'){
    await db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key,endpoint).run();
    return json({ok:true});
   }
   if(action==='test'){
    const row=await db.prepare('SELECT value FROM settings WHERE key=?').bind(key).first();
    if(!row)return fail('Enable background alerts on this phone first.');
    if(!await deliverStaffPush(db,env,key,row.value))return fail('Test alert could not be sent. Turn alerts off and enable them again.',502);
    return json({ok:true});
   }
   return fail('Choose an alert action.');
  }
  if(path==='/api/staff/report'&&request.method==='GET')return staffReport(db,new URL(request.url).searchParams.get('date')||indiaDate());
  if(path==='/api/staff/deleted'&&request.method==='GET'){
   const {results}=await db.prepare('SELECT '+staffFields+' FROM orders WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,number DESC LIMIT 100').all();
   return json({orders:results});
  }
  if(path!=='/api/staff')return fail('Page not found.',404);
  if(request.method==='GET'){
   const [orders,config]=await Promise.all([
    db.prepare("SELECT "+staffFields+" FROM orders WHERE deleted_at IS NULL AND (status NOT IN ('cancelled','complete') OR (status='complete' AND payment_state='unpaid')) ORDER BY created_at DESC,number DESC").all(),
    options(db,env)
   ]);
   return json({orders:orders.results,config,staffPushKey:staffPushKey(env),today:indiaDate()});
  }
  if(request.method!=='POST')return fail('Unsupported method.',405);
  const body=await request.json();
  if(body.action==='delete'||body.action==='restore'){
   if(!Number.isInteger(body.number)||body.number<1)return fail('Choose an order.');
   const result=await db.prepare('UPDATE orders SET deleted_at=? WHERE number=?')
    .bind(body.action==='delete'?Date.now():null,body.number).run();
   return result.meta.changes?json({ok:true}):fail('Order not found.',404);
  }
  if(['advance','cancel','credit','paid'].includes(body.action))return changeOrder(db,env,ctx,body);
  if(body.action==='stock'&&Number.isInteger(body.item)&&catalog[body.item]){
   const stmt=body.sold?'INSERT INTO sold_out(item) VALUES (?) ON CONFLICT DO NOTHING':'DELETE FROM sold_out WHERE item=?';
   await db.prepare(stmt).bind(body.item).run();
   return json({ok:true});
  }
  if(body.action==='pause'){
   await db.prepare("INSERT INTO settings(key,value) VALUES ('paused',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(body.paused?'1':'0').run();
   return json({ok:true});
  }
  return fail('Unknown staff action.');
 }
 const match=path.match(/^\/api\/orders\/([0-9a-f-]{36})$/);
 if(match&&request.method==='GET'){
  const row=await db.prepare('SELECT orders.*,'+dailyNumber+' FROM orders WHERE token=?').bind(match[1]).first();
  return row&&!row.deleted_at?json(receipt(row)):fail('Order link not found.',404);
 }
 if(path!=='/api/orders'||request.method!=='POST')return fail('Page not found.',404);
 const body=await request.json();
 const {token,mode,items}=body;
 const payment='counter';
 const name=typeof body.name==='string'?body.name.trim():'';
 const mobile=typeof body.mobile==='string'?body.mobile.trim():'';
 const note=typeof body.note==='string'?body.note.trim():'';
 if(!/^[0-9a-f-]{36}$/.test(token)||!name||name.length>60||!/^([0-9]{10})?$/.test(mobile)||note.length>300||
 !['dine-in','takeaway'].includes(mode)||!Array.isArray(items)||!items.length||items.length>40)return fail('Check your order and contact details.');
 const existing=await db.prepare('SELECT orders.*,'+dailyNumber+' FROM orders WHERE token=?').bind(token).first();
 if(existing)return existing.deleted_at?fail('This order was removed.',410):json(receipt(existing));
 const config=await options(db,env);
 const isTest=!!env.ORDER_TEST_CODE&&body.test===env.ORDER_TEST_CODE;
 if(config.paused||(!isTest&&(!config.live||!config.open)))return fail('Online ordering is closed.',409);
 const lines=[];
 for(const {id,variant,qty} of items){
  if(!Number.isInteger(id)||!Number.isInteger(variant)||!catalog[id]?.prices[variant]||!Number.isInteger(qty)||qty<1||qty>20)return fail('Check item quantities and options.');
  if(config.sold.includes(id))return fail(catalog[id].name+' is sold out.',409);
  lines.push({id,name:catalog[id].name,category:catalog[id].category,option:catalog[id].options[variant],qty,price:catalog[id].prices[variant],pizza:catalog[id].pizza});
 }
 const subtotal=lines.reduce((sum,line)=>sum+line.price*line.qty,0);
 const pizzas=lines.reduce((sum,line)=>sum+(line.pizza?line.qty:0),0);
 const other=lines.reduce((sum,line)=>sum+(line.pizza?0:line.qty),0);
 const packaging=mode==='dine-in'?0:config.packaging==='highest'?pizzas?20:10:pizzas*20+(config.packaging==='per-item'?other*10:other?10:0);
 const placeholders=lines.map(()=>'?').join(',');
 const {row,saved}=await db.serializeOrder(async transaction=>{
  const row=await transaction.prepare("INSERT INTO orders(token,name,mobile,note,mode,payment,lines,subtotal,packaging,created_at,is_test,status,payment_state) SELECT ?,?,?,?,?,?,?,?,?,?,?,'placed','unpaid' WHERE NOT EXISTS (SELECT 1 FROM sold_out WHERE item IN ("+placeholders+")) ON CONFLICT(token) DO NOTHING RETURNING number")
   .bind(token,name,mobile,note,mode,payment,JSON.stringify(lines),subtotal,packaging,Date.now(),isTest?1:0,...lines.map(l=>l.id)).first();
  const saved=await transaction.prepare('SELECT orders.*,'+dailyNumber+' FROM orders WHERE token=?').bind(token).first();
  return {row,saved};
 });
 if(saved?.deleted_at)return fail('This order was removed.',410);
 if(row&&!isTest&&staffPushKey(env))ctx.waitUntil(notifyStaff(db,env).catch(error=>console.error('Staff alerts:',error.code||error.name)));
 return saved?json(receipt(saved)):fail('An item just sold out. Please review your basket.',409);
}
export default {async fetch(request,env,ctx){
 const path=new URL(request.url).pathname;
 if(path.startsWith('/api/')){
  if(request.method==='POST'&&(request.headers.get('Origin')!==new URL(request.url).origin))return fail('Open the menu to continue.',403);
  try{return await api(request,env,path,ctx)}catch(error){console.error(error.message);return fail('We could not complete that request. Please try again.',500)}
 }
 return fail('Page not found.',404);
}};
