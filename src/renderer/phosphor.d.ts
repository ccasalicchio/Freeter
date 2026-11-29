/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

// virtual modules provided by tools/phosphorPlugin.ts
declare module 'virtual:phosphor-meta' {
  const meta: [name: string, tags: string[], categories: string[]][];
  export default meta;
}
declare module 'virtual:phosphor-paths' {
  const paths: Record<string, string>;
  export default paths;
}
