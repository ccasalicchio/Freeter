/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { fixtureProcessInfoLinux, fixtureProcessInfoMac, fixtureProcessInfoWin } from '@testscommon/base/fixtures/process';
import { ChildProcessProvider } from '@/application/interfaces/childProcessProvider';
import { ProcessProvider } from '@/application/interfaces/processProvider';
import { SnippetTempFilesProvider } from '@/application/interfaces/snippetTempFilesProvider';
import { createExecCmdLinesInTerminalUseCase } from '@/application/useCases/terminal/execCmdLinesInTerminal';
import { createRunSnippetInTerminalUseCase, snippetTempFileMaxAgeMs } from '@/application/useCases/snippetRunner/runSnippetInTerminal';
import { ProcessInfo } from '@common/base/process';
import { posixShellWords } from '../../../base/posixShellWords';

const fileName = `snippet_${'ab'.repeat(16)}.py`;
const hostileCode = 'print("x") " & calc.exe | del /q * %PATH% ^& $(rm -rf ~) `id` \'; exit\n';

function setup(processInfo: ProcessInfo, dir: string, terminal = 'x-terminal-emulator') {
  const childProcessProvider: jest.MockedObject<ChildProcessProvider> = { spawnDetached: jest.fn() };
  const processProvider: ProcessProvider = { getProcessInfo: jest.fn(() => processInfo), getSystemMetrics: jest.fn() };
  const snippetTempFilesProvider = {
    write: jest.fn(async (_code: string, ext: string) => ({ dir, fileName: fileName.replace(/py$/, ext) })),
    remove: jest.fn(async (_file: { dir: string; fileName: string }) => undefined),
    cleanup: jest.fn(async (_maxAgeMs: number) => 0),
  } satisfies SnippetTempFilesProvider;
  // the real Commander terminal use case, with spawning mocked: nothing is executed
  const execCmdLinesInTerminalUseCase = createExecCmdLinesInTerminalUseCase({
    appsProvider: { getDefaultTerminal: () => terminal },
    childProcessProvider,
    processProvider,
  });
  const useCase = createRunSnippetInTerminalUseCase({ snippetTempFilesProvider, processProvider, execCmdLinesInTerminalUseCase });
  const spawnedArgs = () => {
    const calls = childProcessProvider.spawnDetached.mock.calls;
    expect(calls).toHaveLength(1);
    return calls[0];
  };
  return { useCase, childProcessProvider, snippetTempFilesProvider, spawnedArgs };
}

const winDir = 'C:\\Users\\A&B|C^D%USERNAME%"E\\AppData\\Local\\Temp\\freeter3-snippets';
const posixDir = '/home/a b/$(touch pwned)/`id`/x;y|z&w/\'q\'/"d"/%PATH%/^/snippet-runs';

describe('runSnippetInTerminalUseCase()', () => {
  it('win32: should run cmd.exe with the bare file name; the hostile dir only as cwd, the code nowhere', async () => {
    const { useCase, spawnedArgs, snippetTempFilesProvider } = setup(fixtureProcessInfoWin(), winDir);

    expect(await useCase(hostileCode, 'python', '')).toEqual({ ok: true });

    expect(snippetTempFilesProvider.write).toHaveBeenCalledWith(hostileCode, 'py');
    const [cmd, args, opts] = spawnedArgs();
    expect(cmd).toBe('cmd.exe');
    expect(args).toEqual(['/s', '/k', `"python ${fileName}"`]);
    expect(opts).toEqual({ cwd: winDir, shell: true });
    // nothing but [a-z0-9_. "/] reaches cmd's parser from Freeter's side
    expect(args.join(' ')).toMatch(/^[a-z0-9_. "/]+$/i);
  });

  it('linux: should run the terminal with the bare file name; the hostile dir only as cwd', async () => {
    const { useCase, spawnedArgs } = setup(fixtureProcessInfoLinux(), posixDir);

    expect(await useCase(hostileCode, 'bash', '')).toEqual({ ok: true });

    const [cmd, args, opts] = spawnedArgs();
    expect(cmd).toBe('x-terminal-emulator');
    expect(args).toEqual(['-e', 'bash', '-c', `"bash ${fileName.replace(/py$/, 'sh')}; exec bash"`]);
    expect(opts).toEqual({ cwd: posixDir, shell: true });
    expect(args.join(' ')).not.toContain(hostileCode.slice(0, 10));
  });

  it('darwin: the Terminal shell should get exactly [interpreter, absolute path] for a hostile dir', async () => {
    const { useCase, spawnedArgs } = setup(fixtureProcessInfoMac(), posixDir);

    expect(await useCase(hostileCode, 'python', '')).toEqual({ ok: true });

    const [cmd, args, opts] = spawnedArgs();
    expect(cmd).toBe('osascript');
    expect(opts).toEqual({ cwd: undefined });
    const script = args[1];
    expect(script).not.toContain('print(');
    // AppleScript string literal of `do script "..."`: \\ and \" are its only escapes
    const literal = /do script "((?:[^"\\]|\\.)*)"/.exec(script)?.[1];
    expect(literal).toBeDefined();
    const shellLine = literal!.replace(/\\(.)/g, '$1');
    expect(posixShellWords(shellLine)).toEqual(['python3', `${posixDir}/${fileName}`]);
  });

  it('should use the configured interpreter instead of the default', async () => {
    const { useCase, spawnedArgs } = setup(fixtureProcessInfoWin(), 'C:\\t');

    await useCase('print(1)', 'python', ' py -3.12 ');

    expect(spawnedArgs()[1]).toEqual(['/s', '/k', `"py -3.12 ${fileName}"`]);
  });

  it('should sweep old temp files before each run', async () => {
    const { useCase, snippetTempFilesProvider } = setup(fixtureProcessInfoLinux(), '/d');

    await useCase('echo 1', 'bash', '');

    expect(snippetTempFilesProvider.cleanup).toHaveBeenCalledWith(snippetTempFileMaxAgeMs);
  });

  it.each([
    ['no interpreter for the language', 'fn main() {}', 'rust', '', /No interpreter/],
    ['empty code', '  \n ', 'python', '', /empty/],
  ])('should refuse %s without writing or spawning anything', async (_name, code, language, interpreter, message) => {
    const { useCase, childProcessProvider, snippetTempFilesProvider } = setup(fixtureProcessInfoLinux(), '/d');

    const res = await useCase(code, language, interpreter);

    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toMatch(message);
    expect(snippetTempFilesProvider.write).not.toHaveBeenCalled();
    expect(childProcessProvider.spawnDetached).not.toHaveBeenCalled();
  });

  it('should refuse non-string arguments', async () => {
    const { useCase, childProcessProvider } = setup(fixtureProcessInfoLinux(), '/d');

    expect((await useCase(['echo'], 'bash', '')).ok).toBe(false);
    expect((await useCase('echo', 'bash', { toString: () => 'calc' })).ok).toBe(false);
    expect(childProcessProvider.spawnDetached).not.toHaveBeenCalled();
  });

  it('should refuse a multi-line interpreter and delete the temp file', async () => {
    const { useCase, childProcessProvider, snippetTempFilesProvider } = setup(fixtureProcessInfoWin(), 'C:\\t');

    const res = await useCase('print(1)', 'python', 'python\r\ncalc.exe');

    expect(res.ok).toBe(false);
    expect(snippetTempFilesProvider.remove).toHaveBeenCalledTimes(1);
    expect(childProcessProvider.spawnDetached).not.toHaveBeenCalled();
  });

  it('should report a temp file write failure without the code', async () => {
    const { useCase, childProcessProvider, snippetTempFilesProvider } = setup(fixtureProcessInfoLinux(), '/d');
    snippetTempFilesProvider.write.mockRejectedValueOnce(new Error('EACCES'));

    const res = await useCase('secret-code', 'bash', '');

    expect(res).toEqual({ ok: false, error: 'Could not write the snippet temp file.' });
    expect(childProcessProvider.spawnDetached).not.toHaveBeenCalled();
  });
});
