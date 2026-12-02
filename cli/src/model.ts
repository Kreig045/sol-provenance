import { createHash } from 'node:crypto';
import { z } from 'zod';

export const FORMAT_VERSION = 1;
export const SALTED_BUNDLE_VERSION = 2;
export const HASH_BYTES = 32;
export const MAX_BASIS_POINTS = 10_000;
export const MAX_COMMITS = 0xffff_ffff;
export const MAX_RELEASE_INDEX = (1n << 64n) - 1n;

const repoIdLimit = 128;
const modelNameLimit = 128;
const signerNamePattern = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const base58Address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const base58Signature = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;

export const repoIdSchema = z.string().refine(
  (repoId) => repoId.trim().length > 0 && Buffer.byteLength(repoId) <= repoIdLimit,
  'Repository ID must be nonblank and at most 128 UTF-8 bytes',
);
export const signerNameSchema = z.string().regex(signerNamePattern);
export const addressSchema = z.string().regex(base58Address);
export const transactionSignatureSchema = z.string().regex(base58Signature);
export const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const commitSchema = z.string().regex(/^[a-f0-9]{40}$|^[a-f0-9]{64}$/);
export const networkSchema = z.enum(['localnet', 'devnet']);
export const authorSchema = z.enum(['human', 'ai']);
export const keyRoleSchema = z.enum(['human', 'agent']);
export const countSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const releaseIndexSchema = z.string().regex(/^(0|[1-9][0-9]{0,19})$/)
  .refine((index) => /^\d+$/.test(index) && BigInt(index) <= MAX_RELEASE_INDEX);
export const slotSchema = countSchema;
const commitCountSchema = countSchema.min(1).max(MAX_COMMITS);
const aiBpsSchema = countSchema.max(MAX_BASIS_POINTS);
const versionSchema = z.literal(FORMAT_VERSION);
const signatureSchema = z.string().regex(/^[a-f0-9]{128}$/);

export const settingsSchema = z.strictObject({ version: versionSchema, repoId: repoIdSchema });

export const keyMetadataSchema = z.strictObject({
  version: versionSchema,
  name: signerNameSchema,
  role: keyRoleSchema,
  publicKey: addressSchema,
});

export const payloadSchema = z.strictObject({
  version: versionSchema,
  repoId: repoIdSchema,
  commit: commitSchema,
  commitDigest: hashSchema,
  signer: addressSchema,
  authorType: authorSchema,
  model: z.string().min(1).max(modelNameLimit).optional(),
  aiLines: countSchema,
  humanLines: countSchema,
}).refine((payload) => payload.authorType === 'ai' || payload.model === undefined,
  'A model may only be declared for an AI attestation');

export const recordSchema = z.strictObject({
  payload: payloadSchema,
  signature: signatureSchema,
});

const proofStepSchema = z.strictObject({ side: z.enum(['left', 'right']), hash: hashSchema });
const bundleFields = {
  repoId: repoIdSchema,
  merkleRoot: hashSchema,
  commitCount: commitCountSchema,
  aiBps: aiBpsSchema,
};
const legacyBundleSchema = z.strictObject({
  version: versionSchema,
  ...bundleFields,
  entries: z.array(z.strictObject({ record: recordSchema, proof: z.array(proofStepSchema) })).min(1),
});

const saltedRecordSchema = z.strictObject({ record: recordSchema, salt: hashSchema });
const saltedEntrySchema = saltedRecordSchema.extend({ proof: z.array(proofStepSchema) });
export const saltedBundleSchema = z.strictObject({
  version: z.literal(SALTED_BUNDLE_VERSION),
  ...bundleFields,
  entries: z.array(saltedEntrySchema).min(1),
});
export const disclosureSchema = saltedEntrySchema.extend({ version: z.literal(SALTED_BUNDLE_VERSION) });
export const bundleSchema = z.discriminatedUnion('version', [legacyBundleSchema, saltedBundleSchema]);
export const bundleVersionSchema = z.enum(['1', '2'])
  .transform((version) => version === '1' ? FORMAT_VERSION : SALTED_BUNDLE_VERSION);

export const releaseManifestSchema = z.strictObject({
  version: z.literal(1),
  repoId: repoIdSchema,
  commit: commitSchema,
  merkleRoot: hashSchema,
  artifactHash: hashSchema,
  artifactBytes: countSchema.positive(),
  idlHash: hashSchema.optional(),
  signer: addressSchema,
});

export const signedReleaseSchema = z.strictObject({
  manifest: releaseManifestSchema,
  signature: signatureSchema,
});

export const anchorTargetSchema = z.strictObject({
  network: networkSchema,
  programId: addressSchema,
  authority: addressSchema,
  releaseIndex: releaseIndexSchema,
  signer: addressSchema,
  artifactHash: hashSchema.nullable(),
});

export const receiptSchema = anchorTargetSchema.extend({
  releaseAddress: addressSchema,
  signature: transactionSignatureSchema,
  slot: slotSchema,
  bundle: bundleSchema,
});

export const pendingAnchorSchema = anchorTargetSchema.extend({
  merkleRoot: hashSchema,
  flight: z.strictObject({
    signature: transactionSignatureSchema,
    blockhash: addressSchema,
    lastValidBlockHeight: slotSchema,
    initializeRepo: z.boolean(),
  }).optional(),
});

export type AuthorType = z.infer<typeof authorSchema>;
export type KeyRole = z.infer<typeof keyRoleSchema>;
export type Payload = z.infer<typeof payloadSchema>;
export type SignedRecord = z.infer<typeof recordSchema>;
export type ProofStep = z.infer<typeof proofStepSchema>;
export type Bundle = z.infer<typeof bundleSchema>;
export type LegacyBundle = z.infer<typeof legacyBundleSchema>;
export type SaltedRecord = z.infer<typeof saltedRecordSchema>;
export type SaltedBundle = z.infer<typeof saltedBundleSchema>;
export type Disclosure = z.infer<typeof disclosureSchema>;
export type ReleaseManifest = z.infer<typeof releaseManifestSchema>;
export type SignedRelease = z.infer<typeof signedReleaseSchema>;
export type Network = z.infer<typeof networkSchema>;
export type PendingAnchor = z.infer<typeof pendingAnchorSchema>;
export type ReleaseReceipt = z.infer<typeof receiptSchema>;

type JsonValue = null | boolean | number | string | JsonValue[] | { [name: string]: JsonValue };

export function canonicalJson(value: JsonValue): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const fields = Object.keys(value).sort()
    .map((name) => `${JSON.stringify(name)}:${canonicalJson(value[name])}`);
  return `{${fields.join(',')}}`;
}

export function sha256(...chunks: (Buffer | string)[]): Buffer {
  const digest = createHash('sha256');
  for (const chunk of chunks) digest.update(chunk);
  return digest.digest();
}
