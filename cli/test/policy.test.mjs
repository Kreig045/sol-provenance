import assert from 'node:assert/strict';
import test from 'node:test';
import { checkMatchingExecutable, checkRequiredEvidence, checkTrustedSigner, evaluatePolicy, parsePolicy, POLICY_VERSION, policyEnvelopeSchema } from '../dist/policy.js';

test('requires an explicit policy version and a list of rules', () => {
  assert.deepEqual(policyEnvelopeSchema.parse({ version: POLICY_VERSION, rules: [] }), { version: 1, rules: [] });
  assert.throws(() => policyEnvelopeSchema.parse({ rules: [] }));
  assert.throws(() => policyEnvelopeSchema.parse({ version: 1, rules: {} }));
  assert.throws(() => policyEnvelopeSchema.parse({ version: 1, rules: [], spare: true }));
});

test('refuses unknown policy versions, rule names and parameters', () => {
  assert.throws(() => parsePolicy({ version: 2, rules: [] }), /Unsupported policy version: 2/);
  assert.throws(() => parsePolicy({ version: 1, rules: [{ type: 'always-pass' }] }), /unsupported policy rule at index 0/);
  assert.throws(() => parsePolicy({ version: 1, rules: [{ type: 'matching-executable', skip: true }] }),
    /unsupported policy rule at index 0/);
  assert.throws(() => parsePolicy({ version: 1, rules: [{ type: 'trusted-signer', allowed: ['1'.repeat(33)] }] }),
    /32-byte Solana public key/);
  assert.deepEqual(parsePolicy({ version: 1, rules: [{ type: 'required-evidence', evidence: 'approval' }] }).rules,
    [{ type: 'required-evidence', evidence: 'approval' }]);
});

test('accepts the configured signer and reports absent or unexpected signers', () => {
  const trusted = '11111111111111111111111111111111';
  const rule = { type: 'trusted-signer', allowed: [trusted] };
  assert.equal(checkTrustedSigner(rule, trusted), undefined);
  assert.deepEqual(checkTrustedSigner(rule, 'untrusted'), {
    rule: 'trusted-signer', expected: [trusted], actual: 'untrusted',
  });
  assert.equal(checkTrustedSigner(rule).actual, null);
});

test('requires a matching executable and retains hash and length results on refusal', () => {
  assert.equal(checkMatchingExecutable({ status: 'match', hashMatches: true, lengthMatches: true }), undefined);
  const mismatch = { status: 'mismatch', hashMatches: true, lengthMatches: false };
  assert.deepEqual(checkMatchingExecutable(mismatch), { rule: 'matching-executable', expected: 'match', actual: mismatch });
  assert.equal(checkMatchingExecutable({ status: 'unavailable', missing: 'buffer' }).actual.missing, 'buffer');
});

test('requires the selected evidence rather than accepting a different available input', () => {
  const rule = { type: 'required-evidence', evidence: 'proposed-idl' };
  assert.equal(checkRequiredEvidence(rule, { 'proposed-idl': true }), undefined);
  assert.deepEqual(checkRequiredEvidence(rule, { 'current-idl': true }), {
    rule: 'required-evidence', evidence: 'proposed-idl', expected: 'available', actual: 'unavailable',
  });
});

test('lists each failed rule with its expected and actual values', () => {
  const policy = parsePolicy({ version: 1, rules: [
    { type: 'matching-executable' }, { type: 'required-evidence', evidence: 'approval' },
  ] });
  const comparison = { status: 'unavailable', missing: 'buffer' };
  assert.deepEqual(evaluatePolicy(policy, { comparison, evidence: {} }), {
    version: 1, status: 'rejected', failures: [
      { rule: 'matching-executable', expected: 'match', actual: comparison },
      { rule: 'required-evidence', evidence: 'approval', expected: 'available', actual: 'unavailable' },
    ],
  });
});
