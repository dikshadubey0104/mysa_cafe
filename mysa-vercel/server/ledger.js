import { createHash } from 'node:crypto';

const integer = value => Number.isSafeInteger(value) && value >= 0;
const money = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e12;
const string = (value, max) => typeof value === 'string' && value.length <= max;
const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value+'T00:00:00Z'));
const array = (value, max, check) => Array.isArray(value) && value.length <= max && value.every(check);

function validLedger(ledger) {
 if (!ledger || !date(ledger.shiftDate) || !money(ledger.settledCashToday)) return false;
 return array(ledger.brands, 250, b => b && id(b.id) && string(b.name, 120) &&
  integer(b.bought) && integer(b.sold) && b.sold <= b.bought && money(b.buyPrice) && money(b.sellPrice)) &&
 array(ledger.customers, 2000, c => c && id(c.id) && string(c.name, 120) && money(c.balance) &&
  array(c.items, 2000, i => i && id(i.saleId) && id(i.brandId) && string(i.brandName, 120) && integer(i.qty) && money(i.amount))) &&
 array(ledger.logs, 10000, l => l && id(l.id) && string(l.time, 40) && id(l.customerId) &&
  string(l.customerName, 120) && string(l.description, 160) && money(l.amount) &&
  (l.type === 'settlement' || (['cash','tab'].includes(l.type) && id(l.brandId) && integer(l.qty) && money(l.cost)))) &&
 array(ledger.history, 4000, h => h && date(h.date) && string(h.label, 60) &&
  integer(h.sticks) && money(h.revenue) && money(h.cost) && Number.isFinite(h.profit));
}

function configuredRegulars(value, customers) {
 const names = JSON.parse(value || '[]');
 const normalize = name => name.trim().replace(/\s+/g, ' ').toLowerCase();
 const known = new Set(customers.map(customer => normalize(customer.name)));
 const additions = [];
 for (const name of names) {
  const normalized = normalize(name);
  if (known.has(normalized) || !normalized) continue;
  known.add(normalized);
  additions.push({
   id:'regular_'+createHash('sha256').update(normalized).digest('hex').slice(0,32),
   name:name.trim(),balance:0,items:[]
  });
 }
 return additions;
}

export async function ledgerRoute(request, db, regulars) {
 const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store'}});
 if (request.method === 'GET') {
  const row = await db.prepare("SELECT value FROM settings WHERE key='smoke-ledger'").first();
  if (!row) return json({revision:null,ledger:null,regulars:configuredRegulars(regulars,[])});
  const snapshot = JSON.parse(row.value);
  snapshot.ledger.customers.push(...configuredRegulars(regulars,snapshot.ledger.customers));
  return json(snapshot);
 }
 if (request.method !== 'POST') return json({error:'Unsupported method.'}, 405);
 const body = await request.text();
 if (body.length > 2_000_000) return json({error:'This ledger is too large to save.'}, 413);
 let input;
 try { input = JSON.parse(body); } catch { return json({error:'Invalid ledger entry.'}, 400); }
 if (!input || !validLedger(input.ledger) || !(input.revision === null || id(input.revision))) {
  return json({error:'Check the entry and try again.'}, 400);
 }
 const revision = crypto.randomUUID();
 const snapshot = JSON.stringify({revision,ledger:input.ledger});
 const statement = input.revision === null
  ? db.prepare("INSERT INTO settings(key,value) VALUES('smoke-ledger',?) ON CONFLICT DO NOTHING").bind(snapshot)
  : db.prepare("UPDATE settings SET value=? WHERE key='smoke-ledger' AND (value::jsonb ->> 'revision')=?").bind(snapshot,input.revision);
 if (!(await statement.run()).meta.changes) return json({error:'Another device updated the ledger.'},409);
 return json({revision});
}
