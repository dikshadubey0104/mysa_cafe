import { readFile } from 'node:fs/promises';
import { connectionPool } from '../server/database.js';

const path=process.argv[2];
if(!path) throw new Error('Usage: node --env-file=.env.local scripts/import-orders.mjs backup.private.json');
const data=JSON.parse(await readFile(path,'utf8'));
const tables={
 orders:['number','token','name','mobile','note','mode','payment','lines','subtotal','packaging','status','created_at','is_test','payment_state','paid_at','credit_due','deleted_at'],
 sold_out:['item'],
 settings:['key','value']
};
if(!Array.isArray(data.orders))throw new Error('Backup must contain an orders array.');
const pool=connectionPool(),client=await pool.connect();
try {
 await client.query('BEGIN');
 await client.query('LOCK TABLE orders, sold_out, settings IN ACCESS EXCLUSIVE MODE');
 for(const [table,columns] of Object.entries(tables)){
  const count=await client.query('SELECT COUNT(*) AS count FROM '+table);
  if(Number(count.rows[0].count))throw new Error('Destination '+table+' must be empty.');
  for(const row of data[table]??[]){
   const values=columns.map(key=>key==='payment_state'?(row[key]??'legacy'):key==='lines'&&Array.isArray(row[key])?JSON.stringify(row[key]):row[key]??null);
   await client.query('INSERT INTO '+table+' ('+columns.join(',')+') VALUES ('+columns.map((_,i)=>'$'+(i+1)).join(',')+')',values);
  }
 }
 await client.query("SELECT setval(pg_get_serial_sequence('orders','number'),COALESCE(MAX(number),1),COUNT(*)>0) FROM orders");
 await client.query('COMMIT');
 console.log('Imported '+data.orders.length+' orders and advanced the order sequence.');
} catch(error) {
 await client.query('ROLLBACK');
 throw error;
} finally {
 client.release();
 await pool.end();
}
