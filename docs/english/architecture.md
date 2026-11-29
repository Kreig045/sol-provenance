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

<a name="upgrade-example"></a>

## Example: upgrading an Anchor program from v1 to v2

The current prototype records signed commit attestations and verifies a release anchor. The next steps show how the planned upgrade guard would protect a program controlled by a team using Squads.

1. **Build v2.** The team builds from a fixed Git commit and records the executable's SHA-256 with the release. The release record also commits to the signed Git attestations. Reproducing the build is a separate check that lets a reviewer connect the executable to the source.
2. **Review and approve.** The proposer uploads v2 to a Solana buffer, the temporary account that holds the new executable. Reviewers check the buffer hash and see which Anchor instructions, accounts or dependencies changed. The Squads vote authorizes this release for a specific program and its current deployment.
3. **Install v2.** The guard's PDA holds the program's upgrade authority. In the upgrade transaction, the guard hashes the bytes that the Solana loader will install. It invokes the loader for a matching buffer. If the proposal supplies a different build under the same approval, the guard rejects it and v1 remains installed.
4. **Check the result.** A maintainer or auditor can compare the installed bytes with the approved hash and verify any signed report attached to that release. The Devnet demo will try the mismatched buffer first, then v2 under the still-unused approval. It will publish the Program ID, the approval, the two transaction signatures and the commands for repeating the checks.

See the [upgrade guard specification](upgrade-guard.md) for authority and recovery rules and the [roadmap](roadmap.md) for the demo and acceptance criteria.

See the [quickstart](quickstart.md), [CLI reference](cli-reference.md), and [security model](security-model.md).
