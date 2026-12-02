import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assertBundle, validateLedger } from '../dist/merkle.js';
import { receiptSchema, releaseManifestSchema } from '../dist/model.js';

const fixturePath = new URL('../../docs/english/devnet-upgrade.json', import.meta.url);
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));

test('verifies the published Devnet v1 release fixture', () => {
  const receipt = receiptSchema.parse(fixture.release);
  const { bundle } = receipt;
  const ledger = validateLedger(bundle.repoId, [fixture.attestation]);

  assert.equal(bundle.version, 1);
  assertBundle(bundle, bundle.repoId, ledger);
  assert.equal(receipt.artifactHash, fixture.upgraded.installedSha256);
});

test('validates the versioned release manifest', () => {
  const manifest = {
    version: 1,
    repoId: fixture.release.bundle.repoId,
    commit: fixture.attestation.payload.commit,
    merkleRoot: fixture.release.bundle.merkleRoot,
    artifactHash: fixture.release.artifactHash,
    artifactBytes: fixture.target.executableBytes,
    signer: fixture.release.signer,
  };

  assert.deepEqual(releaseManifestSchema.parse(manifest), manifest);
  assert.throws(() => releaseManifestSchema.parse({ ...manifest, version: 2 }));
  assert.throws(() => releaseManifestSchema.parse({ ...manifest, artifactBytes: 0 }));
});
