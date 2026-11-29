/*
 * Sample Freeter plugin: a click counter.
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

(function () {
  'use strict';
  var api = window.freeterPlugin;
  var settings = { label: 'Clicks', step: 1 };
  var count = 0;

  var root = document.getElementById('root');
  root.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;height:100%';
  var label = document.createElement('div');
  var value = document.createElement('div');
  value.setAttribute('data-testid', 'counter-value');
  value.style.cssText = 'font-size:28px;font-weight:600';
  var button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Add';
  root.appendChild(label);
  root.appendChild(value);
  root.appendChild(button);

  function render() {
    label.textContent = settings.label;
    value.textContent = String(count);
  }

  api.onSettingsChange(function (s) {
    settings = s;
    render();
  });
  api.storage.get('count').then(function (v) {
    count = typeof v === 'number' ? v : 0;
    render();
  });
  button.addEventListener('click', function () {
    count += Number(settings.step) || 1;
    render();
    api.storage.set('count', count);
  });
  render();
})();
