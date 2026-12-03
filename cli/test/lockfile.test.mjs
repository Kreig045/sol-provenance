import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLockfile, reviewLockfiles } from '../dist/lockfile.js';

const cratesIo = 'registry+https://github.com/rust-lang/crates.io-index';
const lockfile = (packages) => Buffer.from(['# Cargo lockfile', 'version = 4', ...packages.flatMap(({ name, version, source }) => [
  '', '[[package]]', 'name = ' + JSON.stringify(name), 'version = ' + JSON.stringify(version),
  ...(source ? ['source = ' + JSON.stringify(source)] : []),
])].join(String.fromCharCode(10)));
const pkg = (name, version, source = cratesIo) => ({ name, version, source });

test('parses Cargo package names, versions and sources from TOML', () => {
  const bytes = lockfile([pkg('anchor-lang', '0.32.1'), { name: 'workspace', version: '0.1.0' }]);
  assert.deepEqual(parseLockfile(bytes), { status: 'available', packages: [
    pkg('anchor-lang', '0.32.1'), { name: 'workspace', version: '0.1.0' },
  ] });
  assert.deepEqual(parseLockfile(), { status: 'unavailable', reason: 'missing' });
  assert.deepEqual(parseLockfile(Buffer.from('version = ')), { status: 'unavailable', reason: 'invalid-format' });
  assert.equal(reviewLockfiles(bytes, bytes).status, 'available');
});
