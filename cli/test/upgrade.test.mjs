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
