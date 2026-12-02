import { randomBytes } from 'node:crypto';
import { assertSignedRecord } from './keys.js';
import {
  type Bundle, canonicalJson, type Disclosure, FORMAT_VERSION, HASH_BYTES, type LegacyBundle, MAX_BASIS_POINTS, MAX_COMMITS,
  type ProofStep, SALTED_BUNDLE_VERSION, type SaltedBundle, type SaltedRecord, sha256, type SignedRecord,
} from './model.js';

const LEAF_DOMAIN = Buffer.from([0]);
const NODE_DOMAIN = Buffer.from([1]);
const SALTED_LEAF_DOMAIN = Buffer.from([2]);

function hashRecord(record: SignedRecord, salt?: string): Buffer {
  return salt === undefined
    ? sha256(LEAF_DOMAIN, canonicalJson(record))
    : sha256(SALTED_LEAF_DOMAIN, Buffer.from(salt, 'hex'), canonicalJson(record));
}

function hashPair(left: Buffer, right: Buffer): Buffer {
  return sha256(NODE_DOMAIN, left, right);
}

export function saltRecords(records: SignedRecord[]): SaltedRecord[] {
  return records.map((record) => ({ record, salt: randomBytes(HASH_BYTES).toString('hex') }));
}

export function validateLedger(repoId: string, records: SignedRecord[]): Map<string, SignedRecord> {
  const commits = new Map<string, SignedRecord>();
  for (const record of records) {
    if (record.payload.repoId !== repoId) throw new Error('Ledger record belongs to another repository');
    const commit = record.payload.commit;
    if (commits.has(commit)) throw new Error(`Duplicate signature record for commit ${commit}`);
    assertSignedRecord(record);
    commits.set(commit, record);
  }
  return commits;
}

function buildTree<T extends { record: SignedRecord }>(entries: T[], hashLeaf: (entry: T) => Buffer) {
  if (entries.length === 0 || entries.length > MAX_COMMITS) throw new Error('Bundle commit count is out of range');
  const ordered = entries.slice().sort((left, right) => {
    const leftCommit = left.record.payload.commit;
    const rightCommit = right.record.payload.commit;
    if (leftCommit === rightCommit) return 0;
    return leftCommit < rightCommit ? -1 : 1;
  });
  const levels = [ordered.map(hashLeaf)];
  while (levels[levels.length - 1].length > 1) {
    const children = levels[levels.length - 1];
    const parents: Buffer[] = [];
    for (let index = 0; index < children.length; index += 2) {
      parents.push(hashPair(children[index], children[index + 1] ?? children[index]));
    }
    levels.push(parents);
  }
  const declaredAi = ordered.reduce((total, { record }) => total + BigInt(record.payload.aiLines), 0n);
  const declaredHuman = ordered.reduce((total, { record }) => total + BigInt(record.payload.humanLines), 0n);
  const declaredTotal = declaredAi + declaredHuman;
  const aiBps = declaredTotal === 0n
    ? 0 : Number((declaredAi * BigInt(MAX_BASIS_POINTS) + declaredTotal / 2n) / declaredTotal);
  return {
    merkleRoot: levels[levels.length - 1][0].toString('hex'),
    commitCount: ordered.length,
    aiBps,
    entries: ordered.map((entry, leafIndex) => ({ ...entry, proof: buildProof(levels, leafIndex) })),
  };
}

export function buildBundle(repoId: string, records: SignedRecord[]): LegacyBundle {
  const tree = buildTree(records.map((record) => ({ record })), ({ record }) => hashRecord(record));
  return { version: FORMAT_VERSION, repoId, ...tree };
}

export function buildSaltedBundle(repoId: string, entries: SaltedRecord[]): SaltedBundle {
  const tree = buildTree(entries, ({ record, salt }) => hashRecord(record, salt));
  return { version: SALTED_BUNDLE_VERSION, repoId, ...tree };
}

function buildProof(levels: Buffer[][], leafIndex: number): ProofStep[] {
  const proof: ProofStep[] = [];
  let nodeIndex = leafIndex;
  for (const siblings of levels.slice(0, -1)) {
    const isRightNode = nodeIndex % 2 === 1;
    const siblingIndex = isRightNode ? nodeIndex - 1 : nodeIndex + 1;
    proof.push({
      side: isRightNode ? 'left' : 'right',
      hash: (siblings[siblingIndex] ?? siblings[nodeIndex]).toString('hex'),
    });
    nodeIndex = Math.floor(nodeIndex / 2);
  }
  return proof;
}

export function verifyProof(record: SignedRecord, proof: ProofStep[], root: string, salt?: string): void {
  const calculatedRoot = proof.reduce((computedHash, step) => {
    const sibling = Buffer.from(step.hash, 'hex');
    return step.side === 'left' ? hashPair(sibling, computedHash) : hashPair(computedHash, sibling);
  }, hashRecord(record, salt));
  if (calculatedRoot.toString('hex') !== root) throw new Error('Merkle inclusion proof does not match the release root');
}

export function verifyDisclosure(disclosure: Disclosure, trustedRoot: string): void {
  const { record, proof, salt } = disclosure;
  assertSignedRecord(record);
  verifyProof(record, proof, trustedRoot, salt);
}

export function assertBundle(bundle: Bundle, repoId: string, records: Map<string, SignedRecord>): void {
  if (bundle.repoId !== repoId) throw new Error('Bundle belongs to another repository');
  const committed = new Set<string>();
  for (const { record } of bundle.entries) {
    const commit = record.payload.commit;
    const ledgerRecord = records.get(commit);
    if (!ledgerRecord || canonicalJson(record) !== canonicalJson(ledgerRecord) || committed.has(commit)) {
      throw new Error(`Bundle and ledger disagree for commit ${commit}`);
    }
    committed.add(commit);
  }
  const expected = bundle.version === SALTED_BUNDLE_VERSION
    ? buildSaltedBundle(repoId, bundle.entries.map(({ record, salt }) => ({ record, salt })))
    : buildBundle(repoId, bundle.entries.map(({ record }) => record));
  if (canonicalJson(bundle) !== canonicalJson(expected)) {
    throw new Error('Invalid bundle root, metrics, or Merkle proofs');
  }
}
