import { openDatabase } from './store.mjs';

const pool = await openDatabase();
try {
  const command = process.argv[2];
  if (command === 'stats') {
    const [days] = await pool.query(
      'SELECT day, page_views, download_requests FROM islet_daily_traffic ORDER BY day DESC LIMIT 30');
    const [totals] = await pool.query(
      'SELECT COALESCE(SUM(page_views), 0) AS views, COALESCE(SUM(download_requests), 0) AS downloads FROM islet_daily_traffic');
    console.table(totals);
    console.table(days);
  } else if (command === 'orders') {
    const [orders] = await pool.query(`SELECT o.id, o.mode, o.email, COALESCE(l.device_id, NULLIF(o.device_id, '')) AS device_id,
      o.amount AS centavos, o.currency, o.paid_at, l.revoked_at, m.status AS email_status, m.attempts, m.last_error
      FROM islet_orders o LEFT JOIN islet_license_mail m ON m.order_id = o.id
      LEFT JOIN islet_online_licenses l ON l.order_id = o.id ORDER BY o.created_at DESC LIMIT 30`);
    console.table(orders);
  } else if (command === 'license' && /^[0-9a-f-]{36}$/.test(process.argv[3] || '')) {
    const [[order]] = await pool.execute('SELECT license_key FROM islet_orders WHERE id = ? AND paid_at IS NOT NULL', [process.argv[3]]);
    if (!order) throw new Error('No paid license for that order');
    console.log(order.license_key);
  } else if (['reset-device', 'revoke'].includes(command) && /^[0-9a-f-]{36}$/.test(process.argv[3] || '')) {
    const db = await pool.getConnection();
    try {
      await db.beginTransaction();
      const [[license]] = await db.execute('SELECT key_hash FROM islet_online_licenses WHERE order_id = ? AND revoked_at IS NULL FOR UPDATE', [process.argv[3]]);
      if (!license) throw new Error('No active online license for that order');
      if (command === 'revoke') await db.execute('UPDATE islet_online_licenses SET revoked_at = UTC_TIMESTAMP(3) WHERE key_hash = ?', [license.key_hash]);
      else {
        await db.execute('DELETE FROM islet_license_devices WHERE key_hash = ?', [license.key_hash]);
        await db.execute('UPDATE islet_online_licenses SET device_id = NULL, activated_at = NULL WHERE key_hash = ?', [license.key_hash]);
      }
      await db.commit();
      console.log(command === 'revoke' ? 'License revoked.' : 'Both PC slots are available to activate again.');
    } catch (error) {
      await db.rollback();
      throw error;
    } finally { db.release(); }
  } else {
    console.error('Use npm run stats, npm run orders, or node --env-file=.env admin.mjs <license|reset-device|revoke> <order-id>.');
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
