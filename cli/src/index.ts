#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { anchor, bundle, disclose, initialize, keygen, sign, signRelease, verify, verifyDisclosureFile, verifyRelease } from './commands.js';
import { findGitRoot } from './git.js';
import { inspectUpgrade, inspectionOptionsSchema } from './upgrade.js';
import { addressSchema, authorSchema, bundleVersionSchema, countSchema, hashSchema, keyRoleSchema, networkSchema, repoIdSchema, signerNameSchema } from './model.js';

const USAGE = `pvs init --repo-id <name>
pvs keygen --role <human|agent> --name <label>
pvs sign --commit <hash> --author-type <human|ai> [--key <name>] [--model <id>] [--ai-lines <n> --human-lines <n>]
pvs bundle [--proof-version <1|2>]
pvs disclose --commit <hash>
pvs verify-disclosure --proof <path> --root <sha256>
pvs anchor --network <localnet|devnet> --payer <keypair> [--repo-id <name>] [--program-id <pubkey>] [--authority <pubkey>] [--rpc-url <url>] [--artifact <path>]
pvs verify --commit <hash> [--network <localnet|devnet> --authority <pubkey> [--program-id <pubkey>] [--rpc-url <url>]] [--artifact <path>]
pvs sign-release --commit <hash> --artifact <path> [--key <name>] [--idl <path>]
pvs verify-release --manifest <path> --signer <pubkey> --artifact <path> [--receipt <path> --network <localnet|devnet> --authority <pubkey> [--program-id <pubkey>] [--rpc-url <url>]]
pvs inspect-upgrade --network <localnet|devnet> --program <pubkey> --buffer <pubkey>
    [--manifest <path> --signer <pubkey>] [--release <pubkey> --guard <pubkey>]
    [--current-commit <hash>] [--current-manifest <path> --current-signer <pubkey>]
    [--current-idl <path>] [--proposed-idl <path>] [--current-lockfile <path>] [--proposed-lockfile <path>]
    [--policy <path>] [--rpc-url <url>]
    Supply a signed manifest, an on-chain release, or both.`;
const networkArguments = ['network', 'program-id', 'authority', 'rpc-url'];
const commands: Record<string, string[]> = {
  init: ['repo-id'], keygen: ['role', 'name'],
  sign: ['commit', 'author-type', 'key', 'model', 'ai-lines', 'human-lines'],
  bundle: ['proof-version'], anchor: ['repo-id', 'payer', 'artifact', ...networkArguments],
  verify: ['commit', 'artifact', ...networkArguments],
  disclose: ['commit'],
  'verify-disclosure': ['proof', 'root'],
  'sign-release': ['commit', 'artifact', 'key', 'idl'],
  'verify-release': ['manifest', 'signer', 'artifact', 'receipt', ...networkArguments],
  'inspect-upgrade': ['network', 'program', 'buffer', 'manifest', 'signer', 'release', 'guard', 'current-commit', 'current-manifest', 'current-signer', 'current-idl', 'proposed-idl', 'current-lockfile', 'proposed-lockfile', 'policy', 'rpc-url'],
};

function asCount(value?: string): number | undefined {
  if (value === undefined) return undefined;
  if (!/^[0-9]+$/.test(value)) throw new Error('Line counts must be nonnegative integers');
  return countSchema.parse(Number(value));
}

async function run(command: string, args: string[]) {
  if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command ${command}. Run pvs --help`);
  const options = Object.fromEntries(commands[command].map((name) => [name, { type: 'string' as const }]));
  const { values } = parseArgs({ args, options, strict: true });
  const read = (name: string) => values[name];
  const requireValue = (name: string) => {
    const value = read(name);
    if (!value) throw new Error(`Missing --${name}`);
    return value;
  };
  if (command === 'inspect-upgrade') {
    const report = await inspectUpgrade(inspectionOptionsSchema.parse({
      network: requireValue('network'), program: requireValue('program'), buffer: requireValue('buffer'),
      manifest: read('manifest'), signer: read('signer'), release: read('release'), guard: read('guard'),
      currentCommit: read('current-commit'), rpcUrl: read('rpc-url'),
      currentIdl: read('current-idl'), proposedIdl: read('proposed-idl'),
      currentLockfile: read('current-lockfile'), proposedLockfile: read('proposed-lockfile'), policy: read('policy'),
      currentManifest: read('current-manifest'), currentSigner: read('current-signer'),
    }));
    const invalidIdl = [report.idl.current, report.idl.proposed].some((input) =>
      input.status === 'unavailable' && input.reason === 'hash-mismatch');
    if (report.comparison.status !== 'match' || invalidIdl || report.policy?.status === 'rejected') process.exitCode = 1;
    return report;
  }
  if (command === 'verify-disclosure') {
    return verifyDisclosureFile(requireValue('proof'), hashSchema.parse(requireValue('root')));
  }
  if (command === 'verify-release') {
    const network = networkSchema.optional().parse(read('network'));
    const receipt = read('receipt');
    if (network ? !receipt : receipt !== undefined || networkArguments.slice(1).some((name) => read(name) !== undefined)) {
      throw new Error('Pass both --receipt and --network to verify a published release');
    }
    return verifyRelease({
      manifest: requireValue('manifest'), signer: addressSchema.parse(requireValue('signer')),
      artifact: requireValue('artifact'),
      publication: network && receipt ? {
        network, receipt, authority: addressSchema.parse(requireValue('authority')), rpcUrl: read('rpc-url'),
        programId: addressSchema.optional().parse(read('program-id')),
      } : undefined,
    });
  }
  const repoRoot = findGitRoot(process.cwd());
  switch (command) {
    case 'init':
      return initialize(repoRoot, repoIdSchema.parse(requireValue('repo-id')));
    case 'keygen':
      return keygen(repoRoot, signerNameSchema.parse(requireValue('name')), keyRoleSchema.parse(requireValue('role')));
    case 'sign':
      return sign(repoRoot, {
        commit: requireValue('commit'), authorType: authorSchema.parse(requireValue('author-type')),
        key: signerNameSchema.optional().parse(read('key')), model: read('model'),
        aiLines: asCount(read('ai-lines')), humanLines: asCount(read('human-lines')),
      });
    case 'bundle':
      return bundle(repoRoot, bundleVersionSchema.optional().parse(read('proof-version')));
    case 'disclose':
      return disclose(repoRoot, requireValue('commit'));
    case 'sign-release':
      return signRelease(repoRoot, {
        commit: requireValue('commit'), artifact: requireValue('artifact'), idl: read('idl'),
        key: signerNameSchema.optional().parse(read('key')),
      });
    case 'anchor':
      return anchor(repoRoot, {
        network: networkSchema.parse(requireValue('network')), payer: requireValue('payer'),
        repoId: repoIdSchema.optional().parse(read('repo-id')), artifact: read('artifact'),
        authority: addressSchema.optional().parse(read('authority')), programId: addressSchema.optional().parse(read('program-id')),
        rpcUrl: read('rpc-url'),
      });
    case 'verify':
      if (!read('network') && networkArguments.slice(1).some((name) => read(name) !== undefined)) {
        throw new Error('Pass --network to verify a published release');
      }
      return verify(repoRoot, {
        commit: requireValue('commit'), network: networkSchema.optional().parse(read('network')),
        artifact: read('artifact'), rpcUrl: read('rpc-url'),
        authority: addressSchema.optional().parse(read('authority')), programId: addressSchema.optional().parse(read('program-id')),
      });
    default:
      throw new Error('Unknown command');
  }
}

const [, , command, ...arguments_] = process.argv;
if (!command || command === '--help' || command === '-h' || arguments_.includes('--help')) {
  console.log(USAGE);
} else {
  try {
    console.log(JSON.stringify(await run(command, arguments_)));
  } catch (failure) {
    console.error(failure instanceof Error ? failure.message : String(failure));
    process.exitCode = 1;
  }
}
