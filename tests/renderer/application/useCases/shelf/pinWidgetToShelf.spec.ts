/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createPinWidgetToShelfUseCase } from '@/application/useCases/shelf/pinWidgetToShelf';
import { createAddItemToWidgetListSubCase } from '@/application/useCases/shelf/subs/addItemToWidgetList';
import { createCloneWidgetSubCase } from '@/application/useCases/widget/subs/cloneWidget';
import { IdGenerator } from '@/application/interfaces/idGenerator';
import { AppState } from '@/base/state/app';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { fixtureWidgetA, fixtureWidgetB } from '@tests/base/fixtures/widget';
import { fixtureWidgetListItemA } from '@tests/base/fixtures/widgetList';
import { fixtureShelf } from '@tests/base/state/fixtures/shelf';

async function setup(initState: AppState) {
  const [appStore] = await fixtureAppStore(initState);
  const widgetIdGeneratorMock: jest.MockedFn<IdGenerator> = jest.fn().mockImplementation(() => 'NEW-W');
  const widgetListItemIdGeneratorMock: jest.MockedFn<IdGenerator> = jest.fn().mockImplementation(() => 'NEW-WL');
  const copyObjectDataMock = jest.fn();
  const pinWidgetToShelfUseCase = createPinWidgetToShelfUseCase({
    appStore,
    cloneWidgetSubCase: createCloneWidgetSubCase({
      idGenerator: widgetIdGeneratorMock,
      widgetDataStorageManager: { copyObjectData: copyObjectDataMock, getObject: jest.fn() }
    }),
    addItemToWidgetListSubCase: createAddItemToWidgetListSubCase({ idGenerator: widgetListItemIdGeneratorMock })
  });
  return { appStore, pinWidgetToShelfUseCase, copyObjectDataMock };
}

describe('pinWidgetToShelfUseCase()', () => {
  it('should do nothing, if the widget does not exist', async () => {
    const { appStore, pinWidgetToShelfUseCase } = await setup(fixtureAppState({}));
    const expectState = appStore.get();

    await pinWidgetToShelfUseCase('NO-SUCH-ID');

    expect(appStore.get()).toBe(expectState);
  })

  it('should add a clone of the widget, with its data, at the end of the Shelf, keeping the original', async () => {
    const widget = fixtureWidgetA({ id: 'W1', coreSettings: { name: 'Commands' } });
    const shelfWidget = fixtureWidgetB({ id: 'S1', coreSettings: { name: 'Other' } });
    const listItem = fixtureWidgetListItemA({ id: 'L1', widgetId: 'S1' });
    const { appStore, pinWidgetToShelfUseCase, copyObjectDataMock } = await setup(fixtureAppState({
      entities: { widgets: { [widget.id]: widget, [shelfWidget.id]: shelfWidget } },
      ui: { shelf: fixtureShelf({ widgetList: [listItem] }) }
    }));

    await pinWidgetToShelfUseCase('W1');

    const state = appStore.get();
    expect(state.entities.widgets['W1']).toBe(widget);
    expect(state.entities.widgets['NEW-W']).toEqual({ ...widget, id: 'NEW-W' });
    expect(state.ui.shelf.widgetList).toEqual([listItem, { id: 'NEW-WL', widgetId: 'NEW-W' }]);
    expect(copyObjectDataMock).toHaveBeenCalledWith('W1', 'NEW-W');
  })

  it('should rename the clone, when a Shelf widget already has its name', async () => {
    const widget = fixtureWidgetA({ id: 'W1', coreSettings: { name: 'Commands' } });
    const shelfWidget = fixtureWidgetB({ id: 'S1', coreSettings: { name: 'Commands' } });
    const { appStore, pinWidgetToShelfUseCase } = await setup(fixtureAppState({
      entities: { widgets: { [widget.id]: widget, [shelfWidget.id]: shelfWidget } },
      ui: { shelf: fixtureShelf({ widgetList: [fixtureWidgetListItemA({ widgetId: 'S1' })] }) }
    }));

    await pinWidgetToShelfUseCase('W1');

    expect(appStore.get().entities.widgets['NEW-W']?.coreSettings.name).toBe('Commands Copy 1');
  })
})
