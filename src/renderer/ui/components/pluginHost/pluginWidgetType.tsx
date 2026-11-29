/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { PluginInfo, PluginManifest, pluginFrameUrl } from '@common/base/plugin';
import { pluginConnectMessageType } from '@common/base/pluginClient';
import { PluginHttpRequest, PluginHttpResponse, PluginHttpResult } from '@common/base/pluginHttp';
import { createPluginBridge, PluginBridgeStorage, sanitizePluginSettings } from '@/base/pluginBridge';
import { buildPluginTheme, isSamePluginTheme, PluginTheme } from '@/base/pluginTheme';
import { WidgetType } from '@/base/widgetType';
import { WidgetSettings } from '@/base/widget';
import { ReactComponent, SettingsEditorReactComponentProps, WidgetReactComponentProps } from '@/ui/types/widgetType';
import { SettingBlock } from '@/ui/components/basic/settingsScreen/setting';
import { widgetSvg } from './icons';
import styles from './pluginHost.module.scss';

/**
 * The iframe sandbox of plugin frames: scripts only. Without allow-same-origin
 * the frame document has an opaque origin, so it can't reach the app page
 * (window.parent.freeter, its DOM, storage or cookies), and without the other
 * tokens it can't open popups, navigate the app, submit forms or download.
 */
export const pluginFrameSandbox = 'allow-scripts';

/** Permissions policy of plugin frames: every powerful feature off (main also denies all permission requests from plugin frames). */
export const pluginFrameAllow = [
  'accelerometer', 'autoplay', 'bluetooth', 'camera', 'clipboard-read', 'clipboard-write', 'display-capture',
  'fullscreen', 'gamepad', 'geolocation', 'gyroscope', 'hid', 'idle-detection', 'local-fonts', 'magnetometer',
  'microphone', 'midi', 'payment', 'picture-in-picture', 'publickey-credentials-get', 'screen-wake-lock', 'serial',
  'usb', 'web-share', 'xr-spatial-tracking',
].map(f => `${f} 'none'`).join('; ');

/** The plugin theme as the app page shows it now (computed, so Theme Editor overrides are included). */
export function readAppPluginTheme(): PluginTheme {
  const rootStyle = getComputedStyle(document.documentElement);
  const bodyStyle = getComputedStyle(document.body);
  return buildPluginTheme(key => rootStyle.getPropertyValue(`--freeter-${key}`), bodyStyle.fontFamily, bodyStyle.fontSize);
}

const themeListeners = new Set<() => void>();
let themeObserver: MutationObserver | undefined;
let themeTimer: ReturnType<typeof setTimeout> | undefined;
function notifyThemeListeners() {
  clearTimeout(themeTimer);
  themeTimer = setTimeout(() => themeListeners.forEach(fn => fn()), 50);
}

/**
 * Calls `listener` (debounced) when the app theme may have changed: the app
 * applies themes and overrides as custom properties on <html>'s style.
 */
export function subscribeAppTheme(listener: () => void): () => void {
  themeListeners.add(listener);
  if (!themeObserver && typeof MutationObserver !== 'undefined') {
    themeObserver = new MutationObserver(notifyThemeListeners);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
  }
  return () => {
    themeListeners.delete(listener);
    if (themeListeners.size === 0 && themeObserver) {
      themeObserver.disconnect();
      themeObserver = undefined;
    }
  };
}

export interface PluginFrameProps {
  typeId: string;
  hash: string;
  title: string;
  settings: Record<string, string | number | boolean>;
  storage: PluginBridgeStorage;
  /** the brokered http request of this plugin (absent: http.request is refused) */
  httpRequest?: (request: PluginHttpRequest) => Promise<PluginHttpResponse>;
}

/**
 * Hosts one plugin widget instance: a sandboxed frame plus the API broker. On
 * every frame load a fresh MessageChannel is created for this widget only and
 * its other end is transferred into the frame; the previous port is closed.
 */
export function PluginFrame({ typeId, hash, title, settings, storage, httpRequest }: PluginFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const portRef = useRef<MessagePort | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const themeRef = useRef<PluginTheme | undefined>(undefined);

  const bridge = useMemo(() => createPluginBridge({ storage, getSettings: () => settingsRef.current, httpRequest }), [storage, httpRequest]);

  const onLoad = useCallback(() => {
    const win = frameRef.current?.contentWindow;
    portRef.current?.close();
    portRef.current = null;
    if (!win) {
      return;
    }
    const channel = new MessageChannel();
    const port = channel.port1;
    portRef.current = port;
    port.onmessage = ev => {
      bridge.handleMessage(ev.data).then(res => {
        if (res && portRef.current === port) {
          port.postMessage(res);
        }
      });
    };
    // the frame has an opaque origin, so '*' is the only usable target origin;
    // the message goes to this frame's window only
    win.postMessage({ type: pluginConnectMessageType }, '*', [channel.port2]);
    // the theme first, so the plugin can render once with the right colours
    themeRef.current = readAppPluginTheme();
    port.postMessage({ type: 'event', event: 'theme', data: themeRef.current });
    port.postMessage({ type: 'event', event: 'settings', data: settingsRef.current });
  }, [bridge]);

  useEffect(() => subscribeAppTheme(() => {
    const theme = readAppPluginTheme();
    if (portRef.current && !isSamePluginTheme(themeRef.current, theme)) {
      themeRef.current = theme;
      portRef.current.postMessage({ type: 'event', event: 'theme', data: theme });
    }
  }), []);

  useEffect(() => {
    portRef.current?.postMessage({ type: 'event', event: 'settings', data: settings });
  }, [settings]);

  useEffect(() => () => {
    portRef.current?.close();
    portRef.current = null;
  }, []);

  return (
    <iframe
      ref={frameRef}
      className={styles['frame']}
      title={title}
      sandbox={pluginFrameSandbox}
      allow={pluginFrameAllow}
      referrerPolicy='no-referrer'
      src={pluginFrameUrl(typeId, hash)}
      onLoad={onLoad}
      data-testid='plugin-frame'
    />
  );
}

function placeholderText(info: PluginInfo, name: string): string {
  switch (info.status) {
    case 'changed':
      return `The plugin "${name}" changed since you enabled it. Review it and enable it again in Settings > Plugins.`;
    case 'invalid':
      return `The plugin "${name}" is invalid: ${info.error ?? 'unknown error'}`;
    default:
      return `The plugin "${name}" is disabled. Enable it in Settings > Plugins.`;
  }
}

export interface PluginWidgetTypeDeps {
  /** the plugin http broker in main (PluginProvider.httpRequest) */
  httpRequest?: (typeId: string, request: PluginHttpRequest) => Promise<PluginHttpResult>;
}

/** Builds the widget type of a plugin (also for disabled ones, so their widgets keep their data and show why they don't run). */
export function createPluginWidgetType(info: PluginInfo & { manifest: PluginManifest }, deps: PluginWidgetTypeDeps = {}): WidgetType<WidgetSettings> {
  const { manifest } = info;
  const runnable = info.status === 'enabled' && !!info.hash;
  const brokerRequest = deps.httpRequest;
  // bound to this plugin's typeId here, never taken from the plugin
  const httpRequest = brokerRequest
    ? async (request: PluginHttpRequest): Promise<PluginHttpResponse> => {
      const res = await brokerRequest(manifest.typeId, request);
      if (!res.ok) {
        throw new Error(res.error);
      }
      return res.response;
    }
    : undefined;

  function PluginWidget({ settings, widgetApi, env }: WidgetReactComponentProps) {
    const sanitized = useMemo(() => sanitizePluginSettings(manifest.settings, settings), [settings]);
    const { dataStorage } = widgetApi;
    const storage = useMemo<PluginBridgeStorage>(() => ({
      getJson: key => dataStorage.getJson(key),
      setJson: (key, value) => dataStorage.setJson(key, value),
      remove: key => dataStorage.remove(key),
      getKeys: () => dataStorage.getKeys(),
    }), [dataStorage]);
    if (!runnable || env.isPreview) {
      return <div className={styles['placeholder']}>
        <strong>{manifest.widgetName}</strong>
        <span>{env.isPreview ? (manifest.widgetDescription || 'Plugin widget') : placeholderText(info, manifest.widgetName)}</span>
      </div>;
    }
    return <PluginFrame
      typeId={manifest.typeId} hash={info.hash as string} title={manifest.widgetName}
      settings={sanitized} storage={storage} httpRequest={httpRequest}
    />;
  }

  function PluginSettingsEditor({ settings, settingsApi }: SettingsEditorReactComponentProps) {
    const values = sanitizePluginSettings(manifest.settings, settings);
    if (manifest.settings.length === 0) {
      return <p>{'This plugin has no settings.'}</p>;
    }
    return <>
      {manifest.settings.map(decl => {
        const id = `plugin-setting-${decl.key}`;
        const v = values[decl.key];
        const update = (nv: string | number | boolean) => settingsApi.updateSettings({ ...values, [decl.key]: nv });
        return <SettingBlock key={decl.key} titleForId={id} title={decl.label}>
          {decl.type === 'boolean'
            ? <div><label><input type='checkbox' id={id} checked={v === true} onChange={e => update(e.target.checked)} />{` ${decl.label}`}</label></div>
            : decl.type === 'number'
              ? <input type='number' id={id} value={String(v)} onChange={e => {
                const n = Number.parseFloat(e.target.value);
                update(Number.isFinite(n) ? n : decl.default);
              }} />
              : <input type='text' id={id} value={String(v)} onChange={e => update(e.target.value)} />}
        </SettingBlock>;
      })}
    </>;
  }

  const widgetComp: ReactComponent<WidgetReactComponentProps> = { type: 'react', Comp: memo(PluginWidget) };
  const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps> = { type: 'react', Comp: PluginSettingsEditor };

  return {
    id: manifest.typeId,
    name: manifest.widgetName,
    icon: widgetSvg,
    minSize: { w: manifest.minW, h: manifest.minH },
    description: `${manifest.widgetDescription || manifest.description || 'Plugin widget'} (plugin ${manifest.name} ${manifest.version})`,
    createSettingsState: (s) => sanitizePluginSettings(manifest.settings, s),
    settingsEditorComp,
    widgetComp,
    // the host (not the plugin) uses the widget's own data storage to serve the plugin's storage requests
    requiresApi: ['dataStorage'],
  };
}
