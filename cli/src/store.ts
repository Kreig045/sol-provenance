import { randomUUID } from 'node:crypto';
import {
  closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import type { z } from 'zod';
import {
  type Bundle, bundleSchema, canonicalJson, pendingAnchorSchema, receiptSchema, recordSchema, settingsSchema,
} from './model.js';

export const SETTINGS_FILE = 'config.json';
export const LEDGER_FILE = 'ledger.jsonl';
export const PENDING_BUNDLE_FILE = 'pending-bundle.json';
export const PENDING_ANCHOR_FILE = 'pending-anchor.json';
export const RELEASES_FILE = 'releases.json';
const STORE_DIRECTORY = '.provenance';
const WRITE_LOCK = 'write.lock';

export function storePath(repoRoot: string): string {
  const store = resolve(repoRoot, STORE_DIRECTORY);
  checkLocalEntry(store, 'directory');
  return store;
}

export function checkLocalEntry(path: string, expected: 'file' | 'directory'): boolean {
  try {
    const entry = lstatSync(path);
    const matches = expected === 'file' ? entry.isFile() : entry.isDirectory();
    if (!matches) throw new Error(`Expected a regular ${expected}: ${path}`);
    return true;
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw failure;
  }
}

export function readText(path: string): string | undefined {
  try {
    return checkLocalEntry(path, 'file') ? readFileSync(path, 'utf8') : undefined;
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw failure;
  }
}

export function parseWithSchema<T>(contents: string, schema: z.ZodType<T>, source: string): T {
  try {
    return schema.parse(JSON.parse(contents));
  } catch (failure) {
    if (failure instanceof Error) throw new Error(`Invalid ${source}: ${failure.message}`);
    throw failure;
  }
}

export function readJson<T>(path: string, schema: z.ZodType<T>): T | undefined {
  const contents = readText(path);
  return contents === undefined ? undefined : parseWithSchema(contents, schema, path);
}

export function replaceText(path: string, contents: string): void {
  const stagedPath = `${path}.${randomUUID()}.tmp`;
  const stagedFile = openSync(stagedPath, 'wx', 0o600);
  try {
    try {
      writeFileSync(stagedFile, contents, 'utf8');
      fsyncSync(stagedFile);
    } finally {
      closeSync(stagedFile);
    }
    renameSync(stagedPath, path);
  } finally {
    rmSync(stagedPath, { force: true });
  }
}

export function replaceJson(path: string, value: Parameters<typeof canonicalJson>[0]): void {
  replaceText(path, `${canonicalJson(value)}\n`);
}

export function readSettings(store: string) {
  const settings = readJson(resolve(store, SETTINGS_FILE), settingsSchema);
  if (!settings) throw new Error('Run pvs init --repo-id <name> in this repository first');
  return settings;
}

export function initializeStore(store: string): void {
  mkdirSync(store, { recursive: true, mode: 0o700 });
}

export async function withWriteLock<T>(store: string, run: () => T | Promise<T>): Promise<T> {
  const lockPath = resolve(store, WRITE_LOCK);
  let lock: number;
  try {
    lock = openSync(lockPath, 'wx', 0o600);
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`Repository writes are locked at ${lockPath}. If all pvs writers have stopped, remove the lock and retry.`);
    }
    throw failure;
  }
  try {
    writeFileSync(lock, `${process.pid}\n`);
    return await run();
  } finally {
    closeSync(lock);
    rmSync(lockPath, { force: true });
  }
}

export function readLedger(store: string) {
  const text = readText(resolve(store, LEDGER_FILE)) ?? '';
  return text.trimEnd().split('\n').filter(Boolean)
    .map((line, index) => parseWithSchema(line, recordSchema, `ledger record ${index + 1}`));
}

export function readPendingBundle(store: string) {
  return readJson(resolve(store, PENDING_BUNDLE_FILE), bundleSchema);
}

export function savePendingBundle(store: string, bundle: Bundle): void {
  replaceJson(resolve(store, PENDING_BUNDLE_FILE), bundle);
}

export function readPendingAnchor(store: string) {
  return readJson(resolve(store, PENDING_ANCHOR_FILE), pendingAnchorSchema);
}

export function readReleases(store: string) {
  return readJson(resolve(store, RELEASES_FILE), receiptSchema.array()) ?? [];
}

export function readReviewInput(path?: string): Buffer | undefined {
  if (!path) return undefined;
  try {
    return readFileSync(path);
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw failure;
  }
}
