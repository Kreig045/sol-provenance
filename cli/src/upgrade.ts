import { PublicKey } from '@solana/web3.js';
import { z } from 'zod';
import { addressSchema, commitSchema, networkSchema } from './model.js';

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
