import {
  Connection, type Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction,
} from '@solana/web3.js';
import bs58 from 'bs58';
import { setTimeout as delay } from 'node:timers/promises';
import {
  type Bundle, HASH_BYTES, type Network, type PendingAnchor, type ReleaseReceipt, sha256, slotSchema,
} from './model.js';

export const LOCAL_PROGRAM = '7o9e6sPey2A9UwwYkQkPkBvyk7QEnUhwPb7LfetEJad2';
const ENDPOINTS: Record<Network, string> = {
  localnet: 'http://127.0.0.1:8899',
  devnet: 'https://api.devnet.solana.com',
};
const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const RPC_TIMEOUT_MS = 12_000;
const FINALITY_TIMEOUT_MS = 48_000;
const FINALITY_POLL_MS = 600;
const DISCRIMINATOR_BYTES = 8;
const KEY_BYTES = 32;
const U32_BYTES = 4;
const U64_BYTES = 8;
const REPOSITORY_BYTES = 730;
const RELEASE_BYTES = 167;
const RELEASE_APPROVAL_BYTES = 675;
const REVOCATION_BYTES = 80;
const MAX_MAINTAINERS = 16;

const discriminator = (kind: 'account' | 'global', name: string): Buffer =>
  sha256(`${kind}:${name}`).subarray(0, DISCRIMINATOR_BYTES);

const INIT_REPO = discriminator('global', 'init_repo');
const ANCHOR_RELEASE = discriminator('global', 'anchor_release');
const REPOSITORY = discriminator('account', 'Repository');
const RELEASE = discriminator('account', 'Release');
const REVOCATION = discriminator('account', 'Revocation');
export const RELEASE_APPROVAL_DISCRIMINATOR = discriminator('account', 'ReleaseApproval');

export function assertReleaseApprovalSize(data: Buffer): void {
  if (data.length !== RELEASE_APPROVAL_BYTES) {
    throw new Error(`Invalid ReleaseApproval account size: expected ${RELEASE_APPROVAL_BYTES} bytes, got ${data.length}`);
  }
}

export function assertReleaseApprovalHeader(data: Buffer): void {
  assertReleaseApprovalSize(data);
  if (!data.subarray(0, DISCRIMINATOR_BYTES).equals(RELEASE_APPROVAL_DISCRIMINATOR)) {
    throw new Error('Invalid ReleaseApproval account discriminator');
  }
}

function u32(value: number): Buffer {
  const bytes = Buffer.alloc(U32_BYTES);
  bytes.writeUInt32LE(value);
  return bytes;
}

function u64(value: string): Buffer {
  const bytes = Buffer.alloc(U64_BYTES);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
}

export async function connect(network: Network, endpoint?: string): Promise<Connection> {
  const url = new URL(endpoint ?? ENDPOINTS[network]);
  if (url.username || url.password) throw new Error('RPC URLs must not include credentials');
  if (network === 'localnet' && (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !['http:', 'https:'].includes(url.protocol)
  )) throw new Error('Localnet RPC must use a loopback address');
  if (network === 'devnet' && (url.origin !== ENDPOINTS.devnet || url.pathname !== '/')) {
    throw new Error('Use the public Solana Devnet RPC for this prototype');
  }
  const connection = new Connection(url.toString(), {
    commitment: 'finalized', disableRetryOnRateLimit: true,
    fetchMiddleware: (input, init, fetch) => fetch(input, {
      ...init, redirect: 'error', signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
    }),
  });
  if (network === 'devnet' && await connection.getGenesisHash() !== DEVNET_GENESIS) {
    throw new Error('The RPC genesis hash differs from the expected Solana Devnet cluster');
  }
  return connection;
}

export function repositoryAddress(program: PublicKey, authority: PublicKey, repoId: string): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('repo'), authority.toBuffer(), sha256(repoId)], program)[0];
}

export function releaseAddress(program: PublicKey, repository: PublicKey, index: string): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('release'), repository.toBuffer(), u64(index)], program)[0];
}

function revocationAddress(program: PublicKey, repository: PublicKey, key: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from('revocation'), repository.toBuffer(), key.toBuffer()], program)[0];
}

async function readProgramAccount(
  connection: Connection, program: PublicKey, address: PublicKey, size: number, expectedType: Buffer,
): Promise<Buffer | undefined> {
  const account = await connection.getAccountInfo(address);
  if (!account || (account.owner.equals(SystemProgram.programId) && account.data.length === 0)) return undefined;
  if (!account.owner.equals(program) || account.data.length !== size
    || !account.data.subarray(0, DISCRIMINATOR_BYTES).equals(expectedType)) {
    throw new Error(`Unexpected Solana account at ${address.toBase58()}`);
  }
  return account.data;
}

export async function readRepository(
  connection: Connection, program: PublicKey, address: PublicKey, authority: PublicKey, repoId: string,
) {
  const repository = await readProgramAccount(connection, program, address, REPOSITORY_BYTES, REPOSITORY);
  if (!repository) return undefined;
  const idStart = DISCRIMINATOR_BYTES + KEY_BYTES + U32_BYTES;
  const idEnd = idStart + repository.readUInt32LE(idStart - U32_BYTES);
  const idHashEnd = idEnd + KEY_BYTES;
  if (!readKey(repository, DISCRIMINATOR_BYTES).equals(authority)
    || !repository.subarray(idStart, idEnd).equals(Buffer.from(repoId))
    || !repository.subarray(idEnd, idHashEnd).equals(sha256(repoId))) {
    throw new Error('Solana repository account does not match the requested identity');
  }
  const maintainerCount = repository.readUInt32LE(idHashEnd);
  if (maintainerCount < 1 || maintainerCount > MAX_MAINTAINERS) throw new Error('Invalid on-chain maintainer count');
  const maintainersStart = idHashEnd + U32_BYTES;
  const maintainers = Array.from({ length: maintainerCount }, (_, index) =>
    readKey(repository, maintainersStart + index * KEY_BYTES));
  const releaseCountOffset = maintainersStart + maintainerCount * KEY_BYTES + 1;
  return { maintainers, releaseCount: repository.readBigUInt64LE(releaseCountOffset).toString() };
}

function readKey(account: Buffer, offset: number): PublicKey {
  return new PublicKey(account.subarray(offset, offset + KEY_BYTES));
}

function readReleaseApprovalFlag(data: Buffer, offset: number, name: string): boolean {
  const value = data.readUInt8(offset);
  if (value !== 0 && value !== 1) {
    throw new Error(`Invalid ReleaseApproval ${name} flag: expected 0 or 1, got ${value}`);
  }
  return value === 1;
}

export function decodeReleaseApproval(data: Buffer) {
  assertReleaseApprovalHeader(data);
  const deploymentSlotOffset = DISCRIMINATOR_BYTES + 3 * KEY_BYTES + U64_BYTES;
  const executableHashOffset = deploymentSlotOffset + U64_BYTES;
  const executableLenOffset = executableHashOffset + HASH_BYTES;
  const executableLen = data.readUInt32LE(executableLenOffset);
  if (executableLen === 0) {
    throw new Error('Invalid ReleaseApproval executable length: expected more than zero bytes');
  }
  const voterCountOffset = executableLenOffset + U32_BYTES;
  const voterCount = data.readUInt32LE(voterCountOffset);
  if (voterCount > MAX_MAINTAINERS) {
    throw new Error(`Invalid ReleaseApproval voter count: expected at most ${MAX_MAINTAINERS}, got ${voterCount}`);
  }
  const votersOffset = voterCountOffset + U32_BYTES;
  const voters = Array.from({ length: voterCount }, (_, index) =>
    readKey(data, votersOffset + index * KEY_BYTES));
  const flagsOffset = votersOffset + voterCount * KEY_BYTES;
  return {
    release: readKey(data, DISCRIMINATOR_BYTES),
    configVersion: data.readBigUInt64LE(DISCRIMINATOR_BYTES + KEY_BYTES),
    targetProgram: readKey(data, DISCRIMINATOR_BYTES + KEY_BYTES + U64_BYTES),
    programData: readKey(data, DISCRIMINATOR_BYTES + 2 * KEY_BYTES + U64_BYTES),
    deploymentSlot: data.readBigUInt64LE(deploymentSlotOffset),
    executableHash: data.subarray(executableHashOffset, executableLenOffset).toString('hex'),
    executableLen,
    voterCount,
    voters,
    ready: readReleaseApprovalFlag(data, flagsOffset, 'ready'),
    cancelled: readReleaseApprovalFlag(data, flagsOffset + 1, 'cancelled'),
    used: readReleaseApprovalFlag(data, flagsOffset + 2, 'used'),
  };
}

function initRepository(program: PublicKey, repository: PublicKey, authority: PublicKey, repoId: string) {
  const repoName = Buffer.from(repoId);
  return new TransactionInstruction({
    programId: program,
    keys: [
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: repository, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([INIT_REPO, sha256(repoName), u32(repoName.length), repoName,
      u32(1), authority.toBuffer(), Buffer.from([1])]),
  });
}

function anchorRelease(program: PublicKey, repository: PublicKey,
  target: Pick<PendingAnchor, 'signer' | 'artifactHash' | 'releaseIndex'>, bundle: Bundle) {
  const signer = new PublicKey(target.signer);
  const aiBps = Buffer.alloc(2);
  aiBps.writeUInt16LE(bundle.aiBps);
  const artifact = target.artifactHash ? Buffer.concat([Buffer.from([1]), Buffer.from(target.artifactHash, 'hex')])
    : Buffer.from([0]);
  return new TransactionInstruction({
    programId: program,
    keys: [
      { pubkey: signer, isSigner: true, isWritable: true },
      { pubkey: repository, isSigner: false, isWritable: true },
      { pubkey: revocationAddress(program, repository, signer), isSigner: false, isWritable: false },
      { pubkey: releaseAddress(program, repository, target.releaseIndex), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([ANCHOR_RELEASE, u64(target.releaseIndex), Buffer.from(bundle.merkleRoot, 'hex'),
      u32(bundle.commitCount), aiBps, artifact]),
  });
}

type Blockhash = { blockhash: string; lastValidBlockHeight: number };
export function buildAnchorTransaction(target: PendingAnchor, bundle: Bundle, signer: Keypair,
  latestBlockhash: Blockhash, initializeRepo: boolean) {
  const program = new PublicKey(target.programId);
  const authority = new PublicKey(target.authority);
  const repository = repositoryAddress(program, authority, bundle.repoId);
  const transaction = new Transaction({ ...latestBlockhash, feePayer: signer.publicKey });
  if (initializeRepo) transaction.add(initRepository(program, repository, authority, bundle.repoId));
  transaction.add(anchorRelease(program, repository, target, bundle));
  transaction.sign(signer);
  if (!transaction.signature) throw new Error('Could not sign the release transaction');
  return {
    bytes: transaction.serialize(),
    flight: { ...latestBlockhash, signature: bs58.encode(transaction.signature), initializeRepo },
  };
}

export async function readRelease(connection: Connection, program: PublicKey, address: PublicKey) {
  const release = await readProgramAccount(connection, program, address, RELEASE_BYTES, RELEASE);
  if (!release) return undefined;
  const indexOffset = DISCRIMINATOR_BYTES + KEY_BYTES;
  const rootOffset = indexOffset + U64_BYTES;
  const countOffset = rootOffset + KEY_BYTES;
  const aiOffset = countOffset + U32_BYTES;
  const artifactTagOffset = aiOffset + 2;
  const artifactTag = release.readUInt8(artifactTagOffset);
  if (artifactTag > 1) throw new Error('Invalid on-chain artifact hash');
  const artifactOffset = artifactTagOffset + 1;
  const signerOffset = artifactOffset + (artifactTag === 1 ? KEY_BYTES : 0);
  return {
    repository: readKey(release, DISCRIMINATOR_BYTES),
    index: release.readBigUInt64LE(indexOffset).toString(),
    merkleRoot: release.subarray(rootOffset, countOffset).toString('hex'),
    commitCount: release.readUInt32LE(countOffset),
    aiBps: release.readUInt16LE(aiOffset),
    artifactHash: artifactTag === 1 ? release.subarray(artifactOffset, signerOffset).toString('hex') : null,
    signer: readKey(release, signerOffset).toBase58(),
    slot: slotSchema.parse(Number(release.readBigUInt64LE(signerOffset + KEY_BYTES))),
  };
}

export async function readRevocationSlot(
  connection: Connection, program: PublicKey, repository: PublicKey, signer: PublicKey,
) {
  const account = await readProgramAccount(connection, program,
    revocationAddress(program, repository, signer), REVOCATION_BYTES, REVOCATION);
  if (!account) return undefined;
  if (!readKey(account, DISCRIMINATOR_BYTES).equals(repository)
    || !readKey(account, DISCRIMINATOR_BYTES + KEY_BYTES).equals(signer)) {
    throw new Error('Unexpected revocation record');
  }
  return slotSchema.parse(Number(account.readBigUInt64LE(DISCRIMINATOR_BYTES + 2 * KEY_BYTES)));
}

export async function finalizedSlot(connection: Connection, signature: string): Promise<number | undefined> {
  const status = (await connection.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
  if (status?.confirmationStatus !== 'finalized') return undefined;
  if (status.err) throw new Error(`Solana rejected transaction ${signature}: ${JSON.stringify(status.err)}`);
  return status.slot;
}

export async function awaitFinalizedSlot(connection: Connection, signature: string): Promise<number> {
  const deadline = Date.now() + FINALITY_TIMEOUT_MS;
  do {
    const slot = await finalizedSlot(connection, signature);
    if (slot !== undefined) return slot;
    await delay(FINALITY_POLL_MS);
  } while (Date.now() < deadline);
  throw new Error(`Finalized transaction ${signature} is not visible yet. Retry pvs anchor to resume`);
}

export async function assertAnchorTransaction(connection: Connection, receipt: ReleaseReceipt): Promise<void> {
  const program = new PublicKey(receipt.programId);
  const repository = repositoryAddress(program, new PublicKey(receipt.authority), receipt.bundle.repoId);
  const expected = anchorRelease(program, repository, receipt, receipt.bundle);
  const transaction = await connection.getParsedTransaction(receipt.signature, {
    commitment: 'finalized', maxSupportedTransactionVersion: 0,
  });
  const hasAnchor = transaction?.transaction.message.instructions.some((instruction) => (
    'data' in instruction && instruction.programId.equals(expected.programId)
    && instruction.accounts.length === expected.keys.length
    && instruction.accounts.every((account, index) => account.equals(expected.keys[index].pubkey))
    && expected.data.equals(bs58.decode(instruction.data))
  ));
  if (!transaction || transaction.meta?.err !== null || transaction.slot !== receipt.slot || !hasAnchor) {
    throw new Error('The receipt transaction is unavailable or does not match the finalized release');
  }
}
