import nodemailer from 'nodemailer';
import { escapeHtml } from './html.mjs';

export function licenseMessage(mail, origin) {
  const device = escapeHtml(mail.device_id);
  const order = escapeHtml(mail.order_id);
  const key = escapeHtml(mail.license_key);
  const support = new URL('/#support', origin).href;
  const deviceNote = mail.device_id ? ` on the PC with Device ID ${mail.device_id}` : ' on the Windows PC you want to activate';
  const htmlDeviceNote = mail.device_id ? ` on the PC with Device ID <strong>${device}</strong>` : ' on the Windows PC you want to activate';
  const test = mail.license_key.startsWith('ISLET-') && mail.mode === 'test';
  return {
    from: mail.sender,
    to: [mail.recipient],
    subject: test ? 'Your Islet test activation key' : 'Your Islet activation key',
    text: `Your Islet license is ready.\n\nOpen Islet → Settings → License${deviceNote}. Paste this activation key:\n\n${mail.license_key}\n\nOrder reference: ${mail.order_id}\nInstallation and license support: ${support}`,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f5f6f2;color:#111a15;font-family:Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f6f2">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;border:1px solid #dde3da;border-radius:18px;background:#fff">
<tr><td style="background:#111a15;color:#fff;border-radius:17px 17px 0 0;padding:16px 24px;font-size:19px;font-weight:700">Islet</td></tr>
<tr><td style="padding:24px;line-height:1.6">
<h1 style="margin:0 0 12px;font-size:25px;line-height:1.2">Your Islet license is ready</h1>
<p style="margin:0 0 16px">Open <strong>Islet → Settings → License</strong>${htmlDeviceNote}, then paste this activation key.</p>
<p style="margin:0 0 18px;padding:14px;border:1px solid #dde3da;border-radius:10px;background:#f5f6f2;font:14px/1.6 Consolas,monospace;word-break:break-all;overflow-wrap:anywhere">${key}</p>
<p style="margin:0 0 14px;color:#56655b;font-size:14px">Order reference: ${order}</p>
<a href="${escapeHtml(support)}" style="display:inline-block;background:#b9f474;color:#152117;border-radius:8px;padding:8px 13px;text-decoration:none;font-weight:700">Installation and license support</a>
</td></tr></table></td></tr></table></body></html>`
  };
}

export function createMailSender(settings, origin, { transportFactory = nodemailer.createTransport, fetchImpl = fetch } = {}) {
  if (settings.smtp) {
    const transport = transportFactory({
      ...settings.smtp, requireTLS: !settings.smtp.secure,
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
    });
    const domain = new URL(origin).hostname;
    return async mail => {
      const messageId = `<islet-license-${mail.order_id}@${domain}>`;
      const result = await transport.sendMail({ ...licenseMessage(mail, origin), messageId });
      if (!result.accepted?.length) throw new Error('SMTP rejected the license recipient');
      return messageId;
    };
  }
  return async mail => {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + settings.mailKey, 'Content-Type': 'application/json',
        'Idempotency-Key': 'islet-license-' + mail.order_id },
      signal: AbortSignal.timeout(10000), body: JSON.stringify(licenseMessage(mail, origin))
    });
    if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
    const { id } = await response.json();
    if (typeof id !== 'string' || id.length > 128) throw new Error('Invalid email provider response');
    return id;
  };
}
