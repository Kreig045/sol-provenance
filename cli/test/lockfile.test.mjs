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

test('removes identical revisions and reports ambiguous versions without guessing', () => {
  const current = lockfile([pkg('multi', '1.0.0'), pkg('multi', '2.0.0'), pkg('multi', '3.0.0')]);
  const proposed = lockfile([pkg('multi', '1.0.0'), pkg('multi', '2.1.0'), pkg('multi', '3.1.0')]);
  assert.deepEqual(reviewLockfiles(current, proposed).ambiguous, [{
    name: 'multi', current: [pkg('multi', '2.0.0'), pkg('multi', '3.0.0')],
    proposed: [pkg('multi', '2.1.0'), pkg('multi', '3.1.0')],
  }]);
  assert.equal(parseLockfile(lockfile([pkg('dup', '1.0.0'), pkg('dup', '1.0.0')])).status, 'unavailable');
});

test('reports a crates.io to Git source change alongside an unchanged parallel version', () => {
  const git = 'git+https://example.invalid/tool?branch=stable#1234567890abcdef';
  const current = lockfile([pkg('tool', '1.0.0'), pkg('tool', '2.0.0')]);
  const proposed = lockfile([pkg('tool', '1.0.0'), pkg('tool', '2.0.0', git)]);
  assert.deepEqual(reviewLockfiles(current, proposed).sourceChanges, [
    { name: 'tool', current: cratesIo, proposed: git },
  ]);
  assert.deepEqual(reviewLockfiles(current, proposed).ambiguous, []);
});

test('reports the changed anchor-lang version and leaves ambiguous versions unpaired', () => {
  const before = lockfile([pkg('anchor-lang', '0.31.0'), pkg('anchor-lang', '0.28.0')]);
  const after = lockfile([pkg('anchor-lang', '0.32.1'), pkg('anchor-lang', '0.28.0')]);
  assert.deepEqual(reviewLockfiles(before, after).versionChanges, [
    { name: 'anchor-lang', current: '0.31.0', proposed: '0.32.1' },
  ]);
  const ambiguous = lockfile([pkg('anchor-lang', '0.32.1'), pkg('anchor-lang', '0.29.0')]);
  assert.deepEqual(reviewLockfiles(before, ambiguous).versionChanges, []);
});

test('reports the changed solana-program version separately', () => {
  const before = lockfile([pkg('solana-program', '2.2.0'), pkg('untracked', '1.0.0')]);
  const after = lockfile([pkg('solana-program', '2.3.0'), pkg('untracked', '2.0.0')]);
  assert.deepEqual(reviewLockfiles(before, after).versionChanges, [
    { name: 'solana-program', current: '2.2.0', proposed: '2.3.0' },
  ]);
});
