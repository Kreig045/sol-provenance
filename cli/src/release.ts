import { gitCommitDigest, resolveCommit } from './git.js';
import type { Bundle } from './model.js';

export function resolveReleaseCommit(repoRoot: string, reference: string, bundle: Bundle): string {
  const commit = resolveCommit(repoRoot, reference);
  const entry = bundle.entries.find(({ record }) => record.payload.commit === commit);
  if (!entry) throw new Error(`Git commit ${commit} is not in the release bundle`);
  if (entry.record.payload.commitDigest !== gitCommitDigest(repoRoot, commit)) {
    throw new Error('The release source does not match the signed Git commit digest');
  }
  return commit;
}
