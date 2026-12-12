import { isImportPoolProject, type ImportPoolProjectRef } from './constants';

export interface ImportPoolSidebarRules {
  canDuplicateItem: boolean;
  canDeleteItem: boolean;
  showVersionAction: boolean;
  showPublishAction: boolean;
}

export interface ResolvedImportPoolSidebarRules extends ImportPoolSidebarRules {
  canMoveImportItem: boolean;
}

export function listImportPoolMoveTargets<T extends ImportPoolProjectRef>(
  projects: T[],
  activeProjectId: string | null | undefined,
): T[] {
  return projects.filter((project) => !isImportPoolProject(project) && project.id !== activeProjectId);
}

export function applyImportPoolSidebarRules(
  isImportPool: boolean,
  isPrototypeItem: boolean,
  rules: ImportPoolSidebarRules,
): ResolvedImportPoolSidebarRules {
  if (!isImportPool) {
    return {
      ...rules,
      canMoveImportItem: false,
    };
  }
  return {
    canDuplicateItem: false,
    canDeleteItem: isPrototypeItem || rules.canDeleteItem,
    canMoveImportItem: isPrototypeItem,
    showVersionAction: false,
    showPublishAction: false,
  };
}
