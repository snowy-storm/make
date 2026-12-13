import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import {
  createProjectRegistry,
  getGlobalMakeStateDir,
  getProjectMetadataPath,
  type AxhubServerInfo,
  type RegisteredProject,
} from './projectCore/index.ts';
import {
  createBlankMakeClientProject,
  ensureMakeClientDevServer,
  stopRegisteredMakeClientRuntimes,
  validateExistingMakeClientProject,
  type MakeClientOrchestrationOptions,
} from './makeClientProject.ts';

export const IMPORT_POOL_PROJECT_ID = 'axhub-import-pool';
export const IMPORT_POOL_PROJECT_NAME = '导入池';

export function isImportPoolProjectId(projectId: string | null | undefined): boolean {
  return String(projectId || '').trim() === IMPORT_POOL_PROJECT_ID;
}

export interface ImportPoolPendingItem {
  importId: string;
  pageName: string;
  displayName?: string;
  outputRelativeDir: string;
  sourceProjectRoot?: string;
  createdAt: string;
  status: 'pending' | 'assigned' | 'kept';
  assignedProjectId?: string;
}

interface ImportPoolIndex {
  schemaVersion: 1;
  items: ImportPoolPendingItem[];
}

function nowIso(): string {
  return new Date().toISOString();
}

export function getImportPoolRoot(homeDir?: string): string {
  return path.join(getGlobalMakeStateDir(homeDir), 'projects', IMPORT_POOL_PROJECT_ID);
}

function getImportPoolIndexPath(poolRoot: string): string {
  return path.join(poolRoot, '.axhub', 'make', 'import-pool-index.json');
}

function getImportPoolInboxDir(poolRoot: string): string {
  return path.join(poolRoot, 'src', 'prototypes');
}

function readImportPoolIndex(poolRoot: string): ImportPoolIndex {
  const indexPath = getImportPoolIndexPath(poolRoot);
  if (!fs.existsSync(indexPath)) {
    return { schemaVersion: 1, items: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as Partial<ImportPoolIndex>;
    const items = Array.isArray(parsed.items) ? parsed.items.filter((item) => item && typeof item.importId === 'string') : [];
    return { schemaVersion: 1, items };
  } catch {
    return { schemaVersion: 1, items: [] };
  }
}

function writeImportPoolIndex(poolRoot: string, index: ImportPoolIndex): void {
  const indexPath = getImportPoolIndexPath(poolRoot);
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  fs.writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
}

function sanitizeSegment(value: string, fallback: string): string {
  const cleaned = String(value || '')
    .trim()
    .replace(/[\\/]+/gu, '-')
    .replace(/^\.+/u, '')
    .replace(/[^\w\u4e00-\u9fff.-]+/gu, '-')
    .replace(/-+/gu, '-')
    .replace(/^-|-$/gu, '');
  return cleaned || fallback;
}

function allocateUniqueRelativeDir(prototypesRoot: string, preferred: string): string {
  const base = sanitizeSegment(preferred.split('/')[0] || preferred, 'import');
  fs.mkdirSync(prototypesRoot, { recursive: true });
  if (!fs.existsSync(path.join(prototypesRoot, base))) {
    return base;
  }
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base}-${index}`;
    if (!fs.existsSync(path.join(prototypesRoot, candidate))) {
      return candidate;
    }
  }
  return `${base}-${Date.now()}`;
}

function copyDirectoryRecursive(source: string, target: string): void {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.name === '.' || entry.name === '..') continue;
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryRecursive(from, to);
    } else if (entry.isFile()) {
      fs.copyFileSync(from, to);
    }
  }
}

function isActiveImportPoolStatus(status: ImportPoolPendingItem['status']): boolean {
  return status === 'pending' || status === 'kept';
}

function normalizeImportRelativeDir(value: string | undefined): string {
  return String(value || '').trim().replace(/\\/gu, '/').replace(/^\/+|\/+$/gu, '');
}

function findImportPoolItem(
  index: ImportPoolIndex,
  params: { importId?: string; outputRelativeDir?: string },
): ImportPoolPendingItem | undefined {
  const importId = String(params.importId || '').trim();
  const outputRelativeDir = normalizeImportRelativeDir(params.outputRelativeDir);
  if (importId) {
    const byId = index.items.find((entry) => entry.importId === importId);
    if (byId) return byId;
  }
  if (outputRelativeDir) {
    return index.items.find((entry) => normalizeImportRelativeDir(entry.outputRelativeDir) === outputRelativeDir);
  }
  return undefined;
}

function isInsideDirectory(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function resolveUnindexedPoolDirectory(poolRoot: string, outputRelativeDir: string | undefined): string | null {
  const relative = normalizeImportRelativeDir(outputRelativeDir);
  if (!relative || relative.split('/').some((segment) => !segment || segment === '.' || segment === '..')) {
    return null;
  }
  const inbox = getImportPoolInboxDir(poolRoot);
  const resolved = path.resolve(inbox, relative);
  if (!isInsideDirectory(inbox, resolved) || !fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return null;
  }
  return resolved;
}

function adoptUnindexedImportPoolDirectory(
  poolRoot: string,
  index: ImportPoolIndex,
  outputRelativeDir: string | undefined,
): ImportPoolPendingItem | undefined {
  const relative = normalizeImportRelativeDir(outputRelativeDir);
  if (!resolveUnindexedPoolDirectory(poolRoot, relative)) {
    return undefined;
  }
  const item: ImportPoolPendingItem = {
    importId: randomUUID(),
    pageName: sanitizeSegment(path.basename(relative), 'import'),
    outputRelativeDir: relative,
    createdAt: nowIso(),
    status: 'kept',
  };
  index.items.unshift(item);
  writeImportPoolIndex(poolRoot, index);
  return item;
}

function requireImportPoolItem(
  poolRoot: string,
  index: ImportPoolIndex,
  params: { importId?: string; outputRelativeDir?: string },
): ImportPoolPendingItem {
  const existing = findImportPoolItem(index, params);
  if (existing) return existing;
  const adopted = adoptUnindexedImportPoolDirectory(poolRoot, index, params.outputRelativeDir);
  if (adopted) return adopted;
  throw Object.assign(new Error('Import item not found'), { status: 404, code: 'IMPORT_NOT_FOUND' });
}

function assertActiveImportPoolItem(item: ImportPoolPendingItem): void {
  if (!isActiveImportPoolStatus(item.status)) {
    throw Object.assign(new Error('Import item is not in the pool'), { status: 409, code: 'IMPORT_NOT_IN_POOL' });
  }
}

export function listPendingImportPoolItems(homeDir?: string): ImportPoolPendingItem[] {
  const poolRoot = getImportPoolRoot(homeDir);
  return readImportPoolIndex(poolRoot).items.filter((item) => item.status === 'pending');
}

export function listImportPoolItems(homeDir?: string): ImportPoolPendingItem[] {
  return readImportPoolIndex(getImportPoolRoot(homeDir)).items;
}

export function listActiveImportPoolItems(homeDir?: string): ImportPoolPendingItem[] {
  return readImportPoolIndex(getImportPoolRoot(homeDir)).items.filter((item) => isActiveImportPoolStatus(item.status));
}

export async function ensureImportPoolProject(options: {
  homeDir?: string;
  registryPath?: string;
  adminServerInfo?: AxhubServerInfo;
  ensureDev?: boolean;
  orchestration?: MakeClientOrchestrationOptions;
} = {}): Promise<{ project: RegisteredProject; created: boolean; runtimeStarted: boolean }> {
  const poolRoot = getImportPoolRoot(options.homeDir);
  const registry = createProjectRegistry(
    options.registryPath
      ? { registryPath: options.registryPath }
      : options.homeDir
        ? { homeDir: options.homeDir }
        : undefined,
  );
  let created = false;
  let project = registry.getProject(IMPORT_POOL_PROJECT_ID);

  if (!project || path.resolve(project.root) !== path.resolve(poolRoot)) {
    fs.mkdirSync(path.dirname(poolRoot), { recursive: true });
    if (!fs.existsSync(path.join(poolRoot, '.axhub', 'make', 'client.json'))) {
      if (fs.existsSync(poolRoot)) {
        fs.rmSync(poolRoot, { recursive: true, force: true });
      }
      await createBlankMakeClientProject({
        parentRoot: path.dirname(poolRoot),
        folderName: IMPORT_POOL_PROJECT_ID,
        projectName: IMPORT_POOL_PROJECT_NAME,
      }, {
        ...(options.orchestration || {}),
        adminServerInfo: options.adminServerInfo,
        serverInfoHomeDir: options.homeDir,
        ensureDev: false,
      });
      created = true;
    } else {
      validateExistingMakeClientProject(poolRoot);
    }

    if (project && path.resolve(project.root) !== path.resolve(poolRoot)) {
      registry.removeProject(IMPORT_POOL_PROJECT_ID);
      project = null;
    }
    if (!registry.getProject(IMPORT_POOL_PROJECT_ID)) {
      project = registry.addProject({
        id: IMPORT_POOL_PROJECT_ID,
        name: IMPORT_POOL_PROJECT_NAME,
        root: poolRoot,
        metadataPath: getProjectMetadataPath(poolRoot),
      });
    } else {
      project = registry.getProject(IMPORT_POOL_PROJECT_ID)!;
      if (project.name !== IMPORT_POOL_PROJECT_NAME) {
        project = registry.updateProject(IMPORT_POOL_PROJECT_ID, { name: IMPORT_POOL_PROJECT_NAME });
      }
    }
  }

  let runtimeStarted = false;
  if (options.ensureDev !== false) {
    await ensureMakeClientDevServer(poolRoot, {
      ...(options.orchestration || {}),
      adminServerInfo: options.adminServerInfo,
      serverInfoHomeDir: options.homeDir,
    });
    runtimeStarted = true;
  }

  return { project: project!, created, runtimeStarted };
}

export async function prepareManualProjectRuntimesOnBoot(options: {
  homeDir?: string;
  registryPath?: string;
  adminServerInfo?: AxhubServerInfo;
  quiet?: boolean;
}): Promise<void> {
  const registry = createProjectRegistry(
    options.registryPath
      ? { registryPath: options.registryPath }
      : options.homeDir
        ? { homeDir: options.homeDir }
        : undefined,
  );
  const projects = registry.listProjects();
  // User projects stay stopped. The import pool still runs its preview runtime so imported pages can be shown.
  await stopRegisteredMakeClientRuntimes(projects, {
    excludeProjectIds: [IMPORT_POOL_PROJECT_ID],
  });
  try {
    await ensureImportPoolProject({
      homeDir: options.homeDir,
      registryPath: options.registryPath,
      adminServerInfo: options.adminServerInfo,
      ensureDev: true,
    });
  } catch (error: any) {
    if (!options.quiet) {
      console.warn(`Unable to ensure import pool project: ${error?.message || error}`);
    }
  }
}

export function ingestChromeExportToImportPool(params: {
  homeDir?: string;
  pageName: string;
  displayName?: string;
  sourceDir: string;
  preferredRelativeDir?: string;
  sourceProjectRoot?: string;
}): ImportPoolPendingItem {
  const poolRoot = getImportPoolRoot(params.homeDir);
  if (!fs.existsSync(params.sourceDir) || !fs.statSync(params.sourceDir).isDirectory()) {
    throw Object.assign(new Error('Import source directory not found'), { status: 400, code: 'IMPORT_SOURCE_MISSING' });
  }

  const importId = randomUUID();
  const preferred = params.preferredRelativeDir || params.pageName || 'import';
  const inbox = getImportPoolInboxDir(poolRoot);
  const outputRelativeDir = allocateUniqueRelativeDir(inbox, preferred);
  const targetDir = path.join(inbox, outputRelativeDir);
  copyDirectoryRecursive(params.sourceDir, targetDir);

  const item: ImportPoolPendingItem = {
    importId,
    pageName: sanitizeSegment(params.pageName, outputRelativeDir),
    ...(params.displayName ? { displayName: params.displayName } : {}),
    outputRelativeDir,
    ...(params.sourceProjectRoot ? { sourceProjectRoot: path.resolve(params.sourceProjectRoot) } : {}),
    createdAt: nowIso(),
    status: 'kept',
  };

  const index = readImportPoolIndex(poolRoot);
  index.items.unshift(item);
  writeImportPoolIndex(poolRoot, index);
  return item;
}

function applyImportPoolDisplayName(item: ImportPoolPendingItem, displayName?: string): void {
  const trimmed = String(displayName || '').trim();
  if (!trimmed) return;
  item.displayName = trimmed;
  item.pageName = sanitizeSegment(trimmed, item.pageName || item.outputRelativeDir || 'import');
}

export function assignImportPoolItem(params: {
  homeDir?: string;
  importId?: string;
  outputRelativeDir?: string;
  targetProjectRoot: string;
  targetProjectId: string;
  keepInPool?: boolean;
  displayName?: string;
}): ImportPoolPendingItem {
  const poolRoot = getImportPoolRoot(params.homeDir);
  const index = readImportPoolIndex(poolRoot);
  const item = requireImportPoolItem(poolRoot, index, params);
  assertActiveImportPoolItem(item);
  applyImportPoolDisplayName(item, params.displayName);

  if (params.keepInPool) {
    item.status = 'kept';
    writeImportPoolIndex(poolRoot, index);
    return item;
  }

  const sourceRelativeDir = item.outputRelativeDir;
  const sourceDir = path.join(getImportPoolInboxDir(poolRoot), sourceRelativeDir);
  if (!fs.existsSync(sourceDir)) {
    throw Object.assign(new Error('Import payload missing on disk'), { status: 404, code: 'IMPORT_PAYLOAD_MISSING' });
  }

  const preferredTargetName = item.displayName || item.pageName || sourceRelativeDir;
  const targetPrototypes = path.join(path.resolve(params.targetProjectRoot), 'src', 'prototypes');
  const targetRelative = allocateUniqueRelativeDir(targetPrototypes, preferredTargetName);
  const targetDir = path.join(targetPrototypes, targetRelative);

  copyDirectoryRecursive(sourceDir, targetDir);
  fs.rmSync(sourceDir, { recursive: true, force: true });

  item.status = 'assigned';
  item.assignedProjectId = params.targetProjectId;
  item.outputRelativeDir = targetRelative;
  writeImportPoolIndex(poolRoot, index);
  return item;
}

export function renameImportPoolItem(params: {
  homeDir?: string;
  importId?: string;
  outputRelativeDir?: string;
  displayName: string;
  renameDirectory?: boolean;
}): ImportPoolPendingItem {
  const displayName = String(params.displayName || '').trim();
  if (!displayName) {
    throw Object.assign(new Error('Missing displayName'), { status: 400, code: 'IMPORT_RENAME_INVALID' });
  }

  const poolRoot = getImportPoolRoot(params.homeDir);
  const index = readImportPoolIndex(poolRoot);
  const item = requireImportPoolItem(poolRoot, index, params);
  assertActiveImportPoolItem(item);

  applyImportPoolDisplayName(item, displayName);

  const shouldRenameDirectory = params.renameDirectory !== false;
  if (shouldRenameDirectory) {
    const inbox = getImportPoolInboxDir(poolRoot);
    const currentRelative = item.outputRelativeDir;
    const currentDir = path.join(inbox, currentRelative);
    const preferred = sanitizeSegment(displayName, currentRelative || 'import');
    if (preferred !== currentRelative) {
      if (!fs.existsSync(currentDir)) {
        throw Object.assign(new Error('Import payload missing on disk'), { status: 404, code: 'IMPORT_PAYLOAD_MISSING' });
      }
      const preferredPath = path.join(inbox, preferred);
      const nextRelative = fs.existsSync(preferredPath)
        ? allocateUniqueRelativeDir(inbox, preferred)
        : preferred;
      fs.renameSync(currentDir, path.join(inbox, nextRelative));
      item.outputRelativeDir = nextRelative;
    }
  }

  writeImportPoolIndex(poolRoot, index);
  return item;
}

export function deleteImportPoolItem(params: {
  homeDir?: string;
  importId?: string;
  outputRelativeDir?: string;
}): ImportPoolPendingItem {
  const poolRoot = getImportPoolRoot(params.homeDir);
  const index = readImportPoolIndex(poolRoot);
  const item = requireImportPoolItem(poolRoot, index, params);
  assertActiveImportPoolItem(item);

  const sourceDir = path.join(getImportPoolInboxDir(poolRoot), item.outputRelativeDir);
  if (fs.existsSync(sourceDir)) {
    fs.rmSync(sourceDir, { recursive: true, force: true });
  }

  index.items = index.items.filter((entry) => entry.importId !== item.importId);
  writeImportPoolIndex(poolRoot, index);
  return item;
}
