import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {
  Connection, Keypair, PublicKey, SYSVAR_CLOCK_PUBKEY, SYSVAR_RENT_PUBKEY,
  SystemProgram, Transaction, TransactionInstruction,
} from '@solana/web3.js';
import { LOCAL_PROGRAM, repositoryAddress } from '../dist/chain.js';

const prefix = fileURLToPath(new URL('../../target/deploy/', import.meta.url));
const pvsCli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const fixtureSource = fileURLToPath(new URL('../../tests/fixtures/upgrade-target/', import.meta.url));
const guard = new PublicKey(LOCAL_PROGRAM);
const loader = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
const repoId = 'local-upgrade-demo';
const programDataHeaderBytes = 45;
const startupDeadlineMs = 60_000;
const receiptDeadlineMs = 20_000;
const rpcPort = 18_899;
const rpcUrl = `http://127.0.0.1:${rpcPort}`;
const commitment = 'confirmed';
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

function startValidator(directory, payer, target, authority) {
  return spawn('solana-test-validator', [
    // Agave 2.3.13 otherwise creates a log symlink, which requires extra privileges on Windows.
    '--log', '--ledger', join(directory, 'ledger'), '--bind-address', '127.0.0.1', '--gossip-host', '127.0.0.1',
    '--rpc-port', String(rpcPort), '--gossip-port', String(rpcPort + 3), '--faucet-port', '0', '--faucet-sol', '0',
    '--mint', payer.toBase58(), '--upgradeable-program', guard.toBase58(), guardBinary, 'none',
    '--upgradeable-program', target.toBase58(), originalBinary, authority.toBase58(),
  ], { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
}

function anchorRelease(directory, payerPath, authority) {
  const userGitConfig = join(directory, 'gitconfig');
  writeFileSync(userGitConfig, '', { flag: 'wx' });
  const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')));
  gitEnv.GIT_CONFIG_NOSYSTEM = '1';
  gitEnv.GIT_CONFIG_GLOBAL = userGitConfig;
  const git = (...args) => command(directory, 'git', args, gitEnv);
  const pvs = (...args) => JSON.parse(command(directory, process.execPath, [pvsCli, ...args], gitEnv));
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
  const commit = git('rev-parse', 'HEAD');
  pvs('init', '--repo-id', repoId);
  pvs('keygen', '--role', 'human', '--name', 'reviewer');
  pvs('sign', '--commit', commit, '--author-type', 'human');
  pvs('bundle');
  const options = ['--network', 'localnet', '--rpc-url', rpcUrl, '--authority', authority.toBase58(),
    '--artifact', approvedBinary];
  const receipt = pvs('anchor', ...options, '--payer', payerPath);
  const evidence = pvs('verify', '--commit', commit, ...options);
  assert(evidence.networkVerified && evidence.artifactVerified, 'Release verification failed');
  return { commit, receipt };
}

function stageBuffer(directory, payerPath, authority, label, binary) {
  const buffer = Keypair.generate();
  const bufferPath = writeKey(directory, label, buffer);
  const solana = (...args) => command(directory, 'solana', [
    '--url', rpcUrl, '--keypair', payerPath, '--commitment', commitment, ...args,
  ]);
  solana('program', 'write-buffer', binary, '--buffer', bufferPath, '--buffer-authority', payerPath);
  solana('program', 'set-buffer-authority', buffer.publicKey.toBase58(),
    '--buffer-authority', payerPath, '--new-buffer-authority', authority.toBase58());
  return buffer.publicKey;
}

async function send(connection, payer, update) {
  const latest = await connection.getLatestBlockhash(commitment);
  const transaction = new Transaction({ feePayer: payer.publicKey, blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight }).add(update);
  transaction.sign(payer);
  const signature = await connection.sendRawTransaction(transaction.serialize(), { skipPreflight: true });
  const deadline = Date.now() + receiptDeadlineMs;
  while (Date.now() < deadline) {
    const receipt = await connection.getTransaction(signature, { commitment });
    if (receipt?.meta) return { signature, meta: receipt.meta };
    await delay(250);
  }
  throw new Error(`Local receipt unavailable for ${signature}`);
}

async function assertInstalled(connection, programData, expected) {
  const account = await connection.getAccountInfo(programData, commitment);
  assert(account?.owner.equals(loader), 'Target ProgramData is missing');
  const code = account.data.subarray(programDataHeaderBytes);
  assert.equal(digest(code.subarray(0, expected.length)), digest(expected), 'Installed executable differs');
  assert(code.subarray(expected.length).every((byte) => byte === 0), 'ProgramData has unexpected trailing bytes');
}

async function demonstrateUpgrade(connection, directory, payer, payerPath, target, authority, repository) {
  const original = readFileSync(originalBinary);
  const approved = readFileSync(approvedBinary);
  assert.equal(original.length, approved.length, 'Demo binaries must have equal lengths for the hash check');
  assert.notEqual(digest(original), digest(approved), 'Demo binaries must be different');
  console.error('Anchoring the demo release on Localnet.');
  const { commit, receipt } = anchorRelease(directory, payerPath, payer.publicKey);
  const release = new PublicKey(receipt.releaseAddress);
  const [programData] = PublicKey.findProgramAddressSync([target.toBuffer()], loader);
  const [approval] = PublicKey.findProgramAddressSync([Buffer.from('demo-approval'), release.toBuffer(), target.toBuffer()], guard);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(approved.length);
  const authorization = await send(connection, payer, instruction('approve_demo_upgrade', [
    meta(payer.publicKey, true, true), meta(repository), meta(release), meta(target), meta(programData),
    meta(authority), meta(approval, true), meta(SystemProgram.programId),
  ], length));
  assert.equal(authorization.meta.err, null, authorization.meta.logMessages?.join('\n'));

  const execute = (buffer) => send(connection, payer, instruction('execute_demo_upgrade', [
    meta(repository), meta(release), meta(target, true), meta(programData, true), meta(buffer, true),
    meta(authority), meta(payer.publicKey, true), meta(approval, true), meta(SYSVAR_RENT_PUBKEY),
    meta(SYSVAR_CLOCK_PUBKEY), meta(loader),
  ]));
  console.error('Checking that the guard rejects the unmatched binary.');
  const rejected = await execute(stageBuffer(directory, payerPath, authority, 'wrong-buffer', originalBinary));
  assert(rejected.meta.err, 'Unexpectedly installed the wrong executable');
  assert.match(rejected.meta.logMessages?.join('\n') ?? '', /Error Code: ExecutableMismatch/);
  await assertInstalled(connection, programData, original);

  console.error('Installing the approved binary under the same approval.');
  const upgraded = await execute(stageBuffer(directory, payerPath, authority, 'approved-buffer', approvedBinary));
  assert.equal(upgraded.meta.err, null, upgraded.meta.logMessages?.join('\n'));
  await assertInstalled(connection, programData, approved);
  return {
    network: 'localnet', commit, program: target.toBase58(), release: release.toBase58(),
    anchor: receipt.signature, approval: approval.toBase58(),
    rejected: rejected.signature, upgraded: upgraded.signature, installedSha256: digest(approved),
    executableBytes: approved.length, upgradeComputeUnits: upgraded.meta.computeUnitsConsumed,
  };
}

async function run() {
  for (const file of [guardBinary, originalBinary, approvedBinary]) readFileSync(file);
  for (const offset of [0, 1, 3]) await requireAvailablePort(rpcPort + offset);
  const temp = realpathSync(tmpdir());
  const directory = mkdtempSync(join(temp, 'sol-provenance-demo-'));
  let validator;
  let output = '';
  try {
    const payer = Keypair.generate();
    const payerPath = writeKey(directory, 'payer', payer);
    const target = Keypair.generate().publicKey;
    const repository = repositoryAddress(guard, payer.publicKey, repoId);
    const [authority] = PublicKey.findProgramAddressSync(
      [Buffer.from('demo-upgrade'), repository.toBuffer(), target.toBuffer()], guard,
    );
    console.error('Starting the local Solana validator.');
    validator = startValidator(directory, payer.publicKey, target, authority);
    validator.on('error', (error) => { output += error.message; });
    for (const stream of [validator.stdout, validator.stderr]) {
      stream.on('data', (chunk) => { output = (output + chunk.toString()).slice(-16_384); });
    }
    const connection = new Connection(rpcUrl, { commitment, disableRetryOnRateLimit: true });
    await waitForValidator(connection, validator, payer.publicKey);
    for (const address of [guard, target]) {
      const program = await connection.getAccountInfo(address, commitment);
      assert(program?.executable && program.owner.equals(loader), `Local executable is missing: ${address}`);
    }
    console.log(JSON.stringify(await demonstrateUpgrade(connection, directory, payer, payerPath, target, authority, repository), null, 2));
  } catch (error) {
    if (output) console.error(output);
    throw error;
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
