/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { AddItemToWidgetListSubCase } from '@/application/useCases/shelf/subs/addItemToWidgetList';
import { CloneWidgetSubCase } from '@/application/useCases/widget/subs/cloneWidget';
import { EntityId } from '@/base/entity';
import { addOneToEntityCollection, getOneFromEntityCollection } from '@/base/entityCollection';
import { getAllWidgetNamesFromWidgetList } from '@/base/state/actions/usedNames';
import { generateCopyName } from '@/base/utils';
import { updateWidgetCoreSettings } from '@/base/widget';

type Deps = {
  appStore: AppStore;
  cloneWidgetSubCase: CloneWidgetSubCase;
  addItemToWidgetListSubCase: AddItemToWidgetListSubCase;
}

/**
 * Pins one widget of a workflow to the Shelf (its "Pin to Shelf" action): like
 * the tab's "Pin Widgets to Shelf", the Shelf gets a clone (settings and data)
 * at its end, and the widget stays in its workflow. The clone keeps the name
 * when no Shelf widget has it, else gets "<name> Copy N".
 */
export function createPinWidgetToShelfUseCase({
  appStore,
  cloneWidgetSubCase,
  addItemToWidgetListSubCase,
}: Deps) {
  const useCase = async (widgetId: EntityId) => {
    const widget = getOneFromEntityCollection(appStore.get().entities.widgets, widgetId);
    if (!widget) {
      return;
    }
    const widgetClone = await cloneWidgetSubCase(widget);

    // the state after the (async) clone
    const state = appStore.get();
    const { widgetList } = state.ui.shelf;
    const usedNames = getAllWidgetNamesFromWidgetList(state.entities.widgets, widgetList);
    const origName = widget.coreSettings.name;
    const newWidget = updateWidgetCoreSettings(widgetClone, {
      name: usedNames.indexOf(origName) < 0 ? origName : generateCopyName(origName, usedNames)
    });

    appStore.set({
      ...state,
      entities: {
        ...state.entities,
        widgets: addOneToEntityCollection(state.entities.widgets, newWidget)
      },
      ui: {
        ...state.ui,
        shelf: {
          ...state.ui.shelf,
          widgetList: addItemToWidgetListSubCase(newWidget.id, widgetList, null)
        }
      }
    });
  }

  return useCase;
}

export type PinWidgetToShelfUseCase = ReturnType<typeof createPinWidgetToShelfUseCase>;
