/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { Meta, StoryObj } from '@storybook/react-vite';
import { action } from 'storybook/actions';
import { createProjectSwitcherComponent, ProjectSwitcherViewModelHook } from '.';
import { Project, createProject } from '@/base/project';

const project = (id: string, name: string, settings: Partial<Project['settings']> = {}): Project => {
  const p = createProject(id, name);
  return { ...p, settings: { ...p.settings, ...settings } };
};

const projects = [
  project('P1', 'Freeter', { icon: { glyph: 'rocket', color: '#E5484D', image: '' } }),
  project('P2', 'Home lab', { icon: { glyph: 'home', color: '', image: '' } }),
  project('P3', 'Notes'),
];

/** the real component, fed by a static view model instead of the app store */
function createStory(currentProjectId: string, list: Project[]) {
  const useViewModel: ProjectSwitcherViewModelHook = () => ({
    currentProjectId,
    projects: list,
    noProjects: list.length === 0,
    handleChange: e => action('switchProject')(e.target.value),
    handleContextMenu: undefined,
  });
  return createProjectSwitcherComponent({ useProjectSwitcherViewModel: useViewModel });
}

const meta = {
  title: 'App/ProjectSwitcher',
  component: createStory('P1', projects),
  decorators: [Story => <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: 8, background: 'var(--freeter-topBarBackground, var(--freeter-background))' }}><Story /></div>],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithIcon: Story = {};
export const NoSelection: Story = { render: () => { const C = createStory('', projects); return <C />; } };
export const NoProjects: Story = { render: () => { const C = createStory('', []); return <C />; } };
