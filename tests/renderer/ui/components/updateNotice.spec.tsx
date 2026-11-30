/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { render, screen, fireEvent } from '@testing-library/react';
import { createUpdateNoticeComponent, createUpdateNoticeViewModelHook } from '@/ui/components/updateNotice';
import { createAppStateHook } from '@/ui/hooks/appState';
import { createOpenUpdateReleasePageUseCase } from '@/application/useCases/updateCheck/openUpdateReleasePage';
import { createDismissUpdateNoticeUseCase } from '@/application/useCases/updateCheck/dismissUpdateNotice';
import { AppState } from '@/base/state/app';
import { AvailableUpdate } from '@common/base/updateCheck';
import { fixtureAppConfig } from '@tests/base/fixtures/appConfig';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';

const update: AvailableUpdate = {
  version: '3.0.0-alpha.2', tag: 'v3.0.0-alpha.2', name: 'Alpha 2', notes: 'Fixed <b>things</b>', prerelease: true, publishedAt: '',
  releaseUrl: 'https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.2',
};

function stateWith(availableUpdate: AvailableUpdate | null, dismissedVersion = ''): AppState {
  return fixtureAppState({
    ui: {
      appConfig: fixtureAppConfig({ updates: { checkAutomatically: true, includePrereleases: null, dismissedVersion, checkPlugins: true } }),
      updateCheck: {
        checking: false,
        lastResult: availableUpdate ? { status: 'update-available', currentVersion: '3.0.0-alpha.1', checkedAt: 1, update: availableUpdate } : null,
        availableUpdate
      },
    }
  });
}

async function setup(state: AppState) {
  const [appStore, appStoreForUi] = await fixtureAppStore(state);
  const shellProvider = { openApp: jest.fn(), openExternal: jest.fn(async () => undefined), openPath: jest.fn() };
  const useUpdateNoticeViewModel = createUpdateNoticeViewModelHook({
    useAppState: createAppStateHook(appStoreForUi),
    openUpdateReleasePageUseCase: createOpenUpdateReleasePageUseCase({ appStore, shellProvider }),
    dismissUpdateNoticeUseCase: createDismissUpdateNoticeUseCase({ appStore }),
  });
  const UpdateNotice = createUpdateNoticeComponent({ useUpdateNoticeViewModel });
  render(<UpdateNotice />);
  return { appStore, shellProvider };
}

describe('<UpdateNotice />', () => {
  it('renders nothing when there is no update', async () => {
    await setup(stateWith(null));
    expect(screen.queryByRole('status', { name: 'Update available' })).not.toBeInTheDocument();
  })

  it('renders nothing when this version was dismissed', async () => {
    await setup(stateWith(update, '3.0.0-alpha.2'));
    expect(screen.queryByRole('status', { name: 'Update available' })).not.toBeInTheDocument();
  })

  it('shows the new and the current version', async () => {
    await setup(stateWith(update, '3.0.0-alpha.1'));
    expect(screen.getByRole('status', { name: 'Update available' })).toHaveTextContent('Freeter 3.0.0-alpha.2 (pre-release) is available — you have 3.0.0-alpha.1');
  })

  it('toggles the release notes, shown as plain text', async () => {
    await setup(stateWith(update));
    expect(screen.queryByTestId('update-notice-notes')).not.toBeInTheDocument();
    const btn = screen.getByRole('button', { name: 'What\'s new' });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(btn);
    const notes = screen.getByTestId('update-notice-notes');
    expect(notes).toHaveTextContent('Alpha 2Fixed <b>things</b>');
    expect(notes.querySelector('b')).toBeNull();
    fireEvent.click(btn);
    expect(screen.queryByTestId('update-notice-notes')).not.toBeInTheDocument();
  })

  it('Download opens the release page in the browser', async () => {
    const { shellProvider } = await setup(stateWith(update));
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(shellProvider.openExternal).toHaveBeenCalledWith('https://github.com/ccasalicchio/Freeter/releases/tag/v3.0.0-alpha.2');
  })

  it('Download refuses a release URL outside the repo', async () => {
    const { shellProvider } = await setup(stateWith({ ...update, releaseUrl: 'https://evil.example/x.msi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(shellProvider.openExternal).not.toHaveBeenCalled();
  })

  it('dismiss hides the notice and remembers the version', async () => {
    const { appStore } = await setup(stateWith(update));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss update notice' }));
    expect(screen.queryByRole('status', { name: 'Update available' })).not.toBeInTheDocument();
    expect(appStore.get().ui.appConfig.updates.dismissedVersion).toBe('3.0.0-alpha.2');
  })
})
