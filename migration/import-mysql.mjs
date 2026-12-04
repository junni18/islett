import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { openDatabase } from '../store.mjs';

const dateFields = new Set(['created_at', 'paid_at', 'activated_at', 'checked_at', 'revoked_at', 'first_attempt_at', 'next_attempt_at']);

async function readExport(file) {
  const traffic = [];
  const orders = new Map();
  const licenses = new Map();
  const messages = [];
  const lines = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  let count = 0;
  for await (const line of lines) {
    count++;
    if (!line.trim()) continue;
    try {
      const { table, row } = JSON.parse(line.trim(), (key, value) => {
        if (!dateFields.has(key) || value === null) return value;
        const date = new Date(value);
        if (!Number.isFinite(+date)) throw new Error('Invalid timestamp');
        return date;
      });
      if (table === 'traffic') {
        const { day, ...counts } = row;
        traffic.push({ _id: day, ...counts });
      } else if (table === 'orders') {
        const { id, ...order } = row;
        if (orders.has(id)) throw new Error('Duplicate order');
        orders.set(id, { _id: id, ...order });
      } else if (table === 'access') {
        orders.get(row.order_id).browser_hash = row.browser_hash;
      } else if (table === 'licenses') {
        const { key_hash, device_id, ...license } = row;
        if (!/^[a-f0-9]{64}$/.test(key_hash) || licenses.has(key_hash) || (license.order_id && !orders.has(license.order_id))) {
          throw new Error('Invalid license reference');
        }
        licenses.set(key_hash, { _id: key_hash, ...license, devices: device_id ? [device_id] : [] });
      } else if (table === 'devices') {
        const { devices } = licenses.get(row.key_hash);
        if (!devices.includes(row.device_id)) devices.push(row.device_id);
      } else if (table === 'mail') {
        const { order_id, ...mail } = row;
        orders.get(order_id).mail = mail;
      } else if (table === 'messages') {
        messages.push(row);
      } else throw new Error('Unknown table');
    } catch { throw new Error(`Invalid export at line ${count}. Use migration/export-mysql.sql.`); }
  }
  return new Map([
    ['islet_daily_traffic', traffic], ['islet_orders', [...orders.values()]],
    ['islet_licenses', [...licenses.values()]], ['islet_support_messages', messages]
  ]);
}

let client;
try {
  if (!process.argv[2]) throw new Error('Usage: node --env-file=.env migration/import-mysql.mjs <private-export.jsonl>');
  const batches = await readExport(process.argv[2]);
  const database = await openDatabase();
  client = database.client;
  await client.withSession(session => session.withTransaction(async () => {
    for (const [name, rows] of batches) {
      const collection = database.db.collection(name);
      if (await collection.findOne({}, { session, projection: { _id: 1 } })) {
        throw new Error('Import requires an empty Islet MongoDB database.');
      }
      if (rows.length) await collection.insertMany(rows, { session });
    }
  }));
  for (const [name, rows] of batches) console.log(`${name}: ${rows.length} records imported`);
} catch (error) {
  console.error(error.name?.startsWith('Mongo') ? `MongoDB import failed (${error.code || error.name})` : error.message);
  process.exitCode = 1;
} finally { await client?.close(); }
