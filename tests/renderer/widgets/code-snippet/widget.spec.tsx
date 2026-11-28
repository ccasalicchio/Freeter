/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings } from '@/widgets/code-snippet/settings';
import { widgetComp } from '@/widgets/code-snippet/widget';
import { ActionBarItem, RunSnippetResult, getDefaultSnippetInterpreter } from '@/widgets/appModules';
import { act, screen, waitFor } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut';
import { fixtureSettings } from './fixtures';

interface Opts {
  code?: string;
  mcpWritten?: boolean | ((code: string) => Promise<boolean>);
  runResult?: RunSnippetResult;
}

function setup(settings: Settings, { code = 'print("hi")', mcpWritten = false, runResult = { ok: true } }: Opts = {}, optional?: SetupWidgetSutOptional) {
  const run = jest.fn(async (_code: string, _language: string, _interpreter: string) => runResult);
  const isCodeWrittenByMcp = jest.fn(typeof mcpWritten === 'function' ? mcpWritten : async () => mcpWritten);
  const updateActionBar = jest.fn();
  const setText = jest.fn(async () => undefined);
  const sut = setupWidgetSut(widgetComp, settings, {
    ...optional,
    mockWidgetApi: {
      updateActionBar,
      dataStorage: { getText: jest.fn(async () => code), setText },
      // Linux defaults; nothing is ever executed: run() is a mock
      snippetRunner: { getDefaultInterpreter: (language: string) => getDefaultSnippetInterpreter(language, 'linux'), run, isCodeWrittenByMcp },
    }
  });
  const runItem = (): ActionBarItem => {
    const items = updateActionBar.mock.calls[updateActionBar.mock.calls.length - 1]?.[0] as ActionBarItem[] | undefined;
    const item = items?.find(i => i.id === 'RUN');
    if (!item) {
      throw new Error('no RUN action bar item');
    }
    return item;
  };
  const clickRun = async () => {
    await act(async () => {
      await runItem().doAction();
    });
  };
  return { ...sut, run, isCodeWrittenByMcp, updateActionBar, setText, runItem, clickRun };
}

describe('Code Snippet Widget: Run', () => {
  it('should enable Run with the language default interpreter', async () => {
    const { runItem } = setup(fixtureSettings({ language: 'python' }));

    await waitFor(() => expect(runItem().enabled).toBe(true));
    expect(runItem().title).toBe('Run with python3');
  });

  it('should enable Run with the configured interpreter', async () => {
    const { runItem } = setup(fixtureSettings({ language: 'rust', interpreter: ' rust-script ' }));

    await waitFor(() => expect(runItem().enabled).toBe(true));
    expect(runItem().title).toBe('Run with rust-script');
  });

  it('should disable Run with a hint when the language has no default and none is configured', async () => {
    const { runItem } = setup(fixtureSettings({ language: 'rust', interpreter: '' }));

    await waitFor(() => expect(runItem().enabled).toBe(false));
    expect(runItem().title).toMatch(/no default interpreter for rust, set one in the widget settings/i);
  });

  it('should disable Run for an empty snippet', async () => {
    const { runItem } = setup(fixtureSettings({}), { code: '   ' });

    await waitFor(() => expect(runItem().enabled).toBe(false));
    expect(runItem().title).toMatch(/empty/);
  });

  it('should run the code with the language and the interpreter setting', async () => {
    const { clickRun, run, runItem } = setup(fixtureSettings({ language: 'python', interpreter: 'py -3' }));
    await waitFor(() => expect(runItem().enabled).toBe(true));

    await clickRun();

    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith('print("hi")', 'python', 'py -3');
  });

  it('should show the error when the run fails', async () => {
    const { clickRun, runItem } = setup(fixtureSettings({}), { runResult: { ok: false, error: 'Could not write the snippet temp file.' } });
    await waitFor(() => expect(runItem().enabled).toBe(true));

    await clickRun();

    expect(screen.getByRole('alert')).toHaveTextContent('Could not write the snippet temp file.');
  });

  it('should show an indicator for code last written over MCP', async () => {
    setup(fixtureSettings({}), { mcpWritten: true });

    expect(await screen.findByRole('status')).toHaveTextContent(/changed by an AI client/i);
  });

  it('should not show the indicator for the user\'s own code', async () => {
    const { isCodeWrittenByMcp } = setup(fixtureSettings({}), { mcpWritten: false });

    await waitFor(() => expect(isCodeWrittenByMcp).toHaveBeenCalledWith('print("hi")'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('should ask before running MCP-written code, and run only on "Run anyway"', async () => {
    const { clickRun, run, runItem, userEvent } = setup(fixtureSettings({}), { mcpWritten: true });
    await waitFor(() => expect(runItem().enabled).toBe(true));

    await clickRun();

    expect(run).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog', { name: /run ai-written code/i });
    expect(dialog).toHaveTextContent(/python3/);

    await userEvent.click(screen.getByRole('button', { name: 'Run anyway' }));

    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('should not run MCP-written code on "Cancel"', async () => {
    const { clickRun, run, runItem, userEvent } = setup(fixtureSettings({}), { mcpWritten: true });
    await waitFor(() => expect(runItem().enabled).toBe(true));

    await clickRun();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(run).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('should ask again at click time, even before the indicator lookup answered', async () => {
    let calls = 0;
    // first (indicator) lookup never resolves; the click-time lookup says MCP-written
    const mcpWritten = (_code: string) => ++calls === 1 ? new Promise<boolean>(() => undefined) : Promise.resolve(true);
    const { clickRun, run, runItem } = setup(fixtureSettings({}), { mcpWritten });
    await waitFor(() => expect(runItem().enabled).toBe(true));

    await clickRun();

    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('should fail closed: a failing lookup counts as MCP-written', async () => {
    const { clickRun, run, runItem } = setup(fixtureSettings({}), { mcpWritten: async () => { throw new Error('ipc'); } });
    await waitFor(() => expect(runItem().enabled).toBe(true));

    await clickRun();

    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('editing the code should drop a pending confirmation and clear the flag', async () => {
    const { clickRun, run, runItem, userEvent } = setup(fixtureSettings({}), {
      mcpWritten: async code => code === 'print("hi")'
    });
    await waitFor(() => expect(runItem().enabled).toBe(true));
    await clickRun();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('textbox'), ' # ok');

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    await clickRun();
    expect(run).toHaveBeenCalledWith('print("hi") # ok', 'python', '');
  });
});
