import type { SpawnSyncReturns } from 'child_process';
import type { ArgumentsCamelCase } from 'yargs';
import type { GitRepoInfo } from 'git-repo-info';

import { FetchCommand, type IFetchCommandOptions } from '../fetch';
import { getFromContainerAsync } from '../../../di/container';
import { GitRemoteFetchConfigService } from '../../../services/GitRemoteFetchConfigService';
import { GitService } from '../../../services/GitService';
import { TerminalService } from '../../../services/TerminalService';

describe(FetchCommand.name, () => {
  const originalExitCode: number | string | null | undefined = process.exitCode;

  afterEach(() => {
    jest.restoreAllMocks();
    process.exitCode = originalExitCode;
  });

  async function prepareCommand(status: number): Promise<{
    command: FetchCommand;
    gitService: GitService;
    remoteFetchConfigService: GitRemoteFetchConfigService;
    terminalService: TerminalService;
  }> {
    const command: FetchCommand = await getFromContainerAsync(FetchCommand);
    const gitService: GitService = await getFromContainerAsync(GitService);
    const remoteFetchConfigService: GitRemoteFetchConfigService =
      await getFromContainerAsync(GitRemoteFetchConfigService);
    const terminalService: TerminalService = await getFromContainerAsync(TerminalService);

    jest.spyOn(gitService, 'getRepoInfo').mockReturnValue({ branch: 'main' } as GitRepoInfo);
    jest.spyOn(gitService, 'getBranchRemote').mockReturnValue('origin');
    jest.spyOn(gitService, 'executeGitCommand').mockReturnValue({ status } as SpawnSyncReturns<string>);
    jest.spyOn(remoteFetchConfigService, 'addRemoteBranchIfNotExists').mockImplementation(() => {});
    jest.spyOn(remoteFetchConfigService, 'pruneRemoteBranchesInGitConfigAsync').mockResolvedValue();

    return { command, gitService, remoteFetchConfigService, terminalService };
  }

  function getArgs(): ArgumentsCamelCase<IFetchCommandOptions> {
    return {
      _: ['fetch'],
      $0: 'sparo',
      remote: 'upstream',
      branch: 'feature'
    };
  }

  it('uses an explicitly specified remote', async () => {
    const { command, gitService, remoteFetchConfigService, terminalService } = await prepareCommand(0);

    await command.handler(getArgs(), terminalService);

    expect(remoteFetchConfigService.addRemoteBranchIfNotExists).toHaveBeenCalledWith('upstream', 'main');
    expect(remoteFetchConfigService.pruneRemoteBranchesInGitConfigAsync).toHaveBeenCalledWith('upstream');
    expect(gitService.executeGitCommand).toHaveBeenCalledWith({
      args: ['fetch', 'upstream', 'feature']
    });
  });

  it('reports the exit code when git fetch fails', async () => {
    const { command, terminalService } = await prepareCommand(7);

    await expect(command.handler(getArgs(), terminalService)).rejects.toThrow('"git fetch" operation failed');
    expect(process.exitCode).toBe(7);
  });
});
