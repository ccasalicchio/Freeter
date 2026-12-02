/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ClipboardProvider } from '@/application/interfaces/clipboardProvider';

type Deps = {
  clipboardProvider: ClipboardProvider;
}

/** copies text to the system clipboard (through main) */
export function createCopyTextToClipboardUseCase({
  clipboardProvider
}: Deps) {
  const useCase = (text: string) => clipboardProvider.writeText(text);
  return useCase;
}

export type CopyTextToClipboardUseCase = ReturnType<typeof createCopyTextToClipboardUseCase>;
