import { type Connection, PublicKey } from '@solana/web3.js';
import { createHash } from 'node:crypto';
import { createReadStream, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertAnchorTransaction, awaitFinalizedSlot, buildAnchorTransaction, connect, finalizedSlot,
  LOCAL_PROGRAM, readRelease, readRepository, readRevocationSlot, releaseAddress, repositoryAddress,
} from './chain.js';
import { loadKeypair } from './keys.js';
import { assertBundle } from './merkle.js';
import { type Bundle, type Network, type PendingAnchor, type ReleaseReceipt, receiptSchema } from './model.js';
import {
  PENDING_ANCHOR_FILE, PENDING_BUNDLE_FILE, readPendingAnchor, readPendingBundle, readReleases, RELEASES_FILE,
  replaceJson,
} from './store.js';

export interface NetworkOptions {
  network: Network;
  rpcUrl?: string;
  programId?: string;
  authority?: string;
}

export async function fingerprintArtifact(path: string): Promise<{ artifactHash: string; artifactBytes: number }> {
  const hash = createHash('sha256');
  let artifactBytes = 0;
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk);
    artifactBytes += chunk.length;
  }
  return { artifactHash: hash.digest('hex'), artifactBytes };
}

function programFor(network: Network, requested?: string): PublicKey {
  const address = requested ?? (network === 'localnet' ? LOCAL_PROGRAM : undefined);
  if (!address) throw new Error('Pass the trusted Devnet program address with --program-id');
  return new PublicKey(address);
}

function removePendingFiles(store: string): void {
  rmSync(resolve(store, PENDING_BUNDLE_FILE), { force: true });
  rmSync(resolve(store, PENDING_ANCHOR_FILE), { force: true });
}

type OnChainRelease = NonNullable<Awaited<ReturnType<typeof readRelease>>>;
function assertReleaseMatches(release: OnChainRelease, repository: PublicKey,
  target: Pick<PendingAnchor, 'releaseIndex' | 'artifactHash' | 'signer'>, bundle: Bundle): void {
  if (!release.repository.equals(repository) || release.index !== target.releaseIndex
    || release.merkleRoot !== bundle.merkleRoot || release.commitCount !== bundle.commitCount
    || release.aiBps !== bundle.aiBps || release.artifactHash !== target.artifactHash || release.signer !== target.signer) {
    throw new Error('The on-chain release index is already occupied by a different attestation');
  }
}

async function recoverReceipt(
  connection: Connection, repository: PublicKey, target: PendingAnchor, bundle: Bundle,
): Promise<ReleaseReceipt | undefined> {
  const program = new PublicKey(target.programId);
  const address = releaseAddress(program, repository, target.releaseIndex);
  const anchored = await readRelease(connection, program, address);
  if (!anchored) return undefined;
  assertReleaseMatches(anchored, repository, target, bundle);
  if (!target.flight) throw new Error('The release already exists without a recorded submission');
  const slot = await finalizedSlot(connection, target.flight.signature);
  if (slot !== anchored.slot) throw new Error('Finalized submission does not match the recorded release slot');
  const receipt = receiptSchema.parse({
    network: target.network, programId: target.programId, authority: target.authority,
    releaseIndex: target.releaseIndex, signer: target.signer, artifactHash: target.artifactHash,
    releaseAddress: address.toBase58(), signature: target.flight.signature, slot, bundle,
  });
  await assertAnchorTransaction(connection, receipt);
  return receipt;
}

export async function anchorPendingBundle(
  store: string, repoId: string, records: Parameters<typeof assertBundle>[2],
  options: NetworkOptions & { payer: string; artifact?: string },
): Promise<ReleaseReceipt> {
  const anchorPath = resolve(store, PENDING_ANCHOR_FILE);
  const pending = readPendingAnchor(store);
  const bundle = readPendingBundle(store);
  const receipts = readReleases(store);
  const network = options.network;
  const program = programFor(network, options.programId);
  const signer = loadKeypair(options.payer);
  const authority = new PublicKey(options.authority ?? signer.publicKey);
  const artifactHash = options.artifact
    ? (await fingerprintArtifact(options.artifact)).artifactHash
    : pending?.artifactHash ?? null;
  const binding = { network, programId: program.toBase58(), authority: authority.toBase58(),
    signer: signer.publicKey.toBase58(), artifactHash };
  if (pending && (pending.network !== network || pending.programId !== binding.programId
    || pending.authority !== binding.authority || pending.signer !== binding.signer || pending.artifactHash !== artifactHash)) {
    throw new Error('Resume this pending submission with the same network, program, authority, payer, and artifact');
  }
  const completed = pending && receipts.find((receipt) => receipt.signature === pending.flight?.signature
    && receipt.bundle.merkleRoot === pending.merkleRoot && receipt.releaseIndex === pending.releaseIndex
    && receipt.programId === pending.programId && receipt.authority === pending.authority && receipt.network === pending.network
    && receipt.signer === pending.signer && receipt.artifactHash === pending.artifactHash);
  const repository = repositoryAddress(program, authority, repoId);
  if (completed) {
    assertBundle(completed.bundle, repoId, records);
    const connection = await connect(network, options.rpcUrl);
    const recovered = await recoverReceipt(connection, repository, pending, completed.bundle);
    if (!recovered || recovered.slot !== completed.slot || recovered.releaseAddress !== completed.releaseAddress) {
      throw new Error('The stored receipt does not match the finalized release');
    }
    removePendingFiles(store);
    return recovered;
  }
  if (!bundle) throw new Error('Run pvs bundle before anchoring a release');
  assertBundle(bundle, repoId, records);
  if (pending && pending.merkleRoot !== bundle.merkleRoot) throw new Error('The pending release root has changed');
  if (receipts.some((receipt) => receipt.bundle.merkleRoot === bundle.merkleRoot)) {
    throw new Error('This bundle already has a local release receipt');
  }

  const connection = await connect(network, options.rpcUrl);
  const state = await readRepository(connection, program, repository, authority, repoId);
  const releaseCount = state?.releaseCount ?? '0';
  let target: PendingAnchor = pending ?? { ...binding, releaseIndex: releaseCount, merkleRoot: bundle.merkleRoot };
  const recovered = pending && await recoverReceipt(connection, repository, target, bundle);
  if (recovered) return saveReceipt(store, receipts, recovered);
  if (target.releaseIndex !== releaseCount) throw new Error('The on-chain repository advanced past the pending release');
  if (state ? !state.maintainers.some((maintainer) => maintainer.equals(signer.publicKey))
    : !authority.equals(signer.publicKey)) throw new Error('Use an authorized maintainer or the initial repository authority');

  const previous = target.flight;
  const reuseFlight = previous && await connection.getBlockHeight('confirmed') <= previous.lastValidBlockHeight;
  const blockhash = reuseFlight ? previous : await connection.getLatestBlockhash();
  const submission = buildAnchorTransaction(target, bundle, signer, blockhash, reuseFlight ? previous.initializeRepo : !state);
  if (reuseFlight && submission.flight.signature !== previous.signature) throw new Error('The saved transaction draft changed');
  target = { ...target, flight: submission.flight };
  replaceJson(anchorPath, target);
  try {
    const signature = await connection.sendRawTransaction(submission.bytes, { maxRetries: 3 });
    if (signature !== submission.flight.signature) throw new Error('RPC returned an unexpected transaction signature');
  } catch (failure) {
    if (await finalizedSlot(connection, submission.flight.signature) === undefined) throw failure;
  }
  await awaitFinalizedSlot(connection, submission.flight.signature);
  const receipt = await recoverReceipt(connection, repository, target, bundle);
  if (!receipt) throw new Error('The finalized release account is not visible yet. Retry pvs anchor to resume');
  return saveReceipt(store, receipts, receipt);
}

function saveReceipt(store: string, receipts: ReleaseReceipt[], receipt: ReleaseReceipt): ReleaseReceipt {
  replaceJson(resolve(store, RELEASES_FILE), [...receipts, receipt]);
  removePendingFiles(store);
  return receipt;
}

export async function verifyNetworkReceipt(
  receipt: ReleaseReceipt, attestingKey: string, options: NetworkOptions,
): Promise<void> {
  const program = programFor(options.network, options.programId);
  if (!options.authority) throw new Error('Pass the trusted repository key with --authority for network verification');
  const authority = new PublicKey(options.authority);
  if (receipt.network !== options.network || receipt.programId !== program.toBase58()
    || receipt.authority !== authority.toBase58()) throw new Error('The receipt does not match the trusted network, program, and authority');
  const connection = await connect(options.network, options.rpcUrl);
  const repository = repositoryAddress(program, authority, receipt.bundle.repoId);
  const address = releaseAddress(program, repository, receipt.releaseIndex);
  const release = await readRelease(connection, program, address);
  if (!release || release.slot !== receipt.slot || address.toBase58() !== receipt.releaseAddress) {
    throw new Error('The recorded release is missing or its address or slot differs on-chain');
  }
  assertReleaseMatches(release, repository, receipt, receipt.bundle);
  await assertAnchorTransaction(connection, receipt);
  const revocationSlot = await readRevocationSlot(connection, program, repository, new PublicKey(attestingKey));
  if (revocationSlot !== undefined && release.slot >= revocationSlot) {
    throw new Error('The attesting key was revoked by the release slot');
  }
}
