import { execFileSync } from 'node:child_process';
import { commitSchema, sha256 } from './model.js';

const GIT_OUTPUT_LIMIT = 16 * 1024 * 1024;
const OBJECT_ID_PATTERN = /^[a-f0-9]{7,64}$/i;

function git(repoRoot: string, ...arguments_: string[]): Buffer {
  return execFileSync('git', ['--no-replace-objects', ...arguments_], {
    cwd: repoRoot, maxBuffer: GIT_OUTPUT_LIMIT, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export function findGitRoot(cwd: string): string {
  try {
    return git(cwd, 'rev-parse', '--show-toplevel').toString('utf8').trimEnd();
  } catch {
    throw new Error('Run pvs inside a Git working tree');
  }
}

export function resolveCommit(repoRoot: string, commitReference: string): string {
  if (!OBJECT_ID_PATTERN.test(commitReference)) throw new Error('Pass a Git commit hash with --commit');
  try {
    return commitSchema.parse(git(repoRoot, 'rev-parse', '--verify', '--end-of-options',
      `${commitReference.toLowerCase()}^{commit}`).toString('ascii').trim());
  } catch {
    throw new Error(`Git commit is missing or ambiguous: ${commitReference}`);
  }
}

export function gitCommitDigest(repoRoot: string, commit: string): string {
  const object = git(repoRoot, 'cat-file', 'commit', commit);
  return sha256(`commit ${object.length}\0`, object).toString('hex');
}

export function countAddedGitLines(repoRoot: string, commit: string): number {
  const diff = git(repoRoot, 'show', '--format=', '--numstat', '-z', '--no-renames',
    '--no-ext-diff', '--no-textconv', '--diff-merges=first-parent', commit, '--');
  return diff.toString('utf8').split('\0').reduce((total, row) => {
    const addedLines = /^\s*([0-9]+)\t[0-9]+\t/.exec(row)?.[1];
    return addedLines ? total + Number(addedLines) : total;
  }, 0);
}
