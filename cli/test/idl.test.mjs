import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { resolveAccountLayouts } from '../dist/borsh.js';
import { accountTypeDefinitions, idlSchema } from '../dist/idl-model.js';
import { reviewIdl } from '../dist/idl.js';
import { readReviewInput } from '../dist/store.js';

test('loads both IDL files as exact bytes and recognizes absent inputs', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'pvs-idl-test-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const current = join(directory, 'current.json');
  const proposed = join(directory, 'proposed.json');
  writeFileSync(current, '{ "revision": 1 }');
  writeFileSync(proposed, '{ "revision": 2 }');
  assert.equal(readReviewInput(current).toString(), '{ "revision": 1 }');
  assert.equal(readReviewInput(proposed).toString(), '{ "revision": 2 }');
  assert.equal(readReviewInput(), undefined);
  assert.equal(readReviewInput(join(directory, 'missing.json')), undefined);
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

test('verifies supplied IDLs against signed digests without normalizing the file bytes', () => {
  const valid = data(document());
  const hash = createHash('sha256').update(valid).digest('hex');
  const checked = reviewIdl(valid, valid, program, { current: hash });
  assert.deepEqual(checked.current, { status: 'available', hashVerified: true });
  assert.deepEqual(checked.proposed, { status: 'available', hashVerified: false });
  const changed = Buffer.concat([valid, Buffer.from([10])]);
  assert.deepEqual(reviewIdl(valid, changed, program, { proposed: hash }).proposed,
    { status: 'unavailable', reason: 'hash-mismatch' });
});

const instruction = (name, args = [], accounts = []) => ({ name, args, accounts, discriminator: [1, 2, 3] });

test('lists added and removed IDL instructions in stable order', () => {
  const before = data(document([instruction('old'), instruction('keep')]));
  const after = data(document([instruction('z_new'), instruction('keep'), instruction('a_new')]));
  const { instructions } = reviewIdl(before, after, program);
  assert.deepEqual(instructions.added, ['a_new', 'z_new']);
  assert.deepEqual(instructions.removed, ['old']);
});

test('reports changed argument types and order while ignoring JSON key order', () => {
  const previous = [{ name: 'limit', type: 'u64' }, { name: 'count', type: 'u8' }];
  const next = [{ type: 'u8', name: 'count' }, { type: 'i64', name: 'limit' }];
  const before = data(document([instruction('set', previous), instruction('keep', previous)]));
  const after = data(document([instruction('set', next), instruction('keep', previous.map(({ name, type }) => ({ type, name })))]));
  assert.deepEqual(reviewIdl(before, after, program).instructions.argumentChanges,
    [{ instruction: 'set', before: previous, after: next }]);
});

test('compares nested account paths and defaults omitted flags to false', () => {
  const previous = [{ name: 'group', accounts: [{ name: 'vault', writable: true }, { name: 'own' }] }];
  const next = [{ name: 'group', accounts: [{ name: 'own', signer: true }, { name: 'vault', optional: true }] }];
  const before = data(document([instruction('set', [], previous), instruction('keep', [], [{ name: 'vault' }])]));
  const after = data(document([instruction('set', [], next), instruction('keep', [], [{ name: 'vault', signer: false }])]));
  assert.deepEqual(reviewIdl(before, after, program).instructions.accountChanges, [{
    instruction: 'set',
    before: [
      { path: ['group', 'vault'], signer: false, writable: true, optional: false },
      { path: ['group', 'own'], signer: false, writable: false, optional: false },
    ],
    after: [
      { path: ['group', 'own'], signer: true, writable: false, optional: false },
      { path: ['group', 'vault'], signer: false, writable: false, optional: true },
    ],
  }]);
});

const declaration = (name) => ({ name, discriminator: [1] });
const definition = (name, fields = []) => ({ name, type: { kind: 'struct', fields } });

test('links accounts to matching type definitions without adding unreferenced types', () => {
  const vault = definition('Vault');
  const idl = idlSchema.parse({
    ...document(), accounts: [declaration('Vault'), declaration('Missing')], types: [definition('Other'), vault],
  });
  assert.deepEqual([...accountTypeDefinitions(idl)], [['Vault', vault], ['Missing', undefined]]);
});

const field = (name, type) => ({ name, type });
const defined = (name) => ({ defined: { name } });
const accountsDocument = (accounts, types) => ({ ...document(), accounts: accounts.map(declaration), types });

test('resolves nested Borsh shapes and isolates missing, recursive and non-Borsh definitions', () => {
  const vault = definition('Vault', [field('holders', { vec: defined('Holder') })]);
  const holder = definition('Holder', [field('key', 'pubkey'), field('quantity', { option: 'u64' })]);
  const loop = definition('Loop', [field('child', defined('Loop'))]);
  const zeroCopy = { ...definition('ZeroCopy'), serialization: 'bytemuck' };
  const idl = idlSchema.parse(accountsDocument(['Vault', 'Missing', 'Loop', 'ZeroCopy'], [vault, holder, loop, zeroCopy]));
  const layouts = resolveAccountLayouts(idl);
  assert.deepEqual(layouts.get('Vault'), {
    status: 'available',
    layout: { kind: 'struct', fields: [{
      name: 'holders', layout: { kind: 'vec', item: { kind: 'struct', fields: [
        { name: 'key', layout: { kind: 'scalar', type: 'pubkey' } },
        { name: 'quantity', layout: { kind: 'option', item: { kind: 'scalar', type: 'u64' } } },
      ] } },
    }] },
  });
  assert.match(layouts.get('Missing').reason, /Missing type definition/);
  assert.match(layouts.get('Loop').reason, /Recursive type/);
  assert.match(layouts.get('ZeroCopy').reason, /Unsupported serialization/);
});

const inspectLayouts = (before, after) => reviewIdl(data(before), data(after), program).layouts;

test('identifies which account layout is unavailable and why', () => {
  const before = accountsDocument(['Vault'], [definition('Vault', [field('owner', 'pubkey')])]);
  const after = accountsDocument(['Vault'], [definition('Vault', [field('owner', defined('MissingOwner'))])]);
  assert.deepEqual(inspectLayouts(before, after), [{
    account: 'Vault', status: 'unavailable', current: null,
    proposed: 'Missing type definition: MissingOwner',
  }]);
});

test('reports added, removed and reordered Borsh fields independently', () => {
  const before = accountsDocument(['Vault'], [definition('Vault', [
    field('owner', 'pubkey'), field('removed', 'u8'), field('limit', 'u64'),
  ])]);
  const after = accountsDocument(['Vault'], [definition('Vault', [
    field('limit', 'u64'), field('new', 'bool'), field('owner', 'pubkey'),
  ])]);
  assert.deepEqual(inspectLayouts(before, after), [{ account: 'Vault', status: 'compared', changes: [
    { kind: 'field-removed', path: ['removed'] },
    { kind: 'field-added', path: ['new'] },
    { kind: 'field-order', path: [], before: ['owner', 'limit'], after: ['limit', 'owner'] },
  ] }]);
});

test('compares a nested Borsh field type and the exact size of a fixed array', () => {
  const account = definition('Vault', [field('holder', defined('Holder')), field('data', 'bytes')]);
  const before = accountsDocument(['Vault'], [account, definition('Holder', [
    field('limit', 'u64'), field('history', { array: ['u8', 4] }),
  ])]);
  const after = accountsDocument(['Vault'], [
    definition('Vault', [field('holder', defined('Holder')), field('data', { vec: 'u8' })]),
    definition('Holder', [field('limit', 'u128'), field('history', { array: ['i8', 8] })]),
  ]);
  assert.deepEqual(inspectLayouts(before, after)[0].changes, [
    { kind: 'field-type', path: ['holder', 'limit'], before: 'u64', after: 'u128' },
    { kind: 'array-length', path: ['holder', 'history'], before: 4, after: 8 },
    { kind: 'field-type', path: ['holder', 'history', 'item'], before: 'u8', after: 'i8' },
  ]);
});

const enumeration = (name, variants) => ({ name, type: { kind: 'enum', variants } });
const variant = (name, fields) => ({ name, fields });

test('reports enum variant additions, removals and ordinal changes', () => {
  const account = definition('Vault', [field('mode', defined('Mode'))]);
  const before = accountsDocument(['Vault'], [
    account, enumeration('Mode', [variant('Open'), variant('Deprecated'), variant('Closed')]),
  ]);
  const after = accountsDocument(['Vault'], [
    account, enumeration('Mode', [variant('Closed'), variant('Paused'), variant('Open')]),
  ]);
  assert.deepEqual(inspectLayouts(before, after)[0].changes, [
    { kind: 'variant-removed', path: ['mode', 'Deprecated'] },
    { kind: 'variant-added', path: ['mode', 'Paused'] },
    { kind: 'variant-order', path: ['mode'], before: ['Open', 'Deprecated', 'Closed'], after: ['Closed', 'Paused', 'Open'] },
  ]);
});

test('reports nested named and tuple fields inside matching enum variants', () => {
  const account = definition('Vault', [field('mode', defined('Mode'))]);
  const before = accountsDocument(['Vault'], [account, enumeration('Mode', [
    variant('Open', [field('limit', 'u64'), field('owner', 'pubkey')]),
    variant('Closed', ['u8']),
  ])]);
  const after = accountsDocument(['Vault'], [account, enumeration('Mode', [
    variant('Open', [field('owner', 'pubkey'), field('limit', 'u128'), field('flag', 'bool')]),
    variant('Closed', ['u16']),
  ])]);
  assert.deepEqual(inspectLayouts(before, after)[0].changes, [
    { kind: 'field-added', path: ['mode', 'Open', 'flag'] },
    { kind: 'field-order', path: ['mode', 'Open'], before: ['limit', 'owner'], after: ['owner', 'limit'] },
    { kind: 'field-type', path: ['mode', 'Open', 'limit'], before: 'u64', after: 'u128' },
    { kind: 'field-type', path: ['mode', 'Closed', '0'], before: 'u8', after: 'u16' },
  ]);
});
