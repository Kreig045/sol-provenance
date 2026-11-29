# Roadmap

The current prototype signs Git commit attestations, anchors a batch on Solana, and verifies the finalized release and an optional build hash. The [local demo](quickstart.md#run-the-full-prototype) covers that path. The milestones below describe planned work.

## Local checks before Devnet

Rebuild from a clean checkout. Run the CLI and the local upgrade demo using the [portable Windows x64 package](quickstart.md#windows-demo). Record the exact revision, tool versions and SBF artifact hashes. Check that a wrong buffer leaves v1 installed and that the same approval still installs v2. Keep the Devnet run as the last check before submission.

## Devnet demo

Use a small Anchor test program with two distinguishable versions. Build both from a clean clone and approve the hash of one version. Run the upgrade through a guard PDA that holds the test program's upgrade authority.

Publish the Program ID, commands, signed release record and transaction signatures. The approved binary must install, and a different binary offered under the same release approval must fail in the guard before the loader is called. Check the installed version and executable bytes after each attempt. Record the binary size and compute units used by the successful transaction.

This demo exercises a single approval flow. The funded milestones cover team governance, production safeguards and adoption.

## Milestone 1 — Release approvals and private proofs

Add threshold approvals by distinct, authorized maintainer keys. Bind each approval to the target program, deployment and executable digest. Keep existing release records readable. Add salted Merkle proofs so a reviewer can verify a selected attestation without receiving the rest of the ledger.

**Acceptance.** Tests cover a two-of-three quorum, duplicate and revoked keys, and replay against a different program or deployment. A recipient verifies a disclosed leaf using just that record, its salt, the proof and the anchored root. A modified record or salt fails verification.

**Deliverables.** Publish the versioned approval and proof formats, byte-level examples and a compatibility test for existing release records.

## Milestone 2 — Upgrade guard and Squads review

Run the guarded upgrade through Squads v4. Add a CLI review that compares the proposed and current release, shows the approved and actual buffer digests, and reports Anchor IDL and dependency changes before voting. Document authority handover and recovery. Measure the guard on real builds and review its authority and replay rules.

**Acceptance.** A Squads-approved Devnet proposal installs the approved buffer. An otherwise approved proposal with the wrong bytes fails. Tests cover stale approvals, direct loader invocation without the guard's signature, and the documented recovery path. Publish the tested size range and compute measurements, plus an example review that flags an IDL change.

**Deliverables.** Publish a Squads proposal example, pre-vote CLI output and a recovery runbook. Record executable sizes, compute usage and tested validator versions. Include the security review findings and their disposition.

## Milestone 3 — Verified builds and external attestations

Publish one CI integration from a pinned source revision to a verified build and release record. Add a way for an auditor or analyzer to attach a signed report digest to a release. Keep the report source and the identity of the signing key visible to the verifier.

**Acceptance.** A clean checkout reproduces the public example build. The verifier matches the build to the release, accepts a valid report from a configured signer, and rejects a report signed for another binary. The example can run independently of any hosted analyzer.

**Deliverables.** Pin the example toolchain and publish its build manifest, sample signed report and verification commands. Record the expected rejection for a report tied to a different executable digest.

## Milestone 4 — Public verifier and pilot

Add a browser verifier for release records and disclosed proofs. Publish a test-program deployment guide and use it with an independent Solana maintainer on Devnet. Capture integration problems and document supported toolchain and deployment limits.

**Acceptance.** The verifier shows the approved digest, installed digest and any attestations it can validate. A second team can follow the guide from a clean checkout and run both upgrade outcomes. Publish the guide, results and any unresolved limitations.

**Deliverables.** Publish the static verifier, clean-checkout guide and pilot report. Record where the team got blocked, how each blocking issue was resolved and the limits still in effect.

## Follow-on work

MCP and editor integrations can reuse the release review and signing interfaces once those interfaces are stable. Mainnet deployment depends on the security review, recovery exercise and pilot results.
