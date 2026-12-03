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
}).refine(({ version, package: packages }) => version !== undefined || packages !== undefined);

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

export function reviewLockfiles(current: Buffer | undefined, proposed: Buffer | undefined) {
  const before = parseLockfile(current);
  const after = parseLockfile(proposed);
  return {
    status: before.status === 'available' && after.status === 'available' ? 'available' as const : 'unavailable' as const,
    current: summarize(before),
    proposed: summarize(after),
  };
}
