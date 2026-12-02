import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gitCommitDigest } from '../dist/git.js';
import { loadKeypair } from '../dist/keys.js';
import { buildSaltedBundle, saltRecords } from '../dist/merkle.js';
import { saltedBundleSchema } from '../dist/model.js';
import { resolveReleaseCommit } from '../dist/release.js';
import { PENDING_BUNDLE_FILE, readJson, savePendingBundle } from '../dist/store.js';

const binary = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const rpcUrl = process.env.PVS_TEST_RPC;
const payer = process.env.PVS_TEST_PAYER;
const network = process.env.PVS_TEST_NETWORK ?? 'localnet';
const programId = process.env.PVS_TEST_PROGRAM;
const programBinary = process.env.PVS_TEST_ARTIFACT
  ?? fileURLToPath(new URL('../../target/deploy/sol_provenance.so', import.meta.url));
const commitCount = 5;
const aiCommitCount = 3;
const linesPerCommit = 10;
const expectedAiBps = 6000;
const submissionPollMs = 50;

function project(context) {
  const temp = realpathSync(tmpdir());
  const repo = mkdtempSync(join(temp, 'sol-provenance-test-'));
  context.after(() => {
    assert.equal(resolve(repo, '..'), temp);
    rmSync(repo, { recursive: true, force: true });
  });
  const git = (...arguments_) => execFileSync('git', arguments_, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'user.name', 'SolProvenance Test');
  git('config', 'user.email', 'provenance@example.invalid');
  git('config', 'core.autocrlf', 'false');
  git('config', 'core.hooksPath', '.git/hooks');
  git('config', 'commit.gpgsign', 'false');
  const pvs = (...args) => {
    const result = spawnSync(process.execPath, [binary, ...args], { cwd: repo, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const expectFail = (pattern, ...args) => {
    const result = spawnSync(process.execPath, [binary, ...args], { cwd: repo, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, pattern);
  };
  return { repo, git, pvs, expectFail };
}

function prepareBundle({ repo, git, pvs }) {
  pvs('init', '--repo-id', `prototype-${randomUUID()}`);
  pvs('keygen', '--role', 'agent', '--name', 'agent');
  pvs('keygen', '--role', 'human', '--name', 'reviewer');
  assert.equal(git('check-ignore', '.provenance/keys/agent.keypair.json'), '.provenance/keys/agent.keypair.json');
  const commits = [];
  for (let index = 0; index < commitCount; index += 1) {
    writeFileSync(join(repo, 'example.txt'), `Version ${index}\n`);
    git('add', 'example.txt');
    git('commit', '--quiet', '-m', `test: add example revision ${index}`);
    const commit = git('rev-parse', 'HEAD');
    const isAgent = index < aiCommitCount;
    const attribution = ['--ai-lines', String(isAgent ? linesPerCommit : 0),
      '--human-lines', String(isAgent ? 0 : linesPerCommit)];
    pvs('sign', '--commit', commit, '--author-type', isAgent ? 'ai' : 'human', ...attribution);
    commits.push(commit);
  }
  const bundle = pvs('bundle');
  assert.equal(bundle.commitCount, commitCount);
  assert.equal(bundle.aiBps, expectedAiBps);
  return { commits, bundle };
}

function tamperWithLedger(repo) {
  const ledgerPath = join(repo, '.provenance/ledger.jsonl');
  const ledger = readFileSync(ledgerPath, 'utf8');
  const pattern = `"aiLines":${linesPerCommit}`;
  assert.ok(ledger.includes(pattern));
  writeFileSync(ledgerPath, ledger.replace(pattern, `"aiLines":${linesPerCommit + 1}`));
}

function publishAndCapturePending(repo, args) {
  const pendingPath = join(repo, '.provenance/pending-anchor.json');
  let savedDraft;
  return new Promise((accept, reject) => {
    const capture = setInterval(() => {
      try {
        savedDraft = readFileSync(pendingPath);
      } catch (failure) {
        if (failure.code !== 'ENOENT') {
          clearInterval(capture);
          reject(failure);
        }
      }
    }, submissionPollMs);
    execFile(process.execPath, [binary, ...args], { cwd: repo }, (failure, output, errorOutput) => {
      clearInterval(capture);
      if (failure) reject(new Error(errorOutput || failure.message));
      else accept({ receipt: JSON.parse(output), savedDraft });
    });
  });
}

test('signs five commits offline, builds deterministic proofs, and rejects one altered byte', (context) => {
  const fixture = project(context);
  const { commits, bundle } = prepareBundle(fixture);
  const pendingPath = join(fixture.repo, '.provenance', PENDING_BUNDLE_FILE);
  const savedTime = new Date('2000-01-01T00:00:00Z');
  utimesSync(pendingPath, savedTime, savedTime);
  assert.equal(fixture.pvs('bundle').merkleRoot, bundle.merkleRoot);
  assert.equal(statSync(pendingPath).mtimeMs, savedTime.getTime());
  for (const commit of commits) {
    const report = fixture.pvs('verify', '--commit', commit);
    assert.equal(report.signatureVerified, true);
    assert.equal(report.gitDigestVerified, true);
    assert.equal(report.merkleProofVerified, true);
    assert.equal(report.networkVerified, false);
  }
  tamperWithLedger(fixture.repo);
  fixture.expectFail(/Invalid Ed25519 signature/, 'verify', '--commit', commits[0]);
});

test('builds version 2 proofs from persisted salts and reuses the pending root', (context) => {
  const fixture = project(context);
  const { commits, bundle } = prepareBundle(fixture);
  fixture.expectFail(/Disclosures require a version 2 bundle/, 'disclose', '--commit', commits[0]);
  const pendingPath = join(fixture.repo, '.provenance', PENDING_BUNDLE_FILE);
  const salted = fixture.pvs('bundle', '--proof-version', '2');
  const pending = readJson(pendingPath, saltedBundleSchema);

  assert.notEqual(salted.merkleRoot, bundle.merkleRoot);
  assert.equal(new Set(pending.entries.map(({ salt }) => salt)).size, commits.length);
  assert.equal(fixture.pvs('bundle').merkleRoot, salted.merkleRoot);
  const disclosure = fixture.pvs('disclose', '--commit', commits[0]);
  assert.deepEqual(disclosure, {
    version: 2, ...pending.entries.find(({ record }) => record.payload.commit === commits[0]),
  });
  const serialized = JSON.stringify(disclosure);
  for (const { record, salt } of pending.entries) {
    if (record.payload.commit === commits[0]) continue;
    assert(!serialized.includes(record.payload.commit));
    assert(!serialized.includes(salt));
  }
  const proofPath = join(fixture.repo, 'disclosure.json');
  writeFileSync(proofPath, serialized);
  const verification = spawnSync(process.execPath, [binary, 'verify-disclosure', '--proof', proofPath,
    '--root', salted.merkleRoot], { cwd: resolve(fixture.repo, '..'), encoding: 'utf8' });
  assert.equal(verification.status, 0, verification.stderr);
  assert.deepEqual(JSON.parse(verification.stdout), {
    verified: true, repoId: pending.repoId, commit: commits[0],
    signer: disclosure.record.payload.signer, merkleRoot: salted.merkleRoot,
  });
  for (const commit of commits) {
    assert.equal(fixture.pvs('verify', '--commit', commit).merkleProofVerified, true);
  }
});

test('requires the release source to be a Git commit in the bundle', (context) => {
  const { repo, git } = project(context);
  git('commit', '--quiet', '--allow-empty', '-m', 'Release source');
  const commit = git('rev-parse', 'HEAD');
  git('commit', '--quiet', '--allow-empty', '-m', 'Another revision');
  const unrelated = git('rev-parse', 'HEAD');
  const payload = { commit, commitDigest: gitCommitDigest(repo, commit) };
  const bundle = { entries: [{ record: { payload } }] };

  assert.equal(resolveReleaseCommit(repo, commit.slice(0, 12), bundle), commit);
  assert.throws(() => resolveReleaseCommit(repo, unrelated, bundle), /not in the release bundle/);
  assert.throws(() => resolveReleaseCommit(repo, '0'.repeat(commit.length), bundle), /missing or ambiguous/);
  payload.commitDigest = '0'.repeat(64);
  assert.throws(() => resolveReleaseCommit(repo, commit, bundle), /does not match the signed Git commit digest/);
});

test('keeps per-record salts in the private pending bundle', (context) => {
  const { repo, pvs } = project(context);
  const fixture = JSON.parse(readFileSync(new URL('../../docs/english/devnet-upgrade.json', import.meta.url), 'utf8'));
  const { bundle } = fixture.release;
  pvs('init', '--repo-id', bundle.repoId);
  const records = bundle.entries.map(({ record }) => record);
  const salted = saltRecords(records);
  assert.notEqual(saltRecords(records)[0].salt, salted[0].salt);

  const store = join(repo, '.provenance');
  const pending = buildSaltedBundle(bundle.repoId, salted);
  savePendingBundle(store, pending);
  assert.deepEqual(readJson(join(store, PENDING_BUNDLE_FILE), saltedBundleSchema), pending);
});

test('signs and verifies a release via pvs and rejects altered evidence', (context) => {
  const { repo, git, pvs, expectFail } = project(context);
  git('commit', '--quiet', '--allow-empty', '-m', 'Release source');
  const commit = git('rev-parse', 'HEAD');
  const artifact = join(repo, 'program.so');
  const manifest = join(repo, 'manifest.json');
  writeFileSync(artifact, 'release bytes');
  pvs('init', '--repo-id', 'signed-release');
  const { publicKey } = pvs('keygen', '--role', 'human', '--name', 'reviewer');
  pvs('sign', '--commit', commit, '--author-type', 'human');
  const bundle = pvs('bundle');
  const signed = pvs('sign-release', '--commit', commit, '--artifact', artifact);
  writeFileSync(manifest, JSON.stringify(signed));
  const args = ['verify-release', '--manifest', manifest, '--artifact', artifact, '--signer', publicKey];
  assert.deepEqual(pvs(...args), { verified: true, ...signed.manifest, networkVerified: false });
  assert.equal(signed.manifest.merkleRoot, bundle.merkleRoot);

  writeFileSync(artifact, 'altered bytes');
  expectFail(/artifact hash does not match/, ...args);
  writeFileSync(manifest, JSON.stringify({ ...signed, manifest: { ...signed.manifest, commit: '0'.repeat(commit.length) } }));
  expectFail(/Invalid Ed25519 release signature/, ...args);
});

test('counts added lines and signs same input idempotently', (context) => {
  const { repo, git, pvs, expectFail } = project(context);
  pvs('init', '--repo-id', 'manual-and-default-counts');
  pvs('keygen', '--role', 'human', '--name', 'reviewer');
  writeFileSync(join(repo, 'example.txt'), 'first\nsecond\n');
  git('add', 'example.txt');
  git('commit', '--quiet', '-m', 'test: create text');
  const commit = git('rev-parse', 'HEAD');
  const sign = ['sign', '--commit', commit, '--author-type', 'human'];
  const attestation = pvs(...sign);
  assert.equal(attestation.payload.humanLines, 2);
  assert.equal(attestation.payload.aiLines, 0);
  assert.deepEqual(pvs(...sign), attestation);
  expectFail(/already has a different attestation/, ...sign, '--ai-lines', '1', '--human-lines', '1');
});

test('rejects redirected provenance directories', (context) => {
  const fixture = project(context);
  const destination = join(fixture.repo, 'other-store');
  const store = join(fixture.repo, '.provenance');
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  mkdirSync(destination);
  symlinkSync(destination, store, linkType);
  fixture.expectFail(/Expected a regular directory/, 'init', '--repo-id', 'redirected');
  rmSync(store);
  fixture.pvs('init', '--repo-id', 'local');
  symlinkSync(destination, join(store, 'keys'), linkType);
  fixture.expectFail(/Expected a regular directory/, 'keygen', '--role', 'human', '--name', 'reviewer');
});

test('anchors a five-commit bundle, recovers its receipt, and verifies the finalized transaction and artifact',
  { skip: !(payer && (rpcUrl || network === 'devnet')), timeout: 180_000 }, async (context) => {
    const fixture = project(context);
    const { commits, bundle } = prepareBundle(fixture);
    const authority = loadKeypair(resolve(payer)).publicKey.toBase58();
    const artifact = join(fixture.repo, 'release.so');
    copyFileSync(resolve(programBinary), artifact);
    const chain = ['--network', network, '--authority', authority,
      ...(rpcUrl ? ['--rpc-url', rpcUrl] : []), ...(programId ? ['--program-id', programId] : [])];
    const anchorArgs = ['anchor', ...chain, '--payer', resolve(payer), '--artifact', artifact];
    const store = join(fixture.repo, '.provenance');
    const pendingBundle = readFileSync(join(store, 'pending-bundle.json'));
    const { receipt, savedDraft } = await publishAndCapturePending(fixture.repo, anchorArgs);
    assert.equal(receipt.releaseIndex, '0');
    assert.equal(receipt.merkleRoot, bundle.merkleRoot);
    assert.equal(receipt.commitCount, commitCount);
    assert.equal(receipt.aiBps, expectedAiBps);
    assert.ok(savedDraft);
    rmSync(join(store, 'releases.json'));
    writeFileSync(join(store, 'pending-bundle.json'), pendingBundle);
    writeFileSync(join(store, 'pending-anchor.json'), savedDraft);
    assert.deepEqual(fixture.pvs(...anchorArgs), receipt);
    const receiptsPath = join(store, 'releases.json');
    const savedReceipts = readFileSync(receiptsPath, 'utf8');
    writeFileSync(join(store, 'pending-anchor.json'), savedDraft);
    writeFileSync(receiptsPath, JSON.stringify([{ ...JSON.parse(savedReceipts)[0], slot: receipt.slot + 1 }]));
    fixture.expectFail(/The stored receipt does not match the finalized release/, ...anchorArgs);
    writeFileSync(receiptsPath, savedReceipts);
    assert.deepEqual(fixture.pvs(...anchorArgs), receipt);
    const comparison = fixture.pvs('verify', '--commit', commits[0], '--artifact', artifact);
    assert.equal(comparison.artifactHashMatches, true);
    assert.equal(comparison.artifactVerified, false);
    const report = fixture.pvs('verify', '--commit', commits[0], ...chain, '--artifact', artifact);
    assert.equal(report.networkVerified, true);
    assert.equal(report.signature, receipt.signature);
    assert.equal(report.slot, receipt.slot);
    assert.equal(report.artifactHashMatches, true);
    assert.equal(report.artifactVerified, true);
    writeFileSync(artifact, 'altered binary');
    fixture.expectFail(/artifact hash does not match/, 'verify', '--commit', commits[0], ...chain, '--artifact', artifact);
    tamperWithLedger(fixture.repo);
    fixture.expectFail(/Invalid Ed25519 signature/, 'verify', '--commit', commits[0], ...chain);
    context.diagnostic(JSON.stringify({
      network, program: receipt.programId, release: receipt.releaseAddress,
      transaction: receipt.signature, slot: receipt.slot, commits: receipt.commitCount, aiBps: receipt.aiBps,
    }));
  });
