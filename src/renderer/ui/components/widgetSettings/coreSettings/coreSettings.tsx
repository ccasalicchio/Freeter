/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { CoreSettingsProps, useCoreSettingsViewModel } from '@/ui/components/widgetSettings/coreSettings/coreSettingsViewModel';
import { IconPicker } from '@/ui/components/basic/iconPicker/iconPicker';
import { Button, SettingBlock } from '@/widgets/appModules';

export function CoreSettings(props: CoreSettingsProps) {
  const {
    coreSettings,
    updateCoreSettings,
  } = useCoreSettingsViewModel(props);

  return (<>
    <SettingBlock
      titleForId='name'
      title='Name'
    >
      <input id="name" type="text" value={coreSettings.name} onChange={e => updateCoreSettings({
        ...coreSettings,
        name: e.target.value
      })}/>
    </SettingBlock>
    <SettingBlock
      title='Icon (optional)'
      moreInfo='Shown before the name on the Shelf button of the widget.'
    >
      <IconPicker
        glyphId={coreSettings.icon?.glyph ?? ''}
        color={coreSettings.icon?.color ?? ''}
        onSelectGlyph={glyph => updateCoreSettings({
          ...coreSettings,
          icon: { glyph, color: coreSettings.icon?.color ?? '' }
        })}
        onSelectColor={color => updateCoreSettings({
          ...coreSettings,
          icon: { glyph: coreSettings.icon?.glyph ?? '', color }
        })}
      />
      {coreSettings.icon?.glyph && (
        <div>
          <Button caption='Remove Icon' onClick={() => {
            const { icon: _icon, ...rest } = coreSettings;
            updateCoreSettings(rest);
          }} />
        </div>
      )}
    </SettingBlock>
  </>)
}
