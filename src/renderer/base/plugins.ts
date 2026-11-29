/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { isPluginTypeId, PluginInfo, PluginManifest } from '@common/base/plugin';
import { AppState } from '@/base/state/app';
import { entityStateActions } from '@/base/state/actions';
import { WidgetType } from '@/base/widgetType';
import { WidgetSettings } from '@/base/widget';

export type CreatePluginWidgetType = (info: PluginInfo & { manifest: PluginManifest }) => WidgetType<WidgetSettings>;

/**
 * Applies a plugin scan to the state:
 * - every plugin with a valid manifest gets a widget type (a disabled or changed
 *   one renders a placeholder, so its widgets keep their data);
 * - a plugin type id that is not a reverse-domain id, or that a built-in widget
 *   type already uses, is never registered (built-ins can't be shadowed);
 * - the Add Widget palette lists the built-in types plus the enabled plugins.
 */
export function applyPluginsToState(state: AppState, list: PluginInfo[], createType: CreatePluginWidgetType): AppState {
  const allTypes = entityStateActions.widgetTypes.getAsArray<WidgetType<WidgetSettings>>(state);
  const builtinTypes = allTypes.filter(t => !isPluginTypeId(t.id));
  const builtinIds = new Set(builtinTypes.map(t => t.id));

  const pluginTypes: WidgetType<WidgetSettings>[] = [];
  const enabledIds = new Set<string>();
  for (const info of list) {
    const manifest = info.manifest;
    if (!manifest || !isPluginTypeId(manifest.typeId) || builtinIds.has(manifest.typeId) || pluginTypes.some(t => t.id === manifest.typeId)) {
      continue;
    }
    pluginTypes.push(createType({ ...info, manifest }));
    if (info.status === 'enabled') {
      enabledIds.add(manifest.typeId);
    }
  }

  const withTypes = entityStateActions.widgetTypes.setAll(state, [...builtinTypes, ...pluginTypes]);
  const nameById = new Map([...builtinTypes, ...pluginTypes].map(t => [t.id, t.name]));
  const paletteIds = [
    ...state.ui.palette.widgetTypeIds.filter(id => !isPluginTypeId(id) && builtinIds.has(id)),
    ...enabledIds,
  ].sort((a, b) => (nameById.get(a) ?? a).localeCompare(nameById.get(b) ?? b));

  return {
    ...withTypes,
    ui: {
      ...withTypes.ui,
      palette: { ...withTypes.ui.palette, widgetTypeIds: paletteIds },
      plugins: { list, loaded: true },
    }
  };
}
