import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assertBundle, validateLedger } from '../dist/merkle.js';
import { receiptSchema } from '../dist/model.js';

test('verifies the published Devnet v1 release fixture', () => {
  const fixturePath = new URL('../../docs/english/devnet-upgrade.json', import.meta.url);
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
  const receipt = receiptSchema.parse(fixture.release);
  const { bundle } = receipt;
  const ledger = validateLedger(bundle.repoId, [fixture.attestation]);

  assert.equal(bundle.version, 1);
  assertBundle(bundle, bundle.repoId, ledger);
  assert.equal(receipt.artifactHash, fixture.upgraded.installedSha256);
});
