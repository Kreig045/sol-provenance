import { resolve } from 'node:path';
import { anchorPendingBundle, fingerprintArtifact, type NetworkOptions, verifyNetworkReceipt } from './anchor.js';
import { countAddedGitLines, gitCommitDigest, resolveCommit } from './git.js';
import { generateKey, selectKey, signPayload } from './keys.js';
import { assertBundle, buildBundle, validateLedger, verifyProof } from './merkle.js';
import {
  type AuthorType, canonicalJson, FORMAT_VERSION, type KeyRole, payloadSchema, settingsSchema, type SignedRecord,
} from './model.js';
import {
  initializeStore, LEDGER_FILE, PENDING_BUNDLE_FILE, readJson, readLedger, readPendingAnchor, readPendingBundle,
  readReleases, readSettings, replaceJson, replaceText, SETTINGS_FILE, storePath, withWriteLock,
} from './store.js';

export async function initialize(repoRoot: string, repoId: string) {
  const store = storePath(repoRoot);
  initializeStore(store);
  return withWriteLock(store, () => {
    const path = resolve(store, SETTINGS_FILE);
    const current = readJson(path, settingsSchema);
    if (current && current.repoId !== repoId) throw new Error('This local ledger already belongs to a different repository ID');
    const settings = { version: FORMAT_VERSION, repoId };
    replaceText(resolve(store, '.gitignore'), '*\n');
    if (!current) replaceJson(path, settings);
    return settings;
  });
}

export async function keygen(repoRoot: string, name: string, role: KeyRole) {
  const store = storePath(repoRoot);
  readSettings(store);
  return withWriteLock(store, () => generateKey(store, role, name));
}

interface SignOptions {
  authorType: AuthorType;
  commit: string;
  key?: string;
  model?: string;
  aiLines?: number;
  humanLines?: number;
}

export async function sign(repoRoot: string, options: SignOptions) {
  const store = storePath(repoRoot);
  const { repoId } = readSettings(store);
  return withWriteLock(store, () => {
    const commit = resolveCommit(repoRoot, options.commit);
    const key = selectKey(store, options.authorType === 'ai' ? 'agent' : 'human', options.key);
    if ((options.aiLines === undefined) !== (options.humanLines === undefined)) {
      throw new Error('Pass both --ai-lines and --human-lines or allow the CLI to count added lines');
    }
    const addedLines = options.aiLines === undefined ? countAddedGitLines(repoRoot, commit) : 0;
    const payload = payloadSchema.parse({
      version: FORMAT_VERSION, repoId, commit, commitDigest: gitCommitDigest(repoRoot, commit),
      signer: key.publicKey.toBase58(), authorType: options.authorType,
      ...(options.model === undefined ? {} : { model: options.model }),
      aiLines: options.aiLines ?? (options.authorType === 'ai' ? addedLines : 0),
      humanLines: options.humanLines ?? (options.authorType === 'human' ? addedLines : 0),
    });
    const ledger = validateLedger(repoId, readLedger(store));
    const existing = ledger.get(commit);
    if (existing) {
      if (canonicalJson(existing.payload) === canonicalJson(payload)) return existing;
      throw new Error(`Commit ${commit} already has a different attestation`);
    }
    const record = signPayload(payload, key);
    const contents = [...ledger.values(), record].map(canonicalJson).join('\n');
    replaceText(resolve(store, LEDGER_FILE), `${contents}\n`);
    return record;
  });
}

function readValidatedReleases(store: string, repoId: string, ledger: Map<string, SignedRecord>) {
  const anchoredCommits = new Set<string>();
  const releases = readReleases(store);
  for (const receipt of releases) {
    assertBundle(receipt.bundle, repoId, ledger);
    for (const { record } of receipt.bundle.entries) {
      const commit = record.payload.commit;
      if (anchoredCommits.has(commit)) throw new Error(`Commit ${commit} appears in multiple local release receipts`);
      anchoredCommits.add(commit);
    }
  }
  return { releases, anchoredCommits };
}

export async function bundle(repoRoot: string) {
  const store = storePath(repoRoot);
  const { repoId } = readSettings(store);
  return withWriteLock(store, () => {
    if (readPendingAnchor(store)) throw new Error('Resume the pending transaction before building another bundle');
    const ledger = validateLedger(repoId, readLedger(store));
    const { anchoredCommits } = readValidatedReleases(store, repoId, ledger);
    const records = [...ledger.values()].filter((record) => !anchoredCommits.has(record.payload.commit));
    if (!records.length) throw new Error('No new signed commits to bundle');
    const batch = buildBundle(repoId, records);
    replaceJson(resolve(store, PENDING_BUNDLE_FILE), batch);
    return { repoId, merkleRoot: batch.merkleRoot, commitCount: batch.commitCount, aiBps: batch.aiBps };
  });
}

export async function anchor(repoRoot: string, options: NetworkOptions & { payer: string; repoId?: string; artifact?: string }) {
  const store = storePath(repoRoot);
  const { repoId } = readSettings(store);
  if (options.repoId !== undefined && options.repoId !== repoId) throw new Error('--repo-id differs from the local repository ID');
  return withWriteLock(store, async () => {
    const ledger = validateLedger(repoId, readLedger(store));
    readValidatedReleases(store, repoId, ledger);
    const { bundle: batch, ...receipt } = await anchorPendingBundle(store, repoId, ledger, {
      ...options, payer: resolve(options.payer), artifact: options.artifact && resolve(options.artifact),
    });
    return { ...receipt, merkleRoot: batch.merkleRoot, commitCount: batch.commitCount, aiBps: batch.aiBps };
  });
}

export async function verify(
  repoRoot: string, options: Partial<NetworkOptions> & { commit: string; artifact?: string },
) {
  const store = storePath(repoRoot);
  const { repoId } = readSettings(store);
  const commit = resolveCommit(repoRoot, options.commit);
  const ledger = validateLedger(repoId, readLedger(store));
  const record = ledger.get(commit);
  if (!record) throw new Error(`No signed attestation for Git commit ${commit}`);
  if (gitCommitDigest(repoRoot, commit) !== record.payload.commitDigest) {
    throw new Error('The Git commit object does not match the signed digest');
  }
  const { releases } = readValidatedReleases(store, repoId, ledger);
  const receipt = releases.find((release) => release.bundle.entries.some((entry) => entry.record.payload.commit === commit));
  const batch = receipt?.bundle ?? readPendingBundle(store);
  if (!batch) throw new Error('Run pvs bundle to generate a Merkle proof');
  if (!receipt) assertBundle(batch, repoId, ledger);
  const entry = batch.entries.find((candidate) => candidate.record.payload.commit === commit);
  if (!entry) throw new Error(`No Merkle proof for Git commit ${commit}`);
  verifyProof(record, entry.proof, batch.merkleRoot);

  if (options.artifact && (!receipt?.artifactHash || (await fingerprintArtifact(options.artifact)).artifactHash !== receipt.artifactHash)) {
    throw new Error('The artifact hash does not match the release receipt');
  }
  if (options.network) {
    if (!receipt) throw new Error('No published release receipt for this commit');
    await verifyNetworkReceipt(receipt, record.payload.signer, { ...options, network: options.network });
  }
  return {
    verified: true, commit, signer: record.payload.signer, authorType: record.payload.authorType,
    merkleRoot: batch.merkleRoot, aiBps: batch.aiBps, signatureVerified: true, gitDigestVerified: true,
    merkleProofVerified: true,
    artifactHashMatches: options.artifact !== undefined,
    artifactVerified: options.artifact !== undefined && options.network !== undefined,
    networkVerified: options.network !== undefined,
    ...(receipt ? { releaseAddress: receipt.releaseAddress, signature: receipt.signature, slot: receipt.slot } : {}),
  };
}
