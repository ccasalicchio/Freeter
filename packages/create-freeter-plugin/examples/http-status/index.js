/*
 * Sample Freeter plugin: shows the reply of a URL, fetched through Freeter's
 * http broker (freeterPlugin.http.request), styled with the app's theme.
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

(function () {
  'use strict';
  var api = window.freeterPlugin;
  var settings = { url: '', refreshMinutes: 0 };
  var timer = null;

  var root = document.getElementById('root');
  root.style.cssText = 'display:flex;flex-direction:column;gap:6px;height:100%;box-sizing:border-box;padding:8px;'
    + 'background:var(--freeter-component-background);color:var(--freeter-text)';
  var status = document.createElement('div');
  status.setAttribute('data-testid', 'http-status');
  status.style.cssText = 'font-weight:600;color:var(--freeter-accent)';
  var body = document.createElement('pre');
  body.setAttribute('data-testid', 'http-body');
  body.style.cssText = 'margin:0;white-space:pre-wrap;overflow:auto;flex:1;font-family:var(--freeter-font-family)';
  var button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Refresh';
  button.style.cssText = 'align-self:flex-start;background:var(--freeter-button-background);color:var(--freeter-button-color);'
    + 'border:1px solid var(--freeter-component-border)';
  root.appendChild(status);
  root.appendChild(body);
  root.appendChild(button);

  function load() {
    if (!settings.url) {
      status.textContent = 'Set a URL in the widget settings';
      return;
    }
    status.textContent = 'Loading...';
    api.http.request({ url: settings.url, headers: { accept: 'text/plain, application/json' } }).then(function (res) {
      status.textContent = res.status + ' ' + res.statusText;
      body.textContent = (res.body || '').slice(0, 5000);
    }, function (err) {
      status.textContent = 'Refused: ' + err.message;
      body.textContent = '';
    });
  }

  function schedule() {
    if (timer) { clearInterval(timer); timer = null; }
    var min = Number(settings.refreshMinutes);
    if (min > 0) { timer = setInterval(load, Math.max(1, min) * 60000); }
  }

  api.onSettingsChange(function (s) {
    var changed = s.url !== settings.url;
    settings = s;
    schedule();
    if (changed) { load(); }
  });
  api.onThemeChange(function (theme) {
    root.setAttribute('data-color-scheme', theme.colorScheme);
  });
  button.addEventListener('click', load);
})();
