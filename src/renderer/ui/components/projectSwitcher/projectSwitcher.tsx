/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ProjectSwitcherViewModelHook } from '@/ui/components/projectSwitcher/projectSwitcherViewModel';
import clsx from 'clsx';
import styles from './projectSwitcher.module.scss';
import { SvgIcon } from '@/ui/components/basic/svgIcon';
import { getGlyphSvg } from '@/ui/assets/images/glyphs';
import { resolveImageSrc } from '@/base/imageSrc';

type Deps = {
  useProjectSwitcherViewModel: ProjectSwitcherViewModelHook
}

export type ProjectSwitcherProps = React.PropsWithChildren<React.DetailedHTMLProps<React.HTMLAttributes<HTMLSelectElement>, HTMLSelectElement>>;

export function createProjectSwitcherComponent({
  useProjectSwitcherViewModel
}: Deps) {
  function ProjectSwitcher({
    className
  }: ProjectSwitcherProps) {
    const {
      currentProjectId,
      projects,
      noProjects,
      handleChange,
      handleContextMenu,
    } = useProjectSwitcherViewModel();

    const currentSettings = projects.find(p => p.id === currentProjectId)?.settings;
    const currentIcon = currentSettings?.icon;
    const currentGlyphSvg = currentIcon && !currentIcon.image ? getGlyphSvg(currentIcon.glyph) : undefined;
    // local logo paths (absolute or root-folder-relative) are served via the app protocol
    const iconImageSrc = resolveImageSrc(currentIcon?.image || '', currentSettings?.rootFolder);

    return (<>
      {iconImageSrc && (
        <img src={iconImageSrc} alt='' className={styles['project-icon']} />
      )}
      {currentGlyphSvg && (
        <SvgIcon
          svg={currentGlyphSvg}
          className={styles['project-icon']}
          style={currentIcon?.color ? { color: currentIcon.color, fill: currentIcon.color } : undefined}
        />
      )}
      <select
        value={currentProjectId}
        className={clsx(styles['project-switcher'], className)}
        disabled={noProjects}
        onChange={handleChange}
        onContextMenu={handleContextMenu}
      >
        {
          noProjects
          ? <option>No projects</option>
          : <option value="" disabled={true}>Select Project</option>
        }
        {
          projects.map(project => (
            <option key={project.id} value={project.id}>{project.settings.name}</option>
          ))
        }
      </select>
    </>)
  }

  return ProjectSwitcher;
}
