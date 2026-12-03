import { PublicKey } from '@solana/web3.js';
import { z } from 'zod';
import { addressSchema } from './model.js';
import { readJson } from './store.js';

export const POLICY_VERSION = 1;

export const policyEnvelopeSchema = z.strictObject({
  version: z.int().positive(),
  rules: z.array(z.unknown()),
});

const signerSchema = addressSchema.refine((value) => {
  try {
    return new PublicKey(value).toBase58() === value;
  } catch {
    return false;
  }
}, 'Expected a 32-byte Solana public key');
const evidenceSchema = z.enum([
  'signed-release', 'approval', 'current-idl', 'proposed-idl', 'current-lockfile', 'proposed-lockfile',
]);
const ruleSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('trusted-signer'), allowed: z.array(signerSchema).min(1) }),
  z.strictObject({ type: z.literal('matching-executable') }),
  z.strictObject({ type: z.literal('required-evidence'), evidence: evidenceSchema }),
]);

type PolicyRule = z.infer<typeof ruleSchema>;
export type Evidence = z.infer<typeof evidenceSchema>;

export function parsePolicy(input: unknown): { version: number; rules: PolicyRule[] } {
  const document = policyEnvelopeSchema.parse(input);
  if (document.version !== POLICY_VERSION) throw new Error('Unsupported policy version: ' + document.version);
  const rules = document.rules.map((rule, index) => {
    const result = ruleSchema.safeParse(rule);
    if (!result.success) throw new Error('Invalid or unsupported policy rule at index ' + index + ': ' + result.error.message);
    return result.data;
  });
  return { version: POLICY_VERSION, rules };
}

export function readPolicy(path: string) {
  const document = readJson(path, policyEnvelopeSchema);
  if (!document) throw new Error('Policy file is missing');
  return parsePolicy(document);
}

type TrustedSignerRule = Extract<PolicyRule, { type: 'trusted-signer' }>;

export function checkTrustedSigner(rule: TrustedSignerRule, signer?: string) {
  if (signer && rule.allowed.includes(signer)) return undefined;
  return { rule: rule.type, expected: rule.allowed, actual: signer ?? null };
}

type ExecutableComparison = {
  status: 'match' | 'mismatch' | 'unavailable';
  hashMatches?: boolean;
  lengthMatches?: boolean;
  missing?: string;
};

export function checkMatchingExecutable(comparison: ExecutableComparison) {
  if (comparison.status === 'match') return undefined;
  return { rule: 'matching-executable' as const, expected: 'match', actual: comparison };
}

type RequiredEvidenceRule = Extract<PolicyRule, { type: 'required-evidence' }>;
type AvailableEvidence = Partial<Record<Evidence, boolean>>;

export function checkRequiredEvidence(rule: RequiredEvidenceRule, available: AvailableEvidence) {
  if (available[rule.evidence] === true) return undefined;
  return { rule: rule.type, evidence: rule.evidence, expected: 'available', actual: 'unavailable' };
}

type PolicyContext = { signer?: string; comparison: ExecutableComparison; evidence: AvailableEvidence };
type PolicyFailure = NonNullable<
  ReturnType<typeof checkTrustedSigner> | ReturnType<typeof checkMatchingExecutable> | ReturnType<typeof checkRequiredEvidence>
>;

export function evaluatePolicy(policy: ReturnType<typeof parsePolicy>, context: PolicyContext) {
  const failures: PolicyFailure[] = [];
  for (const rule of policy.rules) {
    let failure: PolicyFailure | undefined;
    switch (rule.type) {
      case 'trusted-signer': failure = checkTrustedSigner(rule, context.signer); break;
      case 'matching-executable': failure = checkMatchingExecutable(context.comparison); break;
      case 'required-evidence': failure = checkRequiredEvidence(rule, context.evidence); break;
    }
    if (failure) failures.push(failure);
  }
  return { version: policy.version, status: failures.length ? 'rejected' as const : 'accepted' as const, failures };
}
