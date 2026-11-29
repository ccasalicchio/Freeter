/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AppStore } from '@/application/interfaces/store';
import { WindowProvider } from '@/application/interfaces/windowProvider';
import { DeactivateWorkflowUseCase } from '@/application/useCases/memSaver/deactivateWorkflow';
import { deactivateWorkflowSubCase } from '@/application/useCases/memSaver/subs/deactivateWorkflow';
import { deleteProjectsSubCase } from '@/application/useCases/project/subs/deleteProjects';
import { setCurrentWorkflowSubCase } from '@/application/useCases/project/subs/setCurrentWorkflow';
import { setCurrentProjectSubCase } from '@/application/useCases/projectSwitcher/subs/setCurrentProject';
import { CloneWorkflowSubCase } from '@/application/useCases/workflow/subs/cloneWorkflow';
import { CreateWorkflowSubCase } from '@/application/useCases/workflow/subs/createWorkflow';
import { EntityId } from '@/base/entity';
import { EntityIdList } from '@/base/entityList';
import { addManyToEntityCollection, addOneToEntityCollection, getOneFromEntityCollection, removeManyFromEntityCollection, updateOneInEntityCollection } from '@/base/entityCollection';
import { findIdIndexOnList } from '@/base/entityList';
import { entityStateActions, modalScreensStateActions } from '@/base/state/actions';
import { generateWorkflowName } from '@/base/workflow';
import { WindowInfo } from '@common/base/windowInfo';

type Deps = {
  appStore: AppStore;
  cloneWorkflowSubCase: CloneWorkflowSubCase;
  createWorkflowSubCase: CreateWorkflowSubCase;
  deactivateWorkflowUseCase: DeactivateWorkflowUseCase;
  windowProvider: Pick<WindowProvider, 'getOtherWindowsProjects' | 'closeWindow'>;
  windowInfo: WindowInfo;
}

/**
 * The project nearest to `fromIdx` on the list (at it, then after it, then
 * before it) that no other window shows (T024: one window per project);
 * '' when there is none.
 */
function nearestFreeProjectId(projectIds: EntityIdList, fromIdx: number, taken: ReadonlySet<EntityId>): EntityId {
  const start = Math.max(0, Math.min(fromIdx, projectIds.length - 1));
  for (let i = start; i < projectIds.length; i++) {
    if (!taken.has(projectIds[i])) {
      return projectIds[i];
    }
  }
  for (let i = start - 1; i >= 0; i--) {
    if (!taken.has(projectIds[i])) {
      return projectIds[i];
    }
  }
  return '';
}

export function createSaveChangesInProjectManagerUseCase({
  appStore,
  cloneWorkflowSubCase,
  createWorkflowSubCase,
  deactivateWorkflowUseCase,
  windowProvider,
  windowInfo,
}: Deps) {
  const useCase = async () => {
    if (appStore.get().ui.modalScreens.data.projectManager.projects === null) {
      return;
    }
    // a project shows in one window at most: when Save has to pick a new
    // current project, it skips the projects other windows show
    const taken = new Set(await windowProvider.getOtherWindowsProjects());
    let state = appStore.get();
    const prevProjects = state.entities.projects;
    const { deleteProjectIds, projectIds, projects, duplicateProjectIds } = state.ui.modalScreens.data.projectManager;

    if (projects !== null && projectIds !== null && deleteProjectIds !== null && duplicateProjectIds !== null) {
      state = {
        ...state,
        entities: {
          ...state.entities,
          projects
        },
        ui: {
          ...state.ui,
          projectSwitcher: {
            ...state.ui.projectSwitcher,
            projectIds
          },
        }
      };
      state = modalScreensStateActions.closeModalScreen(state, 'projectManager');

      for (const prjId of projectIds) {
        // init a workflow for each newly added, non-duplicate project
        if (!getOneFromEntityCollection(prevProjects, prjId) && !duplicateProjectIds[prjId]) {
          const prj = getOneFromEntityCollection(state.entities.projects, prjId);
          if (prj) {
            const newWorkflow = createWorkflowSubCase(generateWorkflowName([]))
            state = entityStateActions.projects.updateOne(state, {
              id: prj.id,
              changes: {
                workflowIds: [newWorkflow.id]
              }
            })
            state = entityStateActions.workflows.addOne(state, newWorkflow)
            state = setCurrentWorkflowSubCase(state, deactivateWorkflowUseCase, prjId, newWorkflow.id, false);
          }
        }
      }

      const projectIdsToDel = Object.entries(deleteProjectIds).filter(item => item[1]).map(item => item[0]);
      if (projectIdsToDel.length > 0) {
        const [
          updProjectIdsList,
          updCurrentProjectId,
          delProjectIds,
          delWorkflowIds,
          delWidgetIds
        ] = deleteProjectsSubCase(
          projectIdsToDel,
          state.ui.projectSwitcher.projectIds,
          state.ui.projectSwitcher.currentProjectId,
          state.entities.projects,
          state.entities.workflows
        )
        const nextCurrentProjectId = taken.has(updCurrentProjectId)
          ? nearestFreeProjectId(updProjectIdsList, findIdIndexOnList(updProjectIdsList, updCurrentProjectId), taken)
          : updCurrentProjectId;
        state = {
          ...state,
          ui: {
            ...state.ui,
            projectSwitcher: {
              ...state.ui.projectSwitcher,
              projectIds: updProjectIdsList
            }
          },
          entities: {
            ...state.entities,
            projects: removeManyFromEntityCollection(state.entities.projects, delProjectIds),
            widgets: removeManyFromEntityCollection(state.entities.widgets, delWidgetIds),
            workflows: removeManyFromEntityCollection(state.entities.workflows, delWorkflowIds)
          },
        };
        state = setCurrentProjectSubCase(nextCurrentProjectId, deactivateWorkflowUseCase, state);

        // Deactivate deleted workflows in MemSaver
        let memSaver = state.ui.memSaver;
        for (const wflId of delWorkflowIds) {
          memSaver = deactivateWorkflowSubCase(wflId, memSaver);
        }
        state = {
          ...state,
          ui: {
            ...state.ui,
            memSaver
          }
        }
      }

      const arrToIdFromId = Object.entries(duplicateProjectIds);
      if (arrToIdFromId.length > 0) {
        for (const [toPrjId, fromPrjId] of arrToIdFromId) {
          const { projects, workflows } = state.entities;
          const fromPrj = projects[fromPrjId];
          const toPrj = projects[toPrjId];
          if (fromPrj && toPrj) {
            const newWorkflowIds: EntityId[] = [];
            for (const wflId of fromPrj.workflowIds) {
              const wfl = workflows[wflId];
              if (wfl) {
                const [newWfl, newWgts] = await cloneWorkflowSubCase(wfl, state.entities);
                newWorkflowIds.push(newWfl.id);
                state = {
                  ...state,
                  entities: {
                    ...state.entities,
                    workflows: addOneToEntityCollection(state.entities.workflows, newWfl),
                    widgets: addManyToEntityCollection(state.entities.widgets, newWgts)
                  }
                }
              }
            }
            if (newWorkflowIds.length > 0) {
              state = {
                ...state,
                entities: {
                  ...state.entities,
                  projects: updateOneInEntityCollection(state.entities.projects, {
                    id: toPrjId,
                    changes: {
                      workflowIds: [...toPrj.workflowIds, ...newWorkflowIds],
                      currentWorkflowId: newWorkflowIds[0]
                    }
                  })
                }
              }
            }
          }
        }
      }

      if (findIdIndexOnList(state.ui.projectSwitcher.projectIds, state.ui.projectSwitcher.currentProjectId) < 0) {
        state = setCurrentProjectSubCase(nearestFreeProjectId(state.ui.projectSwitcher.projectIds, 0, taken), deactivateWorkflowUseCase, state);
      }
      appStore.set(state);
      // every remaining project shows in another window: a secondary window
      // closes (its last edits are sent first); the primary shows no project
      if (windowInfo.isSecondary && state.ui.projectSwitcher.currentProjectId === '' && state.ui.projectSwitcher.projectIds.length > 0) {
        windowProvider.closeWindow();
      }
    }
  }

  return useCase;
}

export type SaveChangesInProjectManagerUseCase = ReturnType<typeof createSaveChangesInProjectManagerUseCase>;
