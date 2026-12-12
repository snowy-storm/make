import type { IncomingMessage, ServerResponse } from 'node:http';

import { createProjectRegistry } from './projectCore/index.ts';
import { readJsonBody, sendJson } from './http.ts';
import type { ManagementApiOptions } from './managementApi.ts';
import {
  IMPORT_POOL_PROJECT_ID,
  assignImportPoolItem,
  ingestChromeExportToImportPool,
  listImportPoolItems,
  listPendingImportPoolItems,
} from './importPool.ts';

export function handleImportPoolApi(
  req: IncomingMessage,
  res: ServerResponse,
  options: ManagementApiOptions,
  pathname: string,
): boolean {
  const homeDir = options.serverInfoHomeDir;

  if (pathname === '/api/import-pool/pending' && req.method === 'GET') {
    sendJson(res, {
      success: true,
      poolProjectId: IMPORT_POOL_PROJECT_ID,
      items: listPendingImportPoolItems(homeDir),
    });
    return true;
  }

  if (pathname === '/api/import-pool/items' && req.method === 'GET') {
    sendJson(res, {
      success: true,
      poolProjectId: IMPORT_POOL_PROJECT_ID,
      items: listImportPoolItems(homeDir),
    });
    return true;
  }

  if (pathname === '/api/import-pool/ingest' && req.method === 'POST') {
    readJsonBody(req).then((body) => {
      const pageName = String(body?.pageName || '').trim();
      const sourceDir = String(body?.sourceDir || '').trim();
      if (!pageName || !sourceDir) {
        sendJson(res, { error: 'Missing pageName or sourceDir', code: 'IMPORT_INGEST_INVALID' }, { status: 400 });
        return;
      }
      const item = ingestChromeExportToImportPool({
        homeDir,
        pageName,
        displayName: typeof body?.displayName === 'string' ? body.displayName.trim() : undefined,
        sourceDir,
        preferredRelativeDir: typeof body?.outputRelativeDir === 'string' ? body.outputRelativeDir.trim() : undefined,
        sourceProjectRoot: typeof body?.sourceProjectRoot === 'string' ? body.sourceProjectRoot.trim() : undefined,
      });
      sendJson(res, { success: true, item }, { status: 201 });
    }).catch((error: any) => {
      sendJson(res, {
        error: error?.message || 'Import ingest failed',
        code: error?.code || 'IMPORT_INGEST_FAILED',
      }, { status: Number(error?.status || 500) });
    });
    return true;
  }

  if (pathname === '/api/import-pool/assign' && req.method === 'POST') {
    readJsonBody(req).then((body) => {
      const importId = String(body?.importId || '').trim();
      const keepInPool = body?.keepInPool === true;
      if (!importId) {
        sendJson(res, { error: 'Missing importId', code: 'IMPORT_ASSIGN_INVALID' }, { status: 400 });
        return;
      }
      if (keepInPool) {
        const item = assignImportPoolItem({
          homeDir,
          importId,
          targetProjectRoot: '',
          targetProjectId: IMPORT_POOL_PROJECT_ID,
          keepInPool: true,
        });
        sendJson(res, { success: true, item });
        return;
      }

      const targetProjectId = String(body?.targetProjectId || '').trim();
      if (!targetProjectId || targetProjectId === IMPORT_POOL_PROJECT_ID) {
        sendJson(res, { error: 'Missing or invalid targetProjectId', code: 'IMPORT_ASSIGN_INVALID' }, { status: 400 });
        return;
      }
      const registry = createProjectRegistry(
        options.registryPath
          ? { registryPath: options.registryPath }
          : homeDir
            ? { homeDir }
            : undefined,
      );
      const target = registry.getProject(targetProjectId);
      if (!target) {
        sendJson(res, { error: 'Target project not found', code: 'IMPORT_TARGET_NOT_FOUND' }, { status: 404 });
        return;
      }
      const item = assignImportPoolItem({
        homeDir,
        importId,
        targetProjectRoot: target.root,
        targetProjectId: target.id,
      });
      sendJson(res, { success: true, item });
    }).catch((error: any) => {
      sendJson(res, {
        error: error?.message || 'Import assign failed',
        code: error?.code || 'IMPORT_ASSIGN_FAILED',
      }, { status: Number(error?.status || 500) });
    });
    return true;
  }

  return false;
}
