/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { app, protocol } from 'electron';

export interface ProtocolRegistration {
  scheme: string;
  privileges: Electron.CustomScheme['privileges'];
  handler: (request: Request) => (Response) | (Promise<Response>);
}

/** Privileges of the app's own freeter-file:// scheme */
export const appFileSchemePrivileges: Electron.CustomScheme['privileges'] = {
  standard: true,
  secure: true,
  supportFetchAPI: true,
  stream: true
};

/**
 * Registers all custom protocols of the app.
 * `protocol.registerSchemesAsPrivileged()` can be called only once, so every
 * scheme must be passed in this one call.
 *
 * Should be called **before `app` is ready**
 */
export function registerProtocols(registrations: ProtocolRegistration[]): void {
  protocol.registerSchemesAsPrivileged(registrations.map(({ scheme, privileges }) => ({ scheme, privileges })));
  app.whenReady().then(() => {
    for (const { scheme, handler } of registrations) {
      protocol.handle(scheme, handler);
    }
  });
}
