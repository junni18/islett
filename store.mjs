import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { hash, newLicenseKey, signDeviceLicense } from './licenses.mjs';

const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' });
const hex = bytes => bytes.toString('hex');
const trafficFields = { _id: 0, day: '$_id', page_views: { $ifNull: ['$page_views', 0] },
  download_requests: { $ifNull: ['$download_requests', 0] } };

export async function openDatabase(env = process.env) {
  const uri = env.MONGODB_URI;
  if (!uri) throw new Error('Set MONGODB_URI in the environment');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db(env.MONGODB_DB || 'islet');
    const hello = await db.command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') {
      throw new Error('Islet requires a MongoDB replica set or Atlas cluster');
    }
    await Promise.all([
      db.createCollection('islet_daily_traffic').catch(error => { if (error.code !== 48) throw error; }),
      db.collection('islet_orders').createIndexes([
        { key: { session_id: 1 }, unique: true, partialFilterExpression: { session_id: { $type: 'string' } } },
        { key: { payment_id: 1 }, unique: true, partialFilterExpression: { payment_id: { $type: 'string' } } },
        { key: { created_at: -1 } },
        { key: { mode: 1, 'mail.status': 1, 'mail.next_attempt_at': 1 } }
      ]),
      db.collection('islet_licenses').createIndex({ order_id: 1 }, {
        unique: true, partialFilterExpression: { order_id: { $type: 'string' } }
      }),
      db.collection('islet_support_messages').createIndex({ created_at: -1, _id: -1 })
    ]);
    return { client, db, store: createStore(db, client) };
  } catch (error) {
    await client.close();
    throw error;
  }
}

export function createStore(db, client) {
  const traffic = db.collection('islet_daily_traffic');
  const orders = db.collection('islet_orders');
  const licenses = db.collection('islet_licenses');
  const messages = db.collection('islet_support_messages');

  async function trafficStats() {
    const [totals, days] = await Promise.all([
      traffic.aggregate([{ $group: { _id: null, views: { $sum: '$page_views' }, downloads: { $sum: '$download_requests' } } },
        { $project: { _id: 0 } }]).next(),
      traffic.aggregate([{ $sort: { _id: -1 } }, { $limit: 30 }, { $project: trafficFields }]).toArray()
    ]);
    return { totals: totals || { views: 0, downloads: 0 }, days };
  }

  function recentOrders() {
    return orders.aggregate([
      { $sort: { created_at: -1, _id: -1 } }, { $limit: 30 },
      { $lookup: { from: 'islet_licenses', localField: '_id', foreignField: 'order_id', as: 'license' } },
      { $set: { license: { $first: '$license' } } },
      { $project: {
        _id: 0, id: '$_id', mode: 1, email: 1, amount: 1, currency: 1, created_at: 1, paid_at: 1, session_id: 1,
        email_status: '$mail.status', attempts: '$mail.attempts', last_error: '$mail.last_error',
        bound_device: { $arrayElemAt: ['$license.devices', 0] },
        device_id: { $ifNull: [{ $arrayElemAt: ['$license.devices', 0] }, '$device_id'] },
        revoked_at: '$license.revoked_at', online_order: '$license.order_id',
        device_count: { $size: { $ifNull: ['$license.devices', []] } }
      } }
    ]).toArray();
  }

  return {
    trafficStats,
    recentOrders,
    async report() {
      const [stats, sales, recent, support] = await Promise.all([
        trafficStats(),
        orders.aggregate([
          { $match: { payment_id: { $type: 'string' } } },
          { $group: { _id: { mode: '$mode', currency: '$currency' }, paid: { $sum: 1 }, gross: { $sum: '$amount' } } },
          { $project: { _id: 0, mode: '$_id.mode', currency: '$_id.currency', paid: 1, gross: 1 } },
          { $sort: { mode: 1, currency: 1 } }
        ]).toArray(),
        recentOrders(),
        messages.find({}, { projection: { _id: 0, email: 1, subject: 1, message: 1, created_at: 1 } })
          .sort({ created_at: -1, _id: -1 }).limit(30).toArray()
      ]);
      return { ...stats, sales, orders: recent, messages: support };
    },
    async addSupportMessage({ email, subject, message }) {
      await messages.insertOne({ email, subject, message, created_at: new Date() });
    },
    async count(kind) {
      const column = kind === 'view' ? 'page_views' : 'download_requests';
      await traffic.updateOne({ _id: calendar.format(new Date()) }, { $inc: { [column]: 1 } }, { upsert: true });
    },
    exportTraffic() {
      return traffic.aggregate([{ $sort: { _id: 1 } }, { $project: trafficFields }]).toArray();
    },
    async resetTraffic({ scope, from, to }) {
      if (scope !== 'all' && (scope !== 'range' || !from || !to)) throw new Error('Invalid traffic reset scope');
      const result = await traffic.deleteMany(scope === 'all' ? {} : { _id: { $gte: from, $lte: to } });
      return result.deletedCount;
    },
    async createOrder(order, browserHash) {
      const { id, mode, email, amount, currency } = order;
      await orders.insertOne({ _id: id, mode, email: email || '', amount, currency, device_id: '',
        browser_hash: hex(browserHash), created_at: new Date() });
    },
    checkoutStatus(id, browserHash) {
      return orders.aggregate([
        { $match: { _id: id, browser_hash: hex(browserHash) } },
        { $project: { _id: 0, id: '$_id', session_id: 1, amount: 1, currency: 1, license_key: 1, mode: 1, email_status: '$mail.status' } }
      ]).next();
    },
    async orderBySession(sessionId, mode) {
      const order = await orders.findOne({ session_id: sessionId, mode },
        { projection: { session_id: 1, amount: 1, currency: 1, license_key: 1 } });
      return order && { ...order, id: order._id };
    },
    async attachSession(orderId, sessionId) {
      const result = await orders.updateOne({ _id: orderId, session_id: { $in: [null, sessionId] } }, { $set: { session_id: sessionId } });
      if (!result.matchedCount) throw new Error('Checkout session does not match the order');
    },
    async fulfill(paid, issuer, mail) {
      try {
        return await client.withSession(session => session.withTransaction(async () => {
          const order = await orders.findOne({ _id: paid.orderId }, { session });
          if (!order || order.mode !== paid.mode) return 'unknown';
          if ((order.session_id && order.session_id !== paid.sessionId) ||
              (order.payment_id && order.payment_id !== paid.paymentId) ||
              order.amount !== paid.amount || order.currency !== paid.currency) return 'mismatch';
          if (order.payment_id) return 'already-fulfilled';

          const now = new Date();
          const license = order.device_id ? signDeviceLicense(issuer.key, order.device_id) : newLicenseKey();
          if (!order.device_id) {
            await licenses.insertOne({ _id: hex(hash(license)), mode: order.mode, order_id: order._id, devices: [] }, { session });
          }
          const email = order.email || paid.email || '';
          const update = { session_id: paid.sessionId, payment_id: paid.paymentId, license_key: license, email, paid_at: now };
          const recipient = mail.testRecipient || email;
          if (mail.emailEnabled && recipient) {
            update.mail = { sender: mail.from, recipient, status: 'pending', attempts: 0, next_attempt_at: now };
          }
          await orders.updateOne({ _id: order._id }, { $set: update }, { session });
          return 'fulfilled';
        }));
      } catch (error) {
        if (error.code === 11000 && (error.keyPattern?.payment_id || error.keyPattern?.session_id)) return 'mismatch';
        throw error;
      }
    },
    async checkLicense(claim, mode, allowBinding = false) {
      const _id = hex(claim.keyHash);
      const now = new Date();
      if (claim.legacy) {
        await licenses.updateOne({ _id }, { $setOnInsert: { mode, devices: [claim.device], activated_at: now } }, { upsert: true });
      }
      const capacity = claim.legacy ? 1 : 2;
      const access = allowBinding
        ? { $or: [{ devices: claim.device }, { $expr: { $lt: [{ $size: '$devices' }, capacity] } }] }
        : { devices: claim.device };
      const activated = await licenses.findOneAndUpdate({ _id, mode, revoked_at: null, ...access }, [{
        $set: { devices: { $setUnion: ['$devices', [claim.device]] }, checked_at: now, activated_at: { $ifNull: ['$activated_at', now] } }
      }], { projection: { _id: 1 } });
      if (activated) return 'active';
      const license = await licenses.findOne({ _id, mode }, { projection: { revoked_at: 1, devices: 1 } });
      if (!license) return 'invalid';
      if (license.revoked_at) return 'revoked';
      return license.devices.length >= capacity ? 'different-device' : 'not-bound';
    },
    async paidLicense(orderId) {
      const order = await orders.findOne({ _id: orderId, paid_at: { $type: 'date' } }, { projection: { license_key: 1 } });
      if (!order?.license_key) throw new Error('No paid license for that order');
      return order.license_key;
    },
    async updateLicense(orderId, action) {
      if (action !== 'revoke' && action !== 'reset-device') throw new Error('Unknown license action');
      const change = action === 'revoke' ? { $set: { revoked_at: new Date() } }
        : { $set: { devices: [] }, $unset: { activated_at: '' } };
      const result = await licenses.updateOne({ order_id: orderId, revoked_at: null }, change);
      if (!result.matchedCount) throw new Error('No active online license for that order');
    },
    async deliverDue(mode, send, logError = console.error) {
      for (let index = 0; index < 10; index++) {
        const now = new Date();
        const token = randomUUID();
        const order = await orders.findOneAndUpdate({
          mode, 'mail.status': 'pending', 'mail.next_attempt_at': { $lte: now },
          $or: [{ 'mail.lease_until': null }, { 'mail.lease_until': { $lte: now } }]
        }, { $set: { 'mail.lease': token, 'mail.lease_until': new Date(+now + 120000) } },
        { sort: { 'mail.next_attempt_at': 1 } });
        if (!order) return;
        const filter = { _id: order._id, 'mail.lease': token };
        const release = { 'mail.lease': '', 'mail.lease_until': '' };
        if (order.mail.first_attempt_at && +now - +order.mail.first_attempt_at > 23 * 3600000) {
          await orders.updateOne(filter, { $set: { 'mail.status': 'review' }, $unset: release });
          continue;
        }
        const delay = Math.min(3600, 30 * 2 ** Math.min(order.mail.attempts, 7));
        const attempt = await orders.updateOne(filter, { $inc: { 'mail.attempts': 1 }, $set: {
          'mail.first_attempt_at': order.mail.first_attempt_at || now,
          'mail.next_attempt_at': new Date(+now + delay * 1000)
        } });
        if (!attempt.matchedCount) continue;
        try {
          const provider = await send({ ...order.mail, order_id: order._id, mode, license_key: order.license_key, device_id: order.device_id });
          await orders.updateOne(filter, { $set: { 'mail.status': 'sent', 'mail.provider_id': provider },
            $unset: { ...release, 'mail.last_error': '' } });
        } catch (error) {
          const code = /^[A-Z0-9_]{2,36}$/.test(error.code || '') ? ' (' + error.code + ')' : '';
          const reason = error.name === 'TimeoutError' ? 'Email request timed out' : 'Email send or status update failed' + code;
          await orders.updateOne(filter, { $set: { 'mail.last_error': reason }, $unset: release });
          logError(order._id + ': ' + reason);
        }
      }
    }
  };
}
