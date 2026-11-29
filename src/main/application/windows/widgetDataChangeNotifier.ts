/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

interface Deps {
  /** tells every window except the writer; returns the ids of the windows told */
  notify: (widgetId: string, writerWindowId: number) => number[];
  now: () => number;
  /** writes this soon after a window was told are echoes of its remount */
  echoWindowMs?: number;
}

/**
 * T020: tells the other windows that a widget's data changed, so they remount
 * the widget and re-read its data. A window that was just told remounts the
 * widget, and some widgets write on mount (a feed refresh, a clipboard poll):
 * such a write right after the notice is not passed on (it is written all the
 * same), so two windows can't remount each other in a loop.
 */
export function createWidgetDataChangeNotifier({ notify, now, echoWindowMs = 2000 }: Deps) {
  const notifiedAt = new Map<string, number>();
  const key = (windowId: number, widgetId: string) => `${windowId}\n${widgetId}`;

  return {
    changed(widgetId: string, writerWindowId: number): void {
      const at = now();
      for (const [k, t] of notifiedAt) {
        if (at - t >= echoWindowMs) {
          notifiedAt.delete(k);
        }
      }
      if (notifiedAt.has(key(writerWindowId, widgetId))) {
        return;
      }
      for (const windowId of notify(widgetId, writerWindowId)) {
        notifiedAt.set(key(windowId, widgetId), at);
      }
    }
  }
}
