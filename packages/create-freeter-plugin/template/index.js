/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

// My Freeter plugin: shows a greeting set in the widget settings.
//
// This file runs in a sandboxed frame. Use plain DOM APIs (or bundle a UI
// library into this one file). The only API is window.freeterPlugin
// (see ../sdk/freeter-plugin.d.ts).

(function () {
  'use strict';
  var root = document.getElementById('root');
  var el = document.createElement('div');
  el.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;padding:16px;box-sizing:border-box;font-size:16px;text-align:center';
  root.appendChild(el);

  function render(settings) {
    el.textContent = settings.message || 'Hello from my plugin!';
  }

  window.freeterPlugin.onSettingsChange(render);
  window.freeterPlugin.getSettings().then(render);
})();
