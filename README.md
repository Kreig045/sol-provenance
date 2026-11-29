# SolProvenance

SolProvenance is an open-source project for software supply-chain security on Solana. The goal is to link a reviewed source revision to an approved build and enforce that approval when a program is upgraded.

In the [Solana Foundation's Squads release procedure](https://github.com/solana-foundation/subscriptions/blob/main/docs/004-program-upgrade-mechanism.md), reviewers compare the build and buffer hashes before voting. SolProvenance plans to make that comparison mandatory at execution for programs that delegate upgrade authority to its guard.

## Current prototype

Contributors can sign Git commit attestations offline and anchor a batch in one Solana transaction. A verifier can check the signatures, Merkle inclusion proofs and finalized release slot. If the release includes a build hash, the verifier can compare it with the supplied binary.

The prototype provides cryptographic attestation, accountability and tamper-evidence. A signature identifies the signing key and binds it to the signed bytes. Attribution figures are claims by the signer. See the [security model](docs/english/security-model.md).

The [verified Devnet demo](docs/english/quickstart.md#devnet-results) records one rejected upgrade and one successful upgrade under the same approval. The installed executable matches the approved SHA-256.

## Planned upgrade workflow

1. **Build.** Use a pinned source revision and link the executable hash to the release.
2. **Review.** Before voting in Squads, check the actual loader buffer against the expected hash and surface changes to the Anchor IDL and dependency lockfile.
3. **Enforce.** The guard holds the program's upgrade authority and calls the Solana loader only if the buffer matches the approved release for that program.
4. **Verify.** After the upgrade, compare the installed executable with the approval and verify any attached audit attestations.

The [upgrade example](docs/english/architecture.md#upgrade-example) follows a release from a Git commit to the installed program. The [roadmap](docs/english/roadmap.md) covers the local checks and the Devnet demonstration of an accepted and a rejected upgrade. The [upgrade guard specification](docs/english/upgrade-guard.md) describes the authority model, byte checks and recovery.

## Quickstart

On Windows x64, the [portable demo](docs/english/quickstart.md#windows-demo) runs the CLI and a local guarded upgrade from an unpacked archive. Its single-approver flow is for testing with disposable programs and keys.

On Linux x86_64, [build and run the same demo](docs/english/quickstart.md#linux-demo) from a clean checkout with Rust, Agave, Node.js and Git.

Install and build the CLI with `npm --prefix cli ci` and `npm --prefix cli run build`. With Node.js 22 or later, use `node /absolute/path/to/cli/dist/index.js` as `pvs`. Start in a Git repository with at least one commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

The [prototype demonstration](docs/english/quickstart.md#run-the-full-prototype) signs five commits, publishes one anchor, verifies the finalized transaction and artifact, and checks that tampering is rejected. See the [CLI reference](docs/english/cli-reference.md) and [protocol format](docs/english/architecture.md).

## Current contract

| Account | PDA seeds in order | Allocated bytes |
| --- | --- | --- |
| Repository | `"repo"`, authority public key, SHA-256 of the exact UTF-8 repository ID | 730 |
| Release | `"release"`, repository PDA, zero-based index as a little-endian `u64` | 167 |
| Revocation | `"revocation"`, repository PDA, revoked public key | 80 |

`init_repo` accepts a nonblank repository ID of at most 128 UTF-8 bytes and 1–16 distinct maintainer keys. The program verifies the ID hash. Identifiers are compared by exact bytes, with no Unicode normalization.

`anchor_release` requires one listed maintainer with an unrevoked key. The threshold stored by `init_repo` is reserved for a future quorum instruction. A release carries an optional 32-byte artifact hash and records the execution slot and the corresponding estimated network timestamp.

`revoke_key` requires the repository authority. Revocation is permanent within that repository and blocks future anchors by the affected key. Prior releases remain readable.

The local demo uses `approve_demo_upgrade` to bind a release to a target program and its deployment slot. `execute_demo_upgrade` checks the loader buffer against the approved SHA-256 and byte length before calling the loader. The approval is consumed only after a successful upgrade.

## Local verification

Use Anchor 0.32.1, Agave 2.3.13 and Rust 1.94 in a Linux environment.

```sh
cargo build-sbf --tools-version v1.52 -- --locked
cargo test --locked
npm --prefix cli test
bash tests/git-pre-push.sh
```

LiteSVM executes the compiled contract locally. The Windows x64 demo additionally uses the Agave validator to test a rejected and an accepted upgrade. Its approval flow uses one repository authority. Squads governance and Devnet validation remain milestones in the roadmap.

Install the publication guard in the standalone Git repository before pushing. Run these commands from Git Bash or another Bash shell.

```sh
git config --local core.hooksPath .git/hooks
install -m 755 hooks/git-pre-push .git/hooks/pre-push
```

The hook checks the full commit history reachable from the refs being pushed for restricted path names and common private-key filenames. See the security model for its limits.

## Documentation

[English](docs/english/quickstart.md) · [Українська](docs/ukrainian/quickstart.md) · [Español](docs/spanish/quickstart.md) · [中文](docs/chinese/quickstart.md) · [العربية](docs/arabic/quickstart.md) · [Deutsch](docs/german/quickstart.md) · [Français](docs/french/quickstart.md) · [日本語](docs/japanese/quickstart.md) · [한국어](docs/korean/quickstart.md) · [Português](docs/portuguese/quickstart.md)
