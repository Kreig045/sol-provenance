import { Keypair, PublicKey } from '@solana/web3.js';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import nacl from 'tweetnacl';
import { z } from 'zod';
import {
  canonicalJson, FORMAT_VERSION, type KeyRole, keyMetadataSchema, type Payload, type SignedRecord,
  releaseManifestSchema, type ReleaseManifest, signedReleaseSchema, type SignedRelease,
} from './model.js';
import { checkLocalEntry, readJson } from './store.js';

const KEY_DIRECTORY = 'keys';
const METADATA_SUFFIX = '.public.json';
const KEYPAIR_SUFFIX = '.keypair.json';
const SIGNATURE_DOMAIN = 'sol-provenance:commit:v1\0';
const RELEASE_SIGNATURE_DOMAIN = 'sol-provenance:release:v1\0';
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

function signatureMessage(domain: string, payload: Payload | ReleaseManifest): Buffer {
  return Buffer.from(domain + canonicalJson(payload), 'utf8');
}

export function signPayload(payload: Payload, key: Keypair): SignedRecord {
  const signature = nacl.sign.detached(signatureMessage(SIGNATURE_DOMAIN, payload), key.secretKey);
  return { payload, signature: Buffer.from(signature).toString('hex') };
}

export function assertSignedRecord(record: SignedRecord): void {
  const signer = new PublicKey(record.payload.signer);
  const signature = Buffer.from(record.signature, 'hex');
  if (!nacl.sign.detached.verify(signatureMessage(SIGNATURE_DOMAIN, record.payload), signature, signer.toBytes())) {
    throw new Error(`Invalid Ed25519 signature for commit ${record.payload.commit}`);
  }
}

export function signReleaseManifest(manifest: ReleaseManifest, key: Keypair): SignedRelease {
  const validated = releaseManifestSchema.parse(manifest);
  if (validated.signer !== key.publicKey.toBase58()) throw new Error('The release signer does not match the signing key');
  const signature = nacl.sign.detached(signatureMessage(RELEASE_SIGNATURE_DOMAIN, validated), key.secretKey);
  return { manifest: validated, signature: Buffer.from(signature).toString('hex') };
}

export function verifyReleaseSignature(signed: SignedRelease, trustedSigner: string): ReleaseManifest {
  const { manifest, signature } = signedReleaseSchema.parse(signed);
  const signer = new PublicKey(trustedSigner);
  if (manifest.signer !== signer.toBase58()) throw new Error('The release signer is not trusted');
  if (!nacl.sign.detached.verify(signatureMessage(RELEASE_SIGNATURE_DOMAIN, manifest),
    Buffer.from(signature, 'hex'), signer.toBytes())) {
    throw new Error('Invalid Ed25519 release signature');
  }
  return manifest;
}
