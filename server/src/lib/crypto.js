// הצפנת סודות שנשמרים במסד (AES-256-GCM). המפתח נמצא רק ב-.env ולא במסד (security S27)
const crypto = require('crypto');
const config = require('../config');

const PREFIX = 'enc:v1:';

function key() {
  return Buffer.from(config.dataEncKey, 'hex');
}

function encrypt(plain) {
  if (plain === null || plain === undefined || plain === '') return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

function decrypt(value) {
  if (!value || !String(value).startsWith(PREFIX)) return value || '';
  const [iv, tag, data] = String(value).slice(PREFIX.length).split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt };
