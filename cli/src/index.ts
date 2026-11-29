#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { anchor, bundle, initialize, keygen, sign, verify } from './commands.js';
import { findGitRoot } from './git.js';
import { addressSchema, authorSchema, countSchema, keyRoleSchema, networkSchema, repoIdSchema, signerNameSchema } from './model.js';

const USAGE = `pvs init --repo-id <name>
pvs keygen --role <human|agent> --name <label>
pvs sign --commit <hash> --author-type <human|ai> [--key <name>] [--model <id>] [--ai-lines <n> --human-lines <n>]
pvs bundle
pvs anchor --network <localnet|devnet> --payer <keypair> [--repo-id <name>] [--program-id <pubkey>] [--authority <pubkey>] [--rpc-url <url>] [--artifact <path>]
pvs verify --commit <hash> [--network <localnet|devnet> --authority <pubkey> [--program-id <pubkey>] [--rpc-url <url>]] [--artifact <path>]`;
const networkArguments = ['network', 'program-id', 'authority', 'rpc-url'];
const commands: Record<string, string[]> = {
  init: ['repo-id'], keygen: ['role', 'name'],
  sign: ['commit', 'author-type', 'key', 'model', 'ai-lines', 'human-lines'],
  bundle: [], anchor: ['repo-id', 'payer', 'artifact', ...networkArguments],
  verify: ['commit', 'artifact', ...networkArguments],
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
      return bundle(repoRoot);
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
