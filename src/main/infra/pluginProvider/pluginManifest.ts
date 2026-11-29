/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { isPluginTypeId, PluginManifest, PluginSettingDecl, PluginSettingType } from '@common/base/plugin';
import { parseHttpManifestBlock, PluginOriginPolicy } from '@/infra/pluginProvider/pluginHttp';

export const maxPackageJsonBytes = 64 * 1024;
export const maxPluginSettings = 20;

const reSemver = /^\d{1,9}\.\d{1,9}\.\d{1,9}(?:-[0-9A-Za-z.-]{1,64})?(?:\+[0-9A-Za-z.-]{1,64})?$/;
/** relative POSIX-style path to a .js file, no `..`/`.` segments, no drive letters or backslashes */
const reMainPath = /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.js$/;
const reSettingKey = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const settingTypes: readonly PluginSettingType[] = ['string', 'number', 'boolean'];

export type ManifestResult = { ok: true; manifest: PluginManifest } | { ok: false; error: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function optString(v: unknown, field: string, maxLen: number): string {
  if (v === undefined) {
    return '';
  }
  if (typeof v !== 'string' || v.length > maxLen) {
    throw new Error(`"${field}" must be a string of at most ${maxLen} characters`);
  }
  return v;
}

function reqString(v: unknown, field: string, maxLen: number): string {
  if (typeof v !== 'string' || v.trim() === '' || v.length > maxLen) {
    throw new Error(`"${field}" must be a non-empty string of at most ${maxLen} characters`);
  }
  return v;
}

function optSize(v: unknown, field: string): number {
  if (v === undefined) {
    return 2;
  }
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 12) {
    throw new Error(`"${field}" must be an integer from 1 to 12`);
  }
  return v;
}

/** main must be a plain relative path to a .js file inside the plugin directory */
export function isSafeMainPath(main: string): boolean {
  if (main.length > 200 || !reMainPath.test(main)) {
    return false;
  }
  return main.split('/').every(seg => seg !== '.' && seg !== '..' && !seg.startsWith('.'));
}

function parseSettings(v: unknown): PluginSettingDecl[] {
  if (v === undefined) {
    return [];
  }
  if (!Array.isArray(v) || v.length > maxPluginSettings) {
    throw new Error(`"freeterWidget.settings" must be an array of at most ${maxPluginSettings} entries`);
  }
  const seen = new Set<string>();
  return v.map((s, i) => {
    const at = `freeterWidget.settings[${i}]`;
    if (!isPlainObject(s)) {
      throw new Error(`"${at}" must be an object`);
    }
    if (typeof s.key !== 'string' || !reSettingKey.test(s.key)) {
      throw new Error(`"${at}.key" must be an identifier (letters, digits, _; at most 40)`);
    }
    if (seen.has(s.key)) {
      throw new Error(`"${at}.key" "${s.key}" is declared twice`);
    }
    seen.add(s.key);
    const label = reqString(s.label, `${at}.label`, 80);
    if (typeof s.type !== 'string' || !settingTypes.includes(s.type as PluginSettingType)) {
      throw new Error(`"${at}.type" must be one of ${settingTypes.join(', ')}`);
    }
    const type = s.type as PluginSettingType;
    let def: string | number | boolean;
    if (s.default === undefined) {
      def = type === 'string' ? '' : type === 'number' ? 0 : false;
    } else if (type === 'string' && typeof s.default === 'string' && s.default.length <= 1000) {
      def = s.default;
    } else if (type === 'number' && typeof s.default === 'number' && Number.isFinite(s.default)) {
      def = s.default;
    } else if (type === 'boolean' && typeof s.default === 'boolean') {
      def = s.default;
    } else {
      throw new Error(`"${at}.default" must be a ${type}`);
    }
    return { key: s.key, label, type, default: def };
  });
}

/**
 * Strictly validates a plugin's package.json text. Pure: no file access (the
 * provider checks that `main` resolves inside the plugin directory). The
 * origin policy is passed in (never read from the environment here).
 */
export function parsePluginManifest(pkgText: string, originPolicy: PluginOriginPolicy = {}): ManifestResult {
  if (pkgText.length > maxPackageJsonBytes) {
    return { ok: false, error: 'package.json is too large' };
  }
  let pkg: unknown;
  try {
    pkg = JSON.parse(pkgText);
  } catch {
    return { ok: false, error: 'package.json is not valid JSON' };
  }
  if (!isPlainObject(pkg)) {
    return { ok: false, error: 'package.json must be a JSON object' };
  }
  if (pkg.freeterPlugin !== true) {
    return { ok: false, error: '"freeterPlugin" must be true' };
  }
  try {
    const name = reqString(pkg.name, 'name', 214);
    if (typeof pkg.version !== 'string' || !reSemver.test(pkg.version)) {
      throw new Error('"version" must be a semantic version (e.g. 1.0.0)');
    }
    const description = optString(pkg.description, 'description', 500);
    const main = pkg.main === undefined ? 'index.js' : pkg.main;
    if (typeof main !== 'string' || !isSafeMainPath(main)) {
      throw new Error('"main" must be a relative path to a .js file inside the plugin directory');
    }
    const w = pkg.freeterWidget;
    if (!isPlainObject(w)) {
      throw new Error('"freeterWidget" must be an object');
    }
    if (!isPluginTypeId(w.typeId)) {
      throw new Error('"freeterWidget.typeId" must be a lowercase reverse-domain id such as "com.example.my-widget"');
    }
    return {
      ok: true,
      manifest: {
        name,
        version: pkg.version,
        description,
        typeId: w.typeId,
        widgetName: reqString(w.name, 'freeterWidget.name', 60),
        widgetDescription: optString(w.description, 'freeterWidget.description', 500),
        minW: optSize(w.minW, 'freeterWidget.minW'),
        minH: optSize(w.minH, 'freeterWidget.minH'),
        main,
        settings: parseSettings(w.settings),
        httpAllowedOrigins: parseHttpManifestBlock(w.http, originPolicy),
      }
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
