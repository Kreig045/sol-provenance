# Roadmap

The current prototype signs Git commit attestations, anchors a batch on Solana, and verifies the finalized release and an optional build hash. The [local demo](quickstart.md#run-the-full-prototype) covers that path. The beta schedule is measured from the start of grant work.

## Local checks before Devnet

The local upgrade demo passed on Windows x64 and Linux x86_64. The [quickstart](quickstart.md) covers both paths and checks that the wrong binary is rejected and the approved binary installs.

## Devnet demo

The [Devnet run](quickstart.md#devnet-results) used a single repository authority. The fixture retained v1 after the rejection and installed v2 under the same approval. The [verification record](devnet-upgrade.json) includes both program addresses, the signed release, transaction signatures and slots, the installed SHA-256 and compute usage.

## Beta 1 — Core CLI, policies and upgrade inspection (Weeks 1–2)

Complete release signing and verification in `pvs` using the single-approver guard as the reference upgrade pipeline. Add salted Merkle proofs for selective disclosure, a versioned policy engine and `pvs inspect-upgrade` for pre-vote review. The command compares the approved executable's SHA-256 and byte length with the loader buffer. It reports Anchor IDL and Borsh account-layout changes, dependency source changes in `Cargo.lock`, and version changes to `anchor-lang` and `solana-program`.

**Acceptance.** Fixtures cover accepted and rejected releases, matching and mismatched buffers, and altered records and salts. Cover changes to IDL instructions, Borsh field order, field types and enum variants. Report unresolved layouts as unavailable. Verify that the lockfile diff identifies a crates.io-to-Git source change and version changes to both tracked dependencies.

### Beta 1 verification

Run `npm --prefix cli test` for the CLI checks. Build the fixtures and run `npm --prefix cli run test:guarded-upgrade` to exercise the guard on a disposable validator. The demo verifies the signed release and selective proof, inspects a candidate before approval, and compares the installed program with the approved digest after the accepted upgrade.

| Acceptance criterion | Where it is checked |
| --- | --- |
| Accepted and rejected releases, matching and mismatched buffers | [Inspection tests](../../cli/test/upgrade.test.mjs) and the [local demo](quickstart.md#linux-demo) |
| Altered records, salts and proof paths, plus v1 compatibility | [Release tests](../../cli/test/release.test.mjs) and [prototype tests](../../cli/test/prototype.test.mjs) |
| Instruction and account changes, Borsh field order, types, enum variants and unavailable layouts | [IDL tests](../../cli/test/idl.test.mjs) and [inspection tests](../../cli/test/upgrade.test.mjs) |
| Source change from crates.io to Git and both tracked version changes | [Cargo.lock fixtures](../../cli/test/fixtures/cargo-lock) and [lockfile tests](../../cli/test/lockfile.test.mjs) |

## Beta 2 — On-chain upgrade gate and Squads v4 (Weeks 3–5)

Add M-of-N `approve_release` and bind approval to the target program, current deployment, executable digest and length. Execute guarded upgrades through Squads v4 using its native `time_lock`. Add a recovery instruction that returns upgrade authority to the configured Squads vault. Link `solana-verify` build verification to the release and add `AuditAttestation` PDAs that bind the report digest and attesting key to the release and executable.

**Acceptance.** Program and Devnet integration tests cover quorum, duplicate signatures, stale approvals, replay, mismatched buffers and authorized and unauthorized recovery. Verify the build evidence and audit report binding. Run end-to-end load tests with reproducibly built program binaries spanning 500 KB to 2 MB and publish each size, compute usage, outcome and the supported limits.

## Beta 3 — Developer workflow integrations (Weeks 6–7)

Build `sol-provenance-mcp` for release signing and verification. Provide a GitHub Action that posts a pull request verification table and blocks the configured deployment job when a policy or verification check fails. Publish a VS Code extension to Open VSX with a one-click human co-sign action for the selected release.

**Acceptance.** An MCP client signs and verifies with a test key and rejects a changed record. The workflow fixture permits deployment with valid evidence and blocks it when evidence is missing or invalid. Test the extension with a valid release, a changed release and cancellation.

## Beta 4 — Public verifier, SDK and production release (Weeks 8–9)

Publish a static browser verifier on GitHub Pages and `@sol-provenance/sdk` on npm. Deploy the guard to Mainnet-beta and publish its program address, pinned source revision and `solana-verify` result. Publish deployment, verification and recovery documentation in ten languages.

**Acceptance.** The hosted verifier accepts a valid release and selective disclosure proof and rejects altered evidence. Install the SDK in a clean project and exercise the documented verification calls. Publish the Mainnet-beta build verification result and check release and navigation links in all ten documentation versions.

## After Beta 4 — Maintenance and adoption

Six months of maintenance begin after Beta 4 is accepted. Triage issues and pull requests, fix confirmed bugs, maintain compatibility with supported Solana CLI, Anchor and Squads v4 versions, and run regression tests. Provide patch releases or documentation updates as needed. Each month ends with a short report linking fixes, issue dispositions, regression results and any release notes.

During the same six months, target four integrations of `pvs` or the GitHub Action by independent Solana teams or repositories. Verify one integration per team or repository through a public pull request, checked-in configuration or linked CI run. Run four documented external pilots, each covering ten distinct verified on-chain releases or upgrade inspections. Record the program ID, cluster, release or upgrade reference, finalized transaction evidence and digest result. Count each record once and compile the evidence at the end of the period.
