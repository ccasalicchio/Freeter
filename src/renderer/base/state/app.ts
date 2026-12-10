/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { mapEntityCollection } from '@/base/entityCollection';
import { createEntitiesState, EntitiesState } from '@/base/state/entities';
import { createUiState, UiState } from '@/base/state/ui';
import { Widget } from '@/base/widget';
import { Project } from '@/base/project';
import { MigrateVersionedObject } from '@common/base/versionedObject';

export const currentAppStateVersion = 2;

export interface AppState {
  entities: EntitiesState;
  ui: UiState;
}

export function createAppState(): AppState {
  return {
    entities: createEntitiesState(),
    ui: createUiState()
  }
}

/** Fills a widget's settings with its type's defaults (types not registered keep their settings) */
export function prepareWidgetSettings(widget: Widget, widgetTypes: EntitiesState['widgetTypes']): Widget {
  const type = widgetTypes[widget.type];
  if (type) {
    return {
      ...widget,
      settings: type.createSettingsState(widget.settings)
    }
  }
  return widget;
}

/**
 * Fills the settings a project must have: projects written outside the
 * renderer (e.g. over MCP before 3.0.0-alpha.10) could lack memSaver, and
 * the project settings screen crashed on them.
 */
export function prepareProjectSettings(project: Project): Project {
  const { settings } = project;
  if (settings && typeof settings.memSaver === 'object' && settings.memSaver !== null) {
    return project;
  }
  return {
    ...project,
    settings: {
      ...settings,
      name: typeof settings?.name === 'string' ? settings.name : '',
      memSaver: {},
    }
  };
}

export function initAppStateWidgets(appState: AppState): AppState {
  const { widgets, widgetTypes } = appState.entities;
  const updWidgets = mapEntityCollection(widgets, widget => prepareWidgetSettings(widget, widgetTypes))

  return {
    ...appState,
    entities: {
      ...appState.entities,
      widgets: updWidgets
    }
  }
}

/** Prepares a loaded state: widget settings with their type's defaults, projects with their required settings */
export function initAppState(appState: AppState): AppState {
  const withWidgets = initAppStateWidgets(appState);
  return {
    ...withWidgets,
    entities: {
      ...withWidgets.entities,
      projects: mapEntityCollection(withWidgets.entities.projects, prepareProjectSettings)
    }
  }
}

/** The persisted part of the ui state (the rest is runtime-only) */
export function getPersistentUiState(ui: UiState) {
  const { copy, dragDrop, editMode, palette, plugins, memSaver, modalScreens, updateCheck, widgetDataRevs, worktable, ...persistentUi } = ui
  return persistentUi;
}

/** A widget without its runtime-only fields */
export function getPersistentWidget(widget: Widget) {
  const { exposedApi, ...persistentWidget } = widget;
  return persistentWidget
}

export function createPersistentAppState(appState: AppState) {
  const { widgetTypes, widgets, ...persistentEntities } = appState.entities;
  return {
    entities: {
      ...persistentEntities,
      widgets: mapEntityCollection(widgets, getPersistentWidget)
    },
    ui: getPersistentUiState(appState.ui)
  }
}

export type PersistentAppState = ReturnType<typeof createPersistentAppState>;

export function mergeAppStateWithPersistentAppState(
  appState: AppState,
  persistentAppState: PersistentAppState
): AppState {
  return {
    ...appState,
    entities: {
      ...appState.entities,
      ...persistentAppState.entities,
      // widgets: mapEntityCollection(persistentAppState.entities.widgets, persistentWidget => ({
      //   ...persistentWidget,
      // }))
    },
    ui: {
      ...appState.ui,
      ...persistentAppState.ui,
      appConfig: {
        ...appState.ui.appConfig,
        ...persistentAppState.ui.appConfig,
        // one level deeper for mcp: a saved mcp config from before a field
        // existed (e.g. allowActions) gets that field's default
        mcp: {
          ...appState.ui.appConfig.mcp,
          ...persistentAppState.ui.appConfig?.mcp,
        },
        // same for the update-check settings (absent in pre-T003 profiles)
        updates: {
          ...appState.ui.appConfig.updates,
          ...persistentAppState.ui.appConfig?.updates,
        },
      },
      apps: {
        ...appState.ui.apps,
        ...persistentAppState.ui.apps,
      },
      projectSwitcher: {
        ...appState.ui.projectSwitcher,
        ...persistentAppState.ui.projectSwitcher,
      },
      shelf: {
        ...appState.ui.shelf,
        ...persistentAppState.ui.shelf,
      },
    }
  }
}

export const migrateAppState: MigrateVersionedObject<object, PersistentAppState> = (fromData, fromVer) => {
  console.log(fromVer);
  let toData = {
    ...fromData
  } as PersistentAppState
  if (fromVer < 2) {
    toData = {
      ...toData,
      entities: {
        ...toData.entities,
        projects: mapEntityCollection(toData.entities.projects, prj => ({
          ...prj,
          settings: {
            ...prj.settings,
            memSaver: {}
          }
        })),
        workflows: mapEntityCollection(toData.entities.workflows, wfl => ({
          ...wfl,
          settings: {
            ...wfl.settings,
            memSaver: {}
          }
        }))
      },
      ui: {
        ...toData.ui,
        appConfig: {
          ...toData.ui.appConfig,
          memSaver: {
            activateWorkflowsOnProjectSwitch: true,
            workflowInactiveAfter: -1
          }
        }
      }
    }
  }
  return toData;
}
