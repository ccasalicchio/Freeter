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
 * It also removes the WebRTC constructors (best effort): CSP does not govern
 * WebRTC, so they would be a network channel out of the frame.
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

  ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate'].forEach(function (name) {
    try { Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false }); } catch (e) { /* ignore */ }
  });

  function onPortMessage(ev) {
    var msg = ev.data;
    if (!msg || typeof msg !== 'object') { return; }
    if (msg.type === 'response') {
      var p = pending[msg.id];
      if (!p) { return; }
      delete pending[msg.id];
      if (msg.ok) { p.resolve(msg.result); } else { p.reject(new Error(String(msg.error))); }
    } else if (msg.type === 'event' && msg.event === 'settings') {
      settingsListeners.slice().forEach(function (fn) {
        try { fn(msg.data); } catch (e) { setTimeout(function () { throw e; }); }
      });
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
    onSettingsChange: function (fn) {
      if (typeof fn !== 'function') { throw new TypeError('onSettingsChange expects a function'); }
      settingsListeners.push(fn);
      return function () {
        var i = settingsListeners.indexOf(fn);
        if (i >= 0) { settingsListeners.splice(i, 1); }
      };
    },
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
