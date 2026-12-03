# Quickstart

Install Node.js 22 or later and Git. From the project root, run:

```sh
npm --prefix cli ci
npm --prefix cli run build
export PVS_CLI="$PWD/cli/dist/index.js"
pvs() { node "$PVS_CLI" "$@"; }
```

In any Git working tree with a commit:

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

## Inspect an upgrade before voting

Set `NEW_COMMIT` to the reviewed commit hash and `ARTIFACT` to its compiled program file. Set `PROPOSED_IDL`, `CURRENT_IDL`, `PROPOSED_LOCKFILE`, and `CURRENT_LOCKFILE` to the files used in this example. Set `REVIEWER_KEY` to the name of your local signing key and `REVIEWER` to its trusted public key.

```sh
pvs sign --commit "$NEW_COMMIT" --author-type human --key "$REVIEWER_KEY"
pvs bundle --proof-version 2
pvs sign-release --commit "$NEW_COMMIT" --artifact "$ARTIFACT" --key "$REVIEWER_KEY" --idl "$PROPOSED_IDL" > manifest.json
```

Save the following as `policy.json`.

```json
{
  "version": 1,
  "rules": [
    { "type": "matching-executable" },
    { "type": "required-evidence", "evidence": "signed-release" }
  ]
}
```

Set `PROGRAM` to the program address and `BUFFER` to the loader-v3 buffer in the proposal. Use the cluster that contains both accounts.

```sh
pvs inspect-upgrade --network devnet --program "$PROGRAM" --buffer "$BUFFER" \
  --manifest manifest.json --signer "$REVIEWER" \
  --current-idl "$CURRENT_IDL" --proposed-idl "$PROPOSED_IDL" \
  --current-lockfile "$CURRENT_LOCKFILE" --proposed-lockfile "$PROPOSED_LOCKFILE" \
  --policy policy.json
```

Review `comparison`, `policy`, `idl`, and `lockfile` in the report. The inspection compares the lockfiles supplied by the reviewer. A signed IDL hash, when present, is checked against the corresponding file. To check approval on the single-approver guard, include `--release` and the trusted `--guard` program address.

<a name="windows-demo"></a>

## Run the portable Windows x64 demo

Extract the Windows x64 demo archive and run `run-demo.cmd`. The archive includes Node.js, MinGit, the Agave 2.3.13 validator and the compiled SBF files. The runner connects to `127.0.0.1:18899` and creates a temporary ledger and payer. The validator binds its RPC and WebSocket ports 18899 and 18900 to localhost. If Agave reports a snapshot symlink error on Windows, use the Linux demo below.

Agave requires the [Microsoft Visual C++ v14 Redistributable for x64](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist/). Install it first on a Windows PC that lacks the runtime.

Use `pvs.cmd --help` to see the bundled CLI commands. Run it from your Git working tree to sign or verify your own commits.

The output shows the signed fixture source commit, the release and approval addresses, both transaction signatures, the installed executable hash and the successful transaction's compute usage. The rejected transaction must leave v1 installed. The next transaction must install v2 with the same approval.

To produce the archive, use the SBF files built in the Linux steps below. From PowerShell, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-windows-demo.ps1` at the project root. Packaging downloads pinned runtime archives and npm dependencies.

<a name="linux-demo"></a>

## Build and run the local upgrade demo on Linux x86_64

Use Rust 1.94, Agave CLI 2.3.13 (including `cargo-build-sbf` and `solana-test-validator`), Node.js 22 or later, and Git. Run these commands in a clean checkout.

```sh
npm --prefix cli ci
npm --prefix cli test
cargo build-sbf --tools-version v1.52 --manifest-path programs/sol-provenance/Cargo.toml -- --locked
cargo build-sbf --tools-version v1.52 --manifest-path tests/fixtures/upgrade-target/Cargo.toml \
  --sbf-out-dir target/deploy/demo-v1 -- --locked
cargo build-sbf --tools-version v1.52 --manifest-path tests/fixtures/upgrade-target/Cargo.toml \
  --features version-two --sbf-out-dir target/deploy/demo-v2 -- --locked
cargo test --locked
npm --prefix cli run test:guarded-upgrade
```

The runner starts a disposable validator and checks both upgrade outcomes. It uses the same SBF files as the Windows package. The validator opens TCP ports 18899 and 18900 as described above.

<a name="devnet-results"></a>

## Verified Devnet run

The demonstration uses the [SolProvenance guard](https://explorer.solana.com/address/AYT1mqEuzX9Rf3Rm2SaLFTYuXzT1bEXqw8NhrDPXkmbj?cluster=devnet) and one [disposable test program](https://explorer.solana.com/address/B5njAAbECjnH7bbTvNbQQekiFufTJ1SSvHhbNdaiPjRv?cluster=devnet).

| Step | Verified result |
| --- | --- |
| [Anchor the release](https://explorer.solana.com/tx/4fukqxZF2rmA5Edn8LtsDtp9J1cf9arijkNg8BfUjg9JbNthq5yDMJMTzVCVvPN7ZokQ2Jxofxpqw2yNpgHBM29H?cluster=devnet) | The finalized record binds the signed source revision and the v2 executable hash. |
| [Offer the wrong binary](https://explorer.solana.com/tx/3G2h5wZzt94E5ZQ3qAfnchB59iEj4iufc3grJnXfDLUvkWqbQYz8XvcxjbAZfLgbtMCATRCeEGZUsSAPnQSvzEvU?cluster=devnet) | The guard returned `ExecutableMismatch` before calling the loader. The installed bytes remained v1. |
| [Offer the approved binary](https://explorer.solana.com/tx/2EdyuY86YVnWhdTtoJ5XSXsm6FN4k2eEWJnBdCXVwp8sawt2UW3GvB1M13ZfQK8g4DFgKBVocrwgWnRpd1APE4W5?cluster=devnet) | The loader installed v2 under the same approval. The transaction used 38,952 compute units for a 19,704-byte executable. |

The installed v2 SHA-256 is `8128b75e7a11d24142cfb798163ce77cf591c646a19453aca6534e94da9ef391`. The [signed release and verification details](devnet-upgrade.json) include the source revision, approval address and both transaction slots. The demo uses a fixture reviewer key, and the guard’s own upgrade authority remains with the test payer.

<a name="devnet-demo"></a>

## Repeat the Devnet demo

Build the fixture binaries using the Linux commands above. Use a funded Devnet test payer, a new program keypair for the disposable target, and a separate clean Git checkout for the source attestation. Set `PAYER`, `TARGET_KEYPAIR` and `CLEAN_CHECKOUT` to their absolute paths.

```sh
solana --url devnet --keypair "$PAYER" --commitment finalized program deploy \
  target/deploy/demo-v1/upgrade_target.so --program-id "$TARGET_KEYPAIR"
node cli/test/run-local-demo.mjs --devnet --payer "$PAYER" \
  --guard AYT1mqEuzX9Rf3Rm2SaLFTYuXzT1bEXqw8NhrDPXkmbj \
  --target "$(solana-keygen pubkey "$TARGET_KEYPAIR")" --source "$CLEAN_CHECKOUT"
```

The runner delegates the disposable target's upgrade authority to the guard PDA. It confirms that the rejected transaction leaves v1 installed, then checks that the approved transaction installs v2. Reserve this workflow for disposable programs. The rejected buffer stays under the guard PDA, and the prototype has no instruction to return the delegated authority.

To build the demo guard for its Devnet address, enable the `devnet-demo` feature. The default build retains the Localnet address.

```sh
cargo build-sbf --tools-version v1.52 --manifest-path programs/sol-provenance/Cargo.toml \
  --features devnet-demo --sbf-out-dir target/deploy/devnet -- --locked
```

## Run the full prototype

On Linux with Agave CLI 2.3.13 and the Rust toolchain, build the contract and create a dedicated local test signer in the project root.

```sh
cargo build-sbf --tools-version v1.52 -- --locked
mkdir -p target/demo
solana-keygen new --silent --no-bip39-passphrase --outfile target/demo/payer.keypair.json
solana-test-validator --ledger target/demo/ledger \
  --mint "$(solana-keygen pubkey target/demo/payer.keypair.json)" \
  --bpf-program 7o9e6sPey2A9UwwYkQkPkBvyk7QEnUhwPb7LfetEJad2 target/deploy/sol_provenance.so
```

In another terminal at the project root, run:

```sh
PVS_TEST_RPC=http://127.0.0.1:8899 \
PVS_TEST_PAYER="$PWD/target/demo/payer.keypair.json" npm --prefix cli test
```

The network test publishes five signed commits in one release and binds the compiled program binary to its receipt. It prints the release address, transaction, and slot, recovers the same receipt after an interrupted submission, and rejects both an altered ledger and an altered artifact. To run against your deployed Devnet program, set `PVS_TEST_NETWORK=devnet`, `PVS_TEST_PROGRAM` to the program ID, and `PVS_TEST_PAYER` to a dedicated funded Devnet keypair. The program build's declared ID must match the deployment address. Use an absolute `PVS_TEST_ARTIFACT` path if the binary was built elsewhere.

See the [CLI reference](cli-reference.md), [architecture](architecture.md), and [security model](security-model.md). The [roadmap](roadmap.md) and [upgrade guard specification](upgrade-guard.md) describe upcoming work.
