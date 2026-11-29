/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useLayoutEffect, useState } from 'react';
import { ensurePhosphorSymbol, isPhosphorGlyphId, loadPhosphorSymbol } from '@/ui/assets/images/glyphs/phosphor';

export interface SvgIconProps extends Pick<React.SVGProps<SVGSVGElement>, 'className' | 'style'> {
  svg: string;
}

export const SvgIcon = (props: SvgIconProps) => {
  const {svg, ...rest} = props;
  const [version, setVersion] = useState(0);

  // Phosphor glyphs (ph-*) are not part of the sprite built into the bundle: their symbol is
  // added to the document on demand (loading the lazy path-data chunk the first time)
  useLayoutEffect(() => {
    if (!isPhosphorGlyphId(svg)) {
      return undefined;
    }
    const status = ensurePhosphorSymbol(svg);
    if (status === 'injected') {
      setVersion(v => v + 1);
    } else if (status === 'unavailable') {
      let live = true;
      void loadPhosphorSymbol(svg).then(found => live && found && setVersion(v => v + 1));
      return () => { live = false };
    }
    return undefined;
  }, [svg]);

  // the svg-sprite plugin exports bare symbol ids; <use> needs a fragment ref
  const href = svg.startsWith('#') ? svg : `#${svg}`;
  return (
    <svg {...rest}>
      <use key={version} href={href}></use>
    </svg>
  )
}
