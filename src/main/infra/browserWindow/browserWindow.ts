/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { BrowserWindowConstructorOptions, BrowserWindow as ElectronBrowserWindow, app } from 'electron';
import { logToFile } from '@/infra/logger/fileLog';
import { GetWindowStateUseCase } from '@/application/useCases/browserWindow/getWindowState';
import { SetWindowStateUseCase } from '@/application/useCases/browserWindow/setWindowState';
import { shouldAllowSubframeNavigation } from '@/infra/pluginProvider/pluginSecurity';

const minWidth = 1200;
const minHeight = 600;

const defaultWinParams = {
  width: 1200,
  height: 700,
}

// set once, on the first before-quit (not one listener per window)
let isQuittingApp = false;
let quitListenerAdded = false;
function trackAppQuit() {
  if (!quitListenerAdded) {
    quitListenerAdded = true;
    app.on('before-quit', () => {
      isQuittingApp = true;
    });
  }
}

// urls requiring the original user-agent
const reUrlsRequiringOriginalUA: RegExp[] = [
  /^https?:\/\/(?:[a-z0-9-_]*\.)+google.com\/?/i // Google Apps
]

/**
 * BrowserWindow factory
 *
 * Should be called **in `app.whenReady().then(...)`**
 */
export function createRendererWindow(
  preload: string,
  url: string,
  icon: string | undefined,
  uaOriginal: string,
  deps: {
    getWindowStateUseCase: GetWindowStateUseCase,
    setWindowStateUseCase: SetWindowStateUseCase,
  },
  opts: {
    devTools?: boolean,
    /**
     * The primary window hides on close (tray). Other windows (T020) really
     * close, after `beforeClose` (the app-state flush) has settled.
     */
    hideOnClose?: boolean,
    beforeClose?: () => Promise<void>,
  }
): ElectronBrowserWindow {
  const { getWindowStateUseCase, setWindowStateUseCase } = deps;
  const { h, w, x, y, isFull, isMaxi, isMini } = getWindowStateUseCase();
  const setDefaultValues = h < minHeight || w < minWidth;

  const win = new ElectronBrowserWindow({
    ...(setDefaultValues
      ? defaultWinParams
      : {
        width: w,
        height: h,
        x,
        y
      }
    ),
    icon,
    title: 'Freeter 3',
    minWidth,
    minHeight,
    webPreferences: {
      // (SECURITY) Disable access to NodeJS in Renderer
      nodeIntegration: false,
      // (SECURITY) Isolate global objects in preload script
      contextIsolation: true,
      webSecurity: true,
      preload,
      webviewTag: true,
    }
  });
  if (isMaxi) {
    win.maximize();
  }
  if (isFull) {
    win.setFullScreen(true)
  }
  if (isMini) {
    win.minimize();
  }

  function winStateUpdateHandler() {
    const { height, width, x, y } = win.getNormalBounds();
    setWindowStateUseCase({
      x,
      y,
      w: width,
      h: height,
      isFull: win.isFullScreen(),
      isMini: win.isMinimized(),
      isMaxi: win.isMaximized()
    })
  }

  trackAppQuit();
  const hideOnClose = opts.hideOnClose ?? true;
  let beforeCloseDone = false;
  win.on('close', e => {
    if (isQuittingApp) {
      return;
    }
    if (hideOnClose) {
      // Hide, don't close
      win.hide();
      e.preventDefault();
    } else if (opts.beforeClose && !beforeCloseDone) {
      e.preventDefault();
      opts.beforeClose().catch(() => undefined).finally(() => {
        beforeCloseDone = true;
        if (!win.isDestroyed()) {
          win.close();
        }
      });
    }
  });

  win.on('resize', winStateUpdateHandler);
  win.on('move', winStateUpdateHandler);
  win.on('minimize', winStateUpdateHandler);
  win.on('restore', winStateUpdateHandler);
  win.on('maximize', winStateUpdateHandler);
  win.on('unmaximize', winStateUpdateHandler);
  win.on('enter-full-screen', winStateUpdateHandler);
  win.on('leave-full-screen', winStateUpdateHandler);

  // surface renderer failures in the app log (warnings and errors only)
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) {
      logToFile(level >= 3 ? 'error' : 'warn', `renderer console: ${message} (${sourceId}:${line})`);
    }
  });
  win.webContents.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL) => {
    logToFile('error', `renderer did-fail-load ${errorCode} ${errorDescription} url=${validatedURL}`);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    logToFile('error', `render-process-gone: ${details.reason} (exitCode ${details.exitCode})`);
  });
  win.webContents.on('did-finish-load', () => {
    logToFile('info', 'renderer did-finish-load');
  });

  // Defence in depth against WebRTC in plugin frames (docs/plugins.md). The
  // app page itself never uses WebRTC, and webpage widgets are <webview>s with
  // their own WebContents, so they keep the default. The policy is a renderer
  // preference of this WebContents, so it covers the plugin frames (out-of-
  // process subframes of it) too. It stops UDP (STUN, host/srflx candidates,
  // UDP TURN) and hides local IPs; WebRTC over TCP (e.g. TURN over TCP/TLS) to
  // a server stays possible, so it is not a full block.
  win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');

  // prevent leaving the app page (by dragging an image for example)
  win.webContents.on('will-navigate', evt => evt.preventDefault());

  // the only iframes of the app page are sandboxed plugin frames: a frame may
  // only be loaded with a plugin frame URL, by the app page (never navigate
  // itself elsewhere or nest frames); see pluginSecurity
  win.webContents.on('will-frame-navigate', details => {
    if (details.isMainFrame) {
      return;
    }
    const mainFrame = win.webContents.mainFrame;
    const isSameFrame = (f: Electron.WebFrameMain | null | undefined) => !!f && f.processId === mainFrame.processId && f.routingId === mainFrame.routingId;
    const ancestorUrls: string[] = [];
    for (let p = details.frame?.parent; p && !isSameFrame(p); p = p.parent) {
      ancestorUrls.push(p.url);
    }
    const allowed = shouldAllowSubframeNavigation({
      url: details.url,
      isMainFrame: false,
      frameUrl: details.frame?.url ?? '',
      ancestorUrls,
      isChildOfMainFrame: isSameFrame(details.frame?.parent),
      initiatedByMainFrame: details.initiator === null || details.initiator === undefined || isSameFrame(details.initiator),
    });
    if (!allowed) {
      logToFile('warn', `blocked a subframe navigation to ${details.url.slice(0, 200)}`);
      details.preventDefault();
    }
  });

  // set original user-agent for urls requiring it
  win.webContents.on('will-attach-webview', (_, wp, params) => {
    for (const re of reUrlsRequiringOriginalUA) {
      if (params.src.match(re)) {
        params.useragent = uaOriginal;
        break;
      }
    }
  })

  // enable new windows in webview
  win.webContents.on('did-attach-webview', (_, wc) => {
    wc.setWindowOpenHandler((_details) => {
      const { height, width, x, y } = win.getBounds();
      const newW = width - 200;
      const newH = height - 150;
      const newX = x + Math.round((width - newW) / 2)
      const newY = y + Math.round((height - newH) / 2)
      const browserWinOpts: BrowserWindowConstructorOptions = {
        width: newW,
        height: newH,
        x: newX,
        y: newY,
        minimizable: false,
        icon,
        parent: win,
        title: 'Freeter 3',
        webPreferences: {
          session: wc.session
        }
      }
      return {
        action: 'allow',
        outlivesOpener: false,
        overrideBrowserWindowOptions: browserWinOpts
      }
    })
  })

  // and load the index.html of the app.
  win.loadURL(url);
  if (opts.devTools) {
    win.webContents.openDevTools();
  }

  return win;
}
