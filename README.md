# Mysa Café on Vercel

This export contains the public menu, food and Journal images, printable menu, customer order tracker, and staff dashboard. PostgreSQL stores orders, payment and credit history, sold-out items, settings, and optional ready notifications. The menu and staff screens use the existing polling updates. No ChatGPT account, Site hosting, or browser database keys are required.

## Deploy

1. Create a Supabase project. In its SQL Editor, run the entire `supabase/schema.sql` once in an empty project. Under **Connect**, choose **Transaction pooler** and copy its URI. Replace its database password placeholder with your database password, URL-encoding any special characters.
2. Extract this ZIP and upload the project files to a **private** Git repository, or deploy from the extracted directory using the Vercel CLI. Import as a Vercel project using the **Other** framework preset. Keep the source files, including `api/`, `public/`, and `vercel.json`, at the project root.
3. Set these Vercel environment variables for **Production**.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase **Transaction pooler** PostgreSQL URI, normally port 6543. Keep it private. |
| `STAFF_KEY` | A new strong shared staff password, ideally 16 or more random characters. Share only with staff. |
| `ORDER_MODE` | `live` to accept orders in the existing 11:30 a.m.–10 p.m. India time window. For migration, initially omit it and add it after your data import. |
| `PACKAGING_RULE` | `order-plus-pizza` to preserve ₹10 once for non-pizza takeaway items plus ₹20 per takeaway pizza. This is also the default. |

4. Deploy. Open `/#menu` and `/staff` on the new deployment. Staff sign in using `STAFF_KEY`. Keep the staff screen open with sound enabled during service. Use separate database credentials for a preview deployment if you need one.
5. For a sample order without enabling live orders, add a strong random `ORDER_TEST_CODE` and open `/?order-test=YOUR_CODE#menu`. Test orders are marked as samples and excluded from sales reports. Test the complete flow on both customer and staff screens before cutover.
6. Create and test a new table QR for `https://YOUR-VERCEL-DOMAIN/#menu`. The previous printed cards encode the old ChatGPT Site. Guests and staff should open or save the new address.

## Existing orders and credit balances

This ZIP contains source files and an empty database schema. It contains no credentials or customer data. To retain history, take a private export of the source D1 `orders`, `sold_out`, and `settings` tables before retiring the old site. Keep all order columns, including original IDs, timestamps, payment and credit fields, and deleted orders. Put the rows in a local JSON file shaped like `{"orders":[...],"sold_out":[...],"settings":[...]}`. Keep it outside version control. Once real orders are paused on the old site and before the new site accepts them, import into the empty Supabase database:

```sh
npm ci
node --env-file=.env.local scripts/import-orders.mjs /private/path/backup.private.json
```

Put just the destination `DATABASE_URL` in that local environment file. The import preserves IDs, advances the sequence, and rolls back on error. Old browser push subscriptions belong to the old address, so guests enable notifications again on the new address. Known migration-only settings can be omitted. Compare sales and open credit on both dashboards after import.

## Optional ready push notifications

Run `npm run push:keys` locally. Copy `PUSH_PUBLIC` and `PUSH_PRIVATE` into Vercel, and add `PUSH_SUBJECT` as a valid `mailto:` contact you control. Keep the private key secret. Without these three values, the tracker and foreground sound still work. Confirm notification behavior on the phones used at the café.

## Hosting notes

Supabase Free has usage limits and may pause inactive projects. Check Vercel's commercial-use plan requirements for a café. This source export does not purchase or provision either service.
