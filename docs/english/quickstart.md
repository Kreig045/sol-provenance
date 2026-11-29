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

<a name="windows-demo"></a>

## Run the portable Windows x64 demo

Extract the Windows x64 demo archive and run `run-demo.cmd`. The archive includes Node.js, MinGit, the Agave 2.3.13 validator and the compiled SBF files. The runner connects to `127.0.0.1:18899` and creates a temporary ledger and payer. Agave listens on all interfaces for RPC and WebSocket connections on ports 18899 and 18900. Run the demo on a trusted network or block inbound access to those ports.

Use `pvs.cmd --help` to see the bundled CLI commands. Run it from your Git working tree to sign or verify your own commits.

The output shows the signed fixture source commit, the release and approval addresses, both transaction signatures, the installed executable hash and the successful transaction's compute usage. The rejected transaction must leave v1 installed. The next transaction must install v2 with the same approval.

To produce the archive, first build the SBF files from the project root using the pinned Linux toolchain:

```sh
cargo build-sbf --tools-version v1.52 --manifest-path programs/sol-provenance/Cargo.toml -- --locked
cargo build-sbf --tools-version v1.52 --manifest-path tests/fixtures/upgrade-target/Cargo.toml \
  --sbf-out-dir target/deploy/demo-v1 -- --locked
cargo build-sbf --tools-version v1.52 --manifest-path tests/fixtures/upgrade-target/Cargo.toml \
  --features version-two --sbf-out-dir target/deploy/demo-v2 -- --locked
```

From PowerShell, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-windows-demo.ps1` at the project root. The packaging step uses the network to obtain pinned runtime archives and the npm dependencies. The packaged demo runs locally.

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
