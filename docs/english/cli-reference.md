# CLI reference

Commands print JSON on success. Input errors go to stderr. An inspection prints its JSON report and exits nonzero when executable verification fails, policy rejects required evidence, or an IDL fails its signed hash check. Run `pvs --help` for the full flag list.

| Command | Result |
| --- | --- |
| `init --repo-id <name>` | Creates an ignored `.provenance/` directory in the Git worktree. |
| `keygen --role <human\|agent> --name <label>` | Creates a local Ed25519 keypair and separate public metadata. |
| `sign --commit <hash> --author-type <human\|ai>` | Signs the Git commit and declaration. Choose a key with `--key` when the role has several. |
| `bundle [--proof-version <1\|2>]` | Builds inclusion proofs for signed commits that are waiting for a release. |
| `anchor --network <localnet\|devnet> --payer <file>` | Publishes the pending bundle and saves its finalized receipt. |
| `verify --commit <hash>` | Checks the original Git object, signature, and proof. |
| `sign-release --commit <hash> --artifact <path>` | Signs a release manifest. Use `--idl <path>` to include the IDL hash. |
| `verify-release --manifest <path> --signer <pubkey> --artifact <path>` | Verifies a manifest and executable. Add `--receipt` and the network options to verify a finalized release. |
| `disclose --commit <hash>` | Exports one record and its proof from a version 2 bundle. |
| `verify-disclosure --proof <path> --root <sha256>` | Checks the signature and inclusion against a root supplied by the reviewer. |
| `inspect-upgrade --network <cluster> --program <pubkey> --buffer <pubkey>` | Compares loader-v3 executable bytes, reports approval and optional IDL and lockfile changes, and evaluates `--policy`. |

`sign` assigns added text lines to the declared author by default. To attest to mixed work, supply both `--ai-lines` and `--human-lines`. Optional `--model` applies to the AI declaration. Merge counts compare against the first parent. Binary changes contribute zero lines.

For online verification, supply `--network` and the trusted repository key with `--authority`. Supply a trusted `--program-id` for Devnet. `--rpc-url` changes the local validator endpoint when needed. Pass `--artifact` to `anchor` to bind a file digest and to `verify` to compare the file.

`artifactHashMatches` reports a match between the file and the receipt. `artifactVerified` also requires verification of the finalized release with `--network`.

A policy uses version 1 with a list of rules. Use `trusted-signer` with an `allowed` list of public keys, `matching-executable` to require equal hashes and lengths, and `required-evidence` with one of `signed-release`, `approval`, `current-idl`, `proposed-idl`, `current-lockfile`, or `proposed-lockfile`. The report lists each failed rule and its expected and actual values.

To sign after a Git commit, install `hooks/git-post-commit` as your local `post-commit` hook. Put `pvs` on PATH or set `PVS_CLI` to the absolute CLI entry point. The hook reads `PVS_AUTHOR_TYPE`, `PVS_SIGNING_KEY`, and optional `PVS_MODEL`. An adapter can call the same CLI with the full commit hash from its Git working tree.

See the [quickstart](quickstart.md), [architecture](architecture.md), and [security model](security-model.md).
