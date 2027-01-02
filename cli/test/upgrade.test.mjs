import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { Keypair, PublicKey } from '@solana/web3.js';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  RELEASE_APPROVAL_DISCRIMINATOR, assertReleaseApprovalHeader, assertReleaseApprovalSize,
  decodeReleaseApproval, releaseAddress,
} from '../dist/chain.js';
import { sha256 } from '../dist/model.js';
import { signReleaseManifest } from '../dist/keys.js';
import { LOADER_V3, readProgramDeployment, readUpgradeBuffer } from '../dist/loader.js';
import { compareExecutable, expectedExecutable, fingerprintExecutable, inspectionOptionsSchema, readUpgradeApproval, readUpgradeManifest } from '../dist/upgrade.js';

const publicKey = '11111111111111111111111111111111';
const target = { network: 'localnet', program: publicKey, buffer: publicKey };
const manifestInput = { manifest: 'release.json', signer: publicKey };

test('matches the ReleaseApproval discriminator serialized by Rust', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  assert.deepEqual(RELEASE_APPROVAL_DISCRIMINATOR, fixture.subarray(0, 8));
});

test('requires the exact ReleaseApproval account size', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  assert.doesNotThrow(() => assertReleaseApprovalSize(fixture));
  assert.throws(() => assertReleaseApprovalSize(fixture.subarray(1)), /expected 675 bytes, got 674/);
  assert.throws(() => assertReleaseApprovalSize(Buffer.concat([fixture, Buffer.alloc(1)])), /expected 675 bytes, got 676/);
});

test('validates the ReleaseApproval header before reading fields', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  assert.doesNotThrow(() => assertReleaseApprovalHeader(fixture));
  assert.throws(() => assertReleaseApprovalHeader(fixture.subarray(1)), /account size/);

  const wrongAccount = Buffer.from(fixture);
  sha256('account:DemoUpgradeApproval').copy(wrongAccount, 0, 0, 8);
  assert.throws(() => decodeReleaseApproval(wrongAccount), /Invalid ReleaseApproval account discriminator/);
});

test('rejects a truncated ReleaseApproval account with a valid discriminator', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  const truncated = fixture.subarray(0, -1);
  assert.throws(() => decodeReleaseApproval(truncated), /Invalid ReleaseApproval account size: expected 675 bytes, got 674/);
});

test('decodes every ReleaseApproval field from the Rust fixture', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  assert.deepEqual(decodeReleaseApproval(fixture), {
    release: new PublicKey(Buffer.alloc(32, 1)),
    configVersion: 9_007_199_254_740_993n,
    targetProgram: new PublicKey(Buffer.alloc(32, 2)),
    programData: new PublicKey(Buffer.alloc(32, 3)),
    deploymentSlot: 987_654_321n,
    executableHash: '04'.repeat(32),
    executableLen: 42_517,
    voterCount: 2,
    voters: [new PublicKey(Buffer.alloc(32, 5)), new PublicKey(Buffer.alloc(32, 6))],
    ready: true,
    cancelled: false,
    used: false,
  });
});

test('rejects a zero executable length in ReleaseApproval', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  fixture.writeUInt32LE(0, 152);
  assert.throws(() => decodeReleaseApproval(fixture), /Invalid ReleaseApproval executable length/);
});

test('bounds the ReleaseApproval voter count to 16 keys', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  const voterCountOffset = 156;
  for (const count of [0, 16]) {
    const account = Buffer.from(fixture);
    account.writeUInt32LE(count, voterCountOffset);
    const flagsOffset = voterCountOffset + 4 + count * 32;
    account.fill(0, flagsOffset, flagsOffset + 3);
    const approval = decodeReleaseApproval(account);
    assert.equal(approval.voterCount, count);
    assert.equal(approval.voters.length, count);
  }
  fixture.writeUInt32LE(17, voterCountOffset);
  assert.throws(() => decodeReleaseApproval(fixture), /Invalid ReleaseApproval voter count/);
});

test('reads ReleaseApproval flags after the declared voter list', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  fixture.writeUInt32LE(0, 156);
  fixture.set([0, 1, 0], 160);
  const cancelled = decodeReleaseApproval(fixture);
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.used, false);

  fixture.writeUInt32LE(16, 156);
  fixture.set([1, 0, 1], 672);
  const used = decodeReleaseApproval(fixture);
  assert.equal(used.cancelled, false);
  assert.equal(used.used, true);
});

test('rejects a non-boolean ReleaseApproval flag', () => {
  const fixture = readFileSync(new URL('./fixtures/release-approval.bin', import.meta.url));
  const flagsOffset = 224;
  for (const [index, name] of ['ready', 'cancelled', 'used'].entries()) {
    const malformed = Buffer.from(fixture);
    malformed.writeUInt8(2, flagsOffset + index);
    assert.throws(() => decodeReleaseApproval(malformed), {
      message: `Invalid ReleaseApproval ${name} flag: expected 0 or 1, got 2`,
    });
  }
});

test('requires a target, buffer and release evidence for inspection', () => {
  assert(inspectionOptionsSchema.safeParse({ ...target, ...manifestInput }).success);
  assert(inspectionOptionsSchema.safeParse({ ...target, release: publicKey, guard: publicKey }).success);
  assert.throws(() => inspectionOptionsSchema.parse(target), /signed manifest or an on-chain release/);
  assert.throws(() => inspectionOptionsSchema.parse({ ...target, manifest: 'release.json' }), /--manifest with --signer/);
  assert.throws(() => inspectionOptionsSchema.parse({ ...target, release: publicKey }), /--release with --guard/);
  assert.throws(() => inspectionOptionsSchema.parse({ ...target, ...manifestInput, buffer: undefined }));
});

test('validates all public keys and the RPC URL before reading the chain', () => {
  for (const name of ['program', 'buffer', 'signer', 'release', 'guard']) {
    const malformed = { ...target, ...manifestInput, release: publicKey, guard: publicKey, [name]: '1'.repeat(33) };
    const result = inspectionOptionsSchema.safeParse(malformed);
    assert.equal(result.success, false);
    assert(result.error.issues.some((issue) => issue.path[0] === name));
  }
  assert.throws(() => inspectionOptionsSchema.parse({ ...target, ...manifestInput, rpcUrl: 'not a URL' }));
  assert.equal(inspectionOptionsSchema.parse({ ...target, ...manifestInput }).program.toBase58(), publicKey);
});

test('uses a trusted manifest or approval as the expected executable', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'pvs-upgrade-test-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'manifest.json');
  const signer = Keypair.generate();
  const fingerprint = { artifactHash: '12'.repeat(32), artifactBytes: 3 };
  const manifest = {
    version: 1, repoId: 'inspection', commit: 'a'.repeat(40), merkleRoot: '34'.repeat(32),
    signer: signer.publicKey.toBase58(), ...fingerprint,
  };
  writeFileSync(path, JSON.stringify(signReleaseManifest(manifest, signer)));
  const verified = readUpgradeManifest(path, signer.publicKey);
  assert.deepEqual(expectedExecutable(verified), fingerprint);
  assert.deepEqual(expectedExecutable(undefined, fingerprint), fingerprint);
  assert.deepEqual(expectedExecutable(verified, fingerprint), fingerprint);
  assert.throws(() => readUpgradeManifest(path, Keypair.generate().publicKey), /signer is not trusted/);
  assert.throws(() => expectedExecutable(verified, { ...fingerprint, artifactBytes: 4 }), /approval disagree/);
});

function account(owner, data, executable = false) {
  return { owner, data, executable, lamports: 1, rentEpoch: 0 };
}

function deployedProgram(program, authority, slot = 25) {
  const [programData] = PublicKey.findProgramAddressSync([program.toBuffer()], LOADER_V3);
  const programAccount = Buffer.alloc(36);
  programAccount.writeUInt32LE(2);
  programData.toBuffer().copy(programAccount, 4);
  const data = Buffer.alloc(45);
  data.writeUInt32LE(3);
  data.writeBigUInt64LE(BigInt(slot), 4);
  if (authority) {
    data[12] = 1;
    authority.toBuffer().copy(data, 13);
  }
  return {
    programData,
    accounts: new Map([
      [program.toBase58(), account(LOADER_V3, programAccount, true)],
      [programData.toBase58(), account(LOADER_V3, data)],
    ]),
  };
}

test('reads the canonical ProgramData and validates its link to the program', async () => {
  const program = Keypair.generate().publicKey;
  const upgradeAuthority = Keypair.generate().publicKey;
  const { programData, accounts } = deployedProgram(program, upgradeAuthority);
  const rpc = { getMultipleAccountsInfo: async (keys) => keys.map((key) => accounts.get(key.toBase58()) ?? null) };
  assert.deepEqual(await readProgramDeployment(rpc, program), { programData, slot: 25, upgradeAuthority });

  const programAccount = accounts.get(program.toBase58());
  programAccount.data[4] ^= 1;
  await assert.rejects(readProgramDeployment(rpc, program), /Invalid loader-v3 Program account/);
  programAccount.data[4] ^= 1;
  const data = accounts.get(programData.toBase58());
  data.data[0] = 0;
  await assert.rejects(readProgramDeployment(rpc, program), /Invalid loader-v3 ProgramData account/);
  accounts.delete(programData.toBase58());
  assert.equal(await readProgramDeployment(rpc, program), undefined);
});

function guardedRelease(program, executable, slot = 25) {
  const guard = Keypair.generate().publicKey;
  const repository = Keypair.generate().publicKey;
  const release = releaseAddress(guard, repository, '0');
  const [approval] = PublicKey.findProgramAddressSync([Buffer.from('demo-approval'), release.toBuffer(), program.toBuffer()], guard);
  const [authority] = PublicKey.findProgramAddressSync([Buffer.from('demo-upgrade'), repository.toBuffer(), program.toBuffer()], guard);
  const root = 'ab'.repeat(32);
  const releaseData = Buffer.alloc(167);
  sha256('account:Release').copy(releaseData, 0, 0, 8);
  repository.toBuffer().copy(releaseData, 8);
  Buffer.from(root, 'hex').copy(releaseData, 48);
  releaseData.writeUInt32LE(1, 80);
  releaseData[86] = 1;
  Buffer.from(executable.artifactHash, 'hex').copy(releaseData, 87);
  guard.toBuffer().copy(releaseData, 119);

  const approvalData = Buffer.alloc(53);
  sha256('account:DemoUpgradeApproval').copy(approvalData, 0, 0, 8);
  Buffer.from(executable.artifactHash, 'hex').copy(approvalData, 8);
  approvalData.writeUInt32LE(executable.artifactBytes, 40);
  approvalData.writeBigUInt64LE(BigInt(slot), 44);
  return { guard, release, approval, authority, root, releaseData, approvalData };
}

test('distinguishes a release awaiting approval, a current approval and a stale or used approval', async () => {
  const program = Keypair.generate().publicKey;
  const fingerprint = { artifactHash: 'ca'.repeat(32), artifactBytes: 3 };
  const fixture = guardedRelease(program, fingerprint);
  const { guard, release, approval, authority, releaseData, approvalData } = fixture;
  const { programData } = deployedProgram(program, authority);
  const deployment = { programData, slot: 25, upgradeAuthority: authority };
  const accounts = new Map([[release.toBase58(), account(guard, releaseData)]]);
  const rpc = { getAccountInfo: async (key) => accounts.get(key.toBase58()) ?? null };
  const read = (state = deployment) => readUpgradeApproval(rpc, guard, release, program, state);

  assert.equal((await read()).state, 'not-approved');
  accounts.set(approval.toBase58(), account(guard, approvalData));
  const approved = await read();
  assert.equal(approved.state, 'approved');
  assert.deepEqual(approved.executable, fingerprint);
  assert.equal((await read({ ...deployment, slot: 26 })).state, 'stale');
  assert.equal((await read({ ...deployment, upgradeAuthority: null })).state, 'authority-mismatch');
  approvalData[52] = 1;
  assert.equal((await read()).state, 'used');
  approvalData[8] ^= 1;
  await assert.rejects(read(), /approval does not match the on-chain release/);
});

function bufferAccount(code, authority) {
  const header = Buffer.alloc(37);
  header.writeUInt32LE(1);
  if (authority) {
    header[4] = 1;
    authority.toBuffer().copy(header, 5);
  }
  return account(LOADER_V3, Buffer.concat([header, code]));
}

test('checks the loader-v3 owner and state before using a buffer', async () => {
  const buffer = Keypair.generate().publicKey;
  const authority = Keypair.generate().publicKey;
  const value = bufferAccount(Buffer.from('abc'), authority);
  const rpc = { getAccountInfo: async () => value };
  assert((await readUpgradeBuffer(rpc, buffer)).authority.equals(authority));
  value.owner = PublicKey.default;
  await assert.rejects(readUpgradeBuffer(rpc, buffer), /Invalid loader-v3 Buffer account/);
  value.owner = LOADER_V3;
  value.data[0] = 3;
  await assert.rejects(readUpgradeBuffer(rpc, buffer), /Invalid loader-v3 Buffer account/);
});

test('separates exactly the executable bytes from the loader-v3 buffer header', async () => {
  const buffer = Keypair.generate().publicKey;
  const code = Buffer.from([9, 8, 0, 0]);
  for (const authority of [Keypair.generate().publicKey, null]) {
    const rpc = { getAccountInfo: async () => bufferAccount(code, authority) };
    const result = await readUpgradeBuffer(rpc, buffer);
    assert.deepEqual(result.executable, code);
    assert.deepEqual(result.authority, authority);
  }
});

test('includes trailing zero bytes in the executable hash and length', () => {
  const code = Buffer.from([9, 8, 0, 0]);
  const actual = fingerprintExecutable(code);
  assert.equal(actual.artifactBytes, 4);
  assert.equal(actual.artifactHash, createHash('sha256').update(code).digest('hex'));
  assert.notEqual(actual.artifactHash, fingerprintExecutable(code.subarray(0, 2)).artifactHash);
});

test('compares executable hash and length independently', () => {
  const expected = { artifactHash: 'ab'.repeat(32), artifactBytes: 24 };
  assert.deepEqual(compareExecutable(expected, expected), { status: 'match', hashMatches: true, lengthMatches: true });
  assert.deepEqual(compareExecutable(expected, { ...expected, artifactHash: 'cd'.repeat(32) }),
    { status: 'mismatch', hashMatches: false, lengthMatches: true });
  assert.deepEqual(compareExecutable(expected, { ...expected, artifactBytes: 25 }),
    { status: 'mismatch', hashMatches: true, lengthMatches: false });
  assert.deepEqual(compareExecutable(expected), { status: 'unavailable', missing: 'buffer' });
});

const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const run = promisify(execFile);

async function inspectionFixture(context) {
  const directory = mkdtempSync(join(tmpdir(), 'pvs-inspection-'));
  const program = Keypair.generate().publicKey;
  const buffer = Keypair.generate().publicKey;
  const reviewer = Keypair.generate();
  const code = Buffer.from([2, 3, 4, 0]);
  const executable = fingerprintExecutable(code);
  const guard = guardedRelease(program, executable);
  const { accounts, programData } = deployedProgram(program, guard.authority);
  accounts.set(guard.release.toBase58(), account(guard.guard, guard.releaseData));
  accounts.set(buffer.toBase58(), bufferAccount(code, guard.authority));
  const networkAccount = (address) => {
    const value = accounts.get(address);
    return value ? { ...value, owner: value.owner.toBase58(), data: [value.data.toString('base64'), 'base64'] } : null;
  };
  const requests = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const { id, method, params } = JSON.parse(body);
    requests.push(method);
    const value = method === 'getMultipleAccounts' ? params[0].map(networkAccount) : networkAccount(params[0]);
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ jsonrpc: '2.0', id, result: { context: { slot: 30 }, value } }));
  });
  context.after(async () => {
    await new Promise((done) => server.close(done));
    rmSync(directory, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const manifest = {
    version: 1, repoId: 'inspection', commit: 'a'.repeat(40), merkleRoot: guard.root,
    signer: reviewer.publicKey.toBase58(), ...executable,
  };
  const path = join(directory, 'manifest.json');
  writeFileSync(path, JSON.stringify(signReleaseManifest(manifest, reviewer)));
  const args = ['--network', 'localnet', '--rpc-url', 'http://127.0.0.1:' + server.address().port,
    '--program', program.toBase58(), '--buffer', buffer.toBase58()];
  const signature = ['--manifest', path, '--signer', reviewer.publicKey.toBase58()];
  const approval = ['--release', guard.release.toBase58(), '--guard', guard.guard.toBase58()];
  const invoke = async (...options) => {
    try {
      const { stdout, stderr } = await run(process.execPath, [cli, 'inspect-upgrade', ...args, ...options], { cwd: directory });
      return { code: 0, stdout, stderr };
    } catch (failure) {
      if (typeof failure.code !== 'number') throw failure;
      return { code: failure.code, stdout: failure.stdout, stderr: failure.stderr };
    }
  };
  return { accounts, buffer, code, executable, guard, program, programData, invoke, signature, approval, requests,
    directory, manifest, reviewer, manifestPath: path };
}

test('reports the reviewed buffer and the release awaiting approval as JSON', async (context) => {
  const fixture = await inspectionFixture(context);
  const result = await fixture.invoke(...fixture.signature, ...fixture.approval, '--current-commit', 'b'.repeat(40));
  assert.equal(result.code, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.network, 'localnet');
  assert.equal(report.program, fixture.program.toBase58());
  assert.equal(report.buffer, fixture.buffer.toBase58());
  assert.equal(report.current.programData, fixture.programData.toBase58());
  assert.equal(report.current.commit, 'b'.repeat(40));
  assert.deepEqual(report.proposed, { commit: 'a'.repeat(40), release: fixture.guard.release.toBase58() });
  assert.equal(report.approval.state, 'not-approved');
  assert.equal(report.approval.bufferAuthorityMatches, true);
  assert.deepEqual(report.expected, fixture.executable);
  assert.deepEqual(report.actual, fixture.executable);
  assert.equal(report.comparison.status, 'match');
});

test('inspect-upgrade accepts matching bytes and rejects mismatches or unavailable buffers', async (context) => {
  const fixture = await inspectionFixture(context);
  const { accounts, buffer, code, guard, invoke, approval } = fixture;
  accounts.set(guard.approval.toBase58(), account(guard.guard, guard.approvalData));
  const read = async () => {
    const result = await invoke(...approval);
    return { exit: result.code, ...JSON.parse(result.stdout) };
  };
  const match = await read();
  assert.equal(match.exit, 0);
  assert.equal(match.approval.state, 'approved');
  assert.deepEqual(match.comparison, { status: 'match', hashMatches: true, lengthMatches: true });

  accounts.set(buffer.toBase58(), bufferAccount(Buffer.from([1, 1, 1, 0]), guard.authority));
  const wrongHash = await read();
  assert.equal(wrongHash.exit, 1);
  assert.deepEqual(wrongHash.comparison, { status: 'mismatch', hashMatches: false, lengthMatches: true });

  accounts.set(buffer.toBase58(), bufferAccount(code.subarray(0, 3), guard.authority));
  const wrongLength = await read();
  assert.equal(wrongLength.exit, 1);
  assert.deepEqual(wrongLength.comparison, { status: 'mismatch', hashMatches: false, lengthMatches: false });

  accounts.delete(buffer.toBase58());
  const missing = await read();
  assert.equal(missing.exit, 1);
  assert.equal(missing.actual, null);
  assert.deepEqual(missing.comparison, { status: 'unavailable', missing: 'buffer' });
});

test('inspect-upgrade rejects an invalid address before contacting RPC', async (context) => {
  const fixture = await inspectionFixture(context);
  const result = await fixture.invoke(...fixture.signature, '--buffer', '1'.repeat(33));
  assert.equal(result.code, 1);
  assert.match(result.stderr, /32-byte Solana public key/);
  assert.deepEqual(fixture.requests, []);
});

test('inspect-upgrade compares a reviewed pair of signed Anchor IDLs', async (context) => {
  const fixture = await inspectionFixture(context);
  const { program, directory, reviewer, manifest, manifestPath, signature, invoke } = fixture;
  const instruction = (name, args = [], accounts = []) => ({ name, discriminator: [1, 2, 3, 4], args, accounts });
  const idl = (instructions) => Buffer.from(JSON.stringify({
    address: program.toBase58(), metadata: { spec: '0.1.0' }, instructions,
  }));
  const before = idl([
    instruction('retire'),
    instruction('configure', [{ name: 'limit', type: 'u64' }], [{ name: 'vault', writable: true }]),
  ]);
  const after = idl([
    instruction('activate'),
    instruction('configure', [{ name: 'limit', type: 'u128' }], [{ name: 'vault', signer: true }]),
  ]);
  const currentIdl = join(directory, 'current-idl.json');
  const proposedIdl = join(directory, 'proposed-idl.json');
  const currentManifest = join(directory, 'current-manifest.json');
  writeFileSync(currentIdl, before);
  writeFileSync(proposedIdl, after);
  writeFileSync(currentManifest, JSON.stringify(signReleaseManifest({
    ...manifest, commit: 'b'.repeat(40), idlHash: sha256(before).toString('hex'),
  }, reviewer)));
  writeFileSync(manifestPath, JSON.stringify(signReleaseManifest({
    ...manifest, idlHash: sha256(after).toString('hex'),
  }, reviewer)));

  const args = [...signature, '--current-idl', currentIdl, '--proposed-idl', proposedIdl,
    '--current-manifest', currentManifest, '--current-signer', manifest.signer];
  const valid = await invoke(...args);
  assert.equal(valid.code, 0, valid.stderr);
  const report = JSON.parse(valid.stdout);
  assert.equal(report.current.commit, 'b'.repeat(40));
  assert.deepEqual(report.idl.current, { status: 'available', hashVerified: true });
  assert.deepEqual(report.idl.proposed, { status: 'available', hashVerified: true });
  assert.deepEqual(report.idl.instructions, {
    added: ['activate'], removed: ['retire'],
    argumentChanges: [{
      instruction: 'configure', before: [{ name: 'limit', type: 'u64' }], after: [{ name: 'limit', type: 'u128' }],
    }],
    accountChanges: [{
      instruction: 'configure',
      before: [{ path: ['vault'], signer: false, writable: true, optional: false }],
      after: [{ path: ['vault'], signer: true, writable: false, optional: false }],
    }],
  });

  writeFileSync(proposedIdl, Buffer.concat([after, Buffer.from([10])]));
  const changed = await invoke(...args);
  assert.equal(changed.code, 1, changed.stderr);
  assert.deepEqual(JSON.parse(changed.stdout).idl.proposed, { status: 'unavailable', reason: 'hash-mismatch' });
});

test('inspect-upgrade reports Borsh field order, types, variants and unavailable layouts together', async (context) => {
  const fixture = await inspectionFixture(context);
  const field = (name, type) => ({ name, type });
  const definition = (name, fields) => ({ name, type: { kind: 'struct', fields } });
  const variants = (names) => ({ name: 'Mode', type: { kind: 'enum', variants: names.map((name) => ({ name })) } });
  const document = (types) => ({
    address: fixture.program.toBase58(), metadata: { spec: '0.1.0' }, instructions: [],
    accounts: ['Vault', 'Opaque'].map((name) => ({ name, discriminator: [1] })), types,
  });
  const mode = field('mode', { defined: { name: 'Mode' } });
  const owner = field('owner', 'pubkey');
  const opaque = definition('Opaque', []);
  const current = join(fixture.directory, 'current-idl.json');
  const proposed = join(fixture.directory, 'proposed-idl.json');
  writeFileSync(current, JSON.stringify(document([
    definition('Vault', [owner, field('limit', 'u64'), mode]), variants(['Open', 'Closed']), opaque,
  ])));
  writeFileSync(proposed, JSON.stringify(document([
    definition('Vault', [field('limit', 'u128'), owner, mode]), variants(['Closed', 'Open']),
    { ...opaque, serialization: 'bytemuck' },
  ])));
  const result = await fixture.invoke(...fixture.signature, '--current-idl', current, '--proposed-idl', proposed);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).idl.layouts, [
    { account: 'Opaque', status: 'unavailable', current: null, proposed: 'Unsupported serialization: Opaque' },
    { account: 'Vault', status: 'compared', changes: [
      { kind: 'field-order', path: [], before: ['owner', 'limit', 'mode'], after: ['limit', 'owner', 'mode'] },
      { kind: 'field-type', path: ['limit'], before: 'u64', after: 'u128' },
      { kind: 'variant-order', path: ['mode'], before: ['Open', 'Closed'], after: ['Closed', 'Open'] },
    ] },
  ]);
});

test('inspect-upgrade accepts independent current and proposed Cargo.lock paths', async (context) => {
  const fixture = await inspectionFixture(context);
  const current = join(fixture.directory, 'Cargo.lock');
  const proposed = join(fixture.directory, 'new-Cargo.lock');
  writeFileSync(current, 'version = 4');
  const args = [...fixture.signature, '--current-lockfile', current, '--proposed-lockfile', proposed];
  const read = async () => {
    const result = await fixture.invoke(...args);
    assert.equal(result.code, 0, result.stderr);
    return JSON.parse(result.stdout).lockfile;
  };
  const missing = await read();
  assert.equal(missing.status, 'unavailable');
  assert.deepEqual(missing.proposed, { status: 'unavailable', reason: 'missing' });
  writeFileSync(proposed, 'version = 4');
  assert.equal((await read()).status, 'available');
});

test('inspect-upgrade finds the source and tracked version changes in the Cargo.lock pair', async (context) => {
  const fixture = await inspectionFixture(context);
  const path = (side) => fileURLToPath(new URL('./fixtures/cargo-lock/' + side + '/Cargo.lock', import.meta.url));
  const result = await fixture.invoke(...fixture.signature, '--current-lockfile', path('current'),
    '--proposed-lockfile', path('proposed'));
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).lockfile, {
    status: 'available', current: { status: 'available' }, proposed: { status: 'available' }, ambiguous: [],
    sourceChanges: [{ name: 'review-helper', current: 'registry+https://github.com/rust-lang/crates.io-index',
      proposed: 'git+https://example.invalid/review-helper?branch=stable#1234567890abcdef1234567890abcdef12345678' }],
    versionChanges: [
      { name: 'anchor-lang', current: '0.31.1', proposed: '0.32.1' },
      { name: 'solana-program', current: '2.2.1', proposed: '2.3.0' },
    ],
  });
});

test('inspect-upgrade applies policy rules to an accepted and a rejected release', async (context) => {
  const fixture = await inspectionFixture(context);
  const policy = join(fixture.directory, 'policy.json');
  const current = join(fixture.directory, 'Cargo.lock');
  writeFileSync(current, 'version = 4');
  const rules = [
    { type: 'trusted-signer', allowed: [fixture.manifest.signer] },
    { type: 'matching-executable' },
    { type: 'required-evidence', evidence: 'current-lockfile' },
  ];
  writeFileSync(policy, JSON.stringify({ version: 2, rules }));
  const invalid = await fixture.invoke(...fixture.signature, '--policy', policy);
  assert.equal(invalid.code, 1);
  assert.match(invalid.stderr, /Unsupported policy version: 2/);
  assert.deepEqual(fixture.requests, []);

  writeFileSync(policy, JSON.stringify({ version: 1, rules }));
  const accepted = await fixture.invoke(...fixture.signature, '--policy', policy, '--current-lockfile', current);
  assert.equal(accepted.code, 0, accepted.stderr);
  assert.deepEqual(JSON.parse(accepted.stdout).policy, { version: 1, status: 'accepted', failures: [] });

  fixture.accounts.set(fixture.buffer.toBase58(), bufferAccount(Buffer.from([1, 1, 1, 0]), fixture.guard.authority));
  const rejected = await fixture.invoke(...fixture.signature, '--policy', policy);
  assert.equal(rejected.code, 1, rejected.stderr);
  assert.deepEqual(JSON.parse(rejected.stdout).policy, { version: 1, status: 'rejected', failures: [
    { rule: 'matching-executable', expected: 'match', actual: { status: 'mismatch', hashMatches: false, lengthMatches: true } },
    { rule: 'required-evidence', evidence: 'current-lockfile', expected: 'available', actual: 'unavailable' },
  ] });
});
