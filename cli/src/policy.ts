import { z } from 'zod';

export const POLICY_VERSION = 1;

export const policyEnvelopeSchema = z.strictObject({
  version: z.int().positive(),
  rules: z.array(z.unknown()),
});
