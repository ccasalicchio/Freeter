/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ClipboardProvider } from '@/application/interfaces/clipboardProvider';
import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { ProcessProvider } from '@/application/interfaces/processProvider';
import { TerminalProvider } from '@/application/interfaces/terminalProvider';
import { SnippetRunnerProvider } from '@/application/interfaces/snippetRunnerProvider';
import { DownloadsProvider } from '@/application/interfaces/downloadsProvider';
import { fixtureProcessInfoWin } from '@testscommon/base/fixtures/process';
import { createGetWidgetApiUseCase } from '@/application/useCases/widget/getWidgetApi';
import { ActionBarItems } from '@/base/actionBar';
import { WidgetContextMenuFactory } from '@/base/widget';
import { WidgetApi, WidgetApiModuleName } from '@/base/widgetApi';
import { ObjectManager, createObjectManager } from '@common/base/objectManager';
import { ProcessInfo } from '@common/base/process';
import { DownloadInfo } from '@common/base/download';
import { mockShellProvider } from '@tests/infra/mocks/shellProvider';

const widgetId = 'WIDGET-ID';

function setup() {
  const clipboardProvider: jest.MockedObject<ClipboardProvider> = {
    writeBookmark: jest.fn(),
    writeText: jest.fn(),
    readText: jest.fn(),
  }
  const processProvider: jest.MockedObject<ProcessProvider> = {
    getProcessInfo: jest.fn(),
    getSystemMetrics: jest.fn(),
    execFile: jest.fn()
  }
  const shellProvider = mockShellProvider({
    openApp: jest.fn(),
    openExternal: jest.fn(),
    openPath: jest.fn()
  });

  const widgetDataStorage: jest.MockedObject<DataStorageRenderer> = {
    clear: jest.fn(),
    getKeys: jest.fn(),
    getText: jest.fn(),
    deleteItem: jest.fn(),
    setText: jest.fn(),
    getJson: jest.fn(),
    setJson: jest.fn()
  };
  const widgetDataStorageManager: ObjectManager<jest.MockedObject<DataStorageRenderer>> = createObjectManager(
    async () => widgetDataStorage,
    async () => true
  )

  const terminalProvider: jest.MockedObject<TerminalProvider> = {
    execCmdLines: jest.fn()
  }

  const snippetRunnerProvider = {
    runSnippet: jest.fn(async (_code: string, _language: string, _interpreter: string) => ({ ok: true as const })),
    isCodeWrittenByMcp: jest.fn(async (_widgetId: string, _code: string) => true)
  } satisfies SnippetRunnerProvider

  const downloadListeners: Array<(d: DownloadInfo) => void> = [];
  const downloadsProvider = {
    registerWebview: jest.fn(async () => undefined),
    list: jest.fn(async () => []),
    cancel: jest.fn(async () => undefined),
    open: jest.fn(async () => ''),
    showInFolder: jest.fn(async () => true),
    clearFinished: jest.fn(async () => undefined),
    onChanged: jest.fn((listener: (d: DownloadInfo) => void) => {
      downloadListeners.push(listener);
      return () => { downloadListeners.splice(downloadListeners.indexOf(listener), 1); };
    })
  } satisfies DownloadsProvider;

  const getWidgetsInCurrentWorkflowUseCase = jest.fn();
  const safeStorageProvider = {
    encryptString: jest.fn(),
    decryptString: jest.fn(),
  };

  const notificationProvider = {
    show: jest.fn(async () => undefined),
  };

  const getWidgetApiUseCase = createGetWidgetApiUseCase({
    clipboardProvider,
    processProvider,
    shellProvider,
    widgetDataStorageManager,
    terminalProvider,
    snippetRunnerProvider,
    downloadsProvider,
    getWidgetsInCurrentWorkflowUseCase,
    safeStorageProvider,
    httpProvider: { request: jest.fn(async () => ({ ok: true, status: 200, statusText: 'OK', body: '' })) },
    fsProvider: { listDir: jest.fn(async () => ({ ok: true, entries: [] })) },
    notificationProvider,
  });
  return {
    clipboardProvider,
    processProvider,
    shellProvider,
    widgetDataStorage,
    widgetDataStorageManager,
    terminalProvider,
    snippetRunnerProvider,
    downloadsProvider,
    downloadListeners,
    getWidgetsInCurrentWorkflowUseCase,
    notificationProvider,

    getWidgetApiUseCase
  }
}

describe('getWidgetApiUseCase()', () => {
  it.each<[WidgetApiModuleName[], Partial<WidgetApi>]>([
    [[], {
      updateActionBar: expect.any(Function),
      setContextMenuFactory: expect.any(Function),
      exposeApi: expect.any(Function),
      openSettings: expect.any(Function),
    }],
    [['clipboard'], {
      updateActionBar: expect.any(Function),
      setContextMenuFactory: expect.any(Function),
      exposeApi: expect.any(Function),
      openSettings: expect.any(Function),
      clipboard: expect.any(Object)
    }],
    [['dataStorage', 'shell'], {
      updateActionBar: expect.any(Function),
      setContextMenuFactory: expect.any(Function),
      exposeApi: expect.any(Function),
      openSettings: expect.any(Function),
      dataStorage: expect.any(Object),
      shell: expect.any(Object)
    }],
  ])('should correctly add common properties and required modules to WidgetApi, when requiredModules = %j', (requiredModules, expectWidgetApi) => {
    const {
      getWidgetApiUseCase
    } = setup()

    const widgetApi = getWidgetApiUseCase('WIDGET-ID', false, () => undefined, () => undefined, () => undefined, requiredModules);

    expect(widgetApi).toEqual(expectWidgetApi);
  })

  it('should correctly setup common properties, when forPreview is false', () => {
    const {
      getWidgetApiUseCase,
    } = setup()
    const testVal = 'TEST-VALUE';
    const updateWidgetActionBarHandler = jest.fn();
    const setContextMenuFactoryHandler = jest.fn();
    const exposeApiHandler = jest.fn();

    const openSettingsHandler = jest.fn();
    const widgetApi = getWidgetApiUseCase(
      widgetId,
      false,
      updateWidgetActionBarHandler,
      setContextMenuFactoryHandler,
      exposeApiHandler,
      [],
      openSettingsHandler
    );

    widgetApi.setContextMenuFactory(testVal as unknown as WidgetContextMenuFactory);
    expect(setContextMenuFactoryHandler).toHaveBeenCalledTimes(1);
    expect(setContextMenuFactoryHandler).toHaveBeenCalledWith(testVal);

    widgetApi.updateActionBar(testVal as unknown as ActionBarItems);
    expect(updateWidgetActionBarHandler).toHaveBeenCalledTimes(1);
    expect(updateWidgetActionBarHandler).toHaveBeenCalledWith(testVal);

    widgetApi.exposeApi(testVal as unknown as object);
    expect(exposeApiHandler).toHaveBeenCalledTimes(1);
    expect(exposeApiHandler).toHaveBeenCalledWith(testVal);

    widgetApi.openSettings();
    expect(openSettingsHandler).toHaveBeenCalledTimes(1);
  })

  it('should correctly setup common properties, when forPreview is true', () => {
    const {
      getWidgetApiUseCase,
    } = setup()
    const testVal = 'TEST-VALUE';
    const updateWidgetActionBarHandler = jest.fn();
    const setContextMenuFactoryHandler = jest.fn();
    const exposeApiHandler = jest.fn();

    const openSettingsHandler = jest.fn();
    const widgetApi = getWidgetApiUseCase(
      widgetId,
      true,
      updateWidgetActionBarHandler,
      setContextMenuFactoryHandler,
      exposeApiHandler,
      [],
      openSettingsHandler
    );

    widgetApi.setContextMenuFactory(testVal as unknown as WidgetContextMenuFactory);
    expect(setContextMenuFactoryHandler).not.toHaveBeenCalled();

    widgetApi.updateActionBar(testVal as unknown as ActionBarItems);
    expect(updateWidgetActionBarHandler).not.toHaveBeenCalled();

    widgetApi.exposeApi(testVal as unknown as object);
    expect(exposeApiHandler).not.toHaveBeenCalled();

    widgetApi.openSettings();
    expect(openSettingsHandler).not.toHaveBeenCalled();
  })

  it('should correctly setup clipboard module', () => {
    const {
      getWidgetApiUseCase,
      clipboardProvider
    } = setup()

    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['clipboard']);

    widgetApi.clipboard.writeBookmark('title', 'url');
    expect(clipboardProvider.writeBookmark).toHaveBeenCalledTimes(1);
    expect(clipboardProvider.writeBookmark).toHaveBeenCalledWith('title', 'url');

    widgetApi.clipboard.writeText('text');
    expect(clipboardProvider.writeText).toHaveBeenCalledTimes(1);
    expect(clipboardProvider.writeText).toHaveBeenCalledWith('text');

    widgetApi.clipboard.readText();
    expect(clipboardProvider.readText).toHaveBeenCalledTimes(1);
  })

  it('should correctly setup dataStorage module', async () => {
    const {
      getWidgetApiUseCase,
      widgetDataStorageManager
    } = setup()
    const testVal = 'TEST-VALUE';
    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['dataStorage']);
    const widgetDataStorage = await widgetDataStorageManager.getObject(widgetId);

    await widgetApi.dataStorage.clear();
    expect(widgetDataStorage.clear).toHaveBeenCalledTimes(1);
    expect(widgetDataStorage.clear).toHaveBeenCalledWith();

    widgetDataStorage.getText.mockResolvedValue(testVal);
    expect(await widgetApi.dataStorage.getText('key')).toBe(testVal);
    expect(widgetDataStorage.getText).toHaveBeenCalledTimes(1);
    expect(widgetDataStorage.getText).toHaveBeenCalledWith('key');

    await widgetApi.dataStorage.remove('key');
    expect(widgetDataStorage.deleteItem).toHaveBeenCalledTimes(1);
    expect(widgetDataStorage.deleteItem).toHaveBeenCalledWith('key');

    await widgetApi.dataStorage.setText('key', 'value');
    expect(widgetDataStorage.setText).toHaveBeenCalledTimes(1);
    expect(widgetDataStorage.setText).toHaveBeenCalledWith('key', 'value');
  })

  it('should correctly setup process module', () => {
    const {
      getWidgetApiUseCase,
      processProvider
    } = setup()

    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['process']);

    const processInfo = { some: 'info' } as unknown as ProcessInfo;
    processProvider.getProcessInfo.mockReturnValue(processInfo)
    expect(widgetApi.process.getProcessInfo()).toBe(processInfo);
    expect(processProvider.getProcessInfo).toHaveBeenCalledTimes(1);
    expect(processProvider.getProcessInfo).toHaveBeenCalledWith();
  })

  it('should correctly setup shell module', () => {
    const {
      getWidgetApiUseCase,
      shellProvider
    } = setup()

    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['shell']);

    widgetApi.shell.openApp('app/path', ['arg1', 'arg2']);
    expect(shellProvider.openApp).toHaveBeenCalledTimes(1);
    expect(shellProvider.openApp).toHaveBeenCalledWith('app/path', ['arg1', 'arg2']);

    widgetApi.shell.openExternalUrl('test://url');
    expect(shellProvider.openExternal).toHaveBeenCalledTimes(1);
    expect(shellProvider.openExternal).toHaveBeenCalledWith('test://url');

    widgetApi.shell.openPath('some/file/path');
    expect(shellProvider.openPath).toHaveBeenCalledTimes(1);
    expect(shellProvider.openPath).toHaveBeenCalledWith('some/file/path');
  })

  it('should correctly setup terminal module', () => {
    const {
      getWidgetApiUseCase,
      terminalProvider
    } = setup()

    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['terminal']);

    widgetApi.terminal.execCmdLines(['cmd1', 'cmd2'], 'cwd');
    expect(terminalProvider.execCmdLines).toHaveBeenCalledTimes(1);
    expect(terminalProvider.execCmdLines).toHaveBeenCalledWith(['cmd1', 'cmd2'], 'cwd');
  })

  it('should correctly setup downloads module, scoped to the widget', async () => {
    const { getWidgetApiUseCase, downloadsProvider, downloadListeners } = setup()
    const widgetId = 'widget-id';

    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['downloads']);
    await widgetApi.downloads.registerWebview(12, 'downloads');
    await widgetApi.downloads.list();
    await widgetApi.downloads.cancel('d1');
    await widgetApi.downloads.open('d1');
    await widgetApi.downloads.showInFolder('d1');
    await widgetApi.downloads.clearFinished();

    expect(downloadsProvider.registerWebview).toHaveBeenCalledWith(widgetId, 12, 'downloads');
    expect(downloadsProvider.list).toHaveBeenCalledWith(widgetId);
    expect(downloadsProvider.cancel).toHaveBeenCalledWith('d1');
    expect(downloadsProvider.open).toHaveBeenCalledWith('d1');
    expect(downloadsProvider.showInFolder).toHaveBeenCalledWith('d1');
    expect(downloadsProvider.clearFinished).toHaveBeenCalledWith(widgetId);

    const received: string[] = [];
    const unsubscribe = widgetApi.downloads.onChanged(d => received.push(d.id));
    const base = { filename: 'f', totalBytes: 1, receivedBytes: 0, state: 'progressing' as const };
    downloadListeners.forEach(l => l({ ...base, id: 'mine', widgetId }));
    downloadListeners.forEach(l => l({ ...base, id: 'other', widgetId: 'another-widget' }));
    expect(received).toEqual(['mine']);
    unsubscribe();
    expect(downloadListeners.length).toBe(0);
  })
  it('should not register webviews for the preview widget API', async () => {
    const { getWidgetApiUseCase, downloadsProvider } = setup()

    const widgetApi = getWidgetApiUseCase('widget-id', true, () => undefined, () => undefined, () => undefined, ['downloads']);
    await widgetApi.downloads.registerWebview(12, 'ask');

    expect(downloadsProvider.registerWebview).not.toHaveBeenCalled();
  })
  it('should correctly setup snippetRunner module', async () => {
    const {
      getWidgetApiUseCase,
      processProvider,
      snippetRunnerProvider
    } = setup()
    processProvider.getProcessInfo.mockReturnValue(fixtureProcessInfoWin());

    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['snippetRunner']);

    expect(widgetApi.snippetRunner.getDefaultInterpreter('python')).toBe('python');
    expect(widgetApi.snippetRunner.getDefaultInterpreter('rust')).toBeUndefined();
    expect(await widgetApi.snippetRunner.run('print(1)', 'python', 'py -3')).toEqual({ ok: true });
    expect(snippetRunnerProvider.runSnippet).toHaveBeenCalledWith('print(1)', 'python', 'py -3');
    expect(await widgetApi.snippetRunner.isCodeWrittenByMcp('print(1)')).toBe(true);
    // the widget id is bound by the factory, not passed by the widget
    expect(snippetRunnerProvider.isCodeWrittenByMcp).toHaveBeenCalledWith(widgetId, 'print(1)');
  })

  it('should not run snippets from a widget preview', async () => {
    const { getWidgetApiUseCase, snippetRunnerProvider } = setup()

    const widgetApi = getWidgetApiUseCase(widgetId, true, () => undefined, () => undefined, () => undefined, ['snippetRunner']);

    expect((await widgetApi.snippetRunner.run('print(1)', 'python', '')).ok).toBe(false);
    expect(snippetRunnerProvider.runSnippet).not.toHaveBeenCalled();
  })

  it('should correctly setup notification module', () => {
    const {
      getWidgetApiUseCase,
      notificationProvider
    } = setup()

    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['notification']);

    widgetApi.notification.show('Some Title', 'Some body');
    expect(notificationProvider.show).toHaveBeenCalledTimes(1);
    expect(notificationProvider.show).toHaveBeenCalledWith('Some Title', 'Some body');
  })

  it('should correctly setup widgets module', () => {
    const {
      getWidgetApiUseCase,
      getWidgetsInCurrentWorkflowUseCase
    } = setup()

    const widgetApi = getWidgetApiUseCase(widgetId, false, () => undefined, () => undefined, () => undefined, ['widgets']);

    widgetApi.widgets.getWidgetsInCurrentWorkflow('widget-type');
    expect(getWidgetsInCurrentWorkflowUseCase).toHaveBeenCalledTimes(1);
    expect(getWidgetsInCurrentWorkflowUseCase).toHaveBeenCalledWith('widget-type');
  })

})
