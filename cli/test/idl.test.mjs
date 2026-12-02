import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readIdlInput } from '../dist/idl.js';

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
