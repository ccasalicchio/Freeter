/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PluginFrame } from '@/infra/pluginProvider/pluginFrame';
import { parsePluginFrameUrl } from '@/infra/pluginProvider/pluginSecurity';

const deniedHeaders = {
  'content-type': 'text/plain; charset=utf-8',
  'content-security-policy': "default-src 'none'",
  'cache-control': 'no-store',
};

/**
 * Handler of freeter-plugin://<typeId>/frame.html. It serves only that one
 * document, and only for an enabled plugin whose code is unchanged since the
 * user approved it (getFrame re-checks on every request).
 */
export function createPluginProtocolHandler(getFrame: (typeId: string) => Promise<PluginFrame | undefined>) {
  return async (req: Request): Promise<Response> => {
    const typeId = parsePluginFrameUrl(req.url);
    if (req.method !== 'GET' || !typeId) {
      return new Response('Not found', { status: 404, headers: deniedHeaders });
    }
    let frame: PluginFrame | undefined;
    try {
      frame = await getFrame(typeId);
    } catch {
      frame = undefined;
    }
    if (!frame) {
      return new Response('This plugin is not enabled.', { status: 403, headers: deniedHeaders });
    }
    return new Response(frame.html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': frame.csp,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      }
    });
  };
}
