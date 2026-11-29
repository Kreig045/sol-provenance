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
