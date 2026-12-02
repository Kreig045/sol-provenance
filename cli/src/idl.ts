import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { addressSchema, canonicalJson, sha256 } from './model.js';

export function readIdlInput(path?: string): Buffer | undefined {
  if (!path) return undefined;
  try {
    return readFileSync(path);
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw failure;
  }
}

const nameSchema = z.string().min(1);
const primitiveSchema = z.enum([
  'bool', 'u8', 'i8', 'u16', 'i16', 'u32', 'i32', 'f32', 'u64', 'i64', 'f64',
  'u128', 'i128', 'u256', 'i256', 'bytes', 'string', 'pubkey',
]);
type GenericArgument = { kind: 'type'; type: IdlType } | { kind: 'const'; value: string };
export type IdlType = z.infer<typeof primitiveSchema>
  | { option: IdlType } | { vec: IdlType } | { array: [IdlType, number | { generic: string }] }
  | { defined: { name: string; generics?: GenericArgument[] } } | { generic: string };

export const idlTypeSchema: z.ZodType<IdlType> = z.lazy(() => z.union([
  primitiveSchema,
  z.strictObject({ option: idlTypeSchema }),
  z.strictObject({ vec: idlTypeSchema }),
  z.strictObject({ array: z.tuple([idlTypeSchema, z.union([z.int().nonnegative(), z.strictObject({ generic: nameSchema })])]) }),
  z.strictObject({ defined: z.strictObject({
    name: nameSchema,
    generics: z.array(z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('type'), type: idlTypeSchema }),
      z.strictObject({ kind: z.literal('const'), value: z.string() }),
    ])).optional(),
  }) }),
  z.strictObject({ generic: nameSchema }),
]));

export const idlFieldSchema = z.object({ name: nameSchema, type: idlTypeSchema });

type InstructionAccount = {
  name: string; signer?: boolean; writable?: boolean; optional?: boolean; accounts?: InstructionAccount[];
};
const instructionAccountSchema: z.ZodType<InstructionAccount> = z.lazy(() => z.object({
  name: nameSchema, signer: z.boolean().optional(), writable: z.boolean().optional(),
  optional: z.boolean().optional(), accounts: z.array(instructionAccountSchema).optional(),
}));
const discriminatorSchema = z.array(z.int().min(0).max(255));
function uniqueNames(items: { name: string }[]): boolean {
  return new Set(items.map(({ name }) => name)).size === items.length;
}
const idlSchema = z.object({
  address: addressSchema,
  metadata: z.object({ spec: z.literal('0.1.0') }),
  instructions: z.array(z.object({
    name: nameSchema,
    discriminator: discriminatorSchema,
    args: z.array(idlFieldSchema).refine(uniqueNames),
    accounts: z.array(instructionAccountSchema).refine(uniqueNames),
  })).refine(uniqueNames),
});

export type AnchorIdl = z.infer<typeof idlSchema>;
type IdlInput = { status: 'available'; document: AnchorIdl; hashVerified: boolean }
  | { status: 'unavailable'; reason: 'missing' | 'invalid-format' | 'program-mismatch' | 'hash-mismatch' };

function parseIdl(bytes: Buffer | undefined, program: string, expectedHash?: string): IdlInput {
  if (!bytes) return { status: 'unavailable', reason: 'missing' };
  if (expectedHash !== undefined && sha256(bytes).toString('hex') !== expectedHash) {
    return { status: 'unavailable', reason: 'hash-mismatch' };
  }
  let value: unknown;
  try {
    value = JSON.parse(bytes.toString('utf8'));
  } catch {
    return { status: 'unavailable', reason: 'invalid-format' };
  }
  const result = idlSchema.safeParse(value);
  if (!result.success) return { status: 'unavailable', reason: 'invalid-format' };
  if (result.data.address !== program) return { status: 'unavailable', reason: 'program-mismatch' };
  return { status: 'available', document: result.data, hashVerified: expectedHash !== undefined };
}

function summarize(input: IdlInput) {
  return input.status === 'available' ? { status: input.status, hashVerified: input.hashVerified } : input;
}

type AccountMeta = { path: string[]; signer: boolean; writable: boolean; optional: boolean };

function accountMetas(accounts: InstructionAccount[], group: string[] = []): AccountMeta[] {
  return accounts.flatMap((account) => {
    const path = [...group, account.name];
    if (account.accounts) return accountMetas(account.accounts, path);
    return { path, signer: account.signer ?? false, writable: account.writable ?? false, optional: account.optional ?? false };
  });
}

function compareInstructions(before: AnchorIdl, after: AnchorIdl) {
  const current = new Map(before.instructions.map((instruction) => [instruction.name, instruction]));
  const proposed = new Map(after.instructions.map((instruction) => [instruction.name, instruction]));
  const argumentChanges = [];
  const accountChanges = [];
  for (const next of after.instructions.toSorted((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const previous = current.get(next.name);
    if (!previous) continue;
    if (canonicalJson(previous.args) !== canonicalJson(next.args)) {
      argumentChanges.push({ instruction: next.name, before: previous.args, after: next.args });
    }
    const previousAccounts = accountMetas(previous.accounts);
    const nextAccounts = accountMetas(next.accounts);
    if (canonicalJson(previousAccounts) !== canonicalJson(nextAccounts)) {
      accountChanges.push({ instruction: next.name, before: previousAccounts, after: nextAccounts });
    }
  }
  return {
    added: [...proposed.keys()].filter((name) => !current.has(name)).sort(),
    removed: [...current.keys()].filter((name) => !proposed.has(name)).sort(),
    argumentChanges,
    accountChanges,
  };
}

export function reviewIdl(
  current: Buffer | undefined, proposed: Buffer | undefined, program: string,
  hashes: { current?: string; proposed?: string } = {},
) {
  const before = parseIdl(current, program, hashes.current);
  const after = parseIdl(proposed, program, hashes.proposed);
  return {
    status: before.status === 'available' && after.status === 'available' ? 'available' as const : 'unavailable' as const,
    current: summarize(before),
    proposed: summarize(after),
    ...(before.status === 'available' && after.status === 'available'
      ? { instructions: compareInstructions(before.document, after.document) } : {}),
  };
}
