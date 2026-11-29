/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Taken from electron.d.ts and updated with generic types
 */
interface ElectronIpcRenderer {
  invoke<TArgs extends unknown[], TRes>(channel: string, ...args: TArgs): Promise<TRes>;
  /**
   * Returns an unsubscribe function. Prefer it over `removeListener`: functions
   * crossing the context bridge are proxied, so passing the same renderer
   * function again is not guaranteed to reach the preload as the same object.
   */
  on<TArgs extends unknown[]>(channel: string, listener: (...args: TArgs) => void): () => void;
  once<TArgs extends unknown[]>(channel: string, listener: (...args: TArgs) => void): () => void;
  removeListener<TArgs extends unknown[]>(channel: string, listener: (...args: TArgs) => void): this;
  send<TArgs extends unknown[]>(channel: string, ...args: TArgs): void;
}

export interface MainApi {
  electronIpcRenderer: ElectronIpcRenderer;
}
