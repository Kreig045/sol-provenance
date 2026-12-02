import { PublicKey } from '@solana/web3.js';
import { z } from 'zod';
import { verifyReleaseSignature } from './keys.js';
import { addressSchema, commitSchema, networkSchema, type ReleaseManifest, signedReleaseSchema } from './model.js';
import { readJson } from './store.js';

const publicKeySchema = addressSchema.transform((value, context) => {
  try {
    return new PublicKey(value);
  } catch {
    context.addIssue({ code: 'custom', message: 'Expected a 32-byte Solana public key' });
    return z.NEVER;
  }
});

export const inspectionOptionsSchema = z.strictObject({
  network: networkSchema,
  program: publicKeySchema,
  buffer: publicKeySchema,
  rpcUrl: z.url().optional(),
  manifest: z.string().min(1).optional(),
  signer: publicKeySchema.optional(),
  release: publicKeySchema.optional(),
  guard: publicKeySchema.optional(),
  currentCommit: commitSchema.optional(),
}).refine(({ manifest, signer }) => Boolean(manifest) === Boolean(signer), 'Pass --manifest with --signer')
  .refine(({ release, guard }) => Boolean(release) === Boolean(guard), 'Pass --release with --guard')
  .refine(({ manifest, release }) => Boolean(manifest || release), 'Pass a signed manifest or an on-chain release');

export type InspectionOptions = z.infer<typeof inspectionOptionsSchema>;

export type ExecutableFingerprint = Pick<ReleaseManifest, 'artifactHash' | 'artifactBytes'>;

export function readUpgradeManifest(path: string, signer: PublicKey): ReleaseManifest {
  const signed = readJson(path, signedReleaseSchema);
  if (!signed) throw new Error('Release manifest file is missing');
  return verifyReleaseSignature(signed, signer.toBase58());
}

export function expectedExecutable(manifest?: ReleaseManifest, approved?: ExecutableFingerprint): ExecutableFingerprint | undefined {
  if (!manifest) return approved;
  const { artifactHash, artifactBytes } = manifest;
  if (approved && (approved.artifactHash !== artifactHash || approved.artifactBytes !== artifactBytes)) {
    throw new Error('The signed manifest and on-chain approval disagree about the executable');
  }
  return { artifactHash, artifactBytes };
}
