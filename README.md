# SolProvenance

SolProvenance records software release attestations on Solana. The Anchor program records the repository, maintainer key, Merkle root, declared commit count and AI share, optional artifact hash, and the slot of each anchor.

The protocol is designed for cryptographic attestation, accountability, and tamper-evidence. A verified off-chain signature binds a key to the signed bytes. A Merkle proof ties those bytes to a finalized release anchor and its slot. Attribution figures are claims by the signer. See the [security model](docs/english/security-model.md).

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
bash tests/git-pre-push.sh
```

LiteSVM executes the compiled contract locally. The account addresses configured here are for local development.

Install the publication guard in the standalone Git repository before pushing. Run these commands from Git Bash or another Bash shell.

```sh
git config --local core.hooksPath .git/hooks
install -m 755 hooks/git-pre-push .git/hooks/pre-push
```

The hook checks the full commit history reachable from the refs being pushed for restricted path names and common private-key filenames. See the security model for its limits.

## Security model translations

[English](docs/english/security-model.md) · [Українська](docs/ukrainian/security-model.md) · [Español](docs/spanish/security-model.md) · [中文](docs/chinese/security-model.md) · [العربية](docs/arabic/security-model.md) · [Deutsch](docs/german/security-model.md) · [Français](docs/french/security-model.md) · [日本語](docs/japanese/security-model.md) · [한국어](docs/korean/security-model.md) · [Português](docs/portuguese/security-model.md)
