import { z } from 'zod';
import { addressSchema, commitSchema, networkSchema } from './model.js';

export const inspectionOptionsSchema = z.strictObject({
  network: networkSchema,
  program: addressSchema,
  buffer: addressSchema,
  rpcUrl: z.url().optional(),
  manifest: z.string().min(1).optional(),
  signer: addressSchema.optional(),
  release: addressSchema.optional(),
  guard: addressSchema.optional(),
  currentCommit: commitSchema.optional(),
}).refine(({ manifest, signer }) => Boolean(manifest) === Boolean(signer), 'Pass --manifest with --signer')
  .refine(({ release, guard }) => Boolean(release) === Boolean(guard), 'Pass --release with --guard')
  .refine(({ manifest, release }) => Boolean(manifest || release), 'Pass a signed manifest or an on-chain release');

export type InspectionOptions = z.infer<typeof inspectionOptionsSchema>;
