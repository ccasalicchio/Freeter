/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ShelfItemProps, useShelfItemViewModel } from '@/ui/components/topBar/shelf/shelfItemViewModel';
import { WidgetComponent } from '@/ui/components/widget';
import { SvgIcon } from '@/ui/components/basic/svgIcon';
import clsx from 'clsx';
import styles from './shelf.module.scss';
import { useRef } from 'react';

type Deps = {
  Widget: WidgetComponent;
}

export function createShelfItemComponent({
  Widget
}: Deps) {
  function Component(props: ShelfItemProps) {
    const shelfItemEl = useRef<HTMLLIElement>(null);
    const {
      widget,
      widgetName,
      widgetIconSvg,
      widgetIconColor,
      isIconOnly,
      env,
      isEditMode,
      // isDragging,
      isDropArea,
      itemWidgetElRectStyle,
      onContextMenuHandler,
      onDragStartHandler,
      onDragEndHandler,
      onDragEnterHandler,
      onDragLeaveHandler,
      onDragOverHandler,
      onDropHandler,
    } = useShelfItemViewModel(shelfItemEl.current, props);

    return (
      <li
        className={clsx(
          styles['shelf-item'],
          // isDragging && styles['is-dragging'],
          isDropArea && styles['is-drop-area'],
          isIconOnly && styles['is-icon-only'],
        )}
        title={isIconOnly ? widgetName : undefined}
        aria-label={isIconOnly ? widgetName : undefined}
        onContextMenu={onContextMenuHandler}
        tabIndex={0}
        ref={shelfItemEl}
      >
        <div
          className={styles['shelf-item-caption']}
          draggable={isEditMode}
          onDragStart={onDragStartHandler}
          onDragEnd={onDragEndHandler}
          onDragEnter={onDragEnterHandler}
          onDragLeave={onDragLeaveHandler}
          onDragOver={onDragOverHandler}
          onDrop={onDropHandler}
        >
          {widgetIconSvg && (
            <SvgIcon
              svg={widgetIconSvg}
              className={styles['shelf-item-icon']}
              style={widgetIconColor ? { color: widgetIconColor, fill: widgetIconColor } : undefined}
            />
          )}
          {!isIconOnly && widgetName}
        </div>
        <div
          className={styles['shelf-item-widget-box']}
          style={itemWidgetElRectStyle}
        >
          <div className={styles['shelf-item-widget']}>
            {widget && <Widget widget={widget} env={env} />}
          </div>
        </div>
      </li>
    )
  }
  return Component;
}

export type ShelfItemComponent = ReturnType<typeof createShelfItemComponent>;
