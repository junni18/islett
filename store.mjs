import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { hash, newLicenseKey, signDeviceLicense } from './licenses.mjs';

export async function openDatabase(env = process.env) {
  for (const key of ['DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    if (!env[key]) throw new Error(`Set ${key} in .env`);
  }
  const pool = mysql.createPool({
    host: env.DB_HOST || '127.0.0.1', port: Number(env.DB_PORT || 3306),
    user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME,
    timezone: 'Z', dateStrings: true, connectionLimit: 8
  });
  try {
    const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
    for (const statement of schema.split(';').filter(text => text.trim())) await pool.query(statement);
    return pool;
  } catch (error) {
    await pool.end();
    throw error;
  }
}

export function createStore(pool) {
  return {
    async report() {
      const [[totals], [days], [sales], [orders], [messages]] = await Promise.all([
        pool.query(`SELECT COALESCE(SUM(page_views),0) AS views,
          COALESCE(SUM(download_requests),0) AS downloads FROM islet_daily_traffic`),
        pool.query('SELECT day, page_views, download_requests FROM islet_daily_traffic ORDER BY day DESC LIMIT 30'),
        pool.query(`SELECT mode, currency, COUNT(payment_id) AS paid,
          COALESCE(SUM(CASE WHEN payment_id IS NOT NULL THEN amount ELSE 0 END),0) AS gross
          FROM islet_orders GROUP BY mode, currency`),
        pool.query(`SELECT o.id, o.mode, o.email, o.amount, o.currency, o.created_at, o.paid_at, o.session_id,
          m.status AS email_status, m.attempts, l.device_id AS bound_device, l.revoked_at, l.order_id AS online_order,
          (SELECT COUNT(*) FROM islet_license_devices d WHERE d.key_hash = l.key_hash) AS device_count
          FROM islet_orders o LEFT JOIN islet_license_mail m ON m.order_id = o.id
          LEFT JOIN islet_online_licenses l ON l.order_id = o.id
          ORDER BY o.created_at DESC LIMIT 30`),
        pool.query('SELECT id, email, subject, message, created_at FROM islet_support_messages ORDER BY id DESC LIMIT 30')
      ]);
      return { totals: totals[0], days, sales, orders, messages };
    },
    async addSupportMessage({ email, subject, message }) {
      await pool.execute('INSERT INTO islet_support_messages (email, subject, message, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))',
        [email, subject, message]);
    },
    async count(kind) {
      const column = kind === 'view' ? 'page_views' : 'download_requests';
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
      await pool.execute(
        `INSERT INTO islet_daily_traffic (day, ${column}) VALUES (?, 1)
         ON DUPLICATE KEY UPDATE ${column} = ${column} + 1`,
        [day]
      );
    },
    async exportTraffic() {
      const [rows] = await pool.query('SELECT day, page_views, download_requests FROM islet_daily_traffic ORDER BY day');
      return rows;
    },
    async resetTraffic({ scope, from, to }) {
      const deleteTraffic = 'DELETE FROM islet_daily_traffic';
      if (scope === 'all') {
        const [result] = await pool.execute(deleteTraffic);
        return result.affectedRows;
      }
      if (scope !== 'range' || !from || !to) throw new Error('Invalid traffic reset scope');
      const [result] = await pool.execute(`${deleteTraffic} WHERE day BETWEEN ? AND ?`, [from, to]);
      return result.affectedRows;
    },
    async createOrder(order, browserHash) {
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();
        await db.execute(
          "INSERT INTO islet_orders (id, mode, email, device_id, amount, currency, created_at) VALUES (?, ?, ?, '', ?, ?, UTC_TIMESTAMP(3))",
          [order.id, order.mode, order.email || '', order.amount, order.currency]
        );
        await db.execute('INSERT INTO islet_checkout_access (order_id, browser_hash) VALUES (?, ?)', [order.id, browserHash]);
        await db.commit();
      } catch (error) {
        await db.rollback();
        throw error;
      } finally {
        db.release();
      }
    },
    async checkoutStatus(id, browserHash) {
      const [[order]] = await pool.execute(
        `SELECT o.id, o.session_id, o.amount, o.currency, o.license_key, o.mode, m.status AS email_status FROM islet_orders o
         JOIN islet_checkout_access a ON a.order_id = o.id LEFT JOIN islet_license_mail m ON m.order_id = o.id
         WHERE o.id = ? AND a.browser_hash = ?`, [id, browserHash]);
      return order;
    },
    async orderBySession(sessionId, mode) {
      const [[order]] = await pool.execute(
        'SELECT id, session_id, amount, currency, license_key FROM islet_orders WHERE session_id = ? AND mode = ?',
        [sessionId, mode]);
      return order;
    },
    async attachSession(orderId, sessionId) {
      const [result] = await pool.execute(
        'UPDATE islet_orders SET session_id = ? WHERE id = ? AND (session_id IS NULL OR session_id = ?)',
        [sessionId, orderId, sessionId]
      );
      if (!result.affectedRows) throw new Error('Checkout session does not match the order');
    },
    async fulfill(paid, issuer, mail) {
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();
        const [[order]] = await db.execute('SELECT * FROM islet_orders WHERE id = ? FOR UPDATE', [paid.orderId]);
        if (!order || order.mode !== paid.mode) {
          await db.commit();
          return 'unknown';
        }
        if ((order.session_id && order.session_id !== paid.sessionId) ||
            (order.payment_id && order.payment_id !== paid.paymentId) ||
            order.amount !== paid.amount || order.currency !== paid.currency) {
          await db.commit();
          return 'mismatch';
        }
        if (order.payment_id) {
          await db.commit();
          return 'already-fulfilled';
        }
        const license = order.device_id ? signDeviceLicense(issuer.key, order.device_id) : newLicenseKey();
        if (!order.device_id) {
          await db.execute('INSERT INTO islet_online_licenses (key_hash, mode, order_id) VALUES (?, ?, ?)',
            [hash(license), order.mode, order.id]);
        }
        const email = order.email || paid.email || '';
        await db.execute(
          'UPDATE islet_orders SET session_id = ?, payment_id = ?, license_key = ?, email = ?, paid_at = UTC_TIMESTAMP(3) WHERE id = ?',
          [paid.sessionId, paid.paymentId, license, email, order.id]
        );
        const recipient = mail.testRecipient || email;
        if (mail.emailEnabled && recipient) {
          await db.execute('INSERT INTO islet_license_mail (order_id, sender, recipient, next_attempt_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))',
            [order.id, mail.from, recipient]);
        }
        await db.commit();
        return 'fulfilled';
      } catch (error) {
        await db.rollback();
        throw error;
      } finally {
        db.release();
      }
    },
    async checkLicense(claim, mode, allowBinding = false) {
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();
        if (claim.legacy) {
          await db.execute(
            `INSERT INTO islet_online_licenses (key_hash, mode, device_id, activated_at)
             VALUES (?, ?, ?, UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE key_hash = key_hash`,
            [claim.keyHash, mode, claim.device]);
        }
        const [[license]] = await db.execute('SELECT mode, device_id, revoked_at FROM islet_online_licenses WHERE key_hash = ? FOR UPDATE', [claim.keyHash]);
        let result = 'invalid';
        if (license?.mode === mode) {
          if (license.revoked_at) result = 'revoked';
          else {
            if (license.device_id) {
              await db.execute(`INSERT IGNORE INTO islet_license_devices (key_hash, device_id) VALUES (?, ?)`,
                [claim.keyHash, license.device_id]);
            }
            const [devices] = await db.execute('SELECT device_id FROM islet_license_devices WHERE key_hash = ?', [claim.keyHash]);
            if (devices.some(row => row.device_id === claim.device)) result = 'active';
            else if (devices.length >= (claim.legacy ? 1 : 2)) result = 'different-device';
            else if (!allowBinding) result = 'not-bound';
            else {
              await db.execute(`INSERT INTO islet_license_devices (key_hash, device_id, activated_at)
                VALUES (?, ?, UTC_TIMESTAMP(3))`, [claim.keyHash, claim.device]);
              result = 'active';
            }
            if (result === 'active') {
              await db.execute(`UPDATE islet_online_licenses SET checked_at = UTC_TIMESTAMP(3),
                activated_at = COALESCE(activated_at, UTC_TIMESTAMP(3)) WHERE key_hash = ?`, [claim.keyHash]);
            }
          }
        }
        await db.commit();
        return result;
      } catch (error) {
        await db.rollback();
        throw error;
      } finally {
        db.release();
      }
    },
    async deliverDue(mode, send, logError = console.error) {
      const db = await pool.getConnection();
      const lock = 'islet-license-delivery-' + mode;
      try {
        const [[row]] = await db.execute('SELECT GET_LOCK(?, 0) AS acquired', [lock]);
        if (!row.acquired) return;
        try {
          const [pending] = await db.execute(
            `SELECT m.*, o.license_key, o.device_id, o.mode,
                    IF(first_attempt_at < UTC_TIMESTAMP(3) - INTERVAL 23 HOUR, 1, 0) AS too_old
             FROM islet_license_mail m JOIN islet_orders o ON o.id = m.order_id
             WHERE o.mode = ? AND m.status = 'pending' AND m.next_attempt_at <= UTC_TIMESTAMP(3)
             ORDER BY m.next_attempt_at LIMIT 10`, [mode]);
          for (const mail of pending) {
            if (mail.too_old) {
              await db.execute("UPDATE islet_license_mail SET status = 'review' WHERE order_id = ?", [mail.order_id]);
              continue;
            }
            const delaySeconds = Math.min(3600, 30 * 2 ** Math.min(mail.attempts, 7));
            await db.execute(
              `UPDATE islet_license_mail SET attempts = attempts + 1,
               first_attempt_at = COALESCE(first_attempt_at, UTC_TIMESTAMP(3)),
               next_attempt_at = TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(3)) WHERE order_id = ?`,
              [delaySeconds, mail.order_id]);
            try {
              const emailId = await send(mail);
              await db.execute("UPDATE islet_license_mail SET status = 'sent', provider_id = ?, last_error = NULL WHERE order_id = ?",
                [emailId, mail.order_id]);
            } catch (error) {
              const code = /^[A-Z0-9_]{2,36}$/.test(error.code || '') ? ` (${error.code})` : '';
              const reason = error.name === 'TimeoutError' ? 'Email request timed out' : 'Email send or status update failed' + code;
              await db.execute('UPDATE islet_license_mail SET last_error = ? WHERE order_id = ?', [reason, mail.order_id]);
              logError(`${mail.order_id}: ${reason}`);
            }
          }
        } finally {
          await db.execute('SELECT RELEASE_LOCK(?)', [lock]);
        }
      } finally {
        db.release();
      }
    }
  };
}
