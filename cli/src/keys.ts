import { Keypair, PublicKey } from '@solana/web3.js';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import nacl from 'tweetnacl';
import { z } from 'zod';
import {
  canonicalJson, FORMAT_VERSION, type KeyRole, keyMetadataSchema, type Payload, type SignedRecord,
} from './model.js';
import { checkLocalEntry, readJson } from './store.js';

const KEY_DIRECTORY = 'keys';
const METADATA_SUFFIX = '.public.json';
const KEYPAIR_SUFFIX = '.keypair.json';
const SIGNATURE_DOMAIN = 'sol-provenance:commit:v1\0';
const keypairSchema = z.array(z.number().int().min(0).max(255)).length(nacl.sign.secretKeyLength);

export function loadKeypair(path: string): Keypair {
  try {
    const keyBytes = keypairSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
    return Keypair.fromSecretKey(Uint8Array.from(keyBytes));
  } catch {
    throw new Error(`Invalid Ed25519 keypair file: ${path}`);
  }
}

export function generateKey(store: string, role: KeyRole, name: string) {
  const keyDirectory = resolve(store, KEY_DIRECTORY);
  checkLocalEntry(keyDirectory, 'directory');
  mkdirSync(keyDirectory, { recursive: true, mode: 0o700 });
  const key = Keypair.generate();
  const metadata = keyMetadataSchema.parse({ version: FORMAT_VERSION, role, name, publicKey: key.publicKey.toBase58() });
  const keyPath = resolve(keyDirectory, `${name}${KEYPAIR_SUFFIX}`);
  writeFileSync(keyPath, JSON.stringify(Array.from(key.secretKey)), { flag: 'wx', mode: 0o600 });
  try {
    writeFileSync(resolve(keyDirectory, `${name}${METADATA_SUFFIX}`), canonicalJson(metadata), { flag: 'wx', mode: 0o600 });
  } catch (failure) {
    rmSync(keyPath);
    throw failure;
  }
  return metadata;
}

export function selectKey(store: string, role: KeyRole, name?: string): Keypair {
  const keyDirectory = resolve(store, KEY_DIRECTORY);
  const keyFiles = checkLocalEntry(keyDirectory, 'directory') ? readdirSync(keyDirectory) : [];
  const names = name ? [`${name}${METADATA_SUFFIX}`] : keyFiles.filter((path) => path.endsWith(METADATA_SUFFIX));
  const candidates = names.map((path) => readJson(resolve(keyDirectory, path), keyMetadataSchema))
    .filter((metadata) => metadata?.role === role);
  if (candidates.length !== 1 || !candidates[0]) {
    throw new Error(`Choose one ${role} signing key with --key <name>, or create one with pvs keygen`);
  }
  const metadata = candidates[0];
  const keyPath = resolve(keyDirectory, `${metadata.name}${KEYPAIR_SUFFIX}`);
  checkLocalEntry(keyPath, 'file');
  const key = loadKeypair(keyPath);
  if (key.publicKey.toBase58() !== metadata.publicKey) throw new Error('Signing key does not match its public metadata');
  return key;
}

function signatureMessage(payload: Payload): Buffer {
  return Buffer.from(SIGNATURE_DOMAIN + canonicalJson(payload), 'utf8');
}

export function signPayload(payload: Payload, key: Keypair): SignedRecord {
  const signature = nacl.sign.detached(signatureMessage(payload), key.secretKey);
  return { payload, signature: Buffer.from(signature).toString('hex') };
}

export function assertSignedRecord(record: SignedRecord): void {
  const signer = new PublicKey(record.payload.signer);
  const signature = Buffer.from(record.signature, 'hex');
  if (!nacl.sign.detached.verify(signatureMessage(record.payload), signature, signer.toBytes())) {
    throw new Error(`Invalid Ed25519 signature for commit ${record.payload.commit}`);
  }
}
