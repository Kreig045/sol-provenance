import { readFileSync } from 'node:fs';
import { compareAccountLayouts } from './borsh.js';
import { type AnchorIdl, idlSchema, type InstructionAccount } from './idl-model.js';
import { canonicalJson, sha256 } from './model.js';

export function readIdlInput(path?: string): Buffer | undefined {
  if (!path) return undefined;
  try {
    return readFileSync(path);
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw failure;
  }
}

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
      ? {
        instructions: compareInstructions(before.document, after.document),
        layouts: compareAccountLayouts(before.document, after.document),
      } : {}),
  };
}
