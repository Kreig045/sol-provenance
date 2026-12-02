import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { signReleaseManifest } from '../dist/keys.js';
import { expectedExecutable, inspectionOptionsSchema, readUpgradeManifest } from '../dist/upgrade.js';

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

test('uses a trusted manifest or approval as the expected executable', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'pvs-upgrade-test-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'manifest.json');
  const signer = Keypair.generate();
  const fingerprint = { artifactHash: '12'.repeat(32), artifactBytes: 3 };
  const manifest = {
    version: 1, repoId: 'inspection', commit: 'a'.repeat(40), merkleRoot: '34'.repeat(32),
    signer: signer.publicKey.toBase58(), ...fingerprint,
  };
  writeFileSync(path, JSON.stringify(signReleaseManifest(manifest, signer)));
  const verified = readUpgradeManifest(path, signer.publicKey);
  assert.deepEqual(expectedExecutable(verified), fingerprint);
  assert.deepEqual(expectedExecutable(undefined, fingerprint), fingerprint);
  assert.deepEqual(expectedExecutable(verified, fingerprint), fingerprint);
  assert.throws(() => readUpgradeManifest(path, Keypair.generate().publicKey), /signer is not trusted/);
  assert.throws(() => expectedExecutable(verified, { ...fingerprint, artifactBytes: 4 }), /approval disagree/);
});
