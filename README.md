# SolProvenance

SolProvenance lets contributors sign Git commit attestations offline and anchor a batch of those attestations with one Solana release transaction. A verifier can check the commit, its signature, its inclusion in a Merkle tree, and the finalized release. An optional artifact digest binds the bytes of a build to the release.

The protocol is designed for cryptographic attestation, accountability, and tamper-evidence. A verified off-chain signature binds a key to the signed bytes. A Merkle proof ties those bytes to a finalized release anchor and its slot. Attribution figures are claims by the signer. See the [security model](docs/english/security-model.md).

The next release will test an upgrade guard for Solana programs. In the [Solana Foundation's Squads release procedure](https://github.com/solana-foundation/subscriptions/blob/main/docs/004-program-upgrade-mechanism.md), reviewers compare the build and buffer hashes before approving an upgrade. For programs that delegate upgrade authority to the guard, SolProvenance will enforce that comparison when the upgrade executes. The [roadmap](docs/english/roadmap.md) describes the Devnet demo and subsequent work.

## Quickstart

Install and build the CLI with `npm --prefix cli ci` and `npm --prefix cli run build`. With Node.js 22 or later, use `node /absolute/path/to/cli/dist/index.js` as `pvs`. Start in a Git repository with at least one commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

The [prototype demonstration](docs/english/quickstart.md#run-the-full-prototype) signs five commits, publishes one anchor, verifies the finalized transaction and artifact, and checks that tampering is rejected. See the [CLI reference](docs/english/cli-reference.md) and [protocol format](docs/english/architecture.md).

## Contract

| Account | PDA seeds in order | Allocated bytes |
| --- | --- | --- |
| Repository | `"repo"`, authority public key, SHA-256 of the exact UTF-8 repository ID | 730 |
| Release | `"release"`, repository PDA, zero-based index as a little-endian `u64` | 167 |
| Revocation | `"revocation"`, repository PDA, revoked public key | 80 |

`init_repo` accepts a nonblank repository ID of at most 128 UTF-8 bytes and 1–16 distinct maintainer keys. The program verifies the ID hash. Identifiers are compared by exact bytes, with no Unicode normalization.

`anchor_release` requires one listed maintainer with an unrevoked key. The threshold stored by `init_repo` is reserved for a future quorum instruction. A release carries an optional 32-byte artifact hash and records the execution slot and the corresponding estimated network timestamp.

`revoke_key` requires the repository authority. Revocation is permanent within that repository and blocks future anchors by the affected key. Prior releases remain readable.

## Local verification

Use Anchor 0.32.1, Agave 2.3.13 and Rust 1.94 in a Linux environment.

```sh
cargo build-sbf --tools-version v1.52 -- --locked
cargo test --locked
npm --prefix cli test
bash tests/git-pre-push.sh
```

LiteSVM executes the compiled contract locally. The account addresses configured here are for local development.

Install the publication guard in the standalone Git repository before pushing. Run these commands from Git Bash or another Bash shell.

```sh
git config --local core.hooksPath .git/hooks
install -m 755 hooks/git-pre-push .git/hooks/pre-push
```

The hook checks the full commit history reachable from the refs being pushed for restricted path names and common private-key filenames. See the security model for its limits.

## Documentation

[English](docs/english/quickstart.md) · [Українська](docs/ukrainian/quickstart.md) · [Español](docs/spanish/quickstart.md) · [中文](docs/chinese/quickstart.md) · [العربية](docs/arabic/quickstart.md) · [Deutsch](docs/german/quickstart.md) · [Français](docs/french/quickstart.md) · [日本語](docs/japanese/quickstart.md) · [한국어](docs/korean/quickstart.md) · [Português](docs/portuguese/quickstart.md)
