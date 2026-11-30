/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { applyPluginsToState, CreatePluginWidgetType } from '@/base/plugins';
import { fixtureAppState } from '@tests/base/state/fixtures/appState';
import { fixtureWidgetTypeA, fixtureWidgetTypeB } from '@tests/base/fixtures/widgetType';
import { PluginInfo, PluginManifest } from '@common/base/plugin';
import { WidgetType } from '@/base/widgetType';

function plugin(typeId: string, status: PluginInfo['status'], widgetName = typeId): PluginInfo {
  const manifest: PluginManifest = { name: typeId, version: '1.0.0', description: '', typeId, widgetName, widgetDescription: '', minW: 2, minH: 2, main: 'index.js', settings: [], httpAllowedOrigins: [] };
  return { dir: typeId, path: `/p/${typeId}`, status, manifest, hash: 'a'.repeat(64) };
}

const createType: CreatePluginWidgetType = info => ({ ...fixtureWidgetTypeA(), id: info.manifest.typeId, name: info.manifest.widgetName }) as WidgetType;

function setup() {
  const a = fixtureWidgetTypeA({ name: 'Alpha' });
  const b = fixtureWidgetTypeB({ name: 'Zulu' });
  const state = fixtureAppState({
    entities: { widgetTypes: { [a.id]: a, [b.id]: b } },
    ui: { palette: { widgetTypeIds: [a.id, b.id] } },
  });
  return { a, b, state };
}

describe('applyPluginsToState()', () => {
  it('should register widget types for valid plugins and list only enabled ones in the palette', () => {
    const { a, b, state } = setup();
    const list = [plugin('com.example.on', 'enabled', 'Middle'), plugin('com.example.off', 'disabled'), plugin('com.example.changed', 'changed')];
    const next = applyPluginsToState(state, list, createType);
    expect(Object.keys(next.entities.widgetTypes).sort()).toEqual([a.id, b.id, 'com.example.changed', 'com.example.off', 'com.example.on'].sort());
    expect(next.ui.palette.widgetTypeIds).toEqual([a.id, 'com.example.on', b.id]);
    expect(next.ui.plugins).toEqual({ list, loaded: true, updates: [] });
  })

  it('should skip plugins without a manifest, with a non-plugin id, or with a built-in id', () => {
    const { a, state } = setup();
    const noManifest: PluginInfo = { dir: 'x', path: '/p/x', status: 'invalid', error: 'bad' };
    const shadow = plugin(a.id, 'enabled');
    const next = applyPluginsToState(state, [noManifest, shadow], createType);
    expect(next.entities.widgetTypes[a.id]).toBe(state.entities.widgetTypes[a.id]);
    expect(next.ui.palette.widgetTypeIds).toEqual(state.ui.palette.widgetTypeIds);
  })

  it('should drop plugin types that are gone or disabled from the palette on a rescan', () => {
    const { a, b, state } = setup();
    const first = applyPluginsToState(state, [plugin('com.example.on', 'enabled')], createType);
    const second = applyPluginsToState(first, [plugin('com.example.on', 'disabled')], createType);
    expect(second.ui.palette.widgetTypeIds).toEqual([a.id, b.id]);
    const third = applyPluginsToState(second, [], createType);
    expect(Object.keys(third.entities.widgetTypes).sort()).toEqual([a.id, b.id].sort());
  })
})
