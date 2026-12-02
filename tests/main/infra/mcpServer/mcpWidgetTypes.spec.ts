/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mcpCreatableWidgetTypes, mcpExcludedWidgetTypes, monitorWidgetTypes, summarizeMonitorSettings } from '@/infra/mcpServer/mcpState';
import { secretSettingsByWidgetType } from '@/base/secretSettings';

const widgetsDir = resolve(__dirname, '../../../../src/renderer/widgets');

/**
 * The widget type ids registered in src/renderer/widgets/index.ts, read as text
 * (the main tests can't import the renderer): the `import x from './dir'` lines
 * give the widget folders, and each folder's index.ts declares its `id`.
 */
function registeredWidgetTypeIds(): string[] {
  const indexSrc = readFileSync(resolve(widgetsDir, 'index.ts'), 'utf8');
  const dirs = [...indexSrc.matchAll(/^import\s+\w+\s+from\s+'\.\/([\w-]+)';/gm)].map(m => m[1]);
  return dirs.map(dir => {
    const widgetIndex = resolve(widgetsDir, dir, 'index.ts');
    expect(existsSync(widgetIndex)).toBe(true);
    const id = /^\s*id:\s*'([^']+)'/m.exec(readFileSync(widgetIndex, 'utf8'))?.[1];
    if (id === undefined) {
      throw new Error(`no widget type id found in ${widgetIndex}`);
    }
    return id;
  });
}

describe('freeter_create_widget widget types', () => {
  const registered = registeredWidgetTypeIds();
  const creatable: readonly string[] = mcpCreatableWidgetTypes;
  const excluded: readonly string[] = mcpExcludedWidgetTypes;

  it('should find the registered widget types (sanity check of the source reader)', () => {
    expect(registered.length).toBeGreaterThan(25);
    expect(registered).toEqual(expect.arrayContaining(['note', 'prometheus-stat', 'uptime-status', 'loki-logs', 'influxdb-stat', 'alert-inbox', 'password-vault']));
    expect(new Set(registered).size).toBe(registered.length);
  })

  it('should list every registered widget type as either creatable or deliberately excluded', () => {
    const unlisted = registered.filter(id => !creatable.includes(id) && !excluded.includes(id));
    expect(unlisted).toEqual([]);
  })

  it('should not list a type that is not registered, or list one in both lists', () => {
    expect([...creatable, ...excluded].filter(id => !registered.includes(id))).toEqual([]);
    expect(creatable.filter(id => excluded.includes(id))).toEqual([]);
    expect(new Set(creatable).size).toBe(creatable.length);
  })

  it('should keep alert-inbox, password-vault and quick-menu excluded', () => {
    expect([...mcpExcludedWidgetTypes]).toEqual(['alert-inbox', 'password-vault', 'quick-menu']);
  })

  it('should expose every secret-bearing and monitor widget type that is creatable through the shared maps', () => {
    for (const type of Object.keys(secretSettingsByWidgetType)) {
      expect(creatable).toContain(type);
    }
    for (const type of monitorWidgetTypes.filter(t => t !== 'alert-inbox')) {
      expect(creatable).toContain(type);
      expect(summarizeMonitorSettings(type, {})).not.toBeNull();
    }
  })
})
