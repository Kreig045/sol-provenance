import { type Connection, PublicKey, SystemProgram } from '@solana/web3.js';
import { z } from 'zod';
import { connect, readRelease, releaseAddress } from './chain.js';
import { reviewIdl } from './idl.js';
import { verifyReleaseSignature } from './keys.js';
import { reviewLockfiles } from './lockfile.js';
import { type ProgramDeployment, readProgramDeployment, readUpgradeBuffer } from './loader.js';
import { addressSchema, commitSchema, networkSchema, type ReleaseManifest, sha256, signedReleaseSchema, slotSchema } from './model.js';
import { evaluatePolicy, readPolicy } from './policy.js';
import { readJson, readReviewInput } from './store.js';

const publicKeySchema = addressSchema.transform((value, context) => {
  try {
    return new PublicKey(value);
  } catch {
    context.addIssue({ code: 'custom', message: 'Expected a 32-byte Solana public key' });
    return z.NEVER;
  }
});

export const inspectionOptionsSchema = z.strictObject({
  network: networkSchema,
  program: publicKeySchema,
  buffer: publicKeySchema,
  rpcUrl: z.url().optional(),
  manifest: z.string().min(1).optional(),
  signer: publicKeySchema.optional(),
  release: publicKeySchema.optional(),
  guard: publicKeySchema.optional(),
  currentCommit: commitSchema.optional(),
  currentIdl: z.string().min(1).optional(),
  proposedIdl: z.string().min(1).optional(),
  currentLockfile: z.string().min(1).optional(),
  proposedLockfile: z.string().min(1).optional(),
  policy: z.string().min(1).optional(),
  currentManifest: z.string().min(1).optional(),
  currentSigner: publicKeySchema.optional(),
}).refine(({ manifest, signer }) => Boolean(manifest) === Boolean(signer), 'Pass --manifest with --signer')
  .refine(({ release, guard }) => Boolean(release) === Boolean(guard), 'Pass --release with --guard')
  .refine(({ manifest, release }) => Boolean(manifest || release), 'Pass a signed manifest or an on-chain release')
  .refine(({ currentManifest, currentSigner }) => Boolean(currentManifest) === Boolean(currentSigner),
    'Pass --current-manifest with --current-signer');

export type InspectionOptions = z.infer<typeof inspectionOptionsSchema>;

export type ExecutableFingerprint = Pick<ReleaseManifest, 'artifactHash' | 'artifactBytes'>;

export function readUpgradeManifest(path: string, signer: PublicKey): ReleaseManifest {
  const signed = readJson(path, signedReleaseSchema);
  if (!signed) throw new Error('Release manifest file is missing');
  return verifyReleaseSignature(signed, signer.toBase58());
}

export function expectedExecutable(manifest?: ReleaseManifest, approved?: ExecutableFingerprint): ExecutableFingerprint | undefined {
  if (!manifest) return approved;
  const { artifactHash, artifactBytes } = manifest;
  if (approved && (approved.artifactHash !== artifactHash || approved.artifactBytes !== artifactBytes)) {
    throw new Error('The signed manifest and on-chain approval disagree about the executable');
  }
  return { artifactHash, artifactBytes };
}

type ApprovalState = 'unavailable' | 'not-approved' | 'approved' | 'used' | 'stale' | 'authority-mismatch';

const APPROVAL_DISCRIMINATOR = sha256('account:DemoUpgradeApproval').subarray(0, 8);

export async function readUpgradeApproval(
  connection: Connection, guard: PublicKey, release: PublicKey, program: PublicKey, deployment?: ProgramDeployment,
): Promise<{
  state: ApprovalState;
  address: PublicKey;
  releaseAccount?: NonNullable<Awaited<ReturnType<typeof readRelease>>>;
  guardAuthority?: PublicKey;
  deploymentSlot?: number;
  executable?: ExecutableFingerprint;
}> {
  const [address] = PublicKey.findProgramAddressSync([Buffer.from('demo-approval'), release.toBuffer(), program.toBuffer()], guard);
  const releaseAccount = await readRelease(connection, guard, release);
  if (!releaseAccount) return { state: 'unavailable' as const, address };
  if (!releaseAddress(guard, releaseAccount.repository, releaseAccount.index).equals(release)) {
    throw new Error('Invalid release account address');
  }
  const [guardAuthority] = PublicKey.findProgramAddressSync([
    Buffer.from('demo-upgrade'), releaseAccount.repository.toBuffer(), program.toBuffer(),
  ], guard);
  const account = await connection.getAccountInfo(address);
  const evidence = { address, releaseAccount, guardAuthority };
  if (!account || (account.owner.equals(SystemProgram.programId) && account.data.length === 0)) {
    return { state: 'not-approved' as const, ...evidence };
  }
  const { data } = account;
  if (!account.owner.equals(guard) || account.executable || data.length !== 53
    || !data.subarray(0, 8).equals(APPROVAL_DISCRIMINATOR) || data[52] > 1) {
    throw new Error('Invalid upgrade approval account');
  }
  const artifactHash = data.subarray(8, 40).toString('hex');
  const artifactBytes = data.readUInt32LE(40);
  if (artifactHash !== releaseAccount.artifactHash || artifactBytes === 0) {
    throw new Error('The upgrade approval does not match the on-chain release');
  }
  const deploymentSlot = slotSchema.parse(Number(data.readBigUInt64LE(44)));
  let state: ApprovalState = 'unavailable';
  if (data[52] === 1) state = 'used';
  else if (deployment) {
    if (deployment.slot !== deploymentSlot) state = 'stale';
    else state = deployment.upgradeAuthority?.equals(guardAuthority) ? 'approved' : 'authority-mismatch';
  }
  return { state, ...evidence, deploymentSlot, executable: { artifactHash, artifactBytes } };
}

export function fingerprintExecutable(executable: Buffer): ExecutableFingerprint {
  return { artifactHash: sha256(executable).toString('hex'), artifactBytes: executable.length };
}

export function compareExecutable(expected?: ExecutableFingerprint, actual?: ExecutableFingerprint) {
  if (!expected || !actual) {
    return { status: 'unavailable' as const, missing: !expected ? 'expected-executable' : 'buffer' };
  }
  const hashMatches = expected.artifactHash === actual.artifactHash;
  const lengthMatches = expected.artifactBytes === actual.artifactBytes;
  return { status: hashMatches && lengthMatches ? 'match' as const : 'mismatch' as const, hashMatches, lengthMatches };
}

export async function inspectUpgrade(options: InspectionOptions) {
  const { network, program, buffer, manifest: manifestPath, signer, release, guard } = options;
  const manifest = manifestPath && signer ? readUpgradeManifest(manifestPath, signer) : undefined;
  const currentManifest = options.currentManifest && options.currentSigner
    ? readUpgradeManifest(options.currentManifest, options.currentSigner) : undefined;
  if (currentManifest && options.currentCommit && currentManifest.commit !== options.currentCommit) {
    throw new Error('The current commit disagrees with its signed manifest');
  }
  const policy = options.policy ? readPolicy(options.policy) : undefined;
  const connection = await connect(network, options.rpcUrl);
  const [deployment, candidate] = await Promise.all([
    readProgramDeployment(connection, program), readUpgradeBuffer(connection, buffer),
  ]);
  const approval = release && guard ? await readUpgradeApproval(connection, guard, release, program, deployment) : undefined;
  if (manifest && approval?.releaseAccount && (approval.releaseAccount.merkleRoot !== manifest.merkleRoot
    || approval.releaseAccount.artifactHash !== manifest.artifactHash)) {
    throw new Error('The signed manifest does not match the on-chain release');
  }

  const expected = expectedExecutable(manifest, approval?.executable);
  const actual = candidate && fingerprintExecutable(candidate.executable);
  const comparison = compareExecutable(expected, actual);
  const lockfile = reviewLockfiles(readReviewInput(options.currentLockfile), readReviewInput(options.proposedLockfile));
  const idl = reviewIdl(readReviewInput(options.currentIdl), readReviewInput(options.proposedIdl), program.toBase58(), {
    current: currentManifest?.idlHash, proposed: manifest?.idlHash,
  });
  const policyResult = policy && evaluatePolicy(policy, {
    signer: manifest?.signer,
    comparison,
    evidence: {
      'signed-release': manifest !== undefined,
      approval: approval?.state === 'approved',
      'current-idl': idl.current.status === 'available',
      'proposed-idl': idl.proposed.status === 'available',
      'current-lockfile': lockfile.current.status === 'available',
      'proposed-lockfile': lockfile.proposed.status === 'available',
    },
  });
  return {
    network, program: program.toBase58(), buffer: buffer.toBase58(),
    current: {
      programData: deployment?.programData.toBase58() ?? null,
      deploymentSlot: deployment?.slot ?? null,
      upgradeAuthority: deployment?.upgradeAuthority?.toBase58() ?? null,
      commit: currentManifest?.commit ?? options.currentCommit ?? null,
    },
    proposed: { commit: manifest?.commit ?? null, release: release?.toBase58() ?? null },
    approval: {
      state: approval?.state ?? 'unavailable',
      address: approval?.address.toBase58() ?? null,
      deploymentSlot: approval?.deploymentSlot ?? null,
      bufferAuthorityMatches: candidate && approval?.guardAuthority
        ? candidate.authority?.equals(approval.guardAuthority) ?? false : null,
    },
    bufferAuthority: candidate?.authority?.toBase58() ?? null,
    expected: expected ?? null,
    actual: actual ?? null,
    comparison, lockfile, idl,
    ...(policyResult ? { policy: policyResult } : {}),
  };
}
