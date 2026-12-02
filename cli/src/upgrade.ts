import { type Connection, PublicKey, SystemProgram } from '@solana/web3.js';
import { z } from 'zod';
import { readRelease, releaseAddress } from './chain.js';
import { verifyReleaseSignature } from './keys.js';
import type { ProgramDeployment } from './loader.js';
import { addressSchema, commitSchema, networkSchema, type ReleaseManifest, sha256, signedReleaseSchema, slotSchema } from './model.js';
import { readJson } from './store.js';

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
}).refine(({ manifest, signer }) => Boolean(manifest) === Boolean(signer), 'Pass --manifest with --signer')
  .refine(({ release, guard }) => Boolean(release) === Boolean(guard), 'Pass --release with --guard')
  .refine(({ manifest, release }) => Boolean(manifest || release), 'Pass a signed manifest or an on-chain release');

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
) {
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
