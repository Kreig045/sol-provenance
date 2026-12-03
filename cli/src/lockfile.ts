import { parse } from 'smol-toml';
import { z } from 'zod';

const packageSchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  source: z.string().min(1).optional(),
});
const lockfileSchema = z.object({
  version: z.int().min(1).max(4).optional(),
  package: z.array(packageSchema).optional(),
}).refine(({ version, package: packages }) => version !== undefined || packages !== undefined)
  .refine(({ package: packages = [] }) => new Set(packages.map((entry) => JSON.stringify([
    entry.name, entry.version, entry.source,
  ]))).size === packages.length);

export type LockPackage = z.infer<typeof packageSchema>;
type ParsedLockfile = { status: 'available'; packages: LockPackage[] }
  | { status: 'unavailable'; reason: 'missing' | 'invalid-format' };

export function parseLockfile(bytes?: Buffer): ParsedLockfile {
  if (!bytes) return { status: 'unavailable', reason: 'missing' };
  try {
    const result = lockfileSchema.parse(parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    return { status: 'available', packages: result.package ?? [] };
  } catch {
    return { status: 'unavailable', reason: 'invalid-format' };
  }
}

function summarize(input: ParsedLockfile) {
  return input.status === 'available' ? { status: input.status } : input;
}

function groupPackages(packages: LockPackage[]): Map<string, LockPackage[]> {
  const groups = new Map<string, LockPackage[]>();
  for (const entry of packages) {
    const group = groups.get(entry.name);
    if (group) group.push(entry);
    else groups.set(entry.name, [entry]);
  }
  return groups;
}

function remaining(entries: LockPackage[], other: LockPackage[]): LockPackage[] {
  const keys = new Set(other.map((entry) => JSON.stringify([entry.version, entry.source])));
  return entries.filter((entry) => !keys.has(JSON.stringify([entry.version, entry.source])));
}

function matchRevisions(current: LockPackage[], proposed: LockPackage[]) {
  const beforeGroups = groupPackages(current);
  const afterGroups = groupPackages(proposed);
  const pairs: { before: LockPackage; after: LockPackage }[] = [];
  const ambiguous: { name: string; current: LockPackage[]; proposed: LockPackage[] }[] = [];
  for (const name of [...beforeGroups.keys()].sort()) {
    const before = beforeGroups.get(name)!;
    const after = afterGroups.get(name);
    if (!after) continue;
    let unmatchedBefore = remaining(before, after);
    let unmatchedAfter = remaining(after, before);
    for (const source of new Set(unmatchedBefore.map((entry) => entry.source))) {
      const oldSource = unmatchedBefore.filter((entry) => entry.source === source);
      const newSource = unmatchedAfter.filter((entry) => entry.source === source);
      if (oldSource.length !== 1 || newSource.length !== 1) continue;
      const [oldEntry] = oldSource;
      const [newEntry] = newSource;
      pairs.push({ before: oldEntry, after: newEntry });
      unmatchedBefore = unmatchedBefore.filter((entry) => entry !== oldEntry);
      unmatchedAfter = unmatchedAfter.filter((entry) => entry !== newEntry);
    }
    if (unmatchedBefore.length === 1 && unmatchedAfter.length === 1) {
      pairs.push({ before: unmatchedBefore[0], after: unmatchedAfter[0] });
    } else if (unmatchedBefore.length && unmatchedAfter.length) {
      ambiguous.push({ name, current: unmatchedBefore, proposed: unmatchedAfter });
    }
  }
  return { pairs, ambiguous };
}

function compareLockfiles(current: LockPackage[], proposed: LockPackage[]) {
  const { pairs, ambiguous } = matchRevisions(current, proposed);
  const sourceChanges = pairs.filter(({ before, after }) => before.source !== after.source)
    .map(({ before, after }) => ({ name: before.name, current: before.source ?? null, proposed: after.source ?? null }));
  const tracked = ['anchor-lang', 'solana-program'];
  const versionChanges = pairs.filter(({ before, after }) => tracked.includes(before.name) && before.version !== after.version)
    .map(({ before, after }) => ({ name: before.name, current: before.version, proposed: after.version }));
  return { ambiguous, sourceChanges, versionChanges };
}

export function reviewLockfiles(current: Buffer | undefined, proposed: Buffer | undefined) {
  const before = parseLockfile(current);
  const after = parseLockfile(proposed);
  return {
    status: before.status === 'available' && after.status === 'available' ? 'available' as const : 'unavailable' as const,
    current: summarize(before),
    proposed: summarize(after),
    ...(before.status === 'available' && after.status === 'available'
      ? compareLockfiles(before.packages, after.packages) : {}),
  };
}
