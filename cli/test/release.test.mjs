import { Keypair } from '@solana/web3.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import nacl from 'tweetnacl';
import { fingerprintArtifact } from '../dist/anchor.js';
import { signPayload, signReleaseManifest, verifyReleaseSignature } from '../dist/keys.js';
import { assertBundle, buildSaltedBundle, saltRecords, validateLedger, verifyDisclosure, verifyProof } from '../dist/merkle.js';
import { canonicalJson, disclosureSchema, receiptSchema, releaseManifestSchema } from '../dist/model.js';
import { verifyReleaseArtifact, verifyReleaseReceipt } from '../dist/release.js';

const fixturePath = new URL('../../docs/english/devnet-upgrade.json', import.meta.url);
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));

test('verifies the published Devnet v1 release fixture', () => {
  const receipt = receiptSchema.parse(fixture.release);
  const { bundle } = receipt;
  const ledger = validateLedger(bundle.repoId, [fixture.attestation]);

  assert.equal(bundle.version, 1);
  assertBundle(bundle, bundle.repoId, ledger);
  const [{ record, proof }] = bundle.entries;
  assert.deepEqual(record, fixture.attestation);
  verifyProof(record, proof, bundle.merkleRoot);
  assert.equal(receipt.artifactHash, fixture.upgraded.installedSha256);
});

test('requires a 32-byte salt for a version 2 disclosure', () => {
  const disclosure = { version: 2, record: fixture.attestation, salt: 'ab'.repeat(32), proof: [] };
  assert.deepEqual(disclosureSchema.parse(disclosure), disclosure);
  assert.throws(() => disclosureSchema.parse({ ...disclosure, version: 1 }));
  assert.throws(() => disclosureSchema.parse({ ...disclosure, salt: 'ab'.repeat(31) }));
});

const manifest = {
  version: 1,
  repoId: fixture.release.bundle.repoId,
  commit: fixture.attestation.payload.commit,
  merkleRoot: fixture.release.bundle.merkleRoot,
  artifactHash: fixture.release.artifactHash,
  artifactBytes: fixture.target.executableBytes,
  signer: fixture.release.signer,
};

test('validates the versioned release manifest', () => {
  assert.deepEqual(releaseManifestSchema.parse(manifest), manifest);
  assert.throws(() => releaseManifestSchema.parse({ ...manifest, version: 2 }));
  assert.throws(() => releaseManifestSchema.parse({ ...manifest, artifactBytes: 0 }));
});

test('signs the release manifest separately from commit records', () => {
  const key = Keypair.generate();
  const payload = { ...manifest, signer: key.publicKey.toBase58() };
  const signed = signReleaseManifest(payload, key);
  const signature = Buffer.from(signed.signature, 'hex');
  const encoded = canonicalJson(payload);
  assert.deepEqual(signed.manifest, payload);
  assert(nacl.sign.detached.verify(Buffer.from('sol-provenance:release:v1\0' + encoded), signature, key.publicKey.toBytes()));
  assert(!nacl.sign.detached.verify(Buffer.from('sol-provenance:commit:v1\0' + encoded), signature, key.publicKey.toBytes()));
  assert.throws(() => signReleaseManifest(manifest, key), /does not match the signing key/);
});

test('computes the artifact hash and length across stream chunks', async () => {
  const path = fileURLToPath(new URL('../../Cargo.lock', import.meta.url));
  const artifact = readFileSync(path);
  assert.deepEqual(await fingerprintArtifact(path), {
    artifactHash: createHash('sha256').update(artifact).digest('hex'),
    artifactBytes: artifact.length,
  });
});

test('requires a valid release signature from the trusted public key', () => {
  const key = Keypair.generate();
  const signer = key.publicKey.toBase58();
  const payload = { ...manifest, signer };
  const signed = signReleaseManifest(payload, key);

  assert.deepEqual(verifyReleaseSignature(signed, signer), payload);
  assert.throws(() => verifyReleaseSignature(signed, manifest.signer), /signer is not trusted/);
  const modified = { ...signed, manifest: { ...payload, artifactBytes: payload.artifactBytes + 1 } };
  assert.throws(() => verifyReleaseSignature(modified, signer), /Invalid Ed25519 release signature/);
});

test('rejects an artifact with a different size or hash', async () => {
  const path = fileURLToPath(fixturePath);
  const bytes = readFileSync(path);
  const payload = { ...manifest, artifactBytes: bytes.length, artifactHash: createHash('sha256').update(bytes).digest('hex') };
  await verifyReleaseArtifact(payload, path);
  await assert.rejects(verifyReleaseArtifact({ ...payload, artifactBytes: bytes.length + 1 }, path), /artifact length/);
  await assert.rejects(verifyReleaseArtifact({ ...payload, artifactHash: '0'.repeat(64) }, path), /artifact hash/);
});

test('rejects a receipt for a different release or source commit before querying Solana', async () => {
  const receipt = receiptSchema.parse(fixture.release);
  const options = { network: receipt.network };
  await assert.rejects(verifyReleaseReceipt({ ...manifest, merkleRoot: '0'.repeat(64) }, receipt, options),
    /receipt does not match the signed release manifest/);
  await assert.rejects(verifyReleaseReceipt({ ...manifest, commit: '0'.repeat(40) }, receipt, options),
    /signed Git commit is not in the published release/);
});

test('rejects a changed disclosure record, salt, or Merkle path', () => {
  const { attestation } = fixture;
  const key = Keypair.generate();
  const secondRecord = signPayload({
    ...attestation.payload, commit: '1'.repeat(attestation.payload.commit.length), signer: key.publicKey.toBase58(),
  }, key);
  const bundle = buildSaltedBundle(attestation.payload.repoId, saltRecords([attestation, secondRecord]));
  const original = { version: 2, ...bundle.entries[0] };
  const { record, salt, proof } = original;
  const changedRecord = { ...record, payload: { ...record.payload, humanLines: record.payload.humanLines + 1 } };
  const changedSalt = (salt[0] === '0' ? '1' : '0') + salt.slice(1);
  const changedProof = [{ ...proof[0], side: proof[0].side === 'left' ? 'right' : 'left' }];

  verifyDisclosure(original, bundle.merkleRoot);
  assert.throws(() => verifyDisclosure({ ...original, record: changedRecord }, bundle.merkleRoot), /Invalid Ed25519 signature/);
  assert.throws(() => verifyDisclosure({ ...original, salt: changedSalt }, bundle.merkleRoot), /Merkle inclusion proof/);
  assert.throws(() => verifyDisclosure({ ...original, proof: changedProof }, bundle.merkleRoot), /Merkle inclusion proof/);
});
