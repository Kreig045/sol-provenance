# Architecture

```text
Git commit -> Ed25519 attestation -> local JSONL ledger
                         |
                         v
                Merkle tree and proofs -> release PDA
                         |                    |
                         +------ verify ------+
```

Each signed payload contains the repository ID, Git object ID, SHA-256 of the full Git commit object with its Git object header, signing key, author declaration, and declared line counts. Optional model information is signed with the rest of the payload. The signed message is the UTF-8 string `sol-provenance:commit:v1`, a zero byte, and compact JSON with keys sorted recursively.

The Merkle tree orders leaves by full Git object ID. Leaves are SHA-256 of byte `00` followed by the canonical JSON of the signed record, including its signature. Parents are SHA-256 of byte `01` followed by the left hash and then the right hash. A level with an odd count duplicates its last node. The declared AI share is computed from the sum of declared added lines and rounded to the nearest basis point. A bundle with no declared added lines records zero.

The release stores the Merkle root, commit count, declared AI share, publishing key, optional artifact SHA-256, and chain slot. The client saves a pending transaction before broadcasting. Retries use the same release index and recover a finalized receipt before moving on to another bundle. Network verification checks the repository identity, release PDA, finalized transaction, optional artifact and scoped revocation.

See the [quickstart](quickstart.md), [CLI reference](cli-reference.md), and [security model](security-model.md).

The [upgrade guard specification](upgrade-guard.md) describes the proposed link between release approvals and program upgrades. The deployed-program checks described there are planned work.
