import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';

const publicKey = createPublicKey(readFileSync(new URL('./public.pem', import.meta.url)));
const legacyPublicKey = createPublicKey(readFileSync(new URL('./legacy-public.pem', import.meta.url)));
const previousPublicKey = createPublicKey(readFileSync(new URL('./previous-public.pem', import.meta.url)));
const trustedKeys = [publicKey, previousPublicKey, legacyPublicKey];
const week = 7 * 24 * 60 * 60 * 1000;
const product = 'floating-island';
export const validDevice = /^FI-[a-f0-9]{32}$/;
const onlineKey = /^ISLET-[A-F0-9]{40}$/;
export const hash = value => createHash('sha256').update(value).digest();
export const newLicenseKey = () => 'ISLET-' + randomBytes(20).toString('hex').toUpperCase();

export function licenseSettings(env, checkoutMode) {
  const mode = env.LICENSE_MODE || checkoutMode;
  if (mode === 'off') return { mode };
  if (!['test', 'live'].includes(mode) || (checkoutMode !== 'off' && mode !== checkoutMode)) {
    throw new Error('LICENSE_MODE and CHECKOUT_MODE must match while checkout is enabled');
  }
  if (!env.LICENSE_PRIVATE_KEY_FILE) throw new Error('Set LICENSE_PRIVATE_KEY_FILE');
  const key = createPrivateKey(readFileSync(env.LICENSE_PRIVATE_KEY_FILE));
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Use an Ed25519 signing key');
  const signer = createPublicKey(key).export({ type: 'spki', format: 'der' });
  const matches = candidate => signer.equals(candidate.export({ type: 'spki', format: 'der' }));
  if (mode === 'live' ? !matches(publicKey) : trustedKeys.some(matches)) {
    throw new Error('Use a separate test signing key and the current Islet publisher key only in live mode');
  }
  return { mode, key };
}

function token(key, version, payload) {
  const message = version + '.' + Buffer.from(JSON.stringify(payload)).toString('base64url');
  return message + '.' + sign(null, Buffer.from(message), key).toString('base64url');
}

export function signDeviceLicense(key, device) {
  if (!validDevice.test(device)) throw new Error('Invalid Device ID');
  return token(key, 'FI2', { product, holder: 'Islet customer', device, expires: null });
}

export function signLease(key, device, keyHash, limit = Infinity, now = Date.now()) {
  const expires = Math.min(now + week, limit);
  return token(key, 'FI3', { product, device, keyHash: keyHash.toString('hex'), issuedAt: now, expires });
}

export function licenseClaim(settings, input, device) {
  if (typeof input !== 'string' || input.length > 2048 || typeof device !== 'string' || !validDevice.test(device)) return null;
  const key = input.trim();
  const normalized = key.toUpperCase();
  if (onlineKey.test(normalized)) return { keyHash: hash(normalized), device, legacy: false, limit: Infinity };
  if (settings.mode !== 'live') return null;
  const parts = /^FI2\.([\w-]+)\.([\w-]+)$/.exec(key);
  if (!parts) return null;
  const message = Buffer.from('FI2.' + parts[1]);
  const signature = Buffer.from(parts[2], 'base64url');
  if (!trustedKeys.some(key => verify(null, message, key, signature))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(parts[1], 'base64url'));
    const limit = parsed.expires === null ? Infinity : Date.parse(parsed.expires);
    if (parsed.product !== product || parsed.device !== device || !(limit > Date.now())) return null;
    return { keyHash: hash(key), device, legacy: true, limit };
  } catch {
    return null;
  }
}
