import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readIdlInput, reviewIdl } from '../dist/idl.js';

test('loads both IDL files as exact bytes and recognizes absent inputs', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'pvs-idl-test-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const current = join(directory, 'current.json');
  const proposed = join(directory, 'proposed.json');
  writeFileSync(current, '{ "revision": 1 }');
  writeFileSync(proposed, '{ "revision": 2 }');
  assert.equal(readIdlInput(current).toString(), '{ "revision": 1 }');
  assert.equal(readIdlInput(proposed).toString(), '{ "revision": 2 }');
  assert.equal(readIdlInput(), undefined);
  assert.equal(readIdlInput(join(directory, 'missing.json')), undefined);
});

const program = '11111111111111111111111111111111';
const data = (value) => Buffer.from(JSON.stringify(value));
const document = (instructions = [], address = program) => ({ address, metadata: { spec: '0.1.0' }, instructions });

test('marks missing files, unsupported formats and unrelated programs as unavailable', () => {
  const valid = data(document());
  assert.equal(reviewIdl(valid, valid, program).status, 'available');
  assert.deepEqual(reviewIdl(valid, undefined, program).proposed, { status: 'unavailable', reason: 'missing' });
  assert.deepEqual(reviewIdl(valid, Buffer.from('not json'), program).proposed,
    { status: 'unavailable', reason: 'invalid-format' });
  assert.deepEqual(reviewIdl(valid, data({ ...document(), metadata: { spec: 'legacy' } }), program).proposed,
    { status: 'unavailable', reason: 'invalid-format' });
  assert.deepEqual(reviewIdl(valid, data(document([], '2'.repeat(32))), program).proposed,
    { status: 'unavailable', reason: 'program-mismatch' });
});
