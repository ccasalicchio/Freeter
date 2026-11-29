/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Message the widget host posts to the plugin frame on every frame load,
 * transferring the MessagePort the plugin API runs over.
 */
export const pluginConnectMessageType = 'freeter-plugin:connect';

/**
 * The plugin-side SDK client: plain ES5-style JS that the main process inlines
 * into every plugin frame before the plugin's own code. It installs a frozen
 * `window.freeterPlugin` (typed in packages/create-freeter-plugin/sdk/freeter-plugin.d.ts).
 *
 * The same text is published as packages/create-freeter-plugin/sdk/freeter-plugin-client.js
 * (a test keeps the two identical). It must not contain backticks or `${`.
 *
 * It also removes the WebRTC globals (best effort, see docs/plugins.md): CSP
 * does not govern WebRTC, so they would be a network channel out of the frame.
 *
 * Theme: the host sends a read-only theme ('theme' event) on connect and on
 * every change; the client sets it as --freeter-* custom properties,
 * color-scheme and font on <html>, and calls onThemeChange listeners.
 */
export const pluginClientSource = String.raw`/*
 * Freeter plugin SDK client (injected by Freeter into every plugin frame).
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */
(function () {
  'use strict';
  var CONNECT = 'freeter-plugin:connect';
  var port = null;
  var nextId = 1;
  var pending = {};
  var queue = [];
  var settingsListeners = [];
  var themeListeners = [];
  var theme = null;

  var rtcNames = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate'];
  try {
    Object.getOwnPropertyNames(window).forEach(function (name) {
      if (/^(webkit)?RTC/.test(name) && rtcNames.indexOf(name) < 0) { rtcNames.push(name); }
    });
  } catch (e) { /* ignore */ }
  rtcNames.forEach(function (name) {
    try { Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false }); } catch (e) { /* ignore */ }
  });

  function applyTheme(t) {
    if (!t || typeof t !== 'object') { return; }
    var style = document.documentElement.style;
    var vars = t.vars && typeof t.vars === 'object' ? t.vars : {};
    Object.keys(vars).forEach(function (k) {
      if (/^[a-z][a-z0-9-]{0,40}$/.test(k) && typeof vars[k] === 'string') { style.setProperty('--freeter-' + k, vars[k]); }
    });
    if (t.colorScheme === 'light' || t.colorScheme === 'dark') {
      style.setProperty('color-scheme', t.colorScheme);
      style.setProperty('--freeter-color-scheme', t.colorScheme);
    }
    if (typeof t.fontFamily === 'string') { style.setProperty('--freeter-font-family', t.fontFamily); }
    if (typeof t.fontSize === 'string') { style.setProperty('--freeter-font-size', t.fontSize); }
    theme = Object.freeze({
      vars: Object.freeze(JSON.parse(JSON.stringify(vars))),
      colorScheme: t.colorScheme === 'dark' ? 'dark' : 'light',
      fontFamily: String(t.fontFamily || ''),
      fontSize: String(t.fontSize || '')
    });
  }

  function emit(listeners, data) {
    listeners.slice().forEach(function (fn) {
      try { fn(data); } catch (e) { setTimeout(function () { throw e; }); }
    });
  }

  function addListener(listeners, fn, name) {
    if (typeof fn !== 'function') { throw new TypeError(name + ' expects a function'); }
    listeners.push(fn);
    return function () {
      var i = listeners.indexOf(fn);
      if (i >= 0) { listeners.splice(i, 1); }
    };
  }

  function onPortMessage(ev) {
    var msg = ev.data;
    if (!msg || typeof msg !== 'object') { return; }
    if (msg.type === 'response') {
      var p = pending[msg.id];
      if (!p) { return; }
      delete pending[msg.id];
      if (msg.ok) { p.resolve(msg.result); } else { p.reject(new Error(String(msg.error))); }
    } else if (msg.type === 'event' && msg.event === 'settings') {
      emit(settingsListeners, msg.data);
    } else if (msg.type === 'event' && msg.event === 'theme') {
      applyTheme(msg.data);
      if (theme) { emit(themeListeners, theme); }
    }
  }

  window.addEventListener('message', function (ev) {
    if (port || ev.source !== window.parent) { return; }
    var data = ev.data;
    if (!data || data.type !== CONNECT || !ev.ports || !ev.ports[0]) { return; }
    port = ev.ports[0];
    port.onmessage = onPortMessage;
    queue.forEach(function (m) { port.postMessage(m); });
    queue = [];
  });

  function call(method, params) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      var msg = { type: 'request', id: id, method: method, params: params };
      if (port) { port.postMessage(msg); } else { queue.push(msg); }
    });
  }

  var api = {
    version: 1,
    getSettings: function () { return call('settings.get', {}); },
    onSettingsChange: function (fn) { return addListener(settingsListeners, fn, 'onSettingsChange'); },
    getTheme: function () { return theme; },
    onThemeChange: function (fn) {
      var off = addListener(themeListeners, fn, 'onThemeChange');
      if (theme) { var t = theme; setTimeout(function () { if (themeListeners.indexOf(fn) >= 0) { fn(t); } }); }
      return off;
    },
    http: Object.freeze({
      request: function (req) { return call('http.request', req && typeof req === 'object' ? req : { url: req }); }
    }),
    storage: Object.freeze({
      get: function (key) { return call('storage.get', { key: key }); },
      set: function (key, value) { return call('storage.set', { key: key, value: value }); },
      remove: function (key) { return call('storage.remove', { key: key }); },
      keys: function () { return call('storage.keys', {}); }
    })
  };

  Object.defineProperty(window, 'freeterPlugin', { value: Object.freeze(api), writable: false, configurable: false });
})();
`;
