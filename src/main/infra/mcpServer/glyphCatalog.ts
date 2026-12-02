/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * The icon gallery's built-in glyphs (IcoMoon, Tabler, Bootstrap): a copy of the id/name/set
 * of `glyphs` in src/renderer/ui/assets/images/glyphs/index.ts, which the main
 * process can't import (svg imports). Keep in sync: a test compares them.
 * Phosphor glyphs (`ph-<name>`, `ph-<name>-fill`) come from the
 * virtual:phosphor-names build module instead.
 */
export const builtInGlyphs: readonly { id: string; name: string; set: string }[] = [
  { id: 'bell', name: 'Bell', set: 'IcoMoon' },
  { id: 'book', name: 'Book', set: 'IcoMoon' },
  { id: 'bookmark', name: 'Bookmark', set: 'IcoMoon' },
  { id: 'briefcase', name: 'Briefcase', set: 'IcoMoon' },
  { id: 'bug', name: 'Bug', set: 'IcoMoon' },
  { id: 'calendar', name: 'Calendar', set: 'IcoMoon' },
  { id: 'camera', name: 'Camera', set: 'IcoMoon' },
  { id: 'cart', name: 'Cart', set: 'IcoMoon' },
  { id: 'clock', name: 'Clock', set: 'IcoMoon' },
  { id: 'cloud', name: 'Cloud', set: 'IcoMoon' },
  { id: 'cog', name: 'Cog', set: 'IcoMoon' },
  { id: 'database', name: 'Database', set: 'IcoMoon' },
  { id: 'fire', name: 'Fire', set: 'IcoMoon' },
  { id: 'flag', name: 'Flag', set: 'IcoMoon' },
  { id: 'folder', name: 'Folder', set: 'IcoMoon' },
  { id: 'gift', name: 'Gift', set: 'IcoMoon' },
  { id: 'heart', name: 'Heart', set: 'IcoMoon' },
  { id: 'home', name: 'Home', set: 'IcoMoon' },
  { id: 'key', name: 'Key', set: 'IcoMoon' },
  { id: 'link', name: 'Link', set: 'IcoMoon' },
  { id: 'lock', name: 'Lock', set: 'IcoMoon' },
  { id: 'map', name: 'Map', set: 'IcoMoon' },
  { id: 'music', name: 'Music', set: 'IcoMoon' },
  { id: 'pencil', name: 'Pencil', set: 'IcoMoon' },
  { id: 'phone', name: 'Phone', set: 'IcoMoon' },
  { id: 'rocket', name: 'Rocket', set: 'IcoMoon' },
  { id: 'shield', name: 'Shield', set: 'IcoMoon' },
  { id: 'star-full', name: 'Star Full', set: 'IcoMoon' },
  { id: 'terminal', name: 'Terminal', set: 'IcoMoon' },
  { id: 'trophy', name: 'Trophy', set: 'IcoMoon' },
  { id: 'video-camera', name: 'Video Camera', set: 'IcoMoon' },
  { id: 'tb-activity', name: 'Activity', set: 'Tabler' },
  { id: 'tb-alarm', name: 'Alarm', set: 'Tabler' },
  { id: 'tb-album', name: 'Album', set: 'Tabler' },
  { id: 'tb-anchor', name: 'Anchor', set: 'Tabler' },
  { id: 'tb-api', name: 'Api', set: 'Tabler' },
  { id: 'tb-app-window', name: 'App Window', set: 'Tabler' },
  { id: 'tb-archive', name: 'Archive', set: 'Tabler' },
  { id: 'tb-award', name: 'Award', set: 'Tabler' },
  { id: 'tb-battery', name: 'Battery', set: 'Tabler' },
  { id: 'tb-bell', name: 'Bell', set: 'Tabler' },
  { id: 'tb-bluetooth', name: 'Bluetooth', set: 'Tabler' },
  { id: 'tb-bolt', name: 'Bolt', set: 'Tabler' },
  { id: 'tb-book', name: 'Book', set: 'Tabler' },
  { id: 'tb-bookmark', name: 'Bookmark', set: 'Tabler' },
  { id: 'tb-box', name: 'Box', set: 'Tabler' },
  { id: 'tb-brain', name: 'Brain', set: 'Tabler' },
  { id: 'tb-brand-docker', name: 'Brand Docker', set: 'Tabler' },
  { id: 'tb-brand-github', name: 'Brand Github', set: 'Tabler' },
  { id: 'tb-brand-gitlab', name: 'Brand Gitlab', set: 'Tabler' },
  { id: 'tb-briefcase-2', name: 'Briefcase 2', set: 'Tabler' },
  { id: 'tb-briefcase', name: 'Briefcase', set: 'Tabler' },
  { id: 'tb-browser', name: 'Browser', set: 'Tabler' },
  { id: 'tb-brush', name: 'Brush', set: 'Tabler' },
  { id: 'tb-bug', name: 'Bug', set: 'Tabler' },
  { id: 'tb-bulb', name: 'Bulb', set: 'Tabler' },
  { id: 'tb-calculator', name: 'Calculator', set: 'Tabler' },
  { id: 'tb-calendar-time', name: 'Calendar Time', set: 'Tabler' },
  { id: 'tb-calendar', name: 'Calendar', set: 'Tabler' },
  { id: 'tb-camera', name: 'Camera', set: 'Tabler' },
  { id: 'tb-car', name: 'Car', set: 'Tabler' },
  { id: 'tb-cast', name: 'Cast', set: 'Tabler' },
  { id: 'tb-certificate', name: 'Certificate', set: 'Tabler' },
  { id: 'tb-chart-bar', name: 'Chart Bar', set: 'Tabler' },
  { id: 'tb-chart-line', name: 'Chart Line', set: 'Tabler' },
  { id: 'tb-chart-pie', name: 'Chart Pie', set: 'Tabler' },
  { id: 'tb-checklist', name: 'Checklist', set: 'Tabler' },
  { id: 'tb-clipboard', name: 'Clipboard', set: 'Tabler' },
  { id: 'tb-clock', name: 'Clock', set: 'Tabler' },
  { id: 'tb-cloud-computing', name: 'Cloud Computing', set: 'Tabler' },
  { id: 'tb-cloud', name: 'Cloud', set: 'Tabler' },
  { id: 'tb-code', name: 'Code', set: 'Tabler' },
  { id: 'tb-coffee', name: 'Coffee', set: 'Tabler' },
  { id: 'tb-coin', name: 'Coin', set: 'Tabler' },
  { id: 'tb-compass', name: 'Compass', set: 'Tabler' },
  { id: 'tb-cpu', name: 'Cpu', set: 'Tabler' },
  { id: 'tb-credit-card', name: 'Credit Card', set: 'Tabler' },
  { id: 'tb-crown', name: 'Crown', set: 'Tabler' },
  { id: 'tb-cup', name: 'Cup', set: 'Tabler' },
  { id: 'tb-database', name: 'Database', set: 'Tabler' },
  { id: 'tb-device-desktop', name: 'Device Desktop', set: 'Tabler' },
  { id: 'tb-device-mobile', name: 'Device Mobile', set: 'Tabler' },
  { id: 'tb-device-tv', name: 'Device Tv', set: 'Tabler' },
  { id: 'tb-download', name: 'Download', set: 'Tabler' },
  { id: 'tb-edit', name: 'Edit', set: 'Tabler' },
  { id: 'tb-file-text', name: 'File Text', set: 'Tabler' },
  { id: 'tb-file', name: 'File', set: 'Tabler' },
  { id: 'tb-filter', name: 'Filter', set: 'Tabler' },
  { id: 'tb-fingerprint', name: 'Fingerprint', set: 'Tabler' },
  { id: 'tb-flag', name: 'Flag', set: 'Tabler' },
  { id: 'tb-flame', name: 'Flame', set: 'Tabler' },
  { id: 'tb-flask', name: 'Flask', set: 'Tabler' },
  { id: 'tb-focus', name: 'Focus', set: 'Tabler' },
  { id: 'tb-folder', name: 'Folder', set: 'Tabler' },
  { id: 'tb-gauge', name: 'Gauge', set: 'Tabler' },
  { id: 'tb-gift-card', name: 'Gift Card', set: 'Tabler' },
  { id: 'tb-git-branch', name: 'Git Branch', set: 'Tabler' },
  { id: 'tb-glass', name: 'Glass', set: 'Tabler' },
  { id: 'tb-globe', name: 'Globe', set: 'Tabler' },
  { id: 'tb-hammer', name: 'Hammer', set: 'Tabler' },
  { id: 'tb-headphones', name: 'Headphones', set: 'Tabler' },
  { id: 'tb-heart', name: 'Heart', set: 'Tabler' },
  { id: 'tb-help', name: 'Help', set: 'Tabler' },
  { id: 'tb-hexagon', name: 'Hexagon', set: 'Tabler' },
  { id: 'tb-home', name: 'Home', set: 'Tabler' },
  { id: 'tb-hourglass', name: 'Hourglass', set: 'Tabler' },
  { id: 'tb-id', name: 'Id', set: 'Tabler' },
  { id: 'tb-inbox', name: 'Inbox', set: 'Tabler' },
  { id: 'tb-key', name: 'Key', set: 'Tabler' },
  { id: 'tb-layout', name: 'Layout', set: 'Tabler' },
  { id: 'tb-link', name: 'Link', set: 'Tabler' },
  { id: 'tb-list', name: 'List', set: 'Tabler' },
  { id: 'tb-lock-open', name: 'Lock Open', set: 'Tabler' },
  { id: 'tb-lock', name: 'Lock', set: 'Tabler' },
  { id: 'tb-login', name: 'Login', set: 'Tabler' },
  { id: 'tb-logout', name: 'Logout', set: 'Tabler' },
  { id: 'tb-mail', name: 'Mail', set: 'Tabler' },
  { id: 'tb-man', name: 'Man', set: 'Tabler' },
  { id: 'tb-map-pin', name: 'Map Pin', set: 'Tabler' },
  { id: 'tb-medal', name: 'Medal', set: 'Tabler' },
  { id: 'tb-message', name: 'Message', set: 'Tabler' },
  { id: 'tb-microphone', name: 'Microphone', set: 'Tabler' },
  { id: 'tb-moon', name: 'Moon', set: 'Tabler' },
  { id: 'tb-mouse', name: 'Mouse', set: 'Tabler' },
  { id: 'tb-music', name: 'Music', set: 'Tabler' },
  { id: 'tb-network', name: 'Network', set: 'Tabler' },
  { id: 'tb-news', name: 'News', set: 'Tabler' },
  { id: 'tb-note', name: 'Note', set: 'Tabler' },
  { id: 'tb-notebook', name: 'Notebook', set: 'Tabler' },
  { id: 'tb-package', name: 'Package', set: 'Tabler' },
  { id: 'tb-palette', name: 'Palette', set: 'Tabler' },
  { id: 'tb-paperclip', name: 'Paperclip', set: 'Tabler' },
  { id: 'tb-pencil-plus', name: 'Pencil Plus', set: 'Tabler' },
  { id: 'tb-phone-call', name: 'Phone Call', set: 'Tabler' },
  { id: 'tb-photo', name: 'Photo', set: 'Tabler' },
  { id: 'tb-pin', name: 'Pin', set: 'Tabler' },
  { id: 'tb-pizza', name: 'Pizza', set: 'Tabler' },
  { id: 'tb-plane', name: 'Plane', set: 'Tabler' },
  { id: 'tb-plant', name: 'Plant', set: 'Tabler' },
  { id: 'tb-plug', name: 'Plug', set: 'Tabler' },
  { id: 'tb-printer', name: 'Printer', set: 'Tabler' },
  { id: 'tb-puzzle', name: 'Puzzle', set: 'Tabler' },
  { id: 'tb-radio', name: 'Radio', set: 'Tabler' },
  { id: 'tb-receipt', name: 'Receipt', set: 'Tabler' },
  { id: 'tb-refresh', name: 'Refresh', set: 'Tabler' },
  { id: 'tb-road', name: 'Road', set: 'Tabler' },
  { id: 'tb-robot', name: 'Robot', set: 'Tabler' },
  { id: 'tb-rocket', name: 'Rocket', set: 'Tabler' },
  { id: 'tb-ruler', name: 'Ruler', set: 'Tabler' },
  { id: 'tb-school', name: 'School', set: 'Tabler' },
  { id: 'tb-scissors', name: 'Scissors', set: 'Tabler' },
  { id: 'tb-screen-share', name: 'Screen Share', set: 'Tabler' },
  { id: 'tb-search', name: 'Search', set: 'Tabler' },
  { id: 'tb-send', name: 'Send', set: 'Tabler' },
  { id: 'tb-server', name: 'Server', set: 'Tabler' },
  { id: 'tb-settings', name: 'Settings', set: 'Tabler' },
  { id: 'tb-shield-check', name: 'Shield Check', set: 'Tabler' },
  { id: 'tb-ship', name: 'Ship', set: 'Tabler' },
  { id: 'tb-shopping-bag', name: 'Shopping Bag', set: 'Tabler' },
  { id: 'tb-shopping-cart', name: 'Shopping Cart', set: 'Tabler' },
  { id: 'tb-sitemap', name: 'Sitemap', set: 'Tabler' },
  { id: 'tb-smart-home', name: 'Smart Home', set: 'Tabler' },
  { id: 'tb-snowflake', name: 'Snowflake', set: 'Tabler' },
  { id: 'tb-sofa', name: 'Sofa', set: 'Tabler' },
  { id: 'tb-sparkles', name: 'Sparkles', set: 'Tabler' },
  { id: 'tb-speakerphone', name: 'Speakerphone', set: 'Tabler' },
  { id: 'tb-stack', name: 'Stack', set: 'Tabler' },
  { id: 'tb-stairs', name: 'Stairs', set: 'Tabler' },
  { id: 'tb-star', name: 'Star', set: 'Tabler' },
  { id: 'tb-stethoscope', name: 'Stethoscope', set: 'Tabler' },
  { id: 'tb-sun', name: 'Sun', set: 'Tabler' },
  { id: 'tb-sword', name: 'Sword', set: 'Tabler' },
  { id: 'tb-target', name: 'Target', set: 'Tabler' },
  { id: 'tb-telescope', name: 'Telescope', set: 'Tabler' },
  { id: 'tb-tent', name: 'Tent', set: 'Tabler' },
  { id: 'tb-thermometer', name: 'Thermometer', set: 'Tabler' },
  { id: 'tb-thumb-up', name: 'Thumb Up', set: 'Tabler' },
  { id: 'tb-ticket', name: 'Ticket', set: 'Tabler' },
  { id: 'tb-tie', name: 'Tie', set: 'Tabler' },
  { id: 'tb-tool', name: 'Tool', set: 'Tabler' },
  { id: 'tb-tools', name: 'Tools', set: 'Tabler' },
  { id: 'tb-trash', name: 'Trash', set: 'Tabler' },
  { id: 'tb-tree', name: 'Tree', set: 'Tabler' },
  { id: 'tb-truck', name: 'Truck', set: 'Tabler' },
  { id: 'tb-umbrella', name: 'Umbrella', set: 'Tabler' },
  { id: 'tb-upload', name: 'Upload', set: 'Tabler' },
  { id: 'tb-user', name: 'User', set: 'Tabler' },
  { id: 'tb-users', name: 'Users', set: 'Tabler' },
  { id: 'tb-video-plus', name: 'Video Plus', set: 'Tabler' },
  { id: 'tb-video', name: 'Video', set: 'Tabler' },
  { id: 'tb-wallet', name: 'Wallet', set: 'Tabler' },
  { id: 'tb-wand', name: 'Wand', set: 'Tabler' },
  { id: 'tb-wifi', name: 'Wifi', set: 'Tabler' },
  { id: 'tb-wind', name: 'Wind', set: 'Tabler' },
  { id: 'tb-windmill', name: 'Windmill', set: 'Tabler' },
  { id: 'tb-world', name: 'World', set: 'Tabler' },
  { id: 'tb-zoom-in', name: 'Zoom In', set: 'Tabler' },
  { id: 'bs-bar-chart-fill', name: 'Bar Chart Fill', set: 'Bootstrap' },
  { id: 'bs-bell-fill', name: 'Bell Fill', set: 'Bootstrap' },
  { id: 'bs-book-fill', name: 'Book Fill', set: 'Bootstrap' },
  { id: 'bs-bookmark-fill', name: 'Bookmark Fill', set: 'Bootstrap' },
  { id: 'bs-briefcase-fill', name: 'Briefcase Fill', set: 'Bootstrap' },
  { id: 'bs-bug-fill', name: 'Bug Fill', set: 'Bootstrap' },
  { id: 'bs-calendar-event-fill', name: 'Calendar Event Fill', set: 'Bootstrap' },
  { id: 'bs-camera-fill', name: 'Camera Fill', set: 'Bootstrap' },
  { id: 'bs-cart-fill', name: 'Cart Fill', set: 'Bootstrap' },
  { id: 'bs-clock-fill', name: 'Clock Fill', set: 'Bootstrap' },
  { id: 'bs-cloud-fill', name: 'Cloud Fill', set: 'Bootstrap' },
  { id: 'bs-code-slash', name: 'Code Slash', set: 'Bootstrap' },
  { id: 'bs-database-fill', name: 'Database Fill', set: 'Bootstrap' },
  { id: 'bs-envelope-fill', name: 'Envelope Fill', set: 'Bootstrap' },
  { id: 'bs-film', name: 'Film', set: 'Bootstrap' },
  { id: 'bs-flag-fill', name: 'Flag Fill', set: 'Bootstrap' },
  { id: 'bs-folder-fill', name: 'Folder Fill', set: 'Bootstrap' },
  { id: 'bs-gear-fill', name: 'Gear Fill', set: 'Bootstrap' },
  { id: 'bs-globe', name: 'Globe', set: 'Bootstrap' },
  { id: 'bs-heart-fill', name: 'Heart Fill', set: 'Bootstrap' },
  { id: 'bs-house-fill', name: 'House Fill', set: 'Bootstrap' },
  { id: 'bs-key-fill', name: 'Key Fill', set: 'Bootstrap' },
  { id: 'bs-lightning-fill', name: 'Lightning Fill', set: 'Bootstrap' },
  { id: 'bs-lock-fill', name: 'Lock Fill', set: 'Bootstrap' },
  { id: 'bs-music-note-beamed', name: 'Music Note Beamed', set: 'Bootstrap' },
  { id: 'bs-rocket-takeoff-fill', name: 'Rocket Takeoff Fill', set: 'Bootstrap' },
  { id: 'bs-star-fill', name: 'Star Fill', set: 'Bootstrap' },
  { id: 'bs-trophy-fill', name: 'Trophy Fill', set: 'Bootstrap' },
];

const builtInGlyphIds = new Set(builtInGlyphs.map(g => g.id));
const phosphorIdRe = /^ph-([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/**
 * Whether the icon gallery has a glyph with this id: a built-in id, or
 * `ph-<name>` / `ph-<name>-fill` for a Phosphor icon name.
 */
export function isKnownGlyphId(id: string, phosphorNames: ReadonlySet<string>): boolean {
  if (builtInGlyphIds.has(id)) {
    return true;
  }
  const m = phosphorIdRe.exec(id);
  if (!m) {
    return false;
  }
  return phosphorNames.has(m[1]) || (m[1].endsWith('-fill') && phosphorNames.has(m[1].slice(0, -'-fill'.length)));
}

/**
 * Settings key holding a glyph id (link-opener, app-launcher, webhook-button
 * use `glyph`). Returns an error message when a non-empty value isn't a known
 * glyph id, else undefined. Values already stored are not checked.
 */
export function glyphSettingError(settings: Record<string, unknown> | undefined, phosphorNames: ReadonlySet<string>): string | undefined {
  const value = settings?.glyph;
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string' || !isKnownGlyphId(value, phosphorNames)) {
    return `"${String(value)}" is not a glyph of the icon gallery. Valid ids: the built-in ids from freeter_list_glyphs (e.g. "link", "rocket", "tb-bolt"), or "ph-<name>" / "ph-<name>-fill" for Phosphor icons (search them with freeter_list_glyphs).`;
  }
  return undefined;
}

/**
 * Glyphs matching a query (case-insensitive, in the id or name; all when
 * empty), built-ins first, at most `limit`. Phosphor glyphs are listed with
 * their regular id; `ph-<name>-fill` is the filled variant of each.
 */
export function searchGlyphs(query: string, phosphorNames: readonly string[], limit = 200) {
  const q = query.trim().toLowerCase();
  const matches = (s: string) => q === '' || s.toLowerCase().includes(q);
  const builtIn = builtInGlyphs.filter(g => matches(g.id) || matches(g.name));
  const phosphor = phosphorNames.filter(n => matches(n)).map(n => ({ id: `ph-${n}`, name: n, set: 'Phosphor' }));
  const all = [...builtIn, ...phosphor];
  return {
    total: all.length,
    glyphs: all.slice(0, limit),
    note: 'Phosphor glyphs also come filled: add -fill to the id (e.g. ph-rocket-fill).',
  };
}
