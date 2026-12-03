import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  Keypair, PublicKey, SYSVAR_CLOCK_PUBKEY, SYSVAR_RENT_PUBKEY,
  SystemProgram, Transaction, TransactionInstruction,
} from '@solana/web3.js';
import { connect, LOCAL_PROGRAM, repositoryAddress } from '../dist/chain.js';
import { loadKeypair } from '../dist/keys.js';

const { values: options } = parseArgs({
  options: {
    devnet: { type: 'boolean' },
    payer: { type: 'string' },
    guard: { type: 'string' },
    target: { type: 'string' },
    source: { type: 'string' },
  },
});

const network = options.devnet ? 'devnet' : 'localnet';
if (options.devnet && !(options.payer && options.guard && options.target && options.source)) {
  throw new Error('Pass --devnet with --payer, --guard, --target and --source');
}
if (!options.devnet && Object.keys(options).length !== 0) throw new Error('Localnet takes no arguments');

const prefix = fileURLToPath(new URL('../../target/deploy/', import.meta.url));
const pvsCli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const fixtureSource = fileURLToPath(new URL('../../tests/fixtures/upgrade-target/', import.meta.url));
const guard = new PublicKey(options.guard ?? LOCAL_PROGRAM);
const repoId = options.devnet ? 'devnet-upgrade-demo-' + new PublicKey(options.target).toBase58() : 'local-upgrade-demo';
const loader = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
const programDataHeaderBytes = 45;
const startupDeadlineMs = 60_000;
const receiptDeadlineMs = options.devnet ? 120_000 : 20_000;
const receiptPollMs = options.devnet ? 1500 : 250;
const rpcPort = 18_899;
const rpcUrl = options.devnet ? 'https://api.devnet.solana.com' : `http://127.0.0.1:${rpcPort}`;
const commitment = 'finalized';
const guardBinary = join(prefix, 'sol_provenance.so');
const originalBinary = join(prefix, 'demo-v1', 'upgrade_target.so');
const approvedBinary = join(prefix, 'demo-v2', 'upgrade_target.so');

function command(cwd, executable, args, env = process.env) {
  return execFileSync(executable, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
}

function writeKey(directory, name, keypair) {
  const path = join(directory, `${name}.keypair.json`);
  writeFileSync(path, JSON.stringify(Array.from(keypair.secretKey)), { mode: 0o600, flag: 'wx' });
  return path;
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function instruction(name, keys, args = Buffer.alloc(0)) {
  const discriminator = Buffer.from(digest(`global:${name}`).slice(0, 16), 'hex');
  return new TransactionInstruction({ programId: guard, keys, data: Buffer.concat([discriminator, args]) });
}

function meta(pubkey, isWritable = false, isSigner = false) {
  return { pubkey, isWritable, isSigner };
}

async function requireAvailablePort(port) {
  const server = createServer().listen(port, '127.0.0.1');
  try {
    await once(server, 'listening');
  } finally {
    server.close();
  }
}

async function waitForValidator(connection, validator, payer) {
  const deadline = Date.now() + startupDeadlineMs;
  while (validator.exitCode === null && Date.now() < deadline) {
    try {
      // Genesis programs become visible after their deployment slot.
      if (await connection.getSlot('finalized') > 0 && await connection.getBalance(payer, 'finalized') > 0) return;
    } catch {
      // The RPC socket becomes available after genesis is loaded.
    }
    await delay(250);
  }
  throw new Error('The validator did not finalize a funded slot after genesis');
}

function startValidator(directory, payer, target, authority, logPath) {
  const log = openSync(logPath, 'a', 0o600);
  try {
    return spawn('solana-test-validator', [
      // Agave 2.3.13 otherwise creates a log symlink, which requires extra privileges on Windows.
      '--log', '--ledger', join(directory, 'ledger'), '--bind-address', '127.0.0.1', '--gossip-host', '127.0.0.1',
      '--rpc-port', String(rpcPort), '--gossip-port', String(rpcPort + 3), '--faucet-port', '0', '--faucet-sol', '0',
      '--mint', payer.toBase58(), '--upgradeable-program', guard.toBase58(), guardBinary, 'none',
      '--upgradeable-program', target.toBase58(), originalBinary, authority.toBase58(),
    ], { cwd: directory, stdio: ['ignore', log, log], windowsHide: true });
  } finally {
    closeSync(log);
  }
}

function anchorRelease(directory, payerPath, authority) {
  const userGitConfig = join(directory, 'gitconfig');
  writeFileSync(userGitConfig, '', { flag: 'wx' });
  const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')));
  gitEnv.GIT_CONFIG_NOSYSTEM = '1';
  gitEnv.GIT_CONFIG_GLOBAL = userGitConfig;
  const workingTree = options.source ? realpathSync(options.source) : directory;
  const git = (...args) => command(workingTree, 'git', args, gitEnv);
  if (options.devnet) {
    assert.equal(realpathSync(git('rev-parse', '--show-toplevel')), workingTree, 'Pass the source checkout root');
    assert.equal(git('status', '--porcelain', '--untracked-files=no'), '', 'Use a clean source checkout');
  } else {
    createFixtureCommit(directory, git);
  }

  const pvs = (...args) => JSON.parse(command(workingTree, process.execPath, [pvsCli, ...args], gitEnv));
  const commit = git('rev-parse', 'HEAD');
  pvs('init', '--repo-id', repoId);
  const { publicKey: signer } = pvs('keygen', '--role', 'human', '--name', 'reviewer');
  pvs('sign', '--commit', commit, '--author-type', 'human');
  pvs('bundle', '--proof-version', '2');
  const manifest = join(directory, 'manifest.json');
  writeFileSync(manifest, JSON.stringify(pvs('sign-release', '--commit', commit, '--artifact', approvedBinary)));
  const policy = join(directory, 'policy.json');
  writeFileSync(policy, JSON.stringify({ version: 1, rules: [
    { type: 'trusted-signer', allowed: [signer] }, { type: 'matching-executable' },
  ] }));
  const releaseOptions = ['--network', network, '--rpc-url', rpcUrl, '--authority', authority.toBase58(),
    '--program-id', guard.toBase58(), '--artifact', approvedBinary];
  const receipt = pvs('anchor', ...releaseOptions, '--payer', payerPath);
  const evidence = pvs('verify', '--commit', commit, ...releaseOptions);
  assert(evidence.networkVerified && evidence.artifactVerified, 'Release verification failed');
  const publicReceipt = join(directory, 'receipt.json');
  const releases = JSON.parse(readFileSync(join(workingTree, '.provenance', 'releases.json'), 'utf8'));
  const fullReceipt = releases.find((release) => release.signature === receipt.signature);
  assert(fullReceipt, 'Finalized release receipt is missing');
  writeFileSync(publicReceipt, JSON.stringify(fullReceipt));
  const verified = pvs('verify-release', '--manifest', manifest, '--signer', signer, '--receipt', publicReceipt, ...releaseOptions);
  assert(verified.verified && verified.networkVerified, 'Signed release verification failed');
  const proof = join(directory, 'disclosure.json');
  writeFileSync(proof, JSON.stringify(pvs('disclose', '--commit', commit)));
  assert(pvs('verify-disclosure', '--proof', proof, '--root', receipt.merkleRoot).verified, 'Selective proof verification failed');
  return { commit, receipt, manifest, signer, policy };
}

function createFixtureCommit(directory, git) {
  git('init', '--quiet');
  git('config', 'core.hooksPath', '.git/hooks');
  git('config', 'core.autocrlf', 'false');
  const sourceTree = join(directory, 'upgrade-target');
  mkdirSync(join(sourceTree, 'src'), { recursive: true });
  for (const file of ['Cargo.toml', 'src/lib.rs']) {
    copyFileSync(join(fixtureSource, file), join(sourceTree, file));
  }
  writeFileSync(join(directory, 'release.txt'), 'Upgrade demo v2: build with the version-two feature.\n');
  git('add', 'release.txt', 'upgrade-target');
  git('-c', 'user.name=SolProvenance Demo', '-c', 'user.email=provenance@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'test: prepare upgrade demo');
}

function stageBuffer(directory, payerPath, authority, label, binary) {
  const buffer = Keypair.generate();
  const bufferPath = writeKey(directory, label, buffer);
  const writeOptions = options.devnet ? ['--use-rpc'] : [];
  runSolana(directory, payerPath, 'program', 'write-buffer', binary, '--buffer', bufferPath,
    '--buffer-authority', payerPath, ...writeOptions);
  runSolana(directory, payerPath, 'program', 'set-buffer-authority', buffer.publicKey.toBase58(),
    '--buffer-authority', payerPath, '--new-buffer-authority', authority.toBase58());
  return buffer.publicKey;
}

function runSolana(directory, payerPath, ...args) {
  return command(directory, 'solana', ['--url', rpcUrl, '--keypair', payerPath, '--commitment', commitment, ...args]);
}

async function withRpcRetry(request) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      const transient = /fetch failed|timeout|ECONNRESET|\b(?:429|502|503|504)\b/i.test(String(error));
      if (!options.devnet || !transient || attempt === 3) throw error;
      await delay(1000 * 2 ** attempt);
    }
  }
}

async function send(connection, payer, update) {
  const latest = await withRpcRetry(() => connection.getLatestBlockhash(commitment));
  const transaction = new Transaction({ feePayer: payer.publicKey, blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight }).add(update);
  transaction.sign(payer);
  const bytes = transaction.serialize();
  const signature = await withRpcRetry(() => connection.sendRawTransaction(bytes, { skipPreflight: true }));
  const deadline = Date.now() + receiptDeadlineMs;
  while (Date.now() < deadline) {
    const receipt = await withRpcRetry(() => connection.getTransaction(signature, { commitment }));
    if (receipt?.meta) return { signature, meta: receipt.meta };
    await delay(receiptPollMs);
  }
  throw new Error(`Transaction receipt unavailable for ${signature}`);
}

async function assertInstalled(connection, programData, expected) {
  const account = await withRpcRetry(() => connection.getAccountInfo(programData, commitment));
  assert(account?.owner.equals(loader), 'Target ProgramData is missing');
  const code = account.data.subarray(programDataHeaderBytes);
  const actual = digest(code.subarray(0, expected.length));
  assert.equal(actual, digest(expected), 'Installed executable differs');
  assert(code.subarray(expected.length).every((byte) => byte === 0), 'ProgramData has unexpected trailing bytes');
  return actual;
}

function inspectBuffer(directory, target, release, buffer, evidence) {
  const result = spawnSync(process.execPath, [pvsCli, 'inspect-upgrade', '--network', network,
    '--rpc-url', rpcUrl, '--program', target.toBase58(), '--buffer', buffer.toBase58(),
    '--release', release.toBase58(), '--guard', guard.toBase58(), '--manifest', evidence.manifest,
    '--signer', evidence.signer, '--policy', evidence.policy,
  ], { cwd: directory, encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  assert(result.stdout && (result.status === 0 || result.status === 1), result.stderr || 'Inspection produced no report');
  return { code: result.status, report: JSON.parse(result.stdout) };
}

async function demonstrateUpgrade(connection, directory, payer, payerPath, target, authority, repository) {
  const original = readFileSync(originalBinary);
  const approved = readFileSync(approvedBinary);
  assert.equal(original.length, approved.length, 'Demo binaries must have equal lengths for the hash check');
  assert.notEqual(digest(original), digest(approved), 'Demo binaries must be different');
  const [programData] = PublicKey.findProgramAddressSync([target.toBuffer()], loader);
  await assertInstalled(connection, programData, original);
  console.error(`Anchoring the demo release on ${network}.`);
  const evidence = anchorRelease(directory, payerPath, payer.publicKey);
  const { commit, receipt } = evidence;
  const release = new PublicKey(receipt.releaseAddress);
  if (options.devnet) {
    console.error(`Release anchor: ${receipt.signature}`);
    runSolana(directory, payerPath, 'program', 'set-upgrade-authority', target.toBase58(),
      '--new-upgrade-authority', authority.toBase58(), '--skip-new-upgrade-authority-signer-check');
  }
  const approvedBuffer = stageBuffer(directory, payerPath, authority, 'approved-buffer', approvedBinary);
  const beforeApproval = inspectBuffer(directory, target, release, approvedBuffer, evidence);
  assert.equal(beforeApproval.code, 0, JSON.stringify(beforeApproval.report));
  assert.equal(beforeApproval.report.approval.state, 'not-approved');
  assert.equal(beforeApproval.report.comparison.status, 'match');
  assert.equal(beforeApproval.report.policy.status, 'accepted');

  const [approval] = PublicKey.findProgramAddressSync([Buffer.from('demo-approval'), release.toBuffer(), target.toBuffer()], guard);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(approved.length);
  const authorization = await send(connection, payer, instruction('approve_demo_upgrade', [
    meta(payer.publicKey, true, true), meta(repository), meta(release), meta(target), meta(programData),
    meta(authority), meta(approval, true), meta(SystemProgram.programId),
  ], length));
  assert.equal(authorization.meta.err, null, authorization.meta.logMessages?.join('\n'));
  if (options.devnet) console.error(`Approval transaction: ${authorization.signature}`);

  const execute = (buffer) => send(connection, payer, instruction('execute_demo_upgrade', [
    meta(repository), meta(release), meta(target, true), meta(programData, true), meta(buffer, true),
    meta(authority), meta(payer.publicKey, true), meta(approval, true), meta(SYSVAR_RENT_PUBKEY),
    meta(SYSVAR_CLOCK_PUBKEY), meta(loader),
  ]));
  console.error('Checking that the guard rejects the unmatched binary.');
  const wrongBuffer = stageBuffer(directory, payerPath, authority, 'wrong-buffer', originalBinary);
  const rejectedInspection = inspectBuffer(directory, target, release, wrongBuffer, evidence);
  assert.equal(rejectedInspection.code, 1, JSON.stringify(rejectedInspection.report));
  assert.deepEqual(rejectedInspection.report.comparison, { status: 'mismatch', hashMatches: false, lengthMatches: true });
  assert.equal(rejectedInspection.report.policy.status, 'rejected');
  const rejected = await execute(wrongBuffer);
  assert(rejected.meta.err, 'Unexpectedly installed the wrong executable');
  assert.match(rejected.meta.logMessages?.join('\n') ?? '', /Error Code: ExecutableMismatch/);
  await assertInstalled(connection, programData, original);
  if (options.devnet) console.error(`Rejected upgrade: ${rejected.signature}`);

  console.error('Installing the approved binary under the same approval.');
  const acceptedInspection = inspectBuffer(directory, target, release, approvedBuffer, evidence);
  assert.equal(acceptedInspection.code, 0, JSON.stringify(acceptedInspection.report));
  assert.equal(acceptedInspection.report.approval.state, 'approved');
  assert.equal(acceptedInspection.report.approval.bufferAuthorityMatches, true);
  assert.deepEqual(acceptedInspection.report.comparison, { status: 'match', hashMatches: true, lengthMatches: true });
  assert.equal(acceptedInspection.report.policy.status, 'accepted');
  const upgraded = await execute(approvedBuffer);
  assert.equal(upgraded.meta.err, null, upgraded.meta.logMessages?.join('\n'));
  const installedSha256 = await assertInstalled(connection, programData, approved);
  assert.equal(installedSha256, acceptedInspection.report.expected.artifactHash);
  return {
    network, commit, guard: guard.toBase58(), program: target.toBase58(), release: release.toBase58(),
    anchor: receipt.signature, approval: approval.toBase58(), approvalTransaction: authorization.signature,
    rejected: rejected.signature, upgraded: upgraded.signature, installedSha256,
    executableBytes: approved.length, upgradeComputeUnits: upgraded.meta.computeUnitsConsumed,
    wrongBufferInspection: rejectedInspection.report.comparison,
    approvedBufferInspection: acceptedInspection.report.comparison,
  };
}

async function run() {
  for (const file of [originalBinary, approvedBinary]) readFileSync(file);
  if (!options.devnet) {
    readFileSync(guardBinary);
    for (const offset of [0, 1, 3]) await requireAvailablePort(rpcPort + offset);
  }
  const temp = realpathSync(tmpdir());
  const directory = mkdtempSync(join(temp, 'sol-provenance-demo-'));
  const validatorLog = join(directory, 'validator.log');
  let validator;
  let startFailure;
  try {
    const payerPath = options.payer ? resolve(options.payer) : writeKey(directory, 'payer', Keypair.generate());
    const payer = loadKeypair(payerPath);
    const target = options.target ? new PublicKey(options.target) : Keypair.generate().publicKey;
    const repository = repositoryAddress(guard, payer.publicKey, repoId);
    const [authority] = PublicKey.findProgramAddressSync(
      [Buffer.from('demo-upgrade'), repository.toBuffer(), target.toBuffer()], guard,
    );
    const connection = await connect(network, rpcUrl);
    if (!options.devnet) {
      console.error('Starting the local Solana validator.');
      validator = startValidator(directory, payer.publicKey, target, authority, validatorLog);
      validator.on('error', (error) => { startFailure = error; });
      await waitForValidator(connection, validator, payer.publicKey);
    }
    for (const address of [guard, target]) {
      const program = await connection.getAccountInfo(address, commitment);
      assert(program?.executable && program.owner.equals(loader), `Demo executable is missing: ${address}`);
    }
    console.log(JSON.stringify(await demonstrateUpgrade(connection, directory, payer, payerPath, target, authority, repository), null, 2));
  } catch (error) {
    if (validator) console.error(readFileSync(validatorLog, 'utf8').slice(-4096));
    throw startFailure ?? error;
  } finally {
    if (validator?.pid && validator.exitCode === null && validator.signalCode === null) {
      const closed = once(validator, 'close');
      validator.kill();
      await closed;
    }
    assert.equal(dirname(directory), temp);
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

await run();
