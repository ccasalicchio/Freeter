/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { isPluginPermissionRequester, parsePluginFrameUrl, pluginSchemePrivileges, shouldAllowSubframeNavigation, SubframeNavigation } from '@/infra/pluginProvider/pluginSecurity';
import { pluginFrameUrl } from '@common/base/plugin';

const frameUrl = pluginFrameUrl('com.example.widget', 'a'.repeat(64));

function nav(overrides: Partial<SubframeNavigation>): SubframeNavigation {
  return { url: frameUrl, isMainFrame: false, frameUrl: 'about:blank', ancestorUrls: [], isChildOfMainFrame: true, initiatedByMainFrame: true, ...overrides };
}

describe('pluginSchemePrivileges', () => {
  it('should not grant fetch, CORS, CSP bypass, service workers or streaming', () => {
    expect(pluginSchemePrivileges).toEqual({ standard: true, secure: true });
  })
})

describe('parsePluginFrameUrl()', () => {
  it('should return the typeId of a frame URL', () => {
    expect(parsePluginFrameUrl(frameUrl)).toBe('com.example.widget');
  })

  it('should refuse other paths, schemes, ids and URL tricks', () => {
    for (const url of [
      'freeter-plugin://com.example.widget/index.js',
      'freeter-plugin://com.example.widget/../frame.html/x',
      'freeter-plugin://widget/frame.html',
      'freeter-plugin://user:pw@com.example.widget/frame.html',
      'freeter-plugin://com.example.widget:8080/frame.html',
      'freeter-file://freeter-app/index.html',
      'https://com.example.widget/frame.html',
      'not a url',
    ]) {
      expect(parsePluginFrameUrl(url)).toBeUndefined();
    }
  })
})

describe('shouldAllowSubframeNavigation()', () => {
  it('should allow the app page to load a plugin frame into a direct child frame', () => {
    expect(shouldAllowSubframeNavigation(nav({}))).toBe(true);
    // the host reloading a re-approved version
    expect(shouldAllowSubframeNavigation(nav({ frameUrl, url: pluginFrameUrl('com.example.widget', 'b'.repeat(64)) }))).toBe(true);
  })

  it('should block a plugin frame navigating itself, to a remote page or another plugin', () => {
    expect(shouldAllowSubframeNavigation(nav({ frameUrl, url: 'https://evil.example/?d=secret', initiatedByMainFrame: false }))).toBe(false);
    expect(shouldAllowSubframeNavigation(nav({ frameUrl, url: pluginFrameUrl('com.other.plugin', 'c'.repeat(64)), initiatedByMainFrame: false }))).toBe(false);
    expect(shouldAllowSubframeNavigation(nav({ frameUrl, url: 'freeter-file://freeter-app/index.html' }))).toBe(false);
  })

  it('should block any navigation of frames nested in a plugin frame', () => {
    expect(shouldAllowSubframeNavigation(nav({ url: 'https://evil.example', ancestorUrls: [frameUrl], isChildOfMainFrame: false, initiatedByMainFrame: false }))).toBe(false);
    expect(shouldAllowSubframeNavigation(nav({ url: frameUrl, ancestorUrls: [frameUrl], isChildOfMainFrame: false }))).toBe(false);
  })

  it('should leave main-frame and unrelated subframe navigations alone', () => {
    expect(shouldAllowSubframeNavigation(nav({ isMainFrame: true, url: 'https://x.example' }))).toBe(true);
    expect(shouldAllowSubframeNavigation(nav({ url: 'https://grafana.example/d-solo/x', frameUrl: 'https://grafana.example/', initiatedByMainFrame: false, isChildOfMainFrame: false }))).toBe(true);
  })
})

describe('isPluginPermissionRequester()', () => {
  it('should flag plugin frame URLs and opaque origins', () => {
    expect(isPluginPermissionRequester(frameUrl)).toBe(true);
    expect(isPluginPermissionRequester('FREETER-PLUGIN://com.example.widget/frame.html')).toBe(true);
    expect(isPluginPermissionRequester(undefined, 'null')).toBe(true);
    expect(isPluginPermissionRequester('freeter-file://freeter-app/index.html', 'freeter-file://freeter-app')).toBe(false);
    expect(isPluginPermissionRequester(undefined)).toBe(false);
  })
})
