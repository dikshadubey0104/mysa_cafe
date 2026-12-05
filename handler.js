import { waitUntil } from '@vercel/functions';
import { createDatabase, connectionPool } from '../server/database.js';
import orders from '../server/orders.js';

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'https://' + req.headers.host);
    const route = url.searchParams.get('__route');
    if (route !== null) url.pathname = '/api/' + route;
    url.searchParams.delete('__route');
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    const body = req.method === 'POST'
      ? (typeof req.body === 'string' || Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body ?? {}))
      : undefined;
    const request = new Request(url, { method: req.method, headers, body });
    const response = await orders.fetch(request, { ...process.env, DB: createDatabase(connectionPool()) }, { waitUntil });
    res.status(response.status);
    for (const [name, value] of response.headers) res.setHeader(name, value);
    res.send(await response.text());
  } catch (error) {
    console.error('Mysa API:', error.code || error.name);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'Ordering service is temporarily unavailable.' });
  }
}
