/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createPluginWidgetType, pluginFrameAllow, pluginFrameSandbox } from '@/ui/components/pluginHost/pluginWidgetType';
import { PluginInfo, PluginManifest, pluginFrameUrl } from '@common/base/plugin';
import { pluginConnectMessageType } from '@common/base/pluginClient';
import { WidgetApi } from '@/base/widgetApi';
import { WidgetReactComponent, SettingsEditorReactComponent } from '@/ui/types/widgetType';
import { WidgetEnv } from '@/base/widget';

const hash = 'ab'.repeat(32);
const manifest: PluginManifest = {
  name: 'freeter-plugin-counter', version: '1.0.0', description: 'desc', typeId: 'io.freeter.example.counter',
  widgetName: 'Counter', widgetDescription: 'Counts', minW: 3, minH: 2, main: 'index.js',
  settings: [{ key: 'label', label: 'Label', type: 'string', default: 'Clicks' }, { key: 'step', label: 'Step', type: 'number', default: 1 }],
  httpAllowedOrigins: [],
};

function info(status: PluginInfo['status']): PluginInfo & { manifest: PluginManifest } {
  return { dir: 'counter', path: '/p/counter', status, manifest, hash };
}

function widgetApiMock() {
  const dataStorage = {
    getJson: jest.fn(async () => 7),
    setJson: jest.fn(async () => undefined),
    remove: jest.fn(async () => undefined),
    getKeys: jest.fn(async () => ['count']),
    getText: jest.fn(), setText: jest.fn(), clear: jest.fn(),
  };
  return { widgetApi: { dataStorage } as unknown as WidgetApi, dataStorage };
}

function renderWidget(status: PluginInfo['status'], env: WidgetEnv = { area: 'shelf', isPreview: false }, settings: Record<string, unknown> = { label: 'Hits', step: 2, extra: 'x' }) {
  const type = createPluginWidgetType(info(status));
  const { Comp } = type.widgetComp as WidgetReactComponent;
  const { widgetApi, dataStorage } = widgetApiMock();
  const utils = render(<Comp id='w1' env={env} settings={settings} widgetApi={widgetApi} sharedState={{} as never} />);
  return { type, widgetApi, dataStorage, ...utils };
}

describe('plugin widget type', () => {
  it('should map the manifest to a widget type that only uses the widget\'s own data storage', () => {
    const type = createPluginWidgetType(info('enabled'));
    expect(type.id).toBe('io.freeter.example.counter');
    expect(type.name).toBe('Counter');
    expect(type.minSize).toEqual({ w: 3, h: 2 });
    expect(type.requiresApi).toEqual(['dataStorage']);
    expect(type.secretSettings).toBeUndefined();
    expect(type.createSettingsState({ label: 'X', other: 1 } as never)).toEqual({ label: 'X', step: 1 });
  })

  it('should render an enabled plugin in a scripts-only sandboxed frame (opaque origin, no same-origin)', () => {
    renderWidget('enabled');
    const frame = screen.getByTestId('plugin-frame') as HTMLIFrameElement;
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(pluginFrameSandbox).toBe('allow-scripts');
    expect(frame.getAttribute('sandbox')).not.toMatch(/allow-same-origin|allow-top-navigation|allow-popups|allow-forms|allow-modals|allow-downloads/);
    expect(frame).toHaveAttribute('src', pluginFrameUrl(manifest.typeId, hash));
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(frame).toHaveAttribute('allow', pluginFrameAllow);
    for (const feature of ['camera', 'microphone', 'geolocation', 'clipboard-read', 'usb', 'serial', 'hid']) {
      expect(pluginFrameAllow).toContain(`${feature} 'none'`);
    }
    expect(frame.title).toBe('Counter');
  })

  it.each(['disabled', 'changed', 'invalid'] as const)('should not create a frame for a %s plugin', (status) => {
    renderWidget(status);
    expect(screen.queryByTestId('plugin-frame')).not.toBeInTheDocument();
    expect(screen.getByText(/Settings > Plugins|invalid/)).toBeInTheDocument();
  })

  it('should not run the plugin in the palette preview', () => {
    renderWidget('enabled', { area: 'shelf', isPreview: true });
    expect(screen.queryByTestId('plugin-frame')).not.toBeInTheDocument();
    expect(screen.getByText('Counts')).toBeInTheDocument();
  })

  it('should hand the frame a fresh port per load, bound to this widget\'s storage, and push its settings', async () => {
    const { dataStorage } = renderWidget('enabled');
    const frame = screen.getByTestId('plugin-frame') as HTMLIFrameElement;
    const win = frame.contentWindow as Window;
    const postMessage = jest.spyOn(win, 'postMessage').mockImplementation(() => undefined);

    fireEvent.load(frame);
    expect(postMessage).toHaveBeenCalledTimes(1);
    const [msg, targetOrigin, transfer] = postMessage.mock.calls[0] as unknown as [unknown, string, MessagePort[]];
    expect(msg).toEqual({ type: pluginConnectMessageType });
    expect(targetOrigin).toBe('*');
    const port = transfer[0];

    const received: unknown[] = [];
    port.onmessage = ev => received.push(ev.data);
    await waitFor(() => expect(received).toContainEqual({ type: 'event', event: 'settings', data: { label: 'Hits', step: 2 } }));

    port.postMessage({ type: 'request', id: 1, method: 'storage.get', params: { key: 'count' } });
    port.postMessage({ type: 'request', id: 2, method: 'storage.get', params: { key: 'count', widgetId: 'other' } });
    await waitFor(() => expect(received).toContainEqual({ type: 'response', id: 1, ok: true, result: 7 }));
    await waitFor(() => expect(received).toContainEqual(expect.objectContaining({ type: 'response', id: 2, ok: false })));
    expect(dataStorage.getJson).toHaveBeenCalledTimes(1);
    expect(dataStorage.getJson).toHaveBeenCalledWith('count');

    // a reload of the frame gets a new port; the old one is closed
    fireEvent.load(frame);
    const port2 = (postMessage.mock.calls[1] as unknown as [unknown, string, MessagePort[]])[2][0];
    expect(port2).not.toBe(port);
    port.close();
    port2.close();
  })

  it('should send the theme on connect and again when the app theme changes', async () => {
    document.documentElement.style.setProperty('--freeter-background', '#181818');
    document.documentElement.style.setProperty('--freeter-primary', '#2488DB');
    renderWidget('enabled');
    const frame = screen.getByTestId('plugin-frame') as HTMLIFrameElement;
    const postMessage = jest.spyOn(frame.contentWindow as Window, 'postMessage').mockImplementation(() => undefined);
    fireEvent.load(frame);
    const port = (postMessage.mock.calls[0] as unknown as [unknown, string, MessagePort[]])[2][0];
    const received: { event?: string; data?: { vars: Record<string, string>; colorScheme: string } }[] = [];
    port.onmessage = ev => received.push(ev.data);
    await waitFor(() => expect(received.map(m => m.event)).toEqual(['theme', 'settings']));
    expect(received[0].data).toMatchObject({ vars: { background: '#181818', accent: '#2488DB' }, colorScheme: 'dark' });

    document.documentElement.style.setProperty('--freeter-background', '#ffffff');
    await waitFor(() => expect(received.filter(m => m.event === 'theme')).toHaveLength(2));
    expect(received[received.length - 1].data).toMatchObject({ vars: { background: '#ffffff' }, colorScheme: 'light' });
    port.close();
    document.documentElement.style.removeProperty('--freeter-background');
    document.documentElement.style.removeProperty('--freeter-primary');
  })

  it('should broker http requests for this plugin\'s typeId only', async () => {
    const httpRequest = jest.fn(async () => ({ ok: true as const, response: { ok: true, status: 200, statusText: 'OK', url: 'https://api.example.com/', headers: {}, body: 'hi' } }));
    const type = createPluginWidgetType(info('enabled'), { httpRequest });
    const { Comp } = type.widgetComp as WidgetReactComponent;
    const { widgetApi } = widgetApiMock();
    render(<Comp id='w1' env={{ area: 'shelf', isPreview: false }} settings={{}} widgetApi={widgetApi} sharedState={{} as never} />);
    const frame = screen.getByTestId('plugin-frame') as HTMLIFrameElement;
    const postMessage = jest.spyOn(frame.contentWindow as Window, 'postMessage').mockImplementation(() => undefined);
    fireEvent.load(frame);
    const port = (postMessage.mock.calls[0] as unknown as [unknown, string, MessagePort[]])[2][0];
    const received: unknown[] = [];
    port.onmessage = ev => received.push(ev.data);
    port.postMessage({ type: 'request', id: 1, method: 'http.request', params: { url: 'https://api.example.com/' } });
    await waitFor(() => expect(received).toContainEqual({ type: 'response', id: 1, ok: true, result: expect.objectContaining({ body: 'hi' }) }));
    expect(httpRequest).toHaveBeenCalledWith('io.freeter.example.counter', { url: 'https://api.example.com/' });
    httpRequest.mockResolvedValueOnce({ ok: false, error: 'url is not on an allowed origin' } as never);
    port.postMessage({ type: 'request', id: 2, method: 'http.request', params: { url: 'https://evil.example/' } });
    await waitFor(() => expect(received).toContainEqual({ type: 'response', id: 2, ok: false, error: 'url is not on an allowed origin' }));
    port.close();
  })

  it('should render a generic editor for the declared settings', () => {
    const type = createPluginWidgetType(info('enabled'));
    const { Comp } = type.settingsEditorComp as SettingsEditorReactComponent;
    const updateSettings = jest.fn();
    render(<Comp settings={{ label: 'Hits', step: 2 }} settingsApi={{ updateSettings } as never} sharedState={{} as never} />);
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Taps' } });
    expect(updateSettings).toHaveBeenLastCalledWith({ label: 'Taps', step: 2 });
    fireEvent.change(screen.getByLabelText('Step'), { target: { value: '5' } });
    expect(updateSettings).toHaveBeenLastCalledWith({ label: 'Hits', step: 5 });
  })
})
