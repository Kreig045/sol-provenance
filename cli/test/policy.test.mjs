import assert from 'node:assert/strict';
import test from 'node:test';
import { POLICY_VERSION, policyEnvelopeSchema } from '../dist/policy.js';

test('requires an explicit policy version and a list of rules', () => {
  assert.deepEqual(policyEnvelopeSchema.parse({ version: POLICY_VERSION, rules: [] }), { version: 1, rules: [] });
  assert.throws(() => policyEnvelopeSchema.parse({ rules: [] }));
  assert.throws(() => policyEnvelopeSchema.parse({ version: 1, rules: {} }));
  assert.throws(() => policyEnvelopeSchema.parse({ version: 1, rules: [], spare: true }));
});
