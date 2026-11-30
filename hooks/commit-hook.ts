import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

interface CommitEvent {
  workingTree: string;
  gitCommit: string;
  authorType: 'human' | 'ai';
  key?: string;
  model?: string;
}

export interface ICommitHook {
  onCommit(event: CommitEvent): Promise<void>;
}

const runFile = promisify(execFile);

export function createCommitHook(cliPath: string): ICommitHook {
  const cli = resolve(cliPath);
  return {
    async onCommit(event) {
      const command = [cli, 'sign', '--commit', event.gitCommit, '--author-type', event.authorType];
      if (event.key) command.push('--key', event.key);
      if (event.model) command.push('--model', event.model);
      await runFile(process.execPath, command, { cwd: event.workingTree });
    },
  };
}
