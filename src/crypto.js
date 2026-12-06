/**
 * Field-level encryption for sensitive data (T4 — Restricted tier).
 *
 * Uses AES-256-GCM with per-value random IV and authentication tag.
 * The encryption key is read from ENCRYPTION_KEY env var (32 bytes hex),
 * which should be stored in Google Secret Manager and injected at deploy.
 *
 * Format: "iv:tag:ciphertext" (all hex-encoded).
 *
 * Usage:
 *   import { encrypt, decrypt } from './crypto.js';
 *   const encrypted = encrypt('sensitive value');
 *   const plaintext = decrypt(encrypted);
 *
 * Security notes:
 *   - Each call generates a fresh 12-byte IV (never reuse)
 *   - GCM provides authenticated encryption (tamper detection)
 *   - Key must be exactly 32 bytes (256 bits) hex-encoded
 *   - Never log encrypted or decrypted values
 *   - Rotate key by re-encrypting all stored ciphertexts
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGO = 'aes-256-gcm';
const IV_LENGTH = 12; // 96 bits recommended for GCM
const TAG_LENGTH = 16; // 128-bit auth tag

let _key = null;

/**
 * Returns the encryption key buffer. Throws if not configured.
 * Lazy-loaded so the module can be imported without the key present
 * (e.g., during tests that don't exercise encryption).
 */
function getKey() {
  if (_key) return _key;
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex) throw new Error('ENCRYPTION_KEY não configurada — adicione ao Secret Manager e ao .env.local');
  const buf = Buffer.from(hex, 'hex');
  if (buf.length !== 32) throw new Error(`ENCRYPTION_KEY deve ter 32 bytes (256 bits); recebeu ${buf.length}`);
  _key = buf;
  return _key;
}

/**
 * Encrypts a plaintext string. Returns "iv:tag:ciphertext" (hex).
 * @param {string} plaintext - The value to encrypt
 * @returns {string} Encrypted value in iv:tag:ciphertext format
 */
export function encrypt(plaintext) {
  if (plaintext == null || plaintext === '') return plaintext;
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a value produced by encrypt(). Returns the original string.
 * Throws on tampering, wrong key, or malformed input.
 * @param {string} ciphertext - The "iv:tag:ciphertext" hex string
 * @returns {string} Decrypted plaintext
 */
export function decrypt(ciphertext) {
  if (ciphertext == null || ciphertext === '') return ciphertext;
  const parts = String(ciphertext).split(':');
  if (parts.length !== 3) throw new Error('Formato de cifragem inválido: esperado iv:tag:ciphertext');
  const [ivHex, tagHex, encHex] = parts;
  const key = getKey();
  const decipher = createDecipheriv(ALGO, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  try {
    return decipher.update(encHex, 'hex', 'utf8') + decipher.final('utf8');
  } catch (e) {
    throw new Error('Falha na descriptografia: dados corrompidos ou chave incorreta');
  }
}

/**
 * Checks whether a value looks like an encrypted ciphertext.
 * Useful for migration scripts that need to handle both plain and encrypted values.
 * @param {string} value
 * @returns {boolean}
 */
export function isEncrypted(value) {
  if (typeof value !== 'string') return false;
  const parts = value.split(':');
  if (parts.length !== 3) return false;
  // iv (24 hex chars) : tag (32 hex chars) : ciphertext (variable)
  return /^[0-9a-f]{24}$/.test(parts[0]) && /^[0-9a-f]{32}$/.test(parts[1]) && /^[0-9a-f]+$/.test(parts[2]);
}

/**
 * Generates a new 32-byte encryption key (hex-encoded).
 * Use this to create a new key for Secret Manager.
 * @returns {string} 64-character hex string
 */
export function generateKey() {
  return randomBytes(32).toString('hex');
}