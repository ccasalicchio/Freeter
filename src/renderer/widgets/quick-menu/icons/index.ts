/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import commandSvg from './command.svg';
import linkSvg from './link.svg';
import searchSvg from './search.svg';
import openSvg from './open.svg';
import widgetSvg from './widget.svg';

export const kindIcons = {
  command: commandSvg,
  link: linkSvg,
  search: searchSvg,
  open: openSvg,
} as const;

export {
  widgetSvg
}
