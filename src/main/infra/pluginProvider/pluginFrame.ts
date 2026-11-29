/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createHash } from 'node:crypto';
import { pluginClientSource } from '@common/base/pluginClient';

export interface PluginFrame {
  html: string;
  /** Content-Security-Policy of the frame document (sent as a response header) */
  csp: string;
}

/**
 * Makes JS text safe to inline in a <script> element: the HTML parser ends a
 * script at `</script` and treats `<!--` specially, so both are broken up.
 * Inside JS string/regex literals and comments the escaped forms mean the same.
 */
export function escapeInlineScript(js: string): string {
  return js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

function sha256Base64(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('base64');
}

/**
 * The frame document a plugin runs in. Only the SDK client and the plugin's
 * bundle may run (CSP script hashes; no eval, no other script); the document
 * cannot fetch, connect, embed, submit forms or load remote images/fonts.
 * The iframe itself is sandboxed by the widget host (allow-scripts only, so
 * the document has an opaque origin), and the main process blocks it from
 * navigating anywhere else.
 */
export function buildPluginFrame(pluginJs: string, title: string): PluginFrame {
  const client = escapeInlineScript(pluginClientSource);
  const plugin = escapeInlineScript(pluginJs);
  const csp = [
    "default-src 'none'",
    `script-src 'sha256-${sha256Base64(client)}' 'sha256-${sha256Base64(plugin)}'`,
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'font-src data:',
    'media-src data: blob:',
    "connect-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
  const safeTitle = title.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
  const html = '<!doctype html>\n'
    + '<html><head><meta charset="utf-8">'
    + `<meta http-equiv="Content-Security-Policy" content="${csp}">`
    + `<title>${safeTitle}</title>`
    + '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:auto;background:transparent;'
    + 'font-family:system-ui,sans-serif;font-size:13px;color-scheme:light dark}</style>'
    + `<script>${client}</script>`
    + '</head><body><div id="root"></div>'
    + `<script>${plugin}</script>`
    + '</body></html>\n';
  return { html, csp };
}
