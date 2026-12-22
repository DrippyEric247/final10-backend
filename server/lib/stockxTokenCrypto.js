const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_INFO = 'stockx-founder-token-v1';

function resolveEncryptionSecret() {
  const dedicated = String(process.env.STOCKX_TOKEN_ENCRYPTION_KEY || '').trim();
  if (dedicated) return dedicated;
  const jwtSecret = String(process.env.JWT_SECRET || '').trim();
  if (jwtSecret) return jwtSecret;
  throw new Error('StockX token encryption secret is not configured');
}

function deriveKey() {
  return crypto.hkdfSync(
    'sha256',
    Buffer.from(resolveEncryptionSecret(), 'utf8'),
    Buffer.from('final10-stockx', 'utf8'),
    Buffer.from(KEY_INFO, 'utf8'),
    32
  );
}

function encryptSecret(plainText) {
  if (plainText == null || plainText === '') return null;
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, deriveKey(), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  const encrypted = Buffer.concat([
    cipher.update(String(plainText), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptSecret(payload) {
  if (!payload) return null;
  const parts = String(payload).split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid StockX token payload');
  }
  const [ivPart, tagPart, dataPart] = parts;
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    deriveKey(),
    Buffer.from(ivPart, 'base64url'),
    { authTagLength: AUTH_TAG_LENGTH }
  );
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataPart, 'base64url')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

module.exports = {
  encryptSecret,
  decryptSecret,
};
