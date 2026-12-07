/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Localhost MCP server: lets AI clients (Claude Code/Desktop and other MCP
 * clients) read and update the Freeter dashboard. Streamable HTTP (stateless
 * JSON) on 127.0.0.1 only, protected by a bearer token. Off by default;
 * configured in Application Settings → AI / MCP.
 */

import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { DataStorage } from '@common/application/interfaces/dataStorage';
import { ObjectManager } from '@common/base/objectManager';
import { logToFile } from '@/infra/logger/fileLog';
import { forceUtf8Charset } from '@/infra/mcpServer/utf8Charset';
import { glyphSettingError, searchGlyphs } from '@/infra/mcpServer/glyphCatalog';
import phosphorNamesList from 'virtual:phosphor-names';
import {
  parseAppState, listProjects, listWorkflows, listWidgets, getWidget, createWidgetInState,
  switchProjectInState, switchWorkflowInState, reorderWorkflowsInState, setWorkflowArchivedInState,
  updateWidgetInState, moveWidgetInState, resizeWidgetInState, setLayoutInState, searchNames, listContentWidgets,
  createWorkflowInState, renameWorkflowInState, duplicateWorkflowInState, deleteWidgetFromState,
  createProjectInState, renameProjectInState, setProjectArchivedInState,
  parseKanbanData, kanbanColumnsFromSettings, resolveKanbanColumn, readKanbanBoard,
  addKanbanCardToData, updateKanbanCardInData, moveKanbanCardInData,
  parseCalendarData, addCalendarEventToData, encryptSecretSettingsForType,
  getAppInfo, setThemeInState, validThemeIds, maskWidgetSettings, withCurrentMcpConfig,
  actionsAllowed, buildWebhookRequest, selectLinkOpenerUrls, cleanNotificationText,
  maxNotificationTitleChars, maxNotificationBodyChars, monitorWidgetTypes, summarizeMonitorSettings, mcpCreatableWidgetTypes, AppStateDoc
} from '@/infra/mcpServer/mcpState';
import {
  appendAlertEntries, createIngestRateLimiter, entriesToNotify, findWidgetByIngestToken, mapIngestPayload, parseAlertInboxData
} from '@/infra/mcpServer/ingest';
import { showDesktopNotification } from '@/infra/notifications/notifications';
import { HttpRequestConfig, HttpResponse } from '@common/base/http';
import { RunNowResult } from '@/infra/autoBackup/autoBackup';
import {
  ActionTargetStore, ActionTargetValue, actionTargetValues, addLiveTargetHashes, commanderAllowAiRunKey, commanderCmdLines,
  keepLinkOpenerBrowserUserOnly, linkOpenerBrowserKeys,
  createEmptyActionTargetStore, isMcpWrittenSnippetCode, keepCommanderOptInUserOnly, keepSnippetInterpreterUserOnly, mcpWrittenTargets,
  parseActionTargetStore, pruneActionTargetStore, recordAllCurrentTargetsAsMcp, recordMcpSnippetCodeWrite, recordMcpTargetWrites,
  recordSnippetCodesAsMcp, snippetInterpreterSettingKey, snippetWidgetType, snippetsWithChangedLanguage
} from '@/infra/mcpServer/actionTargets';
import { snippetLanguages } from '@common/base/snippetRunner';
import {
  UndoEntry, applyUndoOps, boundUndoEntries, conflictingOps, defaultUndoMaxBytes, describePath, diffState, hashValue,
  parseUndoHistory, serializeUndoHistory, undoEntryBytes, undoWidgetEntities
} from '@/infra/mcpServer/undoHistory';

export interface McpServerConfig {
  enabled: boolean;
  port: number;
  token: string;
  /** bind all interfaces (WSL / LAN access); default binds 127.0.0.1 only */
  allowExternal?: boolean;
  /** Settings > AI "Allow AI to trigger actions", as last applied by the user */
  allowActions?: boolean;
}

type Deps = {
  appDataStorage: DataStorage;
  widgetDataStorageManager: ObjectManager<DataStorage>;
  /** reloads the renderer so external state edits become visible */
  reloadRenderer: () => void;
  /**
   * OS keychain encryption: encrypts the secret settings of widgets written
   * over MCP, decrypts saved `enc:v1:` settings an action tool needs
   */
  safeStorageProvider: { encryptString: (plainText: string) => string; decryptString: (cipherText: string) => string };
  /** main-process HTTP request (the same implementation as the widget http API) */
  httpRequest: (config: HttpRequestConfig) => Promise<HttpResponse>;
  /** opens an http(s) URL in the OS default browser */
  openExternalUrl: (url: string) => Promise<void>;
  /** shows an OS desktop notification */
  showNotification: (title: string, body: string) => void;
  /** writes a profile backup into the configured auto-backup folder now */
  /** see AutoBackup.runNow; MCP always asks for a distinct file name */
  backupNow: (opts?: { distinctName?: boolean }) => Promise<RunNowResult>;
  /**
   * runs command lines in the OS terminal, detached (the commander widget's
   * terminal API: main-process execCmdLinesInTerminal use case)
   */
  execCmdLines: (cmdLines: ReadonlyArray<string>, cwd?: string) => Promise<void>;
  /** byte cap of the persisted undo history (default 4 MiB) */
  undoMaxBytes?: number;
  /** app version, reported by freeter_get_app_info */
  appVersion: string;
  /** data directory root, reported by freeter_get_app_info */
  dataDir: string;
}

function textResult(data: unknown) {
  return { content: [{ type: 'text' as const, text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] };
}

const phosphorNames: ReadonlySet<string> = new Set(phosphorNamesList);

/** freeter_backup_now writes at most one backup per minute */
const mcpBackupMinIntervalMs = 60_000;

/** a widget's grid position and size, in grid cells */
const gridRectSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().min(1),
  h: z.number().int().min(1)
});

function errorResult(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true };
}

/** max accepted ingest request body (bytes); the request is destroyed beyond it */
const maxIngestBodyBytes = 64 * 1024;

/**
 * Reads the request body up to maxBytes. Resolves null (and destroys the
 * request) when the cap is exceeded or the stream errors.
 */
function readRequestBody(req: http.IncomingMessage, maxBytes: number): Promise<string | null> {
  return new Promise(resolve => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (result: string | null) => {
      if (!done) {
        done = true;
        resolve(result);
      }
    };
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        finish(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => finish(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => finish(null));
  });
}

export function createFreeterMcpServer({
  appDataStorage, widgetDataStorageManager, reloadRenderer, safeStorageProvider, appVersion, dataDir,
  httpRequest, openExternalUrl, showNotification, backupNow, execCmdLines, undoMaxBytes = defaultUndoMaxBytes
}: Deps) {
  let httpServer: http.Server | null = null;
  /** when freeter_backup_now last wrote a backup (rate limit) */
  let lastMcpBackupAt = 0;

  /**
   * Encrypts the secret keys (tokens, passwords) of a widget type's settings
   * before they are written into the persisted state, mirroring the renderer's
   * save-settings use case. Fails closed: returns null when the OS keychain
   * can't encrypt, and the caller then writes nothing.
   */
  function encryptSecrets(type: string, settings: Record<string, unknown>): Record<string, unknown> | null {
    try {
      return encryptSecretSettingsForType(type, settings, plainText => safeStorageProvider.encryptString(plainText));
    } catch (err) {
      logToFile('warn', `mcp: could not encrypt secret ${type} widget settings: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }
  const encryptFailedMessage = 'The OS keychain could not encrypt the secret setting (token/password); nothing was written. Set it in the widget settings in Freeter instead.';

  async function readState() {
    return parseAppState(await appDataStorage.getText('app'));
  }

  const allowAiRunRefusedMessage = `The commander setting "${commanderAllowAiRunKey}" ("Allow AI to run these command-lines") can only be changed by the user, in the widget's settings in Freeter. Nothing was written.`;

  const browserRefusedMessage = 'The link-opener settings "browserPath" and "browserArgs" (the program its links open with) can only be changed by the user, '
    + 'in the widget\'s settings in Freeter. Nothing was written.';

  const interpreterRefusedMessage = `The code-snippet setting "${snippetInterpreterSettingKey}" (the interpreter command the widget's Run button executes) can only be changed by the user, in the widget's settings in Freeter. Nothing was written.`;

  const actionsOffMessage = 'AI actions are turned off in Freeter. To allow this, the user must enable "Allow AI to trigger actions" in Freeter: Settings > AI. Nothing was done.';

  /**
   * Logs an action tool call to the app log: tool name, widget id (JSON-quoted,
   * so MCP input can't inject log lines) and outcome. Never URLs, bodies,
   * headers, notification texts or secrets.
   */
  function logAction(tool: string, widgetId: string | undefined, outcome: string): void {
    logToFile('info', `mcp action ${tool}${widgetId !== undefined ? ` widget=${JSON.stringify(widgetId)}` : ''}: ${outcome}`);
  }

  /**
   * "Allow AI to trigger actions" as last applied from Settings > AI (the
   * set-mcp-config IPC on OK, or the saved value at startup). Needed on top of
   * the saved state: the renderer saves its state debounced (5 s) and an MCP
   * write reloads the renderer, which would drop a pending save of OFF.
   */
  let appliedAllowActions = false;

  /**
   * When the user switched actions off, write that into the saved state at
   * once (without reloading the renderer), so it survives a reload or restart
   * that would otherwise drop the renderer's debounced save.
   */
  async function persistActionsOff(): Promise<void> {
    try {
      const json = await appDataStorage.getText('app');
      const doc = json ? JSON.parse(json) : null;
      const mcp = doc?.obj?.ui?.appConfig?.mcp;
      if (mcp && typeof mcp === 'object' && mcp.allowActions !== false && 'allowActions' in mcp) {
        mcp.allowActions = false;
        await appDataStorage.setText('app', JSON.stringify(doc));
      }
    } catch (err) {
      logToFile('warn', `mcp: could not save actions off: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Gate of every action tool: on only when the toggle is on both as last
   * applied by the user and in the SAVED state, read on each call (so the
   * Settings > AI toggle applies without a restart).
   */
  async function readStateForAction(tool: string, widgetId?: string) {
    const state = await readState();
    if (!appliedAllowActions || !actionsAllowed(state)) {
      logAction(tool, widgetId, 'refused (actions are off)');
      return null;
    }
    return state;
  }

  // webhook ingest (POST /ingest/{token}): 10 requests/min per token
  const ingestRateLimiter = createIngestRateLimiter();

  /**
   * Handles POST /ingest/{token}: no bearer auth — the per-widget random
   * token in the path IS the auth (timing-safe compared, rate limited,
   * body-capped). Appends the mapped alerts to the matching alert-inbox
   * widget's data (NOT undo-covered: ingest is a data feed, not an MCP edit)
   * and shows desktop notifications for firing alerts.
   */
  async function handleIngestRequest(req: http.IncomingMessage, res: http.ServerResponse, token: string): Promise<void> {
    // single 404 for wrong method/route/token: don't reveal which part was wrong
    if (req.method !== 'POST') {
      res.writeHead(404).end();
      return;
    }
    if (!ingestRateLimiter.allow(token)) {
      res.writeHead(429, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'rate limit exceeded' }));
      return;
    }
    const state = await readState();
    const widget = state && findWidgetByIngestToken(state, token);
    if (!widget) {
      res.writeHead(404).end();
      return;
    }
    const body = await readRequestBody(req, maxIngestBodyBytes);
    if (body === null) {
      // over the cap: the request stream is destroyed; best-effort status
      if (!res.headersSent && res.writable) {
        res.writeHead(413).end();
      }
      return;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'invalid JSON body' }));
      return;
    }
    const entries = mapIngestPayload(payload, new Date().toISOString());
    const storage = await widgetDataStorageManager.getObject(widget.id);
    const updated = appendAlertEntries(await storage.getText('alerts'), entries);
    await storage.setText('alerts', JSON.stringify(updated));
    reloadRenderer();
    if (widget.settings.notifyDesktop !== false) {
      for (const entry of entriesToNotify(entries)) {
        showDesktopNotification(entry.title, entry.body);
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, stored: entries.length }));
  }

  // ---- persisted bookkeeping (main-process DataStorage keys, not app state):
  // the MCP undo history (T013) and the MCP-written action targets (B007).
  // Both are loaded once and then kept in memory as the source of truth;
  // every mutation of them runs under `locked`, so concurrent MCP requests
  // can't lose entries.
  const undoStorageKey = 'mcp-undo';
  const actionTargetsStorageKey = 'mcp-action-targets';
  let undoStack: UndoEntry[] = [];
  let actionTargets: ActionTargetStore = createEmptyActionTargetStore();
  let loaded: Promise<void> | null = null;

  /** [widget id, code] of every code-snippet widget of the state that has code */
  async function currentSnippetCodes(state: AppStateDoc | null): Promise<[string, string][]> {
    const codes: [string, string][] = [];
    for (const [id, widget] of Object.entries(state?.obj?.entities?.widgets ?? {})) {
      if ((widget as { type?: unknown })?.type !== snippetWidgetType) {
        continue;
      }
      const code = await (await widgetDataStorageManager.getObject(id)).getText('code');
      if (code !== undefined) {
        codes.push([id, code]);
      }
    }
    return codes;
  }

  function ensureLoaded(): Promise<void> {
    loaded ??= (async () => {
      undoStack = parseUndoHistory(await appDataStorage.getText(undoStorageKey));
      boundUndoEntries(undoStack, undoMaxBytes);
      const parsed = parseActionTargetStore(await appDataStorage.getText(actionTargetsStorageKey));
      if (parsed === 'corrupt') {
        // fail closed: treat every target in the state as MCP-written
        logToFile('warn', 'mcp: the MCP-written action targets record is unreadable; every current action target now needs a user edit before AI can fire it');
        actionTargets = createEmptyActionTargetStore();
        const state = await readState();
        recordAllCurrentTargetsAsMcp(actionTargets, state);
        recordSnippetCodesAsMcp(actionTargets, await currentSnippetCodes(state));
        await appDataStorage.setText(actionTargetsStorageKey, JSON.stringify(actionTargets));
      } else {
        // nothing saved yet (first run with B007): targets already in the state are the user's
        actionTargets = parsed ?? createEmptyActionTargetStore();
      }
    })();
    return loaded;
  }

  let lockChain: Promise<unknown> = Promise.resolve();
  function locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = lockChain.then(async () => {
      await ensureLoaded();
      return fn();
    });
    lockChain = run.catch(() => undefined);
    return run;
  }

  async function persistUndo(): Promise<void> {
    try {
      await appDataStorage.setText(undoStorageKey, serializeUndoHistory(undoStack));
    } catch (err) {
      // best effort: the history still works in memory
      logToFile('warn', `mcp: could not save the undo history: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  function pushUndo(entry: UndoEntry): void {
    if (undoEntryBytes(entry) > undoMaxBytes) {
      logToFile('warn', `mcp: change "${entry.label}" is too large for the undo history and can't be undone`);
      return;
    }
    undoStack.push(entry);
    boundUndoEntries(undoStack, undoMaxBytes);
  }

  /** target hashes still in the state or restorable by undo, per widget id (never pruned) */
  function liveTargetHashes(state: AppStateDoc | null) {
    const live = new Map<string, Set<string>>();
    addLiveTargetHashes(live, Object.entries(state?.obj?.entities?.widgets ?? {}));
    addLiveTargetHashes(live, undoWidgetEntities(undoStack));
    return live;
  }

  /**
   * Writes the app state for an MCP tool: keeps the commander opt-in
   * user-only, records the action targets the write introduces (persisted
   * BEFORE the state is written: if that fails, nothing is written), pushes
   * the undo diff, then writes the state and reloads the renderer.
   * `clonedFrom` maps widgets cloned by duplicate_workflow to their source.
   */
  function writeState(stateObj: AppStateDoc, undoLabel?: string, clonedFrom?: Record<string, string>) {
    return locked(async () => {
      const prevJson = await appDataStorage.getText('app');
      const prevState = parseAppState(prevJson);
      keepCommanderOptInUserOnly(stateObj, prevState);
      keepSnippetInterpreterUserOnly(stateObj, prevState, clonedFrom);
      keepLinkOpenerBrowserUserOnly(stateObj, prevState, clonedFrom);
      const ops = undoLabel && prevJson !== undefined ? diffState(JSON.parse(prevJson), stateObj) : null;
      if (ops) {
        pushUndo({ label: undoLabel as string, at: new Date().toISOString(), state: ops });
      }
      const targetsChanged = recordMcpTargetWrites(actionTargets, prevState, stateObj, clonedFrom);
      // T017: a snippet whose language MCP changes runs its code with another
      // interpreter, so its current code counts as MCP-written from now on
      const relabeled = snippetsWithChangedLanguage(prevState, stateObj);
      const relabeledCodes = relabeled.length > 0 ? (await currentSnippetCodes(stateObj)).filter(([id]) => relabeled.includes(id)) : [];
      recordSnippetCodesAsMcp(actionTargets, relabeledCodes);
      if (targetsChanged || relabeledCodes.length > 0) {
        pruneActionTargetStore(actionTargets, liveTargetHashes(stateObj));
        try {
          await appDataStorage.setText(actionTargetsStorageKey, JSON.stringify(actionTargets));
        } catch (err) {
          if (ops) {
            undoStack.pop();
          }
          logToFile('error', `mcp: could not save the MCP-written action targets, state not written: ${err instanceof Error ? err.message : String(err)}`);
          throw err;
        }
      }
      if (ops) {
        await persistUndo();
      }
      await appDataStorage.setText('app', JSON.stringify(stateObj));
      reloadRenderer();
    });
  }

  /**
   * `recordSnippetCode`: the text is a code-snippet's code; it is recorded as
   * MCP-written (persisted BEFORE the text is written; if that fails nothing
   * is written), so the widget flags it until the user edits it (T017).
   */
  function setWidgetTextWithUndo(widgetId: string, key: string, text: string, undoLabel: string, recordSnippetCode = false) {
    return locked(async () => {
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const prevText = await storage.getText(key);
      if (recordSnippetCode && recordMcpSnippetCodeWrite(actionTargets, widgetId, prevText, text)) {
        try {
          await appDataStorage.setText(actionTargetsStorageKey, JSON.stringify(actionTargets));
        } catch (err) {
          logToFile('error', `mcp: could not save the MCP-written snippet record, code not written: ${err instanceof Error ? err.message : String(err)}`);
          throw err;
        }
      }
      pushUndo({
        label: undoLabel, at: new Date().toISOString(),
        widgetData: { widgetId, key, ...(prevText !== undefined ? { prevText } : {}), producedHash: hashValue(text) }
      });
      await persistUndo();
      await storage.setText(key, text);
      reloadRenderer();
    });
  }

  const undoConflictMessage = (label: string, what: string) =>
    `Undo refused: "${label}" can't be undone because ${what} changed in Freeter since that MCP change. Undoing it now would overwrite those newer manual edits, so nothing was changed and the undo history is kept as it is. Make the change directly instead (in Freeter, or with the other freeter_* tools).`;

  /** freeter_undo: reverts the newest entry unless that would clobber newer edits */
  function undoLast() {
    return locked(async (): Promise<{ ok: true; label: string } | { ok: false; message: string }> => {
      const entry = undoStack[undoStack.length - 1];
      if (!entry) {
        return { ok: false, message: 'Nothing to undo.' };
      }
      const at = new Date().toISOString();
      if (entry.state) {
        const currentJson = await appDataStorage.getText('app');
        let current: Record<string, unknown>;
        try {
          current = JSON.parse(currentJson ?? '');
        } catch {
          return { ok: false, message: 'Freeter has no readable saved state; nothing was undone.' };
        }
        const conflicts = conflictingOps(entry.state, current);
        if (conflicts.length > 0) {
          const names = conflicts.slice(0, 3).map(op => describePath(op.path)).join(', ');
          return { ok: false, message: undoConflictMessage(entry.label, `${names}${conflicts.length > 3 ? ` and ${conflicts.length - 3} more` : ''}`) };
        }
        const { restored, redo } = applyUndoOps(entry.state, current);
        // undo never turns a commander's "Allow AI to run" back on
        keepCommanderOptInUserOnly(restored as unknown as AppStateDoc, parseAppState(currentJson));
        undoStack.pop();
        pushUndo({ label: `undo of: ${entry.label}`, at, state: redo });
        await persistUndo();
        // the MCP config (token, actions toggle) always stays as currently saved:
        // undo must not re-enable actions the user turned off since
        await appDataStorage.setText('app', withCurrentMcpConfig(JSON.stringify(restored), currentJson));
        reloadRenderer();
      } else if (entry.widgetData) {
        const { widgetId, key, prevText, producedHash } = entry.widgetData;
        const storage = await widgetDataStorageManager.getObject(widgetId);
        const current = await storage.getText(key);
        if (hashValue(current ?? '') !== producedHash) {
          return { ok: false, message: undoConflictMessage(entry.label, `the content (${key}) of widget ${widgetId}`) };
        }
        const restoredText = prevText ?? '';
        undoStack.pop();
        pushUndo({
          label: `undo of: ${entry.label}`, at,
          widgetData: { widgetId, key, ...(current !== undefined ? { prevText: current } : {}), producedHash: hashValue(restoredText) }
        });
        await persistUndo();
        await storage.setText(key, restoredText);
        reloadRenderer();
      }
      return { ok: true, label: entry.label };
    });
  }

  /**
   * B007 gate of the action tools: the given targets of a widget that were
   * written over MCP. Logs and returns the refusal message, or null.
   */
  async function refuseMcpWrittenTargets(tool: string, widgetId: string, type: string, targets: readonly ActionTargetValue[], what: string, extraLog = ''): Promise<string | null> {
    await locked(async () => undefined);
    const written = mcpWrittenTargets(actionTargets, widgetId, type, targets);
    if (written.length === 0) {
      return null;
    }
    const fields = [...new Set(written.map(t => t.field))];
    logAction(tool, widgetId, `refused (target written over MCP: ${fields.join(', ')}${extraLog})`);
    return `Refused: ${what} of this widget was written over MCP (by an AI client), not set by the user, so the AI may not use it. Nothing was done. To allow it, the user must review the widget's settings in Freeter and edit the ${fields.join('/')} there; re-saving it unchanged is not enough.`;
  }

  function buildMcpServer(): McpServer {
    const server = new McpServer({ name: 'freeter', version: '3.0.0' });

    server.registerTool('freeter_list_projects', {
      description: 'Lists all Freeter projects (dashboards) with id, name, workflow count and which one is current.',
      inputSchema: {}
    }, async () => {
      const state = await readState();
      if (!state) {
        return errorResult('Freeter has no saved state yet.');
      }
      return textResult(listProjects(state));
    });

    server.registerTool('freeter_list_workflows', {
      description: 'Lists the workflows (tabs) of a project. Get project ids from freeter_list_projects.',
      inputSchema: { projectId: z.string().describe('Project id') }
    }, async ({ projectId }) => {
      const state = await readState();
      const res = state && listWorkflows(state, projectId);
      if (!res) {
        return errorResult(`Project "${projectId}" not found. Use freeter_list_projects to get valid ids.`);
      }
      return textResult(res);
    });

    server.registerTool('freeter_list_widgets', {
      description: 'Lists the widgets of a workflow with id, type, name and grid position. Get workflow ids from freeter_list_workflows. With includeSettings, each widget also carries its settings (secrets masked, as in freeter_get_widget), so a whole tab is read in one call.',
      inputSchema: {
        workflowId: z.string().describe('Workflow id'),
        includeSettings: z.boolean().optional().describe('Also return each widget\'s settings, secrets masked (default false)')
      }
    }, async ({ workflowId, includeSettings }) => {
      const state = await readState();
      const res = state && listWidgets(state, workflowId, { includeSettings: includeSettings === true });
      if (!res) {
        return errorResult(`Workflow "${workflowId}" not found. Use freeter_list_workflows to get valid ids.`);
      }
      return textResult(res);
    });

    server.registerTool('freeter_read_note', {
      description: 'Reads the text/markdown content of a note widget.',
      inputSchema: { widgetId: z.string().describe('Note widget id (type "note")') }
    }, async ({ widgetId }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'note') {
        return errorResult(`Widget "${widgetId}" is not a note. Use freeter_list_widgets to find note widgets.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const text = await storage.getText('note');
      return textResult(text ?? '');
    });

    server.registerTool('freeter_write_note', {
      description: 'Writes text/markdown to a note widget: replaces or appends to the existing content.',
      inputSchema: {
        widgetId: z.string().describe('Note widget id (type "note")'),
        text: z.string().describe('Content to write'),
        mode: z.enum(['replace', 'append', 'prepend']).default('append').describe('replace overwrites; append adds to the end; prepend adds to the start')
      }
    }, async ({ widgetId, text, mode }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'note') {
        return errorResult(`Widget "${widgetId}" is not a note. Use freeter_list_widgets to find note widgets.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const current = (mode !== 'replace' && await storage.getText('note')) || '';
      const updated = !current || mode === 'replace' ? text
        : mode === 'append' ? `${current}\n${text}`
        : `${text}\n${current}`;
      await setWidgetTextWithUndo(widgetId, 'note', updated, `${mode} note text`);
      return textResult(`Note updated (${updated.length} chars).`);
    });

    server.registerTool('freeter_read_todo', {
      description: 'Reads the items of a to-do list widget.',
      inputSchema: { widgetId: z.string().describe('To-do widget id (type "to-do-list")') }
    }, async ({ widgetId }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'to-do-list') {
        return errorResult(`Widget "${widgetId}" is not a to-do list. Use freeter_list_widgets to find to-do widgets.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const raw = await storage.getText('todo');
      let data: unknown = { items: [], nextItemId: 1 };
      try {
        if (raw) {
          data = JSON.parse(raw);
        }
      } catch {
        // unreadable data: report the empty default
      }
      return textResult(data);
    });

    server.registerTool('freeter_add_todo_item', {
      description: 'Adds an item to a to-do list widget.',
      inputSchema: {
        widgetId: z.string().describe('To-do widget id (type "to-do-list")'),
        text: z.string().describe('Task text')
      }
    }, async ({ widgetId, text }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'to-do-list') {
        return errorResult(`Widget "${widgetId}" is not a to-do list. Use freeter_list_widgets to find to-do widgets.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      let data: { items?: { id: number; text: string; isDone: boolean }[]; nextItemId?: number } = {};
      try {
        const raw = await storage.getText('todo');
        if (raw) {
          data = JSON.parse(raw);
        }
      } catch {
        // start fresh on unreadable data
      }
      const items = Array.isArray(data.items) ? data.items : [];
      const nextId = typeof data.nextItemId === 'number' ? data.nextItemId : items.length + 1;
      items.push({ id: nextId, text, isDone: false, ...( { dueDate: '', priority: 'none' } ) });
      await setWidgetTextWithUndo(widgetId, 'todo', JSON.stringify({ ...data, items, nextItemId: nextId + 1 }), 'add to-do item');
      return textResult(`Added item #${nextId}: ${text}`);
    });

    server.registerTool('freeter_create_widget', {
      description: 'Creates a widget in a workflow. Common types and settings: note (content via freeter_write_note afterwards), to-do-list, link-opener {"urls": [...]}, webhook-button {"url"}, http-monitor {"url","method","intervalSecs","expectStatus"}, file-explorer {"folderPath","showHidden","sortBy","refreshSecs"}, git-status {"repoPath","refreshSecs"}, github-ci/github-prs {"repo","token","refreshSecs"}, app-launcher {"appPath","args"}, webpage {"url"}, timer, commander {"cmds": [...], "cwd"}.',
      inputSchema: {
        workflowId: z.string().describe('Workflow id to add the widget to'),
        type: z.enum(mcpCreatableWidgetTypes).describe('Widget type'),
        name: z.string().describe('Widget display name'),
        settings: z.record(z.string(), z.unknown()).optional().describe('Type-specific settings (optional)'),
        rect: gridRectSchema.optional().describe('Grid position and size (optional; refused if it overlaps another widget). Default: 4x4 below the lowest row.')
      }
    }, async ({ workflowId, type, name, settings, rect }) => {
      const state = await readState();
      if (!state) {
        return errorResult('Freeter has no saved state yet.');
      }
      if (type === 'commander' && settings && Object.prototype.hasOwnProperty.call(settings, commanderAllowAiRunKey)) {
        return errorResult(allowAiRunRefusedMessage);
      }
      if (type === 'link-opener' && settings && linkOpenerBrowserKeys.some(k => Object.prototype.hasOwnProperty.call(settings, k))) {
        return errorResult(browserRefusedMessage);
      }
      if (type === snippetWidgetType && settings && Object.prototype.hasOwnProperty.call(settings, snippetInterpreterSettingKey)) {
        return errorResult(interpreterRefusedMessage);
      }
      const glyphErr = glyphSettingError(settings, phosphorNames);
      if (glyphErr) {
        return errorResult(glyphErr);
      }
      const settingsToWrite = encryptSecrets(type, settings ?? {});
      if (!settingsToWrite) {
        return errorResult(encryptFailedMessage);
      }
      const res = createWidgetInState(state, workflowId, type, name, settingsToWrite, randomUUID, rect);
      if (!res) {
        return errorResult(`Workflow "${workflowId}" not found. Use freeter_list_workflows to get valid ids.`);
      }
      if ('error' in res) {
        return errorResult(`Create failed: ${res.error}.`);
      }
      await writeState(state, `create ${type} widget`);
      return textResult(`Created ${type} widget "${name}" (id ${res.widgetId}).`);
    });


    server.registerTool('freeter_search', {
      description: 'Searches the whole dashboard: project/workflow/widget names plus the contents of notes and to-do lists. Returns hits with locations and widget ids.',
      inputSchema: { query: z.string().describe('Case-insensitive text to search for') }
    }, async ({ query }) => {
      const state = await readState();
      if (!state) {
        return errorResult('Freeter has no saved state yet.');
      }
      const nameHits = searchNames(state, query);
      const contentHits: object[] = [];
      const q = query.toLowerCase();
      for (const w of listContentWidgets(state)) {
        try {
          const storage = await widgetDataStorageManager.getObject(w.id);
          const raw = await storage.getText(w.type === 'note' ? 'note' : 'todo');
          if (raw && raw.toLowerCase().includes(q)) {
            contentHits.push({ kind: `${w.type}-content`, widgetId: w.id, name: w.name, projectName: w.projectName, workflowName: w.workflowName });
          }
        } catch {
          // unreadable widget data: skip
        }
      }
      return textResult({ nameMatches: nameHits, contentMatches: contentHits });
    });

    server.registerTool('freeter_switch_project', {
      description: 'Switches the visible project (dashboard). Get ids from freeter_list_projects.',
      inputSchema: { projectId: z.string().describe('Project id') }
    }, async ({ projectId }) => {
      const state = await readState();
      if (!state || !switchProjectInState(state, projectId)) {
        return errorResult(`Project "${projectId}" not found. Use freeter_list_projects to get valid ids.`);
      }
      await writeState(state, 'switch project');
      return textResult('Switched project.');
    });

    server.registerTool('freeter_switch_workflow', {
      description: 'Switches to a workflow (tab), also switching to its project. Get ids from freeter_list_workflows.',
      inputSchema: { workflowId: z.string().describe('Workflow id') }
    }, async ({ workflowId }) => {
      const state = await readState();
      if (!state || !switchWorkflowInState(state, workflowId)) {
        return errorResult(`Workflow "${workflowId}" not found. Use freeter_list_workflows to get valid ids.`);
      }
      await writeState(state, 'switch workflow');
      return textResult('Switched workflow.');
    });

    server.registerTool('freeter_reorder_workflows', {
      description: 'Reorders the workflow tabs of a project. Pass the complete list of the project\'s workflow ids in the desired order (a permutation of the current ids from freeter_list_workflows).',
      inputSchema: {
        projectId: z.string().describe('Project id'),
        workflowIds: z.array(z.string()).describe('All workflow ids of the project, in the new tab order')
      }
    }, async ({ projectId, workflowIds }) => {
      const state = await readState();
      if (!state) {
        return errorResult('App state not available.');
      }
      const err = reorderWorkflowsInState(state, projectId, workflowIds);
      if (err) {
        return errorResult(`Reorder failed: ${err}. Use freeter_list_workflows to get the current ids.`);
      }
      await writeState(state, 'reorder workflows');
      return textResult('Workflows reordered.');
    });

    server.registerTool('freeter_set_workflow_archived', {
      description: 'Archives or unarchives a workflow (tab). Archived tabs are hidden from the tab bar but keep all their widgets and can be unarchived later.',
      inputSchema: {
        workflowId: z.string().describe('Workflow id'),
        archived: z.boolean().describe('true to archive, false to unarchive')
      }
    }, async ({ workflowId, archived }) => {
      const state = await readState();
      if (!state || !setWorkflowArchivedInState(state, workflowId, archived)) {
        return errorResult(`Workflow "${workflowId}" not found. Use freeter_list_workflows to get valid ids.`);
      }
      await writeState(state, archived ? 'archive workflow' : 'unarchive workflow');
      return textResult(archived ? 'Workflow archived.' : 'Workflow unarchived.');
    });

    server.registerTool('freeter_create_workflow', {
      description: 'Creates a new empty workflow (tab) in a project and switches to it. Get project ids from freeter_list_projects; then add widgets to the new tab with freeter_create_widget.',
      inputSchema: {
        projectId: z.string().describe('Project id'),
        name: z.string().describe('Name of the new workflow (tab)')
      }
    }, async ({ projectId, name }) => {
      const state = await readState();
      if (!state) {
        return errorResult('Freeter has no saved state yet.');
      }
      const res = createWorkflowInState(state, projectId, name, randomUUID);
      if (!res) {
        return errorResult(`Project "${projectId}" not found. Use freeter_list_projects to get valid ids.`);
      }
      await writeState(state, 'create workflow');
      return textResult(`Created workflow "${name}" (id ${res.workflowId}).`);
    });

    server.registerTool('freeter_rename_workflow', {
      description: 'Renames a workflow (tab). Get workflow ids from freeter_list_workflows.',
      inputSchema: {
        workflowId: z.string().describe('Workflow id'),
        name: z.string().describe('New workflow name')
      }
    }, async ({ workflowId, name }) => {
      const state = await readState();
      if (!state || !renameWorkflowInState(state, workflowId, name)) {
        return errorResult(`Workflow "${workflowId}" not found. Use freeter_list_workflows to get valid ids.`);
      }
      await writeState(state, 'rename workflow');
      return textResult(`Workflow renamed to "${name}".`);
    });

    server.registerTool('freeter_duplicate_workflow', {
      description: 'Duplicates a workflow (tab) inside its project: copies the layout, clones every widget under new ids, and copies widget content (note text, to-do items etc.). The copy is named "<name> Copy" and placed right after the original; rename it with freeter_rename_workflow. Undoable via freeter_undo — undo restores the app structure; the copied widget content files are left behind (harmless orphans).',
      inputSchema: { workflowId: z.string().describe('Workflow id to duplicate (from freeter_list_workflows)') }
    }, async ({ workflowId }) => {
      const state = await readState();
      if (!state) {
        return errorResult('Freeter has no saved state yet.');
      }
      const res = duplicateWorkflowInState(state, workflowId, randomUUID);
      if (!res) {
        return errorResult(`Workflow "${workflowId}" not found. Use freeter_list_workflows to get valid ids.`);
      }
      await writeState(state, 'duplicate workflow', Object.fromEntries(res.clonedWidgetIds.map(({ from, to }) => [to, from])));
      // widget content (stored outside the app state) is copied best-effort;
      // no undo entries — the state undo above restores the structure
      let copied = 0;
      for (const { from, to } of res.clonedWidgetIds) {
        try {
          if (await widgetDataStorageManager.copyObjectData(from, to)) {
            copied++;
          }
        } catch (err) {
          logToFile('error', `mcp duplicate workflow: copying widget data ${from} -> ${to} failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return textResult(`Duplicated workflow (new id ${res.workflowId}, ${res.clonedWidgetIds.length} widgets cloned, content copied for ${copied}).`);
    });

    server.registerTool('freeter_delete_widget', {
      description: 'Deletes a widget from its workflow (or the shelf). DESTRUCTIVE, but undoable via freeter_undo — the widget\'s stored content (note text, to-do items etc.) is intentionally NOT deleted, so undo restores the widget fully.',
      inputSchema: { widgetId: z.string().describe('Widget id to delete (from freeter_list_widgets or freeter_search)') }
    }, async ({ widgetId }) => {
      const state = await readState();
      if (!state) {
        return errorResult('App state not available.');
      }
      const err = deleteWidgetFromState(state, widgetId);
      if (err) {
        return errorResult(`Delete failed: ${err}. Use freeter_list_widgets to get valid ids.`);
      }
      await writeState(state, 'delete widget');
      return textResult('Widget deleted. Use freeter_undo to restore it.');
    });

    server.registerTool('freeter_create_project', {
      description: 'Creates a new empty project (dashboard). Follow up with freeter_create_workflow to add tabs and freeter_create_widget to fill them; make it visible with freeter_switch_project.',
      inputSchema: { name: z.string().describe('Project name') }
    }, async ({ name }) => {
      const state = await readState();
      if (!state) {
        return errorResult('Freeter has no saved state yet.');
      }
      const res = createProjectInState(state, name, randomUUID);
      await writeState(state, 'create project');
      return textResult(`Created project "${name}" (id ${res.projectId}).`);
    });

    server.registerTool('freeter_rename_project', {
      description: 'Renames a project (dashboard). Get project ids from freeter_list_projects.',
      inputSchema: {
        projectId: z.string().describe('Project id'),
        name: z.string().describe('New project name')
      }
    }, async ({ projectId, name }) => {
      const state = await readState();
      if (!state || !renameProjectInState(state, projectId, name)) {
        return errorResult(`Project "${projectId}" not found. Use freeter_list_projects to get valid ids.`);
      }
      await writeState(state, 'rename project');
      return textResult(`Project renamed to "${name}".`);
    });

    server.registerTool('freeter_set_project_archived', {
      description: 'Archives or unarchives a project (dashboard). Archived projects are hidden from the project switcher but keep all their workflows and widgets and can be unarchived later.',
      inputSchema: {
        projectId: z.string().describe('Project id'),
        archived: z.boolean().describe('true to archive, false to unarchive')
      }
    }, async ({ projectId, archived }) => {
      const state = await readState();
      if (!state || !setProjectArchivedInState(state, projectId, archived)) {
        return errorResult(`Project "${projectId}" not found. Use freeter_list_projects to get valid ids.`);
      }
      await writeState(state, archived ? 'archive project' : 'unarchive project');
      return textResult(archived ? 'Project archived.' : 'Project unarchived.');
    });

    server.registerTool('freeter_get_app_info', {
      description: 'Returns app info in one call: Freeter version, data directory, current UI theme (plus the valid theme ids for freeter_set_theme), and the current project and workflow.',
      inputSchema: {}
    }, async () => textResult(getAppInfo(await readState(), { version: appVersion, dataDir })));

    server.registerTool('freeter_list_glyphs', {
      description: 'Lists the icon gallery\'s glyph ids, for the "glyph" setting of link-opener (with iconMode "glyph"), app-launcher and webhook-button widgets. Filter with query (matches id or name, e.g. "git", "cloud"). Built-in ids (IcoMoon like "link", Tabler "tb-*", Bootstrap) come first, then Phosphor "ph-<name>" (add "-fill" for the filled variant). freeter_create_widget / freeter_update_widget refuse unknown glyph ids.',
      inputSchema: {
        query: z.string().optional().describe('Text to match in the glyph id or name (optional)'),
        limit: z.number().int().min(1).max(2000).optional().describe('Most glyphs to return (default 200)')
      }
    }, async ({ query, limit }) => textResult(searchGlyphs(query ?? '', phosphorNamesList, limit ?? 200)));

    server.registerTool('freeter_set_theme', {
      description: `Switches the UI theme. Valid ids: ${validThemeIds.join(', ')} ("auto" follows the OS light/dark setting). Undoable via freeter_undo.`,
      inputSchema: { themeId: z.string().describe(`Theme id: ${validThemeIds.join(', ')}`) }
    }, async ({ themeId }) => {
      const state = await readState();
      if (!state) {
        return errorResult('Freeter has no saved state yet.');
      }
      const res = setThemeInState(state, themeId);
      if (res === 'unknown-theme') {
        return errorResult(`Unknown theme "${themeId}". Valid theme ids: ${validThemeIds.join(', ')}.`);
      }
      if (res === 'no-config') {
        return errorResult('Freeter has no saved app settings yet; open Application Settings once, then retry.');
      }
      await writeState(state, 'set theme');
      return textResult(`Theme set to "${themeId}".`);
    });

    server.registerTool('freeter_undo', {
      description: 'Undoes the most recent MCP change (up to 20 back; the history survives restarts). Only the items that change touched are reverted. Refused, with nothing changed, when any of them was edited in Freeter since (undoing would overwrite those newer manual edits). Undoing an undo redoes it.',
      inputSchema: {}
    }, async () => {
      const res = await undoLast();
      return res.ok ? textResult(`Undone: ${res.label}`) : errorResult(res.message);
    });

    server.registerTool('freeter_list_undo', {
      description: 'Lists the undo history of MCP changes, newest first (what freeter_undo would revert).',
      inputSchema: {}
    }, async () => {
      await ensureLoaded();
      return textResult([...undoStack].reverse().map((e, i) => ({ depth: i + 1, label: e.label, at: e.at })));
    });

    server.registerTool('freeter_get_widget', {
      description: 'Reads a widget\'s full details: type, name and settings JSON (e.g. a link-opener\'s urls, a commander\'s cmds, an http-monitor\'s url). Use before freeter_update_widget.',
      inputSchema: { widgetId: z.string().describe('Widget id (from freeter_list_widgets or freeter_search)') }
    }, async ({ widgetId }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget) {
        return errorResult(`Widget "${widgetId}" not found. Use freeter_list_widgets to get valid ids.`);
      }
      if (widget.type === 'password-vault') {
        return errorResult('Password vault widgets are not readable over MCP.');
      }
      // declared secret keys, secret-looking keys and any ciphertext are masked;
      // update_widget can still write them
      const settings = maskWidgetSettings(widget.type, widget.settings);
      return textResult({ id: widget.id, type: widget.type, name: widget.coreSettings.name ?? '', settings });
    });

    server.registerTool('freeter_update_widget', {
      description: 'Renames a widget and/or edits its settings (merge: only the keys you pass change; pass null to delete a key). Works for every widget type — e.g. edit a link-opener\'s {"urls": [...]}, a commander\'s {"cmds": [...]}, an app-launcher\'s {"appPath"}. Read current settings with freeter_get_widget first.',
      inputSchema: {
        widgetId: z.string().describe('Widget id'),
        name: z.string().optional().describe('New display name (optional)'),
        settings: z.record(z.string(), z.unknown()).optional().describe('Settings keys to merge (null value deletes a key)')
      }
    }, async ({ widgetId, name, settings }) => {
      const state = await readState();
      const widgetType = state ? getWidget(state, widgetId)?.type : undefined;
      if (widgetType === 'password-vault') {
        return errorResult('Password vault widgets are not editable over MCP.');
      }
      if (widgetType === 'quick-menu' && settings) {
        // its entries run on a click (command-lines, URLs, paths): only the user sets them
        return errorResult('Quick Menu entries are not editable over MCP (only renaming is). Ask the user to edit them in the widget\'s settings.');
      }
      if (widgetType === 'commander' && settings && Object.prototype.hasOwnProperty.call(settings, commanderAllowAiRunKey)) {
        return errorResult(allowAiRunRefusedMessage);
      }
      if (widgetType === 'link-opener' && settings && linkOpenerBrowserKeys.some(k => Object.prototype.hasOwnProperty.call(settings, k))) {
        return errorResult(browserRefusedMessage);
      }
      if (widgetType === snippetWidgetType && settings && Object.prototype.hasOwnProperty.call(settings, snippetInterpreterSettingKey)) {
        return errorResult(interpreterRefusedMessage);
      }
      const glyphErr = glyphSettingError(settings, phosphorNames);
      if (glyphErr) {
        return errorResult(glyphErr);
      }
      const settingsToWrite = settings && widgetType !== undefined ? encryptSecrets(widgetType, settings) : settings;
      if (settingsToWrite === null) {
        return errorResult(encryptFailedMessage);
      }
      if (!state || !updateWidgetInState(state, widgetId, { name, settings: settingsToWrite })) {
        return errorResult(`Widget "${widgetId}" not found. Use freeter_list_widgets to get valid ids.`);
      }
      await writeState(state, 'update widget');
      return textResult('Widget updated.');
    });

    server.registerTool('freeter_move_widget', {
      description: 'Moves a widget to another workflow (tab), placing it below that tab\'s existing layout. Use with freeter_read_note/freeter_write_note when you only want to move TEXT between note widgets instead of the widget itself.',
      inputSchema: {
        widgetId: z.string().describe('Widget id to move'),
        targetWorkflowId: z.string().describe('Destination workflow id')
      }
    }, async ({ widgetId, targetWorkflowId }) => {
      const state = await readState();
      if (!state) {
        return errorResult('App state not available.');
      }
      const err = moveWidgetInState(state, widgetId, targetWorkflowId, randomUUID);
      if (err) {
        return errorResult(`Move failed: ${err}.`);
      }
      await writeState(state, 'move widget');
      return textResult('Widget moved.');
    });

    server.registerTool('freeter_resize_widget', {
      description: 'Sets a widget\'s grid position and size (rect: x, y, w, h in grid cells). Current rects come from freeter_list_widgets. Refused if the rect overlaps another widget (the error names it); to swap or rearrange several widgets use freeter_set_layout.',
      inputSchema: {
        widgetId: z.string().describe('Widget id'),
        rect: gridRectSchema.describe('New grid rect')
      }
    }, async ({ widgetId, rect }) => {
      const state = await readState();
      if (!state) {
        return errorResult('App state not available.');
      }
      const err = resizeWidgetInState(state, widgetId, rect);
      if (err) {
        return errorResult(`Resize failed: ${err}.`);
      }
      await writeState(state, 'resize widget');
      return textResult('Widget resized.');
    });

    server.registerTool('freeter_set_layout', {
      description: 'Sets the grid rects of several widgets of one workflow (tab) in one step, e.g. to swap two widgets or tidy a whole tab. Only the end state is checked: no listed widget may overlap another widget of the tab; widgets you leave out keep their rect. Nothing changes if it is refused. One undo step.',
      inputSchema: {
        workflowId: z.string().describe('Workflow id'),
        items: z.array(z.object({
          widgetId: z.string().describe('Widget id (a widget of this workflow)'),
          rect: gridRectSchema.describe('New grid rect')
        })).min(1).describe('The widgets to place and their new rects')
      }
    }, async ({ workflowId, items }) => {
      const state = await readState();
      if (!state) {
        return errorResult('App state not available.');
      }
      const err = setLayoutInState(state, workflowId, items);
      if (err) {
        return errorResult(`Layout not changed: ${err}.`);
      }
      await writeState(state, 'set layout');
      return textResult(`Layout set (${items.length} widget${items.length === 1 ? '' : 's'}).`);
    });

    server.registerTool('freeter_update_todo_item', {
      description: 'Edits or completes an item in a to-do list widget. Get item ids from freeter_read_todo.',
      inputSchema: {
        widgetId: z.string().describe('To-do widget id'),
        itemId: z.number().describe('Item id from freeter_read_todo'),
        text: z.string().optional().describe('New text (optional)'),
        isDone: z.boolean().optional().describe('Done state (optional)')
      }
    }, async ({ widgetId, itemId, text, isDone }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'to-do-list') {
        return errorResult(`Widget "${widgetId}" is not a to-do list.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = JSON.parse((await storage.getText('todo')) || '{"items":[],"nextItemId":1}');
      const item = (data.items as Array<{ id: number; text: string; isDone: boolean }>).find(i => i.id === itemId);
      if (!item) {
        return errorResult(`Item ${itemId} not found. Use freeter_read_todo to list items.`);
      }
      if (text !== undefined) {
        item.text = text;
      }
      if (isDone !== undefined) {
        item.isDone = isDone;
      }
      await setWidgetTextWithUndo(widgetId, 'todo', JSON.stringify(data), 'update to-do item');
      return textResult(`Item #${itemId} updated.`);
    });

    server.registerTool('freeter_delete_todo_item', {
      description: 'Deletes an item from a to-do list widget. Get item ids from freeter_read_todo.',
      inputSchema: {
        widgetId: z.string().describe('To-do widget id'),
        itemId: z.number().describe('Item id to delete')
      }
    }, async ({ widgetId, itemId }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'to-do-list') {
        return errorResult(`Widget "${widgetId}" is not a to-do list.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = JSON.parse((await storage.getText('todo')) || '{"items":[],"nextItemId":1}');
      const before = (data.items as Array<{ id: number }>).length;
      data.items = (data.items as Array<{ id: number }>).filter(i => i.id !== itemId);
      if (data.items.length === before) {
        return errorResult(`Item ${itemId} not found.`);
      }
      await setWidgetTextWithUndo(widgetId, 'todo', JSON.stringify(data), 'delete to-do item');
      return textResult(`Item #${itemId} deleted.`);
    });

    server.registerTool('freeter_reorder_todo_items', {
      description: 'Reorders the items of a to-do list widget. Pass ALL item ids in the desired order (a permutation of the ids from freeter_read_todo).',
      inputSchema: {
        widgetId: z.string().describe('To-do widget id'),
        itemIds: z.array(z.number()).describe('All item ids in the new order')
      }
    }, async ({ widgetId, itemIds }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'to-do-list') {
        return errorResult(`Widget "${widgetId}" is not a to-do list.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = JSON.parse((await storage.getText('todo')) || '{"items":[],"nextItemId":1}');
      const items = data.items as Array<{ id: number }>;
      const byId = new Map(items.map(i => [i.id, i]));
      if (itemIds.length !== items.length || new Set(itemIds).size !== itemIds.length || itemIds.some(id => !byId.has(id))) {
        return errorResult(`itemIds must be a permutation of the current ${items.length} item ids from freeter_read_todo.`);
      }
      data.items = itemIds.map(id => byId.get(id));
      await setWidgetTextWithUndo(widgetId, 'todo', JSON.stringify(data), 'reorder to-do items');
      return textResult('Items reordered.');
    });

    server.registerTool('freeter_read_snippet', {
      description: 'Reads a code-snippet widget: its code text plus the configured syntax-highlighting language.',
      inputSchema: { widgetId: z.string().describe('Code-snippet widget id (type "code-snippet")') }
    }, async ({ widgetId }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'code-snippet') {
        return errorResult(`Widget "${widgetId}" is not a code snippet. Use freeter_list_widgets to find code-snippet widgets.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const code = await storage.getText('code');
      const language = typeof widget.settings.language === 'string' ? widget.settings.language : 'typescript';
      return textResult({ language, code: code ?? '' });
    });

    server.registerTool('freeter_write_snippet', {
      description: 'Replaces the code text of a code-snippet widget. The code is widget DATA (one undo entry); the optional language is a widget SETTING stored in the app state, so passing it makes a second, separate undo entry ("set snippet language"). There is no tool to run a snippet: only the user can, with the widget\'s Run button, which marks code written over MCP as AI-written and asks before running it until the user edits it. The interpreter setting is user-only.',
      inputSchema: {
        widgetId: z.string().describe('Code-snippet widget id (type "code-snippet")'),
        code: z.string().describe('New code text (replaces the current content)'),
        language: z.enum(snippetLanguages).optional().describe('Syntax-highlighting language (optional; updates the widget setting)')
      }
    }, async ({ widgetId, code, language }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!state || !widget || widget.type !== 'code-snippet') {
        return errorResult(`Widget "${widgetId}" is not a code snippet. Use freeter_list_widgets to find code-snippet widgets.`);
      }
      if (language) {
        updateWidgetInState(state, widgetId, { settings: { language } });
        await writeState(state, 'set snippet language');
      }
      await setWidgetTextWithUndo(widgetId, 'code', code, 'write code snippet', true);
      return textResult(`Snippet updated (${code.length} chars${language ? `, language ${language}` : ''}).`);
    });

    server.registerTool('freeter_read_kanban', {
      description: 'Reads a kanban-board widget: every column (index + name, e.g. "To Do"/"In Progress"/"Done") with its cards in order (card ids included). Use the returned column indices/names and card ids with the other freeter_*_kanban_* tools.',
      inputSchema: { widgetId: z.string().describe('Kanban widget id (type "kanban-board")') }
    }, async ({ widgetId }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'kanban-board') {
        return errorResult(`Widget "${widgetId}" is not a kanban board. Use freeter_list_widgets to find kanban-board widgets.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = parseKanbanData(await storage.getText('kanban'));
      return textResult(readKanbanBoard(kanbanColumnsFromSettings(widget.settings), data));
    });

    server.registerTool('freeter_add_kanban_card', {
      description: 'Adds a card to a column of a kanban-board widget. Columns come from freeter_read_kanban and can be given by 0-based index or by name (e.g. "To Do").',
      inputSchema: {
        widgetId: z.string().describe('Kanban widget id (type "kanban-board")'),
        column: z.union([z.number().int(), z.string()]).describe('Target column: 0-based index or name'),
        title: z.string().describe('Card title'),
        description: z.string().optional().describe('Card description (optional)')
      }
    }, async ({ widgetId, column, title, description }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'kanban-board') {
        return errorResult(`Widget "${widgetId}" is not a kanban board. Use freeter_list_widgets to find kanban-board widgets.`);
      }
      if (!title.trim()) {
        return errorResult('Card title must not be empty.');
      }
      const columns = kanbanColumnsFromSettings(widget.settings);
      const colIdx = resolveKanbanColumn(columns, column);
      if (colIdx === null) {
        return errorResult(`Column "${column}" not found. Available columns: ${columns.map((c, i) => `${i}="${c}"`).join(', ')}.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = parseKanbanData(await storage.getText('kanban'));
      const { cardId } = addKanbanCardToData(data, colIdx, title, description ?? '');
      await setWidgetTextWithUndo(widgetId, 'kanban', JSON.stringify(data), 'add kanban card');
      return textResult(`Added card #${cardId} "${title.trim()}" to column "${columns[colIdx]}".`);
    });

    server.registerTool('freeter_move_kanban_card', {
      description: 'Moves a kanban card to another column (e.g. to "Done" to complete it), optionally at a 0-based position within that column (default: bottom). Get card ids and columns from freeter_read_kanban.',
      inputSchema: {
        widgetId: z.string().describe('Kanban widget id (type "kanban-board")'),
        cardId: z.number().int().describe('Card id from freeter_read_kanban'),
        toColumn: z.union([z.number().int(), z.string()]).describe('Target column: 0-based index or name (e.g. "Done")'),
        position: z.number().int().min(0).optional().describe('0-based position within the target column (clamped; default: end)')
      }
    }, async ({ widgetId, cardId, toColumn, position }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'kanban-board') {
        return errorResult(`Widget "${widgetId}" is not a kanban board. Use freeter_list_widgets to find kanban-board widgets.`);
      }
      const columns = kanbanColumnsFromSettings(widget.settings);
      const colIdx = resolveKanbanColumn(columns, toColumn);
      if (colIdx === null) {
        return errorResult(`Column "${toColumn}" not found. Available columns: ${columns.map((c, i) => `${i}="${c}"`).join(', ')}.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = parseKanbanData(await storage.getText('kanban'));
      const err = moveKanbanCardInData(data, cardId, colIdx, position);
      if (err) {
        return errorResult(`Move failed: ${err}. Use freeter_read_kanban to list cards.`);
      }
      await setWidgetTextWithUndo(widgetId, 'kanban', JSON.stringify(data), 'move kanban card');
      return textResult(`Card #${cardId} moved to column "${columns[colIdx]}".`);
    });

    server.registerTool('freeter_update_kanban_card', {
      description: 'Edits a kanban card\'s title, description and/or color. The board has no per-card done flag — to complete a card, move it to the "Done" column with freeter_move_kanban_card.',
      inputSchema: {
        widgetId: z.string().describe('Kanban widget id (type "kanban-board")'),
        cardId: z.number().int().describe('Card id from freeter_read_kanban'),
        title: z.string().optional().describe('New title (optional)'),
        description: z.string().optional().describe('New description (optional)'),
        color: z.string().optional().describe('New CSS color for the card edge, e.g. "#2ecc71" (optional)')
      }
    }, async ({ widgetId, cardId, title, description, color }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'kanban-board') {
        return errorResult(`Widget "${widgetId}" is not a kanban board. Use freeter_list_widgets to find kanban-board widgets.`);
      }
      if (title === undefined && description === undefined && color === undefined) {
        return errorResult('Pass at least one of title, description or color.');
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = parseKanbanData(await storage.getText('kanban'));
      const err = updateKanbanCardInData(data, cardId, {
        ...(title !== undefined ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(color !== undefined ? { color } : {})
      });
      if (err) {
        return errorResult(`Update failed: ${err}. Use freeter_read_kanban to list cards.`);
      }
      await setWidgetTextWithUndo(widgetId, 'kanban', JSON.stringify(data), 'update kanban card');
      return textResult(`Card #${cardId} updated.`);
    });

    server.registerTool('freeter_read_calendar', {
      description: 'Reads the events of a calendar widget (id, title, date YYYY-MM-DD, description).',
      inputSchema: { widgetId: z.string().describe('Calendar widget id (type "calendar")') }
    }, async ({ widgetId }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'calendar') {
        return errorResult(`Widget "${widgetId}" is not a calendar. Use freeter_list_widgets to find calendar widgets.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = parseCalendarData(await storage.getText('events'));
      return textResult({ events: data.events });
    });

    server.registerTool('freeter_add_calendar_event', {
      description: 'Adds an event to a calendar widget on a given day (all-day; the calendar has no time-of-day field).',
      inputSchema: {
        widgetId: z.string().describe('Calendar widget id (type "calendar")'),
        date: z.string().describe('Event date, YYYY-MM-DD'),
        title: z.string().describe('Event title'),
        description: z.string().optional().describe('Event description (optional)')
      }
    }, async ({ widgetId, date, title, description }) => {
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'calendar') {
        return errorResult(`Widget "${widgetId}" is not a calendar. Use freeter_list_widgets to find calendar widgets.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const data = parseCalendarData(await storage.getText('events'));
      const res = addCalendarEventToData(data, date, title, description ?? '');
      if (typeof res === 'string') {
        return errorResult(`Add event failed: ${res}.`);
      }
      await setWidgetTextWithUndo(widgetId, 'events', JSON.stringify(data), 'add calendar event');
      return textResult(`Added event #${res.eventId} "${title}" on ${date}.`);
    });

    server.registerTool('freeter_read_monitors', {
      description: 'Lists every monitor widget (http-monitor, port-watcher, prometheus-stat, json-stat, grafana-alerts, github-ci, github-prs, alert-inbox) with its location, what it watches and its refresh interval. Live check results are NOT available: those widgets keep their last result only on screen, and this tool makes no network calls. For alert-inbox widgets the received alerts are stored, so their count, unread count and latest entries are included. Credentials are never shown.',
      inputSchema: {}
    }, async () => {
      const state = await readState();
      if (!state) {
        return errorResult('Freeter has no saved state yet.');
      }
      const monitors: object[] = [];
      for (const w of listContentWidgets(state, monitorWidgetTypes)) {
        const widget = getWidget(state, w.id);
        const summary = widget && summarizeMonitorSettings(widget.type, widget.settings);
        if (!summary) {
          continue;
        }
        let lastStatus: object | null = null;
        if (widget.type === 'alert-inbox') {
          try {
            const storage = await widgetDataStorageManager.getObject(widget.id);
            const data = parseAlertInboxData(await storage.getText('alerts'));
            lastStatus = {
              alerts: data.entries.length,
              unread: data.unread,
              latest: data.entries.slice(0, 5).map(e => ({ title: e.title, status: e.status, severity: e.severity, at: e.at })),
            };
          } catch {
            // unreadable widget data: no status
          }
        }
        monitors.push({
          id: w.id, type: w.type, name: w.name, projectName: w.projectName, workflowName: w.workflowName,
          ...summary,
          lastStatus,
        });
      }
      return textResult({
        note: 'Configuration only: monitor widgets do not save their last check result, so lastStatus is null except for alert-inbox widgets (stored alerts).',
        monitors,
      });
    });

    // ---- Action tools (Phase 3): opt-in via Settings > AI "Allow AI to trigger
    // actions", checked against the saved state on every call. They act only on
    // what a widget already has saved: no tool takes a URL, command or header.

    server.registerTool('freeter_trigger_webhook', {
      description: 'Fires a webhook-button widget exactly as configured in Freeter (its saved URL, method and body), like clicking it. Returns the HTTP status only. Requires the user to enable "Allow AI to trigger actions" in Settings > AI.',
      inputSchema: { widgetId: z.string().describe('Webhook-button widget id (type "webhook-button")') }
    }, async ({ widgetId }) => {
      const tool = 'freeter_trigger_webhook';
      const state = await readStateForAction(tool, widgetId);
      if (!state) {
        return errorResult(actionsOffMessage);
      }
      const widget = getWidget(state, widgetId);
      if (!widget || widget.type !== 'webhook-button') {
        logAction(tool, widgetId, 'refused (not a webhook-button)');
        return errorResult(`Widget "${widgetId}" is not a webhook-button. Use freeter_list_widgets to find webhook-button widgets.`);
      }
      const built = buildWebhookRequest(widget.settings, cipherText => safeStorageProvider.decryptString(cipherText));
      if ('error' in built) {
        logAction(tool, widgetId, `refused (${built.error})`);
        const message = built.error === 'decrypt-failed' ? 'A saved setting of this webhook could not be decrypted with the OS keychain; nothing was sent.'
          : built.error === 'invalid-url' ? 'The webhook\'s saved URL is not an http(s) URL; nothing was sent.'
          : 'This webhook has no URL configured; nothing was sent.';
        return errorResult(message);
      }
      // B007: only a URL/body the user set (the body counts only when it is sent)
      const targets = actionTargetValues(widget.type, widget.settings).filter(t => t.field === 'url' || built.request.body !== undefined);
      const refusal = await refuseMcpWrittenTargets(tool, widgetId, widget.type, targets, 'the URL or body');
      if (refusal) {
        return errorResult(refusal);
      }
      const res = await httpRequest(built.request);
      logAction(tool, widgetId, res.ok ? `sent, HTTP ${res.status}` : `failed, HTTP ${res.status}`);
      if (!res.ok) {
        return errorResult(res.status === 0
          ? 'The webhook request failed (network error or timeout).'
          : `The webhook responded HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}.`);
      }
      return textResult(`Webhook fired: HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}.`);
    });

    server.registerTool('freeter_open_link', {
      description: 'Opens the saved URL(s) of a link-opener widget in the default web browser, like clicking it. Pass urlIndex (0-based, over its non-empty URLs) to open only one. Only http(s) URLs are opened. Requires the user to enable "Allow AI to trigger actions" in Settings > AI.',
      inputSchema: {
        widgetId: z.string().describe('Link-opener widget id (type "link-opener")'),
        urlIndex: z.number().int().min(0).optional().describe('0-based index of the one URL to open (default: all)')
      }
    }, async ({ widgetId, urlIndex }) => {
      const tool = 'freeter_open_link';
      const state = await readStateForAction(tool, widgetId);
      if (!state) {
        return errorResult(actionsOffMessage);
      }
      const widget = getWidget(state, widgetId);
      if (!widget || widget.type !== 'link-opener') {
        logAction(tool, widgetId, 'refused (not a link-opener)');
        return errorResult(`Widget "${widgetId}" is not a link-opener. Use freeter_list_widgets to find link-opener widgets.`);
      }
      const sel = selectLinkOpenerUrls(widget.settings, urlIndex);
      if ('error' in sel) {
        logAction(tool, widgetId, `refused (${sel.error})`);
        return errorResult(sel.error === 'bad-index'
          ? `urlIndex ${urlIndex} is out of range: this link-opener has ${sel.count} URL(s) (0-${sel.count - 1}).`
          : 'This link-opener has no URLs configured.');
      }
      if (sel.open.length === 0) {
        logAction(tool, widgetId, `refused (${sel.refused} non-http(s) URL(s))`);
        return errorResult('None of the selected URLs is an http(s) URL; nothing was opened.');
      }
      // B007: refuse the call when any selected URL was written over MCP
      const allUrls = actionTargetValues(widget.type, widget.settings);
      const refusal = await refuseMcpWrittenTargets(tool, widgetId, widget.type, urlIndex !== undefined ? [allUrls[urlIndex]] : allUrls, 'a selected URL');
      if (refusal) {
        return errorResult(refusal);
      }
      // the widget's custom browserPath is deliberately NOT used over MCP: it is
      // spawned with the URL as its argument, and update_widget can write both,
      // so honouring it would let a token holder run any program (see
      // docs/mcp-actions-plan.md). Links always open in the default browser.
      for (const url of sel.open) {
        await openExternalUrl(url);
      }
      logAction(tool, widgetId, `opened ${sel.open.length}${sel.refused ? `, refused ${sel.refused}` : ''}`);
      return textResult(`Opened ${sel.open.length} link(s) in the default browser${sel.refused ? `; skipped ${sel.refused} non-http(s) URL(s)` : ''}.`);
    });

    server.registerTool('freeter_run_commander', {
      description: 'Runs a commander widget\'s saved command-lines exactly like clicking it: each line in its own OS terminal window, in the widget\'s saved working directory. Takes no command, arguments or directory. Requires the user to enable "Allow AI to trigger actions" in Settings > AI AND "Allow AI to run these command-lines" in that widget\'s settings; command-lines or a directory written over MCP are refused until the user edits them. Returns no exit status or output: the commands run detached in a terminal window.',
      inputSchema: { widgetId: z.string().describe('Commander widget id (type "commander")') }
    }, async ({ widgetId }) => {
      const tool = 'freeter_run_commander';
      const state = await readStateForAction(tool, widgetId);
      if (!state) {
        return errorResult(actionsOffMessage);
      }
      const widget = getWidget(state, widgetId);
      if (!widget || widget.type !== 'commander') {
        logAction(tool, widgetId, 'refused (not a commander)');
        return errorResult(`Widget "${widgetId}" is not a commander. Use freeter_list_widgets to find commander widgets.`);
      }
      const cmdLines = commanderCmdLines(widget.settings);
      const count = `${cmdLines.length} command line(s)`;
      if (widget.settings[commanderAllowAiRunKey] !== true) {
        logAction(tool, widgetId, `refused (not opted in, ${count})`);
        return errorResult('This commander widget does not allow AI to run it. The user can enable "Allow AI to run these command-lines" in the widget\'s settings in Freeter. Nothing was run.');
      }
      if (cmdLines.length === 0) {
        logAction(tool, widgetId, 'refused (no command lines)');
        return errorResult('This commander widget has no command-lines configured. Nothing was run.');
      }
      const refusal = await refuseMcpWrittenTargets(tool, widgetId, widget.type, actionTargetValues(widget.type, widget.settings), 'a command-line or the working directory', `, ${count}`);
      if (refusal) {
        return errorResult(refusal);
      }
      const cwd = typeof widget.settings.cwd === 'string' && widget.settings.cwd !== '' ? widget.settings.cwd : undefined;
      try {
        await execCmdLines(cmdLines, cwd);
      } catch (err) {
        logAction(tool, widgetId, `failed (${count})`);
        logToFile('warn', `mcp action ${tool}: launching failed: ${err instanceof Error ? err.message : String(err)}`);
        return errorResult('The command-lines could not be launched (see the Freeter log). Nothing is known to have run.');
      }
      logAction(tool, widgetId, `launched ${count}`);
      // no exit status or output exists: the widget's terminal API spawns each
      // line detached in a terminal window; output stays in that window (it
      // could contain secrets and is not captured)
      return textResult(`Launched ${count} in terminal window(s), exactly as the widget does. No exit status or output is available: the commands run detached in the OS terminal.`);
    });

    server.registerTool('freeter_show_notification', {
      description: `Shows a desktop notification (OS toast) from Freeter. Title max ${maxNotificationTitleChars} chars, body max ${maxNotificationBodyChars} chars (longer text is truncated). Requires the user to enable "Allow AI to trigger actions" in Settings > AI.`,
      inputSchema: {
        title: z.string().max(10_000).describe(`Notification title (max ${maxNotificationTitleChars} chars kept)`),
        body: z.string().max(10_000).describe(`Notification text (max ${maxNotificationBodyChars} chars kept)`)
      }
    }, async ({ title, body }) => {
      const tool = 'freeter_show_notification';
      if (!await readStateForAction(tool)) {
        return errorResult(actionsOffMessage);
      }
      const cleanTitle = cleanNotificationText(title, maxNotificationTitleChars);
      const cleanBody = cleanNotificationText(body, maxNotificationBodyChars);
      if (!cleanTitle && !cleanBody) {
        logAction(tool, undefined, 'refused (empty)');
        return errorResult('Pass a non-empty title or body.');
      }
      showNotification(cleanTitle || 'Freeter', cleanBody);
      logAction(tool, undefined, `shown (title ${cleanTitle.length} chars, body ${cleanBody.length} chars)`);
      return textResult('Notification shown.');
    });

    server.registerTool('freeter_backup_now', {
      description: 'Writes a profile backup now into the backup folder configured in Freeter Settings, as a new timestamped file (freeter-backup-<date>-<time>-mcp.json) that never replaces an existing backup; secrets and the MCP token are left out. Take one before a big change. Works even when "Allow AI to trigger actions" is off, since it only adds a file to the user\'s own backup folder; at most one per minute.',
      inputSchema: {}
    }, async () => {
      const tool = 'freeter_backup_now';
      const waitSecs = Math.ceil((lastMcpBackupAt + mcpBackupMinIntervalMs - Date.now()) / 1000);
      if (waitSecs > 0) {
        logAction(tool, undefined, 'refused (rate limit)');
        return errorResult(`A backup was written less than a minute ago. Try again in ${waitSecs} s.`);
      }
      const res = await backupNow({ distinctName: true });
      if (res.written) {
        lastMcpBackupAt = Date.now();
      }
      if (!res.written) {
        logAction(tool, undefined, `failed (${res.reason})`);
        return errorResult(res.reason === 'no-folder'
          ? 'No backup folder is configured. The user can set one in Freeter Settings > Backup.'
          : res.reason === 'no-state' ? 'Freeter has no saved state to back up yet.'
          : 'The backup could not be written (see the Freeter log).');
      }
      logAction(tool, undefined, `written ${res.fileName}`);
      return textResult(`Backup written: ${res.fileName}`);
    });

    // MCP resources: notes and to-do lists browsable/subscribable without tool calls
    server.registerResource('freeter-note', new ResourceTemplate('freeter://note/{widgetId}', {
      list: async () => {
        const state = await readState();
        if (!state) {
          return { resources: [] };
        }
        return {
          resources: listContentWidgets(state, ['note']).map(w => ({
            uri: `freeter://note/${w.id}`,
            name: `${w.projectName} / ${w.workflowName} / ${w.name}`,
            mimeType: 'text/markdown'
          }))
        };
      }
    }), {
      title: 'Freeter notes',
      description: 'Text/markdown content of note widgets across all projects',
      mimeType: 'text/markdown'
    }, async (uri, variables) => {
      const widgetId = String(Array.isArray(variables.widgetId) ? variables.widgetId[0] : variables.widgetId ?? '');
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'note') {
        throw new Error(`Widget "${widgetId}" is not a note widget.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const text = await storage.getText('note');
      return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: text ?? '' }] };
    });

    server.registerResource('freeter-todo', new ResourceTemplate('freeter://todo/{widgetId}', {
      list: async () => {
        const state = await readState();
        if (!state) {
          return { resources: [] };
        }
        return {
          resources: listContentWidgets(state, ['to-do-list']).map(w => ({
            uri: `freeter://todo/${w.id}`,
            name: `${w.projectName} / ${w.workflowName} / ${w.name}`,
            mimeType: 'application/json'
          }))
        };
      }
    }), {
      title: 'Freeter to-do lists',
      description: 'Items of to-do list widgets across all projects, as JSON',
      mimeType: 'application/json'
    }, async (uri, variables) => {
      const widgetId = String(Array.isArray(variables.widgetId) ? variables.widgetId[0] : variables.widgetId ?? '');
      const state = await readState();
      const widget = state && getWidget(state, widgetId);
      if (!widget || widget.type !== 'to-do-list') {
        throw new Error(`Widget "${widgetId}" is not a to-do list widget.`);
      }
      const storage = await widgetDataStorageManager.getObject(widgetId);
      const raw = await storage.getText('todo');
      let data: unknown = { items: [], nextItemId: 1 };
      try {
        if (raw) {
          data = JSON.parse(raw);
        }
      } catch {
        // unreadable data: expose the empty default
      }
      return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] };
    });

    return server;
  }

  return {
    start(config: McpServerConfig): void {
      this.stop();
      appliedAllowActions = config.allowActions === true;
      if (!appliedAllowActions) {
        void persistActionsOff();
      }
      if (!config.enabled || !config.token) {
        return;
      }
      httpServer = http.createServer(async (req, res) => {
        // every JSON / SSE response says it is UTF-8 (ours and the SDK transport's)
        forceUtf8Charset(res);
        try {
          // webhook ingest route: path token is the auth (no bearer header)
          const ingestMatch = /^\/ingest\/([^/?#]+)$/.exec(req.url ?? '');
          if (ingestMatch) {
            let token = ingestMatch[1];
            try {
              token = decodeURIComponent(token);
            } catch {
              // malformed percent-encoding: match against the raw segment
            }
            await handleIngestRequest(req, res, token);
            return;
          }
          if (req.url !== '/mcp') {
            res.writeHead(404).end();
            return;
          }
          const auth = req.headers.authorization ?? '';
          if (auth !== `Bearer ${config.token}`) {
            res.writeHead(401, { 'Content-Type': 'application/json' })
              .end(JSON.stringify({ error: 'Unauthorized: send Authorization: Bearer <token> (see Freeter Settings > AI / MCP)' }));
            return;
          }
          // stateless: fresh server+transport per request
          const server = buildMcpServer();
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined
          });
          res.on('close', () => {
            transport.close();
            server.close();
          });
          await server.connect(transport);
          await transport.handleRequest(req, res);
        } catch (err) {
          logToFile('error', `mcp request failed: ${err instanceof Error ? err.message : String(err)}`);
          if (!res.headersSent) {
            res.writeHead(500).end();
          }
        }
      });
      const bindHost = config.allowExternal ? '0.0.0.0' : '127.0.0.1';
      httpServer.listen(config.port, bindHost, () => {
        logToFile('info', `mcp server listening on ${bindHost}:${config.port}`);
      });
      httpServer.on('error', err => {
        logToFile('error', `mcp server error: ${err.message}`);
      });
    },
    stop(): void {
      if (httpServer) {
        httpServer.close();
        // close() alone keeps idle keep-alive connections open, which would go on being
        // served by this (stopped, possibly differently configured) server
        httpServer.closeAllConnections();
        httpServer = null;
        logToFile('info', 'mcp server stopped');
      }
    },
    /**
     * Code Snippet "Run" (T017): whether this exact code of the widget was
     * written over MCP and not changed in Freeter since. Works whether or not
     * the server is running (the record is in the main DataStorage).
     */
    isSnippetCodeWrittenByMcp(widgetId: string, code: string): Promise<boolean> {
      return locked(async () => isMcpWrittenSnippetCode(actionTargets, widgetId, code));
    }
  }
}
