/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { EntityId } from '@/base/entity';
import { EntityIdList } from '@/base/entityList';

/**
 * One window per project (T020): the project nearest to `fromIdx` on the list
 * (at it, then after it, then before it) that no other window shows or is
 * opening (`taken`); '' when there is none.
 */
export function nearestFreeProjectId(projectIds: EntityIdList, fromIdx: number, taken: ReadonlySet<EntityId>): EntityId {
  const start = Math.max(0, Math.min(fromIdx, projectIds.length - 1));
  for (let i = start; i < projectIds.length; i++) {
    if (!taken.has(projectIds[i])) {
      return projectIds[i];
    }
  }
  for (let i = start - 1; i >= 0; i--) {
    if (!taken.has(projectIds[i])) {
      return projectIds[i];
    }
  }
  return '';
}
