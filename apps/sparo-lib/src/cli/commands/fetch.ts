import { inject } from 'inversify';
import { Command } from '../../decorator';
import { GitService } from '../../services/GitService';
import { GitRemoteFetchConfigService } from '../../services/GitRemoteFetchConfigService';

import type { Argv, ArgumentsCamelCase } from 'yargs';
import type { GitRepoInfo } from 'git-repo-info';
import type { SpawnSyncReturns } from 'child_process';
import type { ICommand } from './base';
import type { TerminalService } from '../../services/TerminalService';

export interface IFetchCommandOptions {
  all?: boolean;
  branch?: string;
  remote?: string;
}

@Command()
export class FetchCommand implements ICommand<IFetchCommandOptions> {
  public cmd: string = 'fetch [remote] [branch]';
  public description: string = 'Fetch a remote branch to local';

  @inject(GitService) private _gitService!: GitService;
  @inject(GitRemoteFetchConfigService) private _gitRemoteFetchConfigService!: GitRemoteFetchConfigService;

  public builder = (yargs: Argv<{}>): void => {
    /**
     * sparo fetch <remote> <branch> [--all]
     */
    yargs
      .positional('remote', { type: 'string' })
      .positional('branch', { type: 'string' })
      .string('remote')
      .string('branch')
      .boolean('all')
      .completion('completion', false, (current, argv, done) => {
        const longParameters: string[] = [argv.all ? '' : '--all', argv.tags ? '' : '--tags'].filter(Boolean);
        if (current === 'fetch') {
          done(['origin']);
        } else if (current === 'origin') {
          const branchNames: string[] = this._gitRemoteFetchConfigService.getBranchNamesFromRemote('origin');
          branchNames.unshift('HEAD');
          done(branchNames);
        } else if (current === '--') {
          done(longParameters);
        } else if (current.startsWith('--')) {
          done(longParameters.filter((parameter) => parameter.startsWith(current)));
        } else {
          const previous: string = process.argv.slice(-2)[0];
          if (previous === 'origin') {
            const branchNames: string[] =
              this._gitRemoteFetchConfigService.getBranchNamesFromRemote('origin');
            branchNames.unshift('HEAD');
            done(branchNames.filter((name) => name.startsWith(current)));
          }
          done([]);
        }
      });
  };

  public handler = async (
    args: ArgumentsCamelCase<IFetchCommandOptions>,
    terminalService: TerminalService
  ): Promise<void> => {
    const { _gitService: gitService } = this;
    const { terminal } = terminalService;
    const repoInfo: GitRepoInfo = gitService.getRepoInfo();
    const { branch: currentBranch } = repoInfo;

    terminal.writeDebugLine(`got args in fetch command: ${JSON.stringify(args)}`);
    const { all, branch } = args;
    let { remote } = args;
    const fetchArgs: string[] = ['fetch'];

    // When no remote is specified, by default the origin remote will be used,
    // unless there’s an upstream branch configured for the current branch.
    remote ||= this._gitService.getBranchRemote(currentBranch) || 'origin';

    this._gitRemoteFetchConfigService.addRemoteBranchIfNotExists(remote, currentBranch);
    await this._gitRemoteFetchConfigService.pruneRemoteBranchesInGitConfigAsync(remote);

    let restoreSingleBranchCallback: (() => void) | undefined;
    if (all) {
      // Temporary revert single branch fetch if necessary
      restoreSingleBranchCallback = this._gitRemoteFetchConfigService.revertSingleBranchIfNecessary(remote);

      fetchArgs.push('--all');
    } else {
      fetchArgs.push(remote);
      if (branch) {
        fetchArgs.push(branch);
      } else {
        // When no <refspec>s appear on the command line, the refs to fetch are read from remote.<repository>.fetch
        // variables instead
      }
    }

    const fetchProcess: SpawnSyncReturns<string> = gitService.executeGitCommand({ args: fetchArgs });

    restoreSingleBranchCallback?.();

    if (fetchProcess.status !== 0) {
      process.exitCode = fetchProcess.status || 1;
      throw new Error(`"git fetch" operation failed`);
    }
  };
}
