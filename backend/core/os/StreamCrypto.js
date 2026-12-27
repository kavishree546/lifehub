/**
 * Streaming AES-256-GCM Envelope Encryption & Content-Addressable Hashing.
 *
 * Core CS Concepts:
 *  - OS / Memory Efficiency: Uses Node Streams (no fs.readFileSync of large files into RAM).
 *  - Security / Envelope Encryption:
 *      1. Generate a unique random 256-bit DEK (Data Encryption Key) per file.
 *      2. Encrypt file bytes on disk using AES-256-GCM with that DEK + random IV.
 *      3. Wrap (encrypt) the DEK with the master KEK (from env ENCRYPTION_KEY).
 *      4. Store only the wrapped DEK, IV, and GCM authTag in MongoDB.
 *  - DSA / Content Hashing: Computes SHA-256 mid-stream for O(1) duplicate upload detection.
 */
const crypto = require('crypto');
const fs = require('fs');
const { pipeline } = require('stream/promises');
const config = require('../../config/env');

const ALGORITHM = 'aes-256-gcm';

const wrapDek = (dekBuffer) => {
  const kek = config.getEncryptionKeyBuffer();
  const wrapIv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, kek, wrapIv);
  const encrypted = Buffer.concat([cipher.update(dekBuffer), cipher.final()]);
  const wrapTag = cipher.getAuthTag();
  return `${wrapIv.toString('hex')}:${wrapTag.toString('hex')}:${encrypted.toString('hex')}`;
};

const unwrapDek = (wrappedDek) => {
  const kek = config.getEncryptionKeyBuffer();
  const [ivHex, tagHex, dataHex] = String(wrappedDek).split(':');
  const decipher = crypto.createDecipheriv(ALGORITHM, kek, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
};

/**
 * Computes SHA-256 hash of a file using a stream (constant O(1) memory).
 */
const hashFileStream = (filePath) =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });

/**
 * Encrypts sourcePath -> destPath using AES-256-GCM envelope encryption via Streams.
 */
const encryptFileStream = async (sourcePath, destPath) => {
  const dek = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, dek, iv);

  await pipeline(
    fs.createReadStream(sourcePath),
    cipher,
    fs.createWriteStream(destPath)
  );

  const authTag = cipher.getAuthTag();
  return {
    isEncrypted: true,
    algorithm: ALGORITHM,
    wrappedDek: wrapDek(dek),
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex')
  };
};

/**
 * Returns a readable Node Stream of decrypted plaintext bytes for streaming directly
 * to HTTP response or OCR processing.
 */
const createDecryptReadStream = (encryptedPath, encryptionMeta) => {
  const dek = unwrapDek(encryptionMeta.wrappedDek);
  const decipher = crypto.createDecipheriv(
    encryptionMeta.algorithm || ALGORITHM,
    dek,
    Buffer.from(encryptionMeta.iv, 'hex')
  );
  decipher.setAuthTag(Buffer.from(encryptionMeta.authTag, 'hex'));

  const source = fs.createReadStream(encryptedPath);
  return source.pipe(decipher);
};

/**
 * Helper to decrypt to a temporary buffer ONLY when a library like pdf-parse requires a Buffer.
 */
const decryptFileToBuffer = async (encryptedPath, encryptionMeta) => {
  const stream = createDecryptReadStream(encryptedPath, encryptionMeta);
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

module.exports = {
  hashFileStream,
  encryptFileStream,
  createDecryptReadStream,
  decryptFileToBuffer,
  wrapDek,
  unwrapDek
};
