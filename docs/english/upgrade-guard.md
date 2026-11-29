# Upgrade guard specification

Status: proposed. The [current release format](architecture.md) anchors an optional artifact digest. An anchor alone grants no right to update a program.

## Release approval

An approval binds the repository and release IDs to a target Program ID, its current deployment slot, and the proposed executable's SHA-256 and byte length. Validate the ProgramData address against the target program. The approval is issued on the target cluster and is valid for one successful upgrade. A change to the current deployment invalidates pending approvals for that deployment.

The guard accepts approvals from the configured maintainer threshold or a configured Squads vault. In the Squads flow, the proposal calls the guard with the exact release approval and Squads enforces its member quorum. The guard PDA holds upgrade authority and signs the loader call. A change to the approver policy invalidates unused approvals under the previous policy.

## Execution

Verify the approval, target, loader ownership, ProgramData and buffer authority. Hash the code bytes from the loader buffer, excluding its account header, and compare the result and byte length with the approval. Start with a buffer whose code region is exactly the approved length. Bind the check and loader invocation to the same buffer in one transaction. Consume the approval only on a successful upgrade.

Post-upgrade verification uses the approved byte length to hash the executable in ProgramData. Bytes beyond that length must be zero padding. Keep the exact-byte digest distinct from any digest reported by `solana-verify`. Document the conversion or comparison rules with fixtures that cover trailing zeros.

Start with loader-v3 on Devnet. Record compute usage and the largest size tested end to end with both the guard and loader. Reject buffers outside the supported range before invoking the loader. Production limits depend on these measurements.

## Release review

Before voting, the CLI shows the target program and cluster, current and proposed release or commit, approval state, expected build digest, actual buffer digest, and comparison result. A mismatch is an error. Missing data is reported as unavailable.

When both releases have supplied Anchor IDLs, compare their instruction names, argument types and order, and required account lists. Flag removed instructions and changes to required accounts, signer or writable flags, and arguments. Show whether `Cargo.lock` changed between the two source revisions when both are available. This is a review aid. IDL and lockfile differences describe those artifacts, and maintainers still review program behavior and dependency changes. If the release carries digests for these files, verify the files against the release before reporting them as verified inputs.

## Evidence and disclosure

An external attestation names the release, target program, executable digest, report digest, and signer. The verifier checks it against the expected signer or configured policy. A signature establishes who attested to the named bytes. It does not establish the quality or conclusions of an audit independently of that signer.

Use a versioned proof format for salted leaves. Generate a fresh random salt per leaf and keep it with its private proof material until disclosure. A disclosed record and its proof establish inclusion in the anchored tree. A proof does not expose undisclosed records or establish that the entire release meets a policy. Keep the current tree format verifiable.

## Trust and recovery

The guard can enforce the digest check while its PDA is the target's upgrade authority and the guard's own code and configuration are controlled by the expected governance. The approval establishes that the configured authority approved the digest. A reproducible build or independent build attestation is separate evidence tying that digest to source.

Document how to cancel an unused approval, rotate approvers and recover control of a test program. Demonstrate recovery with the same governance used for upgrades. A handover that removes the guard PDA ends its enforcement, so the verifier must report the current authority separately from historical approvals.

See [Solana program deployment](https://solana.com/developers/docs/core/programs/program-deployment), [Squads program management](https://docs.squads.so/main/navigating-your-squad/developers-assets/programs), and [Solana Verified Builds](https://solana.com/developers/docs/programs/verified-builds).
