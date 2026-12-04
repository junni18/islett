import { openDatabase } from './store.mjs';

const [command, orderId] = process.argv.slice(2);
const licenseCommand = ['license', 'reset-device', 'revoke'].includes(command) && /^[0-9a-f-]{36}$/.test(orderId || '');
if (!['stats', 'orders'].includes(command) && !licenseCommand) {
  console.error('Use npm run stats, npm run orders, or node --env-file=.env admin.mjs <license|reset-device|revoke> <order-id>.');
  process.exitCode = 1;
} else {
  let client;
  try {
    const database = await openDatabase();
    client = database.client;
    const { store } = database;
    if (command === 'stats') {
      const { totals, days } = await store.trafficStats();
      console.table([totals]);
      console.table(days);
    } else if (command === 'orders') {
      console.table(await store.recentOrders());
    } else if (command === 'license') {
      console.log(await store.paidLicense(orderId));
    } else {
      await store.updateLicense(orderId, command);
      console.log(command === 'revoke' ? 'License revoked.' : 'Both PC slots are available to activate again.');
    }
  } catch (error) {
    console.error(error.name?.startsWith('Mongo') ? `MongoDB operation failed (${error.code || error.name})` : error.message);
    process.exitCode = 1;
  } finally { await client?.close(); }
}
