/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DismissUpdateNoticeUseCase } from '@/application/useCases/updateCheck/dismissUpdateNotice';
import { OpenUpdateReleasePageUseCase } from '@/application/useCases/updateCheck/openUpdateReleasePage';
import { UseAppState } from '@/ui/hooks/appState';
import { useCallback, useState } from 'react';

type Deps = {
  useAppState: UseAppState;
  openUpdateReleasePageUseCase: OpenUpdateReleasePageUseCase;
  dismissUpdateNoticeUseCase: DismissUpdateNoticeUseCase;
}

export function createUpdateNoticeViewModelHook({
  useAppState,
  openUpdateReleasePageUseCase,
  dismissUpdateNoticeUseCase,
}: Deps) {
  function useViewModel() {
    const { update, currentVersion, dismissedVersion } = useAppState(state => ({
      update: state.ui.updateCheck.availableUpdate,
      currentVersion: state.ui.updateCheck.lastResult?.currentVersion ?? '',
      dismissedVersion: state.ui.appConfig.updates.dismissedVersion,
    }));
    const [notesOpen, setNotesOpen] = useState(false);

    const onDownloadClick = useCallback(() => {
      openUpdateReleasePageUseCase();
    }, []);
    const onDismissClick = useCallback(() => {
      setNotesOpen(false);
      dismissUpdateNoticeUseCase();
    }, []);
    const onToggleNotesClick = useCallback(() => setNotesOpen(open => !open), []);

    return {
      isVisible: !!update && update.version !== dismissedVersion,
      update,
      currentVersion,
      notesOpen,
      onDownloadClick,
      onDismissClick,
      onToggleNotesClick,
    }
  }

  return useViewModel;
}

export type UpdateNoticeViewModelHook = ReturnType<typeof createUpdateNoticeViewModelHook>;
