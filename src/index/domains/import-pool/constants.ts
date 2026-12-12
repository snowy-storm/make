export const IMPORT_POOL_PROJECT_ID = 'axhub-import-pool';
export const IMPORT_POOL_SYSTEM_KIND = 'import-pool' as const;

export interface ImportPoolProjectRef {
  id?: string;
  systemKind?: string;
}

export function isImportPoolProjectId(projectId: string | null | undefined): boolean {
  return String(projectId || '').trim() === IMPORT_POOL_PROJECT_ID;
}

export function isImportPoolProject(project: ImportPoolProjectRef | null | undefined): boolean {
  return project?.systemKind === IMPORT_POOL_SYSTEM_KIND || isImportPoolProjectId(project?.id);
}
