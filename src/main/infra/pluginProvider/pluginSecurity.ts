/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { isPluginTypeId, pluginFramePath, schemeFreeterPlugin } from '@common/base/plugin';

/** The freeter-plugin:// scheme gets the least it needs: standard (URL parsing) + secure (no mixed-content block inside the app page). No fetch, CSP bypass, CORS or service workers. */
export const pluginSchemePrivileges = { standard: true, secure: true } as const;

/** The plugin typeId of a well-formed plugin frame URL, otherwise undefined. */
export function parsePluginFrameUrl(url: string): string | undefined {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  if (u.protocol !== `${schemeFreeterPlugin}:` || u.pathname !== pluginFramePath || u.username || u.password || u.port) {
    return undefined;
  }
  return isPluginTypeId(u.hostname) ? u.hostname : undefined;
}

export interface SubframeNavigation {
  url: string;
  isMainFrame: boolean;
  /** the URL the navigating frame shows now (about:blank for a new frame) */
  frameUrl: string;
  /** URLs of the frame's ancestors below the app page (empty for a direct child) */
  ancestorUrls: string[];
  /** the navigating frame is a direct child of the app page */
  isChildOfMainFrame: boolean;
  /** the navigation was started by the app page (or by no frame at all) — not by the frame itself */
  initiatedByMainFrame: boolean;
}

function isPluginUrl(url: string): boolean {
  return url.toLowerCase().startsWith(`${schemeFreeterPlugin}:`);
}

/**
 * Guards navigations that involve plugin frames (to a plugin URL, of a plugin
 * frame, or of any frame nested in one); other subframes (e.g. <webview>
 * guests) are left alone. Such a navigation is allowed only when the app page
 * loads a plugin frame into one of its direct children. So a plugin frame
 * can't navigate itself (to a remote page, or to another plugin's frame, which
 * would then receive this widget's API port), and frames it nests can't go
 * anywhere.
 */
export function shouldAllowSubframeNavigation(nav: SubframeNavigation): boolean {
  if (nav.isMainFrame) {
    return true; // main-frame navigation is handled by will-navigate
  }
  const involvesPlugin = isPluginUrl(nav.url) || isPluginUrl(nav.frameUrl) || nav.ancestorUrls.some(isPluginUrl);
  if (!involvesPlugin) {
    return true;
  }
  return nav.isChildOfMainFrame && nav.initiatedByMainFrame && parsePluginFrameUrl(nav.url) !== undefined;
}

/**
 * Permission requests/checks coming from a plugin frame (its URL, or the
 * opaque "null" origin of the sandboxed document) are always denied.
 */
export function isPluginPermissionRequester(requestingUrl: string | undefined, requestingOrigin?: string): boolean {
  if (requestingOrigin === 'null') {
    return true;
  }
  return typeof requestingUrl === 'string' && isPluginUrl(requestingUrl);
}
