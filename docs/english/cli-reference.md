# CLI reference

Commands print JSON on success and an error on stderr with a nonzero exit status on failure. Run `pvs --help` for the full flag list.

| Command | Result |
| --- | --- |
| `init --repo-id <name>` | Creates an ignored `.provenance/` directory in the Git worktree. |
| `keygen --role <human\|agent> --name <label>` | Creates a local Ed25519 keypair and separate public metadata. |
| `sign --commit <hash> --author-type <human\|ai>` | Signs the Git commit and declaration. Choose a key with `--key` when the role has several. |
| `bundle` | Builds inclusion proofs for signed commits that are waiting for a release. |
| `anchor --network <localnet\|devnet> --payer <file>` | Publishes the pending bundle and saves its finalized receipt. |
| `verify --commit <hash>` | Checks the original Git object, signature, and proof. |

`sign` assigns added text lines to the declared author by default. To attest to mixed work, supply both `--ai-lines` and `--human-lines`. Optional `--model` applies to the AI declaration. Merge counts compare against the first parent. Binary changes contribute zero lines.

For online verification, supply `--network` and the trusted repository key with `--authority`. Supply a trusted `--program-id` for Devnet. `--rpc-url` changes the local validator endpoint when needed. Pass `--artifact` to `anchor` to bind a file digest and to `verify` to compare the file.

`artifactHashMatches` reports a match between the file and the receipt. `artifactVerified` also requires verification of the finalized release with `--network`.

To sign after a Git commit, install `hooks/git-post-commit` as your local `post-commit` hook. Put `pvs` on PATH or set `PVS_CLI` to the absolute CLI entry point. The hook reads `PVS_AUTHOR_TYPE`, `PVS_SIGNING_KEY`, and optional `PVS_MODEL`. An adapter can call the same CLI with the full commit hash from its Git working tree.

See the [quickstart](quickstart.md), [architecture](architecture.md), and [security model](security-model.md).
