import { randomBytes } from 'node:crypto';
import { assertSignedRecord } from './keys.js';
import {
  type Bundle, canonicalJson, FORMAT_VERSION, HASH_BYTES, MAX_BASIS_POINTS, MAX_COMMITS,
  type ProofStep, type SaltedRecord, sha256, type SignedRecord,
} from './model.js';

const LEAF_DOMAIN = Buffer.from([0]);
const NODE_DOMAIN = Buffer.from([1]);

function hashRecord(record: SignedRecord): Buffer {
  return sha256(LEAF_DOMAIN, canonicalJson(record));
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

export function buildBundle(repoId: string, records: SignedRecord[]): Bundle {
  if (records.length === 0 || records.length > MAX_COMMITS) throw new Error('Bundle commit count is out of range');
  const ordered = records.slice().sort((left, right) => {
    const leftCommit = left.payload.commit;
    const rightCommit = right.payload.commit;
    if (leftCommit === rightCommit) return 0;
    return leftCommit < rightCommit ? -1 : 1;
  });
  const levels = [ordered.map(hashRecord)];
  while (levels[levels.length - 1].length > 1) {
    const children = levels[levels.length - 1];
    const parents: Buffer[] = [];
    for (let index = 0; index < children.length; index += 2) {
      parents.push(hashPair(children[index], children[index + 1] ?? children[index]));
    }
    levels.push(parents);
  }
  const declaredAi = ordered.reduce((total, entry) => total + BigInt(entry.payload.aiLines), 0n);
  const declaredHuman = ordered.reduce((total, entry) => total + BigInt(entry.payload.humanLines), 0n);
  const declaredTotal = declaredAi + declaredHuman;
  const aiBps = declaredTotal === 0n
    ? 0 : Number((declaredAi * BigInt(MAX_BASIS_POINTS) + declaredTotal / 2n) / declaredTotal);
  return {
    version: FORMAT_VERSION,
    repoId,
    merkleRoot: levels[levels.length - 1][0].toString('hex'),
    commitCount: ordered.length,
    aiBps,
    entries: ordered.map((record, leafIndex) => ({ record, proof: buildProof(levels, leafIndex) })),
  };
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

export function verifyProof(record: SignedRecord, proof: ProofStep[], root: string): void {
  const calculatedRoot = proof.reduce((computedHash, step) => {
    const sibling = Buffer.from(step.hash, 'hex');
    return step.side === 'left' ? hashPair(sibling, computedHash) : hashPair(computedHash, sibling);
  }, hashRecord(record));
  if (calculatedRoot.toString('hex') !== root) throw new Error('Merkle inclusion proof does not match the release root');
}

export function assertBundle(bundle: Bundle, repoId: string, records: Map<string, SignedRecord>): void {
  if (bundle.repoId !== repoId) throw new Error('Bundle belongs to another repository');
  const committed = new Set<string>();
  const entries = bundle.entries.map(({ record }) => {
    const commit = record.payload.commit;
    const ledgerRecord = records.get(commit);
    if (!ledgerRecord || canonicalJson(record) !== canonicalJson(ledgerRecord) || committed.has(commit)) {
      throw new Error(`Bundle and ledger disagree for commit ${commit}`);
    }
    committed.add(commit);
    return record;
  });
  if (canonicalJson(bundle) !== canonicalJson(buildBundle(repoId, entries))) {
    throw new Error('Invalid bundle root, metrics, or Merkle proofs');
  }
}
