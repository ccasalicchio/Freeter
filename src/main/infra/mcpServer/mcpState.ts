/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Pure helpers over the persisted app state JSON ({ver, obj}) used by the
 * MCP server tools. Kept SDK-free so they are unit-testable.
 */

import { fromEncryptedSecret, isEncryptedSecret, needsSecretEncryption, toEncryptedSecret } from '@common/base/secretSetting';
import { sanitizeUrl } from '@common/helpers/sanitizeUrl';
import { HttpRequestConfig } from '@common/base/http';
import { exportOnlyBlankedSettingsByWidgetType, secretSettingsByWidgetType } from '@/base/secretSettings';

interface EntityBase { id: string }
interface ProjectEntity extends EntityBase {
  settings: { name?: string; isArchived?: boolean; memSaver?: Record<string, unknown> };
  workflowIds: string[];
  currentWorkflowId: string;
}
interface WorkflowEntity extends EntityBase {
  settings: { name?: string;[key: string]: unknown };
  layout: { id: string; widgetId: string; rect: { x: number; y: number; w: number; h: number } }[];
}
interface WidgetEntity extends EntityBase {
  type: string;
  coreSettings: { name?: string; icon?: { glyph?: string; color?: string } };
  settings: Record<string, unknown>;
}

export interface AppStateDoc {
  ver: number;
  obj: {
    entities: {
      projects: Record<string, ProjectEntity>;
      workflows: Record<string, WorkflowEntity>;
      widgets: Record<string, WidgetEntity>;
      [key: string]: unknown;
    };
    ui: {
      projectSwitcher?: { projectIds?: string[]; currentProjectId?: string;[key: string]: unknown };
      shelf?: { widgetList?: { id: string; widgetId: string }[];[key: string]: unknown };
      appConfig?: {
        uiTheme?: string;
        /** MCP server config (renderer McpConfig); allowActions gates the action tools */
        mcp?: { allowActions?: unknown;[key: string]: unknown };
        [key: string]: unknown
      };
      [key: string]: unknown
    };
    [key: string]: unknown;
  };
}

// the widget type -> secret keys map lives in main/base (also used by profile export)
export { secretSettingsByWidgetType };

/**
 * Returns a copy of a settings object/patch with the widget type's secret keys
 * encrypted (non-empty, not yet `enc:v1:`-prefixed string values only; null
 * "delete" markers, empty strings and ciphertext pass through unchanged).
 */
export function encryptSecretSettingsForType(
  type: string,
  settings: Record<string, unknown>,
  encrypt: (plainText: string) => string
): Record<string, unknown> {
  const secretKeys = secretSettingsByWidgetType[type] ?? [];
  let result = settings;
  for (const key of secretKeys) {
    const value = settings[key];
    if (needsSecretEncryption(value)) {
      if (result === settings) {
        result = { ...settings };
      }
      result[key] = toEncryptedSecret(encrypt(value));
    }
  }
  return result;
}

/**
 * True only when Settings > AI "Allow AI to trigger actions" is on in the
 * saved state (`ui.appConfig.mcp.allowActions === true`). Anything else
 * (missing state/config/field, a non-boolean value) means off.
 */
export function actionsAllowed(state: AppStateDoc | null): boolean {
  return state?.obj?.ui?.appConfig?.mcp?.allowActions === true;
}

/**
 * For freeter_undo: returns the state JSON to restore, with its MCP server
 * config (token, allowActions, ...) replaced by the CURRENT saved one, so an
 * undo can never turn the actions toggle back on, or bring back a revoked
 * token. Returns the snapshot unchanged when either side can't be parsed or
 * has no appConfig (nothing to carry over).
 */
export function withCurrentMcpConfig(snapshotJson: string, currentJson: string | undefined): string {
  let snapshot: { obj?: { ui?: { appConfig?: Record<string, unknown> } } };
  let current: { obj?: { ui?: { appConfig?: Record<string, unknown> } } };
  try {
    snapshot = JSON.parse(snapshotJson);
    current = currentJson === undefined ? {} : JSON.parse(currentJson);
  } catch {
    return snapshotJson;
  }
  const snapConfig = snapshot?.obj?.ui?.appConfig;
  if (!snapConfig || typeof snapConfig !== 'object') {
    return snapshotJson;
  }
  const currentMcp = current?.obj?.ui?.appConfig?.mcp;
  if (currentMcp && typeof currentMcp === 'object') {
    snapConfig.mcp = currentMcp;
  } else {
    // no current config: fail closed on the toggle
    const snapMcp = snapConfig.mcp;
    if (snapMcp && typeof snapMcp === 'object') {
      (snapMcp as Record<string, unknown>).allowActions = false;
    }
  }
  return JSON.stringify(snapshot);
}

/** true for absolute http: / https: URLs */
export function isHttpUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Decrypts a stored `enc:v1:` setting value; other values pass through.
 * Throws when decryption fails (callers fail closed).
 */
function decryptIfEncrypted(value: string, decrypt: (cipherText: string) => string): string {
  return isEncryptedSecret(value) ? decrypt(fromEncryptedSecret(value)) : value;
}

/**
 * Builds the request a webhook-button widget sends when clicked, from its
 * SAVED settings only (mirrors src/renderer/widgets/webhook-button: settings
 * normalization in settings.tsx createSettingsState, request in widget.tsx):
 * method GET/PUT, anything else POST; the body and its JSON Content-Type are
 * sent only for a non-GET method with a non-empty body. `enc:v1:` values (the
 * widget declares no secret settings today, but a value may be encrypted) are
 * decrypted; failure -> 'decrypt-failed' (nothing is sent). Only http(s) URLs.
 */
export function buildWebhookRequest(
  settings: Record<string, unknown>,
  decrypt: (cipherText: string) => string
): { request: HttpRequestConfig } | { error: 'not-configured' | 'decrypt-failed' | 'invalid-url' } {
  let url = typeof settings.url === 'string' ? settings.url : '';
  const method = settings.method === 'GET' || settings.method === 'PUT' ? settings.method : 'POST';
  let body = typeof settings.body === 'string' ? settings.body : '';
  try {
    url = decryptIfEncrypted(url, decrypt);
    body = decryptIfEncrypted(body, decrypt);
  } catch {
    return { error: 'decrypt-failed' };
  }
  if (!url) {
    return { error: 'not-configured' };
  }
  if (!isHttpUrl(url)) {
    return { error: 'invalid-url' };
  }
  return {
    request: {
      url,
      method,
      headers: body && method !== 'GET' ? { 'Content-Type': 'application/json' } : undefined,
      body: method !== 'GET' && body ? body : undefined,
    }
  };
}

/**
 * The URLs a link-opener widget opens, from its SAVED settings (mirrors
 * src/renderer/widgets/link-opener: empty entries are skipped, and each URL is
 * normalized like the main-process openExternalUrl use case does, adding
 * https:// when it has no scheme). With `urlIndex` (0-based, over the
 * non-empty URLs) only that one is selected. URLs that are not http(s) after
 * normalization (file:, javascript:, ms-settings:, ...) are returned as
 * `refused` and must not be opened.
 */
export function selectLinkOpenerUrls(
  settings: Record<string, unknown>,
  urlIndex?: number
): { open: string[]; refused: number } | { error: 'not-configured' | 'bad-index'; count: number } {
  const urls = (Array.isArray(settings.urls) ? settings.urls : [])
    .filter((url): url is string => typeof url === 'string' && url !== '');
  if (urls.length === 0) {
    return { error: 'not-configured', count: 0 };
  }
  let selected = urls;
  if (urlIndex !== undefined) {
    if (!Number.isInteger(urlIndex) || urlIndex < 0 || urlIndex >= urls.length) {
      return { error: 'bad-index', count: urls.length };
    }
    selected = [urls[urlIndex]];
  }
  const open: string[] = [];
  let refused = 0;
  for (const url of selected) {
    const sanitized = sanitizeUrl(url);
    if (sanitized && isHttpUrl(sanitized)) {
      open.push(sanitized);
    } else {
      refused++;
    }
  }
  return { open, refused };
}

/** caps for freeter_show_notification (title / body characters) */
export const maxNotificationTitleChars = 100;
export const maxNotificationBodyChars = 500;

/** strips control characters and truncates a toast text to max characters */
export function cleanNotificationText(text: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = text.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

/** value shown in place of a secret setting */
export const maskedSecretValue = '***';

/** setting keys whose NAME looks secret (heuristic, applies to every widget type) */
const secretLookingKeyRe = /token|password|secret|apikey|api_key/i;

function isEmptySetting(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/** masks every `enc:v1:` ciphertext string found at any depth of a value */
function maskCiphertextDeep(value: unknown): unknown {
  if (isEncryptedSecret(value)) {
    return maskedSecretValue;
  }
  if (Array.isArray(value)) {
    return value.map(maskCiphertextDeep);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, maskCiphertextDeep(v)]));
  }
  return value;
}

/**
 * Returns a copy of a widget's settings that is safe to return over MCP:
 * - every key declared secret for the widget type (secretSettingsByWidgetType,
 *   exportOnlyBlankedSettingsByWidgetType) is masked when set, whatever its
 *   value is: legacy plaintext saved before secrets were encrypted included;
 * - every string key whose name looks secret (token/password/secret/apikey) is
 *   masked when non-empty;
 * - every `enc:v1:` ciphertext, under any key and at any depth, is masked.
 * Empty values stay as they are, so a client can still see "not set".
 */
export function maskWidgetSettings(type: string, settings: Record<string, unknown>): Record<string, unknown> {
  const declared = new Set([...(secretSettingsByWidgetType[type] ?? []), ...(exportOnlyBlankedSettingsByWidgetType[type] ?? [])]);
  return Object.fromEntries(Object.entries(settings ?? {}).map(([key, value]) => {
    if (declared.has(key) && !isEmptySetting(value)) {
      return [key, maskedSecretValue];
    }
    if (secretLookingKeyRe.test(key) && typeof value === 'string' && value !== '') {
      return [key, maskedSecretValue];
    }
    return [key, maskCiphertextDeep(value)];
  }));
}

/**
 * UI themes: a copy of src/renderer/base/uiTheme.ts (ids + display names,
 * plus the 'auto' follow-the-OS id) — keep in sync (a test enforces it).
 */
export const autoThemeId = 'auto';
export const uiThemeNames: Readonly<Record<string, string>> = {
  'dark': 'Dark',
  'light': 'Light',
  'nord': 'Nord',
  'catppuccin': 'Catppuccin Mocha',
  'solarized-dark': 'Solarized Dark',
  'gruvbox-dark': 'Gruvbox Dark',
  'dracula': 'Dracula',
  'high-contrast': 'High Contrast',
};
export const validThemeIds: readonly string[] = [autoThemeId, ...Object.keys(uiThemeNames)];

/**
 * Sets the UI theme (`ui.appConfig.uiTheme`). Returns 'unknown-theme' for ids
 * that are not 'auto' or a known theme, 'no-config' when the state has no
 * appConfig yet (nothing is created: the renderer owns its defaults).
 */
export function setThemeInState(state: AppStateDoc, themeId: string): 'ok' | 'unknown-theme' | 'no-config' {
  if (!validThemeIds.includes(themeId)) {
    return 'unknown-theme';
  }
  const appConfig = state.obj.ui.appConfig;
  if (!appConfig || typeof appConfig !== 'object') {
    return 'no-config';
  }
  appConfig.uiTheme = themeId;
  return 'ok';
}

/**
 * Summary of the app for get_app_info. Only whitelisted, non-sensitive
 * fields are read: never appConfig.mcp (bearer token) or widget settings.
 */
export function getAppInfo(state: AppStateDoc | null, env: { version: string; dataDir: string }) {
  const themeId = state?.obj.ui.appConfig?.uiTheme ?? autoThemeId;
  const currentProjectId = state?.obj.ui.projectSwitcher?.currentProjectId ?? '';
  const project = state?.obj.entities.projects[currentProjectId];
  const workflow = project ? state?.obj.entities.workflows[project.currentWorkflowId] : undefined;
  return {
    version: env.version,
    dataDir: env.dataDir,
    theme: { id: themeId, name: themeId === autoThemeId ? 'Auto (follow OS)' : uiThemeNames[themeId] ?? themeId },
    validThemeIds,
    currentProject: project ? { id: project.id, name: project.settings.name ?? '' } : null,
    currentWorkflow: workflow ? { id: workflow.id, name: workflow.settings.name ?? '' } : null,
  };
}

export function parseAppState(json: string | undefined): AppStateDoc | null {
  if (!json) {
    return null;
  }
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed.ver === 'number' && parsed.obj?.entities) {
      return parsed as AppStateDoc;
    }
    return null;
  } catch {
    return null;
  }
}

export function listProjects(state: AppStateDoc) {
  const order = state.obj.ui.projectSwitcher?.projectIds ?? Object.keys(state.obj.entities.projects);
  const currentId = state.obj.ui.projectSwitcher?.currentProjectId ?? '';
  return order
    .map(id => state.obj.entities.projects[id])
    .filter(Boolean)
    .map(p => ({
      id: p.id,
      name: p.settings.name ?? '',
      workflowCount: p.workflowIds.length,
      isCurrent: p.id === currentId,
      isArchived: !!p.settings.isArchived
    }));
}

export function listWorkflows(state: AppStateDoc, projectId: string) {
  const project = state.obj.entities.projects[projectId];
  if (!project) {
    return null;
  }
  return project.workflowIds
    .map(id => state.obj.entities.workflows[id])
    .filter(Boolean)
    .map(w => ({
      id: w.id,
      name: w.settings.name ?? '',
      widgetCount: w.layout.length,
      isCurrent: w.id === project.currentWorkflowId,
      isArchived: (w.settings as { isArchived?: boolean }).isArchived === true
    }));
}

/** Archives or unarchives a workflow tab. Returns false if the workflow doesn't exist. */
export function setWorkflowArchivedInState(state: AppStateDoc, workflowId: string, archived: boolean): boolean {
  const workflow = state.obj.entities.workflows[workflowId];
  if (!workflow) {
    return false;
  }
  (workflow.settings as { isArchived?: boolean }).isArchived = archived ? true : undefined;
  return true;
}

/**
 * Creates a new empty workflow (tab) in a project and makes it the project's
 * current workflow. Returns null if the project doesn't exist.
 */
export function createWorkflowInState(
  state: AppStateDoc,
  projectId: string,
  name: string,
  generateId: () => string
): { workflowId: string } | null {
  const project = state.obj.entities.projects[projectId];
  if (!project) {
    return null;
  }
  const workflowId = generateId();
  state.obj.entities.workflows[workflowId] = {
    id: workflowId,
    settings: { name, memSaver: {} },
    layout: []
  };
  project.workflowIds = [...project.workflowIds, workflowId];
  project.currentWorkflowId = workflowId;
  return { workflowId };
}

/** Renames a workflow tab. Returns false if the workflow doesn't exist. */
export function renameWorkflowInState(state: AppStateDoc, workflowId: string, name: string): boolean {
  const workflow = state.obj.entities.workflows[workflowId];
  if (!workflow) {
    return false;
  }
  workflow.settings = { ...workflow.settings, name };
  return true;
}

/**
 * Duplicates a workflow inside its project: deep-copies the workflow entity
 * (new id, name + ' Copy'), clones every widget entity in its layout (new
 * widget ids) and every layout item (new item ids) pointing at the clones,
 * and inserts the copy right after the source in the project's tab order.
 * Widget DATA (note text etc.) lives outside the app state — the returned
 * clonedWidgetIds pairs let the caller copy it separately.
 * Returns null if the workflow doesn't exist or belongs to no project.
 */
export function duplicateWorkflowInState(
  state: AppStateDoc,
  workflowId: string,
  generateId: () => string
): { workflowId: string; clonedWidgetIds: { from: string; to: string }[] } | null {
  const source = state.obj.entities.workflows[workflowId];
  if (!source) {
    return null;
  }
  const project = Object.values(state.obj.entities.projects).find(p => p.workflowIds.includes(workflowId));
  if (!project) {
    return null;
  }
  const clonedWidgetIds: { from: string; to: string }[] = [];
  const newLayout: WorkflowEntity['layout'] = [];
  for (const item of source.layout) {
    const srcWidget = state.obj.entities.widgets[item.widgetId];
    if (!srcWidget) {
      // dangling layout item: don't carry it into the copy
      continue;
    }
    const newWidgetId = generateId();
    state.obj.entities.widgets[newWidgetId] = {
      ...(JSON.parse(JSON.stringify(srcWidget)) as WidgetEntity),
      id: newWidgetId
    };
    clonedWidgetIds.push({ from: item.widgetId, to: newWidgetId });
    newLayout.push({ id: generateId(), widgetId: newWidgetId, rect: { ...item.rect } });
  }
  const newWorkflowId = generateId();
  state.obj.entities.workflows[newWorkflowId] = {
    ...(JSON.parse(JSON.stringify(source)) as WorkflowEntity),
    id: newWorkflowId,
    settings: {
      ...(JSON.parse(JSON.stringify(source.settings)) as WorkflowEntity['settings']),
      name: `${source.settings.name ?? ''} Copy`.trim()
    },
    layout: newLayout
  };
  const ids = [...project.workflowIds];
  ids.splice(ids.indexOf(workflowId) + 1, 0, newWorkflowId);
  project.workflowIds = ids;
  return { workflowId: newWorkflowId, clonedWidgetIds };
}

/**
 * The widgets of a workflow with id, type, name and rect; with
 * `includeSettings`, also each widget's settings, masked like
 * freeter_get_widget (maskWidgetSettings). Password vaults never include
 * their settings (get_widget refuses them).
 */
export function listWidgets(state: AppStateDoc, workflowId: string, opts: { includeSettings?: boolean } = {}) {
  const workflow = state.obj.entities.workflows[workflowId];
  if (!workflow) {
    return null;
  }
  return workflow.layout
    .map(item => {
      const w = state.obj.entities.widgets[item.widgetId];
      if (!w) {
        return null;
      }
      const base = { id: w.id, type: w.type, name: w.coreSettings.name ?? '', rect: item.rect };
      if (!opts.includeSettings) {
        return base;
      }
      return w.type === 'password-vault'
        ? { ...base, settings: null, settingsNote: 'Password vault widgets are not readable over MCP.' }
        : { ...base, settings: maskWidgetSettings(w.type, w.settings as Record<string, unknown>) };
    })
    .filter((w): w is NonNullable<typeof w> => w !== null);
}

export function getWidget(state: AppStateDoc, widgetId: string) {
  return state.obj.entities.widgets[widgetId] ?? null;
}

/**
 * Updates a widget's display name and/or merges keys into its settings.
 * Setting a settings key to null deletes it. Returns false if the widget doesn't exist.
 */
export function updateWidgetInState(
  state: AppStateDoc,
  widgetId: string,
  changes: { name?: string; settings?: Record<string, unknown> }
): boolean {
  const widget = state.obj.entities.widgets[widgetId];
  if (!widget) {
    return false;
  }
  if (changes.name !== undefined) {
    widget.coreSettings = { ...widget.coreSettings, name: changes.name };
  }
  if (changes.settings) {
    const merged: Record<string, unknown> = { ...(widget.settings as Record<string, unknown>) };
    for (const [key, value] of Object.entries(changes.settings)) {
      if (value === null) {
        delete merged[key];
      } else {
        merged[key] = value;
      }
    }
    widget.settings = merged;
  }
  return true;
}

/**
 * Moves a widget to another workflow (tab), placing it below that tab's layout.
 * Returns an error string on failure.
 */
export function moveWidgetInState(
  state: AppStateDoc,
  widgetId: string,
  targetWorkflowId: string,
  generateId: () => string
): string | undefined {
  if (!state.obj.entities.widgets[widgetId]) {
    return `widget ${widgetId} not found`;
  }
  const target = state.obj.entities.workflows[targetWorkflowId];
  if (!target) {
    return `workflow ${targetWorkflowId} not found`;
  }
  const source = Object.values(state.obj.entities.workflows)
    .find(w => w.layout.some(item => item.widgetId === widgetId));
  if (!source) {
    return `widget ${widgetId} is not placed in any workflow`;
  }
  if (source.id === targetWorkflowId) {
    return undefined;
  }
  const item = source.layout.find(i => i.widgetId === widgetId);
  source.layout = source.layout.filter(i => i.widgetId !== widgetId);
  const maxY = target.layout.reduce((m, i) => Math.max(m, i.rect.y + i.rect.h), 0);
  target.layout = [
    ...target.layout,
    { id: generateId(), widgetId, rect: { ...(item as NonNullable<typeof item>).rect, x: 0, y: maxY } }
  ];
  return undefined;
}

export interface GridRect { x: number; y: number; w: number; h: number }

const rectValuesError = 'rect values must be non-negative integers with w/h >= 1';

function isValidRect(rect: GridRect): boolean {
  return [rect.x, rect.y, rect.w, rect.h].every(n => Number.isInteger(n) && n >= 0) && rect.w >= 1 && rect.h >= 1;
}

/** true when two grid rects share at least one cell */
export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function describeWidget(state: AppStateDoc, widgetId: string, rect: GridRect): string {
  const name = state.obj.entities.widgets[widgetId]?.coreSettings.name ?? '';
  return `widget "${name}" (id ${widgetId}) at x ${rect.x}, y ${rect.y}, w ${rect.w}, h ${rect.h}`;
}

/**
 * The renderer's grid resolves a collision by pushing widgets around, so a
 * rect that overlaps another widget would silently scramble the tab. Returns
 * an error naming the first widget `rect` overlaps (other than `widgetId`).
 */
function overlapError(
  state: AppStateDoc,
  layout: { widgetId: string; rect: GridRect }[],
  widgetId: string,
  rect: GridRect
): string | undefined {
  const hit = layout.find(item => item.widgetId !== widgetId && rectsOverlap(item.rect, rect));
  return hit
    ? `the rect overlaps ${describeWidget(state, hit.widgetId, hit.rect)}; move or resize that widget first, or set the whole tab at once with freeter_set_layout`
    : undefined;
}

/**
 * Sets the grid rect (x, y, w, h) of a widget's layout item. Refuses a rect
 * that overlaps another widget of the tab (overlaps that already exist
 * between other widgets don't block it). Returns an error string on failure.
 */
export function resizeWidgetInState(
  state: AppStateDoc,
  widgetId: string,
  rect: GridRect
): string | undefined {
  if (!isValidRect(rect)) {
    return rectValuesError;
  }
  const workflow = Object.values(state.obj.entities.workflows)
    .find(w => w.layout.some(item => item.widgetId === widgetId));
  if (!workflow) {
    return `widget ${widgetId} is not placed in any workflow`;
  }
  const err = overlapError(state, workflow.layout, widgetId, rect);
  if (err) {
    return err;
  }
  workflow.layout = workflow.layout.map(item => item.widgetId === widgetId ? { ...item, rect: { ...rect } } : item);
  return undefined;
}

/**
 * Sets the rects of several widgets of one workflow at once, so widgets can
 * swap places. Only the end state is checked: no listed widget may overlap
 * another widget of the tab (overlaps that already exist between widgets that
 * are not listed don't block it). Widgets not listed keep their rect.
 * Returns an error string on failure, and then changes nothing.
 */
export function setLayoutInState(
  state: AppStateDoc,
  workflowId: string,
  items: { widgetId: string; rect: GridRect }[]
): string | undefined {
  const workflow = state.obj.entities.workflows[workflowId];
  if (!workflow) {
    return `workflow ${workflowId} not found`;
  }
  if (items.length === 0) {
    return 'no widgets given';
  }
  const placed = new Set(workflow.layout.map(item => item.widgetId));
  const newRects = new Map<string, GridRect>();
  for (const { widgetId, rect } of items) {
    if (!placed.has(widgetId)) {
      return `widget ${widgetId} is not in workflow ${workflowId}`;
    }
    if (newRects.has(widgetId)) {
      return `widget ${widgetId} is listed twice`;
    }
    if (!isValidRect(rect)) {
      return `${rectValuesError} (widget ${widgetId})`;
    }
    newRects.set(widgetId, { x: rect.x, y: rect.y, w: rect.w, h: rect.h });
  }
  const endLayout = workflow.layout.map(item => ({ widgetId: item.widgetId, rect: newRects.get(item.widgetId) ?? item.rect }));
  for (const [widgetId, rect] of newRects) {
    const hit = endLayout.find(item => item.widgetId !== widgetId && rectsOverlap(item.rect, rect));
    if (hit) {
      return `${describeWidget(state, widgetId, rect)} would overlap ${describeWidget(state, hit.widgetId, hit.rect)}`;
    }
  }
  workflow.layout = workflow.layout.map(item => newRects.has(item.widgetId)
    ? { ...item, rect: newRects.get(item.widgetId) as GridRect }
    : item);
  return undefined;
}

/**
 * Creates a widget in a workflow: at `rect` when given (refused if it overlaps
 * another widget), else 4x4 below the lowest row of the layout.
 * Returns null when the workflow doesn't exist, `{ error }` for a bad rect.
 */
export function createWidgetInState(
  state: AppStateDoc,
  workflowId: string,
  type: string,
  name: string,
  settings: Record<string, unknown>,
  generateId: () => string,
  rect?: GridRect
): { widgetId: string } | { error: string } | null {
  const workflow = state.obj.entities.workflows[workflowId];
  if (!workflow) {
    return null;
  }
  if (rect) {
    if (!isValidRect(rect)) {
      return { error: rectValuesError };
    }
    const err = overlapError(state, workflow.layout, '', rect);
    if (err) {
      return { error: err };
    }
  }
  const widgetId = generateId();
  state.obj.entities.widgets[widgetId] = {
    id: widgetId,
    type,
    coreSettings: { name },
    settings
  };
  const maxY = workflow.layout.reduce((m, item) => Math.max(m, item.rect.y + item.rect.h), 0);
  workflow.layout = [
    ...workflow.layout,
    { id: generateId(), widgetId, rect: rect ? { x: rect.x, y: rect.y, w: rect.w, h: rect.h } : { x: 0, y: maxY, w: 4, h: 4 } }
  ];
  return { widgetId };
}

/**
 * Removes a widget entity plus its layout item from whichever workflow holds
 * it, and its entry in the shelf widget list if present.
 * Returns an error string on failure.
 */
export function deleteWidgetFromState(state: AppStateDoc, widgetId: string): string | undefined {
  if (!state.obj.entities.widgets[widgetId]) {
    return `widget ${widgetId} not found`;
  }
  delete state.obj.entities.widgets[widgetId];
  for (const workflow of Object.values(state.obj.entities.workflows)) {
    if (workflow.layout.some(item => item.widgetId === widgetId)) {
      workflow.layout = workflow.layout.filter(item => item.widgetId !== widgetId);
    }
  }
  const shelf = state.obj.ui.shelf;
  if (shelf && Array.isArray(shelf.widgetList)) {
    shelf.widgetList = shelf.widgetList.filter(item => item.widgetId !== widgetId);
  }
  return undefined;
}

/** Creates a new empty project (dashboard) and appends it to the project switcher order. */
export function createProjectInState(
  state: AppStateDoc,
  name: string,
  generateId: () => string
): { projectId: string } {
  const projectId = generateId();
  state.obj.entities.projects[projectId] = {
    id: projectId,
    // memSaver: the renderer's project settings screen requires it
    settings: { name, memSaver: {} },
    workflowIds: [],
    currentWorkflowId: ''
  };
  const switcher = state.obj.ui.projectSwitcher ?? {};
  // absent order list: seed it from the existing projects so none disappear
  const order = switcher.projectIds ?? Object.keys(state.obj.entities.projects).filter(id => id !== projectId);
  state.obj.ui.projectSwitcher = { ...switcher, projectIds: [...order, projectId] };
  return { projectId };
}

/** Renames a project. Returns false if the project doesn't exist. */
export function renameProjectInState(state: AppStateDoc, projectId: string, name: string): boolean {
  const project = state.obj.entities.projects[projectId];
  if (!project) {
    return false;
  }
  project.settings = { ...project.settings, name };
  return true;
}

/** Archives or unarchives a project. Returns false if the project doesn't exist. */
export function setProjectArchivedInState(state: AppStateDoc, projectId: string, archived: boolean): boolean {
  const project = state.obj.entities.projects[projectId];
  if (!project) {
    return false;
  }
  project.settings.isArchived = archived ? true : undefined;
  return true;
}

export function switchProjectInState(state: AppStateDoc, projectId: string): boolean {
  if (!state.obj.entities.projects[projectId]) {
    return false;
  }
  state.obj.ui.projectSwitcher = {
    ...(state.obj.ui.projectSwitcher ?? {}),
    currentProjectId: projectId
  };
  return true;
}

export function switchWorkflowInState(state: AppStateDoc, workflowId: string): boolean {
  const project = Object.values(state.obj.entities.projects).find(p => p.workflowIds.includes(workflowId));
  if (!project) {
    return false;
  }
  (state.obj.entities.projects[project.id] as { currentWorkflowId: string }).currentWorkflowId = workflowId;
  switchProjectInState(state, project.id);
  return true;
}

/**
 * Reorders a project's workflow tabs. orderedWorkflowIds must be a permutation
 * of the project's current workflow ids; returns an error string otherwise.
 */
export function reorderWorkflowsInState(state: AppStateDoc, projectId: string, orderedWorkflowIds: string[]): string | undefined {
  const project = state.obj.entities.projects[projectId];
  if (!project) {
    return `project ${projectId} not found`;
  }
  const current = project.workflowIds;
  if (orderedWorkflowIds.length !== current.length) {
    return `expected ${current.length} workflow ids, got ${orderedWorkflowIds.length}`;
  }
  const currentSet = new Set(current);
  const seen = new Set<string>();
  for (const id of orderedWorkflowIds) {
    if (!currentSet.has(id)) {
      return `workflow ${id} is not in this project`;
    }
    if (seen.has(id)) {
      return `workflow ${id} appears more than once`;
    }
    seen.add(id);
  }
  (project as { workflowIds: string[] }).workflowIds = [...orderedWorkflowIds];
  return undefined;
}

export interface SearchHit {
  kind: 'project' | 'workflow' | 'widget';
  id: string;
  name: string;
  widgetType?: string;
  projectName?: string;
  workflowName?: string;
}

/** searches project/workflow/widget names (case-insensitive substring) */
export function searchNames(state: AppStateDoc, query: string): SearchHit[] {
  const q = query.toLowerCase();
  const hits: SearchHit[] = [];
  for (const p of Object.values(state.obj.entities.projects)) {
    if ((p.settings.name ?? '').toLowerCase().includes(q)) {
      hits.push({ kind: 'project', id: p.id, name: p.settings.name ?? '' });
    }
    for (const wid of p.workflowIds) {
      const w = state.obj.entities.workflows[wid];
      if (!w) {
        continue;
      }
      if ((w.settings.name ?? '').toLowerCase().includes(q)) {
        hits.push({ kind: 'workflow', id: w.id, name: w.settings.name ?? '', projectName: p.settings.name ?? '' });
      }
      for (const item of w.layout) {
        const widget = state.obj.entities.widgets[item.widgetId];
        if (widget && (widget.coreSettings.name ?? '').toLowerCase().includes(q)) {
          hits.push({
            kind: 'widget', id: widget.id, name: widget.coreSettings.name ?? '',
            widgetType: widget.type, projectName: p.settings.name ?? '', workflowName: w.settings.name ?? ''
          });
        }
      }
    }
  }
  return hits;
}

/** widgets of a content-bearing type, with their location, for content search and MCP resource listing */
export function listContentWidgets(state: AppStateDoc, types: readonly string[] = ['note', 'to-do-list']): { id: string; type: string; name: string; projectName: string; workflowName: string }[] {
  const res: { id: string; type: string; name: string; projectName: string; workflowName: string }[] = [];
  for (const p of Object.values(state.obj.entities.projects)) {
    for (const wid of p.workflowIds) {
      const w = state.obj.entities.workflows[wid];
      if (!w) {
        continue;
      }
      for (const item of w.layout) {
        const widget = state.obj.entities.widgets[item.widgetId];
        if (widget && types.includes(widget.type)) {
          res.push({
            id: widget.id, type: widget.type, name: widget.coreSettings.name ?? '',
            projectName: p.settings.name ?? '', workflowName: w.settings.name ?? ''
          });
        }
      }
    }
  }
  return res;
}

/* ---- Phase 2: content widget data (kanban-board / calendar) ----
 * Data shapes mirror the renderer widgets:
 * - kanban-board stores {cards: [{id, title, description, color, columnIdx}], nextCardId}
 *   under widget-data key 'kanban'; column NAMES live in widget settings.columns.
 * - calendar stores {events: [{id, title, date: 'YYYY-MM-DD', description}], nextEventId}
 *   under widget-data key 'events'.
 */

export interface KanbanCardData {
  id: number;
  title: string;
  description: string;
  color: string;
  /** 0-based index into the column names of the widget's settings */
  columnIdx: number;
}

export interface KanbanData {
  cards: KanbanCardData[];
  nextCardId: number;
  [key: string]: unknown;
}

/** default color the renderer's addCard uses */
const defaultKanbanCardColor = '#4e9af1';
const defaultKanbanColumns = ['To Do', 'In Progress', 'Done'];

/** Parses stored kanban JSON defensively; junk yields an empty board. */
export function parseKanbanData(raw: string | undefined): KanbanData {
  const empty: KanbanData = { cards: [], nextCardId: 1 };
  if (!raw) {
    return empty;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return empty;
  }
  const obj = parsed as Record<string, unknown>;
  const cards: KanbanCardData[] = (Array.isArray(obj.cards) ? obj.cards : [])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && typeof (c as { id?: unknown }).id === 'number')
    .map(c => ({
      id: c.id as number,
      title: typeof c.title === 'string' ? c.title : '',
      description: typeof c.description === 'string' ? c.description : '',
      color: typeof c.color === 'string' ? c.color : defaultKanbanCardColor,
      columnIdx: typeof c.columnIdx === 'number' && Number.isInteger(c.columnIdx) && c.columnIdx >= 0 ? c.columnIdx : 0
    }));
  const maxId = cards.reduce((m, c) => Math.max(m, c.id), 0);
  const nextCardId = typeof obj.nextCardId === 'number' && obj.nextCardId > maxId ? obj.nextCardId : maxId + 1;
  return { ...obj, cards, nextCardId };
}

/** Column names of a kanban widget from its settings (renderer defaults apply). */
export function kanbanColumnsFromSettings(settings: Record<string, unknown>): string[] {
  const cols = Array.isArray(settings.columns) ? settings.columns.filter((c): c is string => typeof c === 'string') : [];
  return cols.length > 0 ? cols : [...defaultKanbanColumns];
}

/**
 * Resolves a column reference (0-based index, or a name matched
 * case-insensitively) to a column index. Returns null when it matches nothing.
 */
export function resolveKanbanColumn(columns: string[], ref: number | string): number | null {
  if (typeof ref === 'number') {
    return Number.isInteger(ref) && ref >= 0 && ref < columns.length ? ref : null;
  }
  const name = ref.trim().toLowerCase();
  const byName = columns.findIndex(c => c.trim().toLowerCase() === name);
  if (byName >= 0) {
    return byName;
  }
  if (/^\d+$/.test(name)) {
    const idx = Number(name);
    return idx < columns.length ? idx : null;
  }
  return null;
}

/** Board view: columns (by index/name) each with its cards in order. */
export function readKanbanBoard(columns: string[], data: KanbanData) {
  // cards may point past the configured columns (settings edited later): show them anyway
  const maxIdx = data.cards.reduce((m, c) => Math.max(m, c.columnIdx), columns.length - 1);
  const res: { column: number; name: string; cards: { id: number; title: string; description: string; color: string }[] }[] = [];
  for (let idx = 0; idx <= maxIdx; idx++) {
    res.push({
      column: idx,
      name: columns[idx] ?? `(column ${idx})`,
      cards: data.cards
        .filter(c => c.columnIdx === idx)
        .map(({ id, title, description, color }) => ({ id, title, description, color }))
    });
  }
  return { columns: res };
}

/** Appends a new card to a column (renderer-compatible defaults). */
export function addKanbanCardToData(data: KanbanData, columnIdx: number, title: string, description = ''): { cardId: number } {
  const cardId = data.nextCardId;
  data.cards = [...data.cards, { id: cardId, title: title.trim(), description, color: defaultKanbanCardColor, columnIdx }];
  data.nextCardId = cardId + 1;
  return { cardId };
}

/** Edits a card's title/description/color. Returns an error string on unknown id. */
export function updateKanbanCardInData(
  data: KanbanData,
  cardId: number,
  changes: { title?: string; description?: string; color?: string }
): string | undefined {
  const card = data.cards.find(c => c.id === cardId);
  if (!card) {
    return `card ${cardId} not found`;
  }
  data.cards = data.cards.map(c => c.id === cardId ? { ...c, ...changes } : c);
  return undefined;
}

/**
 * Moves a card to a column, optionally at a 0-based position within that
 * column (clamped; default appends at the end). The card order within a
 * column is the relative order of the flat cards list, so the card is
 * re-inserted at the matching flat index. Returns an error string on failure.
 */
export function moveKanbanCardInData(data: KanbanData, cardId: number, toColumnIdx: number, position?: number): string | undefined {
  const card = data.cards.find(c => c.id === cardId);
  if (!card) {
    return `card ${cardId} not found`;
  }
  const rest = data.cards.filter(c => c.id !== cardId);
  const moved: KanbanCardData = { ...card, columnIdx: toColumnIdx };
  const colCards = rest.filter(c => c.columnIdx === toColumnIdx);
  const pos = position === undefined ? colCards.length : Math.max(0, Math.min(Math.floor(position), colCards.length));
  const insertAt = pos < colCards.length ? rest.indexOf(colCards[pos])
    : colCards.length > 0 ? rest.indexOf(colCards[colCards.length - 1]) + 1
    : rest.length;
  rest.splice(insertAt, 0, moved);
  data.cards = rest;
  return undefined;
}

export interface CalendarEventData {
  id: number;
  title: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  description: string;
}

export interface CalendarData {
  events: CalendarEventData[];
  nextEventId: number;
  [key: string]: unknown;
}

/** Parses stored calendar JSON defensively; junk yields an empty calendar. */
export function parseCalendarData(raw: string | undefined): CalendarData {
  const empty: CalendarData = { events: [], nextEventId: 1 };
  if (!raw) {
    return empty;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return empty;
  }
  const obj = parsed as Record<string, unknown>;
  const events: CalendarEventData[] = (Array.isArray(obj.events) ? obj.events : [])
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && typeof (e as { id?: unknown }).id === 'number')
    .map(e => ({
      id: e.id as number,
      title: typeof e.title === 'string' ? e.title : '',
      date: typeof e.date === 'string' ? e.date : '',
      description: typeof e.description === 'string' ? e.description : ''
    }));
  const maxId = events.reduce((m, e) => Math.max(m, e.id), 0);
  const nextEventId = typeof obj.nextEventId === 'number' && obj.nextEventId > maxId ? obj.nextEventId : maxId + 1;
  return { ...obj, events, nextEventId };
}

/**
 * Appends an event on a YYYY-MM-DD date (validated as a real calendar day).
 * Returns an error string on an invalid date.
 */
export function addCalendarEventToData(data: CalendarData, date: string, title: string, description = ''): { eventId: number } | string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) {
    return `invalid date "${date}": expected YYYY-MM-DD`;
  }
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return `invalid date "${date}": not a real calendar day`;
  }
  const eventId = data.nextEventId;
  data.events = [...data.events, { id: eventId, title, date, description }];
  data.nextEventId = eventId + 1;
  return { eventId };
}

/* ---- freeter_create_widget widget types (B008) ----
 * Every widget type registered in src/renderer/widgets/index.ts must be listed
 * in exactly one of the two lists below; a test (mcpWidgetTypes.spec.ts) reads
 * the renderer sources and fails when a new widget is in neither, so the list
 * can't silently go stale again.
 */

/** widget types freeter_create_widget can create */
export const mcpCreatableWidgetTypes = [
  'note', 'to-do-list', 'link-opener', 'webhook-button',
  'file-explorer', 'http-monitor', 'app-launcher', 'git-status',
  'github-ci', 'github-prs', 'webpage', 'web-query', 'commander',
  'timer', 'image-media', 'api-request', 'code-snippet', 'calendar',
  'kanban-board', 'rss-feed-reader', 'system-monitor', 'clipboard-history',
  'file-opener', 'uptime-status', 'prometheus-stat', 'json-stat',
  'grafana-alerts', 'grafana-panel', 'port-watcher', 'reminders',
  'loki-logs', 'influxdb-stat',
] as const;

/**
 * Registered widget types that freeter_create_widget deliberately cannot create:
 * - alert-inbox: its ingest token is generated by the widget's settings UI (and
 *   is matched in plaintext by the ingest endpoint), so a widget created over
 *   MCP would have no valid token to receive alerts with;
 * - password-vault: its entries are OS-keychain data, not settings, which MCP
 *   must not create or see.
 * - quick-menu: its entries are command-lines, URLs and paths it runs on a
 *   click, outside the action-target record (B007) that guards Commander,
 *   Link Opener and the others; MCP doesn't write them (freeter_update_widget
 *   refuses its settings, renaming it is allowed).
 *
 * Plugin widget types (third-party, reverse-domain ids such as
 * `com.example.counter`, see docs/plugins.md) are in neither list: they exist
 * only at runtime, are not in src/renderer/widgets/index.ts (so the sync test
 * doesn't see them), and freeter_create_widget's z.enum of
 * mcpCreatableWidgetTypes rejects them. MCP never creates plugin widgets, so a
 * plugin can't be placed (and its code run) without the user adding it.
 */
export const mcpExcludedWidgetTypes = ['alert-inbox', 'password-vault', 'quick-menu'] as const;

/* ---- T012: monitor widgets (freeter_read_monitors) ----
 * None of the monitor widgets persists its last check result: http-monitor,
 * port-watcher, prometheus-stat, json-stat, grafana-alerts, github-ci,
 * github-prs, uptime-status, loki-logs and influxdb-stat keep it in renderer memory only. So the summary is
 * configuration-level (what is watched, how often), built from saved
 * settings without any network call. alert-inbox is the exception: its
 * received alerts are widget data, summarized by the tool.
 */

/** widget types reported by freeter_read_monitors */
export const monitorWidgetTypes: readonly string[] = [
  'http-monitor', 'port-watcher', 'prometheus-stat', 'json-stat',
  'grafana-alerts', 'github-ci', 'github-prs', 'alert-inbox', 'uptime-status',
  'loki-logs', 'influxdb-stat',
];

/**
 * A URL that is safe to show: user info (user:password@) is removed and the
 * value of every query parameter whose name looks secret is masked. A value
 * that doesn't parse as a URL is returned as-is unless it is ciphertext.
 */
export function redactUrlForDisplay(value: unknown): string {
  if (typeof value !== 'string' || value === '') {
    return '';
  }
  if (isEncryptedSecret(value)) {
    return maskedSecretValue;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  url.username = '';
  url.password = '';
  for (const key of [...url.searchParams.keys()]) {
    if (secretLookingKeyRe.test(key) || /^(key|auth|sig|signature|access_?key|code)$/i.test(key)) {
      url.searchParams.set(key, maskedSecretValue);
    }
  }
  return url.toString();
}

function str(value: unknown): string {
  return typeof value === 'string' ? (isEncryptedSecret(value) ? maskedSecretValue : value) : '';
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export interface MonitorSummary {
  /** what the widget watches (URLs redacted) */
  target: Record<string, unknown>;
  /** refresh / check interval in seconds, null when the widget has none */
  refreshSecs: number | null;
  /** true when the widget is configured to authenticate (credentials never shown) */
  usesAuth?: boolean;
}

/**
 * Configuration-level summary of a monitor widget from its saved settings.
 * Only whitelisted, non-secret fields are read; returns null for types that
 * are not monitors.
 */
export function summarizeMonitorSettings(type: string, settings: Record<string, unknown>): MonitorSummary | null {
  const s = settings ?? {};
  const hasAuth = () => (s.authType === 'basic' || s.authType === 'bearer');
  switch (type) {
    case 'http-monitor':
      return {
        target: { url: redactUrlForDisplay(s.url), method: str(s.method) || 'GET', expectStatus: num(s.expectStatus) },
        refreshSecs: num(s.intervalSecs),
      };
    case 'port-watcher':
      return { target: { host: str(s.host), ports: str(s.ports) }, refreshSecs: num(s.refreshSecs) };
    case 'prometheus-stat':
      return {
        target: { baseUrl: redactUrlForDisplay(s.baseUrl), query: str(s.query), mode: str(s.mode), warn: num(s.warn), crit: num(s.crit) },
        refreshSecs: num(s.refreshSecs),
        usesAuth: hasAuth(),
      };
    case 'json-stat':
      return {
        target: { url: redactUrlForDisplay(s.url), jsonPath: str(s.jsonPath), label: str(s.label), warn: num(s.warn), crit: num(s.crit) },
        refreshSecs: num(s.refreshSecs),
        usesAuth: hasAuth() || (typeof s.headersJson === 'string' && s.headersJson !== ''),
      };
    case 'grafana-alerts':
      return {
        target: { baseUrl: redactUrlForDisplay(s.baseUrl), source: str(s.source), stateFilter: str(s.stateFilter) },
        refreshSecs: num(s.refreshSecs),
        usesAuth: typeof s.token === 'string' && s.token !== '',
      };
    case 'uptime-status': {
      // Uptime Kuma reads a public status page (no auth); Healthchecks sends the API key
      const provider = s.provider === 'healthchecks' ? 'healthchecks' : 'uptime-kuma';
      return {
        target: provider === 'healthchecks'
          ? { provider, baseUrl: redactUrlForDisplay(s.baseUrl) || 'https://healthchecks.io/' }
          : { provider, baseUrl: redactUrlForDisplay(s.baseUrl), slug: str(s.slug) },
        refreshSecs: num(s.refreshSecs),
        usesAuth: provider === 'healthchecks' && typeof s.apiKey === 'string' && s.apiKey !== '',
      };
    }
    case 'loki-logs':
      return {
        target: {
          baseUrl: redactUrlForDisplay(s.baseUrl), query: str(s.query), lookbackMins: num(s.lookbackMins),
          tenantId: str(s.tenantId), notifyOnMatch: s.notifyOnMatch === true
        },
        refreshSecs: num(s.refreshSecs),
        usesAuth: hasAuth(),
      };
    case 'influxdb-stat':
      return {
        target: { baseUrl: redactUrlForDisplay(s.baseUrl), org: str(s.org), query: str(s.query), warn: num(s.warn), crit: num(s.crit) },
        refreshSecs: num(s.refreshSecs),
        usesAuth: typeof s.token === 'string' && s.token !== '',
      };
    case 'github-ci':
      return {
        target: { repo: str(s.repo), branch: str(s.branch) },
        refreshSecs: num(s.refreshSecs),
        usesAuth: typeof s.token === 'string' && s.token !== '',
      };
    case 'github-prs':
      return {
        target: { repo: str(s.repo) },
        refreshSecs: num(s.refreshSecs),
        usesAuth: typeof s.token === 'string' && s.token !== '',
      };
    case 'alert-inbox':
      // fed by POST /ingest/<token>; the token itself is never reported
      return { target: { feed: 'webhook ingest', configured: typeof s.ingestToken === 'string' && s.ingestToken !== '' }, refreshSecs: null };
    default:
      return null;
  }
}
