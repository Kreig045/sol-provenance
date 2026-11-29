# Security model

## Threat Model & Trust Assumptions

- **Key and claim.** An Ed25519 signature on a commit manifest identifies the signing key and makes changes to the signed bytes detectable. A verifier needs a trusted association between that public key and the human or agent it represents. A signer or someone with its private key can attest to inaccurate line counts, roles, or review claims.
- **Anchor and time.** A finalized Solana release records a maintainer's attestation and the execution slot. With a valid signature and Merkle proof against its root, the verifier has evidence that the matching signed record existed by that slot. The network timestamp is approximate. A claimed local signing time is self-reported.
- **Scope of verification.** The contract stores the root and declared metrics. A verifier needs the underlying records and proofs to check inclusion and the actual binary to compare an artifact hash. The recorded AI share is a claim. Independently checking it requires evidence from the workflow that produced it.
- **Authority and revocation.** A verifier trusts the expected network, program ID, program upgrade policy, repository authority, and maintainer keys. Version 0.1 allows one listed, unrevoked maintainer to anchor. A revocation blocks subsequent publication by that key in the repository and preserves prior anchors. For off-chain signatures, treat records first anchored in the revocation slot or later as ineligible unless independently established transaction ordering proves earlier inclusion.
- **Git publication.** The local hook checks path names in every reachable commit of the refs being pushed, including files deleted later. Its protection depends on installation and execution in the publishing clone. Secrets committed under unexpected names can escape path-based checks.

The [upgrade guard specification](upgrade-guard.md#trust-and-recovery) describes the additional assumptions for programs that delegate upgrade authority to the proposed guard.
