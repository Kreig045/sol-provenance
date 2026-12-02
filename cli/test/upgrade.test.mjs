import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectionOptionsSchema } from '../dist/upgrade.js';

const publicKey = '11111111111111111111111111111111';
const target = { network: 'localnet', program: publicKey, buffer: publicKey };
const manifestInput = { manifest: 'release.json', signer: publicKey };

test('requires a target, buffer and release evidence for inspection', () => {
  assert(inspectionOptionsSchema.safeParse({ ...target, ...manifestInput }).success);
  assert(inspectionOptionsSchema.safeParse({ ...target, release: publicKey, guard: publicKey }).success);
  assert.throws(() => inspectionOptionsSchema.parse(target), /signed manifest or an on-chain release/);
  assert.throws(() => inspectionOptionsSchema.parse({ ...target, manifest: 'release.json' }), /--manifest with --signer/);
  assert.throws(() => inspectionOptionsSchema.parse({ ...target, release: publicKey }), /--release with --guard/);
  assert.throws(() => inspectionOptionsSchema.parse({ ...target, ...manifestInput, buffer: undefined }));
});

test('validates all public keys and the RPC URL before reading the chain', () => {
  for (const name of ['program', 'buffer', 'signer', 'release', 'guard']) {
    const malformed = { ...target, ...manifestInput, release: publicKey, guard: publicKey, [name]: '1'.repeat(33) };
    const result = inspectionOptionsSchema.safeParse(malformed);
    assert.equal(result.success, false);
    assert(result.error.issues.some((issue) => issue.path[0] === name));
  }
  assert.throws(() => inspectionOptionsSchema.parse({ ...target, ...manifestInput, rpcUrl: 'not a URL' }));
  assert.equal(inspectionOptionsSchema.parse({ ...target, ...manifestInput }).program.toBase58(), publicKey);
});
