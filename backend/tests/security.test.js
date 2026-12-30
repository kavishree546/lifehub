const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PiiFirewall } = require('../core/security/PiiFirewall');
const { createSignedFileUrl, verifySignedFileQuery } = require('../core/security/SignedUrl');
const { GENESIS_HASH, computeAuditHash, verifyAuditChain } = require('../core/security/HashChain');
const { SlidingWindowRateLimiter } = require('../core/security/RateLimiter');
const { encryptFileStream, decryptFileToBuffer, hashFileStream } = require('../core/os/StreamCrypto');
const { checkEmailSyntax } = require('../core/security/EmailValidator');

test('PiiFirewall redacts sensitive identifiers and cleanly rehydrates them', () => {
  const fw = new PiiFirewall();
  const raw = 'My PAN is ABCDE1234F and Aadhaar is 1234 5678 9012, phone 9876543210.';
  const redacted = fw.redactText(raw);

  assert.ok(!redacted.includes('ABCDE1234F'));
  assert.ok(!redacted.includes('1234 5678 9012'));
  assert.ok(!redacted.includes('9876543210'));
  assert.equal(fw.getSummary().totalRedacted, 3);
  assert.equal(fw.rehydrate(redacted), raw);
});

test('SignedUrl validates authentic URLs and rejects tampered/expired URLs', () => {
  const url = createSignedFileUrl('doc123', { scope: 'share:tok1', ttlSeconds: 60 });
  const query = Object.fromEntries(new URL(`http://local${url}`).searchParams.entries());
  assert.equal(verifySignedFileQuery('doc123', query).valid, true);
  assert.equal(verifySignedFileQuery('doc999', query).valid, false);
  assert.equal(verifySignedFileQuery('doc123', { ...query, sig: 'deadbeef' }).valid, false);
  assert.equal(verifySignedFileQuery('doc123', { ...query, expires: String(Date.now() - 1000) }).valid, false);
});

test('HashChain detects payload tampering and broken links', () => {
  const ts1 = new Date('2026-01-01T00:00:00Z');
  const ts2 = new Date('2026-01-01T00:01:00Z');

  const log1 = { _id: '1', sequence: 1, prevHash: GENESIS_HASH, timestamp: ts1, user: 'u1', action: 'LOGIN_SUCCESS', outcome: 'SUCCESS', resourceType: 'AUTH', resourceId: 'u1' };
  log1.entryHash = computeAuditHash(log1);

  const log2 = { _id: '2', sequence: 2, prevHash: log1.entryHash, timestamp: ts2, user: 'u1', action: 'UPLOAD_DOCUMENT', outcome: 'SUCCESS', resourceType: 'DOCUMENT', resourceId: 'd1' };
  log2.entryHash = computeAuditHash(log2);

  assert.equal(verifyAuditChain([log1, log2]).valid, true);

  const tampered = [{ ...log1 }, { ...log2, action: 'DELETE_DOCUMENT' }];
  const verdict = verifyAuditChain(tampered);
  assert.equal(verdict.valid, false);
  assert.equal(verdict.brokenAtSequence, 2);
});

test('SlidingWindowRateLimiter enforces rolling max requests', () => {
  const limiter = new SlidingWindowRateLimiter({ windowMs: 1000, max: 2, name: 'test' });
  assert.equal(limiter.consume('ip1').allowed, true);
  assert.equal(limiter.consume('ip1').allowed, true);
  assert.equal(limiter.consume('ip1').allowed, false);
});

test('StreamCrypto encrypts and decrypts file contents using AES-256-GCM envelope encryption', async () => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'lifehub-crypto-'));
  const plainPath = path.join(dir, 'plain.txt');
  const encPath = path.join(dir, 'plain.enc');
  const secretText = 'Top secret passport payload for AES-256-GCM test!';

  await fs.promises.writeFile(plainPath, secretText);
  const hash1 = await hashFileStream(plainPath);
  const meta = await encryptFileStream(plainPath, encPath);

  assert.equal(meta.isEncrypted, true);
  const diskBytes = await fs.promises.readFile(encPath, 'utf8');
  assert.ok(!diskBytes.includes('passport payload'));

  const decrypted = await decryptFileToBuffer(encPath, meta);
  assert.equal(decrypted.toString('utf8'), secretText);
  assert.equal(hash1.length, 64);

  await fs.promises.rm(dir, { recursive: true, force: true });
});

test('EmailValidator catches invalid format, common domain typos, and disposable domains', () => {
  assert.equal(checkEmailSyntax('user@gmail.com').valid, true);
  assert.equal(checkEmailSyntax('not-an-email').valid, false);

  const typo = checkEmailSyntax('kavishree@gmial.com');
  assert.equal(typo.valid, false);
  assert.equal(typo.suggestedEmail, 'kavishree@gmail.com');

  const disposable = checkEmailSyntax('test@mailinator.com');
  assert.equal(disposable.valid, false);
});
