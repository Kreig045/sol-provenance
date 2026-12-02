import { resolve } from 'node:path';
import { anchorPendingBundle, fingerprintArtifact, type NetworkOptions, verifyNetworkReceipt } from './anchor.js';
import { countAddedGitLines, gitCommitDigest, resolveCommit } from './git.js';
import { generateKey, selectKey, signPayload, signReleaseManifest, verifyReleaseSignature } from './keys.js';
import { assertBundle, buildBundle, buildSaltedBundle, saltRecords, validateLedger, verifyDisclosure, verifyProof } from './merkle.js';
import {
  type AuthorType, type Bundle, canonicalJson, type Disclosure, disclosureSchema, FORMAT_VERSION, type KeyRole, payloadSchema, receiptSchema,
  SALTED_BUNDLE_VERSION, settingsSchema, type SignedRecord, signedReleaseSchema,
} from './model.js';
import { resolveReleaseCommit, verifyReleaseArtifact, verifyReleaseReceipt } from './release.js';
import {
  initializeStore, LEDGER_FILE, readJson, readLedger, readPendingAnchor, readPendingBundle,
  readReleases, readSettings, replaceJson, replaceText, savePendingBundle, SETTINGS_FILE, storePath, withWriteLock,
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

function readCommitBundle(store: string, repoId: string, ledger: Map<string, SignedRecord>, commit: string) {
  const { releases } = readValidatedReleases(store, repoId, ledger);
  const receipt = releases.find((release) => release.bundle.entries.some(({ record }) => record.payload.commit === commit));
  const batch = receipt?.bundle ?? readPendingBundle(store);
  if (batch && !receipt) assertBundle(batch, repoId, ledger);
  return { batch, receipt };
}

export async function bundle(repoRoot: string, requestedVersion?: Bundle['version']) {
  const store = storePath(repoRoot);
  const { repoId } = readSettings(store);
  return withWriteLock(store, () => {
    if (readPendingAnchor(store)) throw new Error('Resume the pending transaction before building another bundle');
    const ledger = validateLedger(repoId, readLedger(store));
    const { anchoredCommits } = readValidatedReleases(store, repoId, ledger);
    const records = [...ledger.values()].filter((record) => !anchoredCommits.has(record.payload.commit));
    if (!records.length) throw new Error('No new signed commits to bundle');
    const pending = readPendingBundle(store);
    const version = requestedVersion ?? pending?.version ?? FORMAT_VERSION;
    const reuse = pending?.version === version && pending.entries.length === records.length && pending.entries.every(({ record }) =>
      !anchoredCommits.has(record.payload.commit)
      && canonicalJson(ledger.get(record.payload.commit) ?? null) === canonicalJson(record));
    if (reuse) {
      assertBundle(pending, repoId, ledger);
      return { repoId, merkleRoot: pending.merkleRoot, commitCount: pending.commitCount, aiBps: pending.aiBps };
    }
    const batch = version === SALTED_BUNDLE_VERSION
      ? buildSaltedBundle(repoId, saltRecords(records))
      : buildBundle(repoId, records);
    savePendingBundle(store, batch);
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

export async function signRelease(repoRoot: string, options: { commit: string; artifact: string; key?: string; idl?: string }) {

  const store = storePath(repoRoot);
  const { repoId } = readSettings(store);
  const ledger = validateLedger(repoId, readLedger(store));
  const commit = resolveCommit(repoRoot, options.commit);
  const { batch, receipt } = readCommitBundle(store, repoId, ledger, commit);
  if (!batch) throw new Error('Run pvs bundle before signing a release');
  resolveReleaseCommit(repoRoot, commit, batch);

  const artifact = await fingerprintArtifact(resolve(options.artifact));
  if (receipt?.artifactHash && receipt.artifactHash !== artifact.artifactHash) {
    throw new Error('The artifact hash does not match the published release');
  }
  const key = selectKey(store, 'human', options.key);
  const idl = options.idl ? { idlHash: (await fingerprintArtifact(resolve(options.idl))).artifactHash } : {};
  return signReleaseManifest({
    version: 1, repoId, commit, merkleRoot: batch.merkleRoot, ...artifact, ...idl, signer: key.publicKey.toBase58(),
  }, key);
}

export async function verifyRelease(options: {
  manifest: string; signer: string; artifact: string; publication?: NetworkOptions & { receipt: string };
}) {
  const signed = readJson(resolve(options.manifest), signedReleaseSchema);
  if (!signed) throw new Error('Release manifest file is missing');
  const manifest = verifyReleaseSignature(signed, options.signer);
  await verifyReleaseArtifact(manifest, resolve(options.artifact));
  if (options.publication) {
    const receipt = readJson(resolve(options.publication.receipt), receiptSchema);
    if (!receipt) throw new Error('Release receipt file is missing');
    await verifyReleaseReceipt(manifest, receipt, options.publication);
  }
  return { verified: true, ...manifest, networkVerified: options.publication !== undefined };
}

export function disclose(repoRoot: string, reference: string): Disclosure {
  const store = storePath(repoRoot);
  const { repoId } = readSettings(store);
  const commit = resolveCommit(repoRoot, reference);
  const ledger = validateLedger(repoId, readLedger(store));
  const { batch } = readCommitBundle(store, repoId, ledger, commit);
  if (batch?.version !== SALTED_BUNDLE_VERSION) throw new Error('Disclosures require a version 2 bundle');
  const entry = batch.entries.find(({ record }) => record.payload.commit === commit);
  if (!entry) throw new Error(`No Merkle proof for Git commit ${commit}`);
  return { version: SALTED_BUNDLE_VERSION, ...entry };
}

export function verifyDisclosureFile(path: string, trustedRoot: string) {
  const disclosure = readJson(resolve(path), disclosureSchema);
  if (!disclosure) throw new Error('Disclosure file is missing');
  verifyDisclosure(disclosure, trustedRoot);
  const { repoId, commit, signer } = disclosure.record.payload;
  return { verified: true, repoId, commit, signer, merkleRoot: trustedRoot };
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
  const { batch, receipt } = readCommitBundle(store, repoId, ledger, commit);
  if (!batch) throw new Error('Run pvs bundle to generate a Merkle proof');
  const entry = batch.entries.find((candidate) => candidate.record.payload.commit === commit);
  if (!entry) throw new Error(`No Merkle proof for Git commit ${commit}`);
  const salt = 'salt' in entry && typeof entry.salt === 'string' ? entry.salt : undefined;
  verifyProof(record, entry.proof, batch.merkleRoot, salt);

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
