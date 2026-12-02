import { fingerprintArtifact, type NetworkOptions, verifyNetworkReceipt } from './anchor.js';
import { gitCommitDigest, resolveCommit } from './git.js';
import { assertBundle, validateLedger } from './merkle.js';
import type { Bundle, ReleaseManifest, ReleaseReceipt } from './model.js';

export function resolveReleaseCommit(repoRoot: string, reference: string, bundle: Bundle): string {
  const commit = resolveCommit(repoRoot, reference);
  const entry = bundle.entries.find(({ record }) => record.payload.commit === commit);
  if (!entry) throw new Error(`Git commit ${commit} is not in the release bundle`);
  if (entry.record.payload.commitDigest !== gitCommitDigest(repoRoot, commit)) {
    throw new Error('The release source does not match the signed Git commit digest');
  }
  return commit;
}

export async function verifyReleaseArtifact(manifest: ReleaseManifest, path: string): Promise<void> {
  const artifact = await fingerprintArtifact(path);
  if (artifact.artifactBytes !== manifest.artifactBytes) throw new Error('The artifact length does not match the release manifest');
  if (artifact.artifactHash !== manifest.artifactHash) throw new Error('The artifact hash does not match the release manifest');
}

export async function verifyReleaseReceipt(
  manifest: ReleaseManifest, receipt: ReleaseReceipt, options: NetworkOptions,
): Promise<void> {
  const { bundle } = receipt;
  if (manifest.repoId !== bundle.repoId || manifest.merkleRoot !== bundle.merkleRoot
    || manifest.artifactHash !== receipt.artifactHash) {
    throw new Error('The receipt does not match the signed release manifest');
  }
  const records = validateLedger(bundle.repoId, bundle.entries.map(({ record }) => record));
  assertBundle(bundle, manifest.repoId, records);
  if (!records.has(manifest.commit)) throw new Error('The signed Git commit is not in the published release');
  await verifyNetworkReceipt(receipt, manifest.signer, options);
}
