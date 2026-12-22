import type { IncomingMessage, ServerResponse } from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';

import { buildExportHtmlProjectSiteFiles } from './exportHtmlArchive.ts';
import { getRequestUrl, readJsonBody, sendJson, sendText } from './http.ts';
import type { ManagementApiOptions } from './managementApi.ts';
import { normalizeProjectResourcePath } from './managementApi.resourceLookup.ts';
import {
  resolvePrototypeIdForReviewSubmit,
} from './reviewLanSubmitConfig.ts';
import {
  AxhubApiError,
  createAxhubAuthClient,
  resolveRequestOrigin,
  type AxhubUserInfo,
  type AxhubPublishFile,
  type AxhubPublishResponse,
} from './axhubAuthClient.ts';
import { createProjectCommunicationStore, type ProjectMetadata, type PrototypeResource } from './projectCore/index.ts';

interface AxhubPublishContext {
  project: {
    id: string;
    root: string;
  };
  metadata?: ProjectMetadata;
}

interface AxhubApiHandlers {
  resolveProjectContext: (
    req: IncomingMessage,
    res: ServerResponse,
    options: ManagementApiOptions,
    mode: 'explicit-required',
    body?: unknown,
  ) => AxhubPublishContext | null;
  resolveSourceFileFromMetadata: (context: AxhubPublishContext, targetPath: string) => string | null;
  findProjectResourceByPath: (metadata: unknown, targetPath: string) => any;
  getDeclaredResourceWriteDir?: (context: AxhubPublishContext, type: 'media') => string | null;
  readProjectConfig: (projectRoot: string) => any;
  sendDisabledCapability: (
    res: ServerResponse,
    status: number,
    payload: {
      code: string;
      error: string;
      projectId?: string;
      projectRoot?: string;
      path?: string;
      sourceRequired?: boolean;
    },
  ) => void;
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function createClient(options: ManagementApiOptions) {
  return createAxhubAuthClient({
    registryPath: options.registryPath,
    serverInfoHomeDir: options.serverInfoHomeDir,
    onlineBaseUrl: options.axhubOnlineBaseUrl,
  });
}

function sendError(res: ServerResponse, error: any, fallback: string) {
  const status = Number(error?.status) || Number(error?.statusCode) || 500;
  sendJson(res, {
    error: error?.message || fallback,
    ...(error?.code ? { code: error.code } : {}),
    ...(error?.details !== undefined ? { details: error.details } : {}),
  }, { status });
}

function createAxhubContentHash(body: Buffer): string {
  return crypto.createHash('sha256').update(body).digest('hex').slice(0, 8);
}

function isEmptyAxhubPublishFile(file: { body: Buffer }): boolean {
  return file.body.length <= 0;
}

function normalizePublishPath(filePath: string): string {
  return String(filePath || '').split(path.sep).join('/').replace(/^\/+/u, '');
}

function publishPathDirname(filePath: string): string {
  const normalized = normalizePublishPath(filePath);
  const index = normalized.lastIndexOf('/');
  return index === -1 ? '.' : normalized.slice(0, index);
}

function publishPathBasename(filePath: string): string {
  const normalized = normalizePublishPath(filePath);
  const index = normalized.lastIndexOf('/');
  return index === -1 ? normalized : normalized.slice(index + 1);
}

function joinPublishPath(directory: string, fileName: string): string {
  return directory === '.' ? fileName : `${directory}/${fileName}`;
}

function isAxhubCorePublishFilePath(filePath: string): boolean {
  const baseName = publishPathBasename(filePath);
  return baseName === 'index.html' || baseName === 'index.js';
}

function assertNonEmptyAxhubCoreFiles(files: Array<{ path: string; body: Buffer }>) {
  for (const file of files) {
    if (!isAxhubCorePublishFilePath(file.path) || !isEmptyAxhubPublishFile(file)) {
      continue;
    }
    throw new AxhubApiError(`Axhub 发布核心文件为空：${file.path}`, {
      status: 500,
      code: 'AXHUB_CORE_FILE_EMPTY',
      details: { path: file.path },
    });
  }
}

export function normalizeFilesForAxhub(files: Array<{ path: string; contentType: string; body: Buffer }>): AxhubPublishFile[] {
  assertNonEmptyAxhubCoreFiles(files);

  const hashedIndexJsByDir = new Map<string, string>();
  for (const file of files) {
    if (publishPathBasename(file.path) !== 'index.js') {
      continue;
    }
    hashedIndexJsByDir.set(
      publishPathDirname(file.path),
      `index.${createAxhubContentHash(file.body)}.js`,
    );
  }

  return files.map((file) => {
    const directory = publishPathDirname(file.path);
    const baseName = publishPathBasename(file.path);
    const hashedIndexJsName = hashedIndexJsByDir.get(directory) || '';
    if (baseName === 'index.js' && hashedIndexJsName) {
      return {
        ...file,
        path: joinPublishPath(directory, hashedIndexJsName),
      };
    }
    if (baseName === 'index.html' && hashedIndexJsName) {
      return {
        ...file,
        body: Buffer.from(
          file.body.toString('utf8').replace(/(['"])\.\/index\.js\1/gu, `$1./${hashedIndexJsName}$1`),
          'utf8',
        ),
      };
    }
    return file;
  }).filter((file) => !isEmptyAxhubPublishFile(file)).map((file) => ({
    path: normalizePublishPath(file.path),
    contentType: file.contentType,
    body: file.body,
  }));
}

function sanitizePublishSlug(value: string): string {
  const normalized = String(value || '')
    .trim()
    .replace(/[\\/]+/gu, '-')
    .replace(/\.\./gu, '')
    .replace(/^\.+/gu, '')
    .replace(/\.+$/gu, '');
  return normalized || 'page';
}

function allocateUniquePublishSlug(rawSlug: string, used: Set<string>): string {
  const base = sanitizePublishSlug(rawSlug);
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let index = 2;
  while (used.has(`${base}-${index}`)) {
    index += 1;
  }
  const next = `${base}-${index}`;
  used.add(next);
  return next;
}

function listPublishablePrototypes(metadata: ProjectMetadata | undefined): PrototypeResource[] {
  const resources = Array.isArray(metadata?.resources?.prototypes) ? metadata.resources.prototypes : [];
  if (resources.length === 0) {
    return [];
  }
  const byId = new Map(resources.map((resource) => [resource.id, resource] as const));
  const orderedIds = Array.isArray(metadata?.navigation?.prototypes) ? metadata.navigation.prototypes : [];
  const ordered: PrototypeResource[] = [];
  const seen = new Set<string>();
  for (const id of orderedIds) {
    const resource = byId.get(id);
    if (!resource || seen.has(resource.id)) continue;
    ordered.push(resource);
    seen.add(resource.id);
  }
  for (const resource of resources) {
    if (seen.has(resource.id)) continue;
    ordered.push(resource);
    seen.add(resource.id);
  }
  return ordered;
}

function resolveAxhubHostedUrl(rawUrl: string, onlineBaseUrl: string): string {
  const value = stringValue(rawUrl);
  if (!value) return value;
  try {
    return new URL(value, `${onlineBaseUrl.replace(/\/+$/u, '')}/`).toString();
  } catch {
    return value;
  }
}

export function normalizeAxhubPublishResultUrl(
  result: AxhubPublishResponse,
  onlineBaseUrl: string,
): AxhubPublishResponse {
  return {
    ...result,
    url: resolveAxhubHostedUrl(result.url, onlineBaseUrl),
  };
}

function sanitizeAxhubMe(me: AxhubUserInfo): AxhubUserInfo {
  const record = me && typeof me === 'object' ? me as unknown as Record<string, unknown> : {};
  const {
    token: _token,
    accessToken: _accessToken,
    refreshToken: _refreshToken,
    ...safeRecord
  } = record;
  return {
    ...safeRecord,
    serverUrl: stringValue(me.serverUrl),
    tokenPrefix: stringValue(me.tokenPrefix),
  } as AxhubUserInfo;
}

export async function publishAxhubHtmlTarget(params: {
  options: ManagementApiOptions;
  pid: number;
  files: Array<{ path: string; contentType: string; body: Buffer }>;
  reviewContext?: { projectId: string; prototypeId: string };
}) {
  const client = createClient(params.options);
  const result = await client.publishHtmlProject(params.pid, normalizeFilesForAxhub(params.files), params.reviewContext);
  return normalizeAxhubPublishResultUrl(result, client.getActiveBaseUrl());
}

export async function buildAxhubProjectPublishSite(params: {
  context: AxhubPublishContext;
  handlers: Pick<
    AxhubApiHandlers,
    'resolveSourceFileFromMetadata' | 'findProjectResourceByPath' | 'getDeclaredResourceWriteDir' | 'readProjectConfig'
  >;
  targetPath?: string;
  includeSource?: boolean;
}) {
  const metadata = params.context.metadata;
  if (!metadata) {
    throw new AxhubApiError('Source metadata is required to publish this project', {
      status: 424,
      code: 'SOURCE_METADATA_REQUIRED',
      details: {
        projectId: params.context.project.id,
        projectRoot: params.context.project.root,
        path: stringValue(params.targetPath),
        sourceRequired: true,
      },
    });
  }

  const targetPath = stringValue(params.targetPath);
  const normalizedTargetPath = targetPath
    ? normalizeProjectResourcePath(metadata, targetPath)
    : '';
  const preferredResource = normalizedTargetPath
    ? params.handlers.findProjectResourceByPath(metadata, normalizedTargetPath)
    : undefined;
  const preferredSourceFile = normalizedTargetPath
    ? params.handlers.resolveSourceFileFromMetadata(params.context, normalizedTargetPath)
    : null;
  const reviewSubmitPrototypeId = preferredSourceFile
    ? resolvePrototypeIdForReviewSubmit({
      resource: preferredResource,
      targetPath: normalizedTargetPath,
      sourceFile: preferredSourceFile,
    })
    : undefined;

  const usedSlugs = new Set<string>();
  const pages = [];
  for (const prototype of listPublishablePrototypes(metadata)) {
    if (prototype.placeholder === true || prototype.previewDisabled === true) {
      continue;
    }
    const prototypePath = normalizeProjectResourcePath(metadata, prototype.filePath || prototype.id || prototype.name);
    const sourceFile = params.handlers.resolveSourceFileFromMetadata(params.context, prototypePath);
    if (!sourceFile) {
      console.warn(`[Axhub 发布] 跳过无源码原型: ${prototype.id}`);
      continue;
    }
    const slug = allocateUniquePublishSlug(
      stringValue(prototype.name) || stringValue(prototype.id) || path.basename(path.dirname(sourceFile)),
      usedSlugs,
    );
    pages.push({
      id: prototype.id,
      slug,
      title: stringValue(prototype.title) || stringValue(prototype.name) || slug,
      sourceFile,
      entryName: stringValue(prototype.name) || slug,
      group: 'prototypes',
    });
  }

  if (pages.length === 0) {
    throw new AxhubApiError('项目中没有可发布的原型页面', {
      status: 424,
      code: 'SOURCE_METADATA_REQUIRED',
      details: {
        projectId: params.context.project.id,
        projectRoot: params.context.project.root,
        path: normalizedTargetPath,
        sourceRequired: true,
      },
    });
  }

  const projectConfig = params.handlers.readProjectConfig(params.context.project.root);
  const includeSource = params.includeSource === true
    || projectConfig?.cloudPublishing?.publishSettings?.includeSource === true;
  const files = await buildExportHtmlProjectSiteFiles({
    projectRoot: params.context.project.root,
    projectName: stringValue(metadata.project?.name) || stringValue(params.context.project.id) || '原型项目',
    pages,
    preferredPageId: reviewSubmitPrototypeId || preferredResource?.id,
    includeSource,
    mediaRoot: params.handlers.getDeclaredResourceWriteDir?.(params.context, 'media') || undefined,
  });

  return {
    files,
    normalizedTargetPath,
    pageCount: pages.length,
    pageSlugs: pages.map((page) => page.slug),
    reviewContext: reviewSubmitPrototypeId
      ? { projectId: params.context.project.id, prototypeId: reviewSubmitPrototypeId }
      : undefined,
  };
}

async function buildPublishFiles(params: {
  req: IncomingMessage;
  res: ServerResponse;
  options: ManagementApiOptions;
  handlers: AxhubApiHandlers;
  body: any;
}) {
  const targetPath = stringValue(params.body?.path);
  const context = params.handlers.resolveProjectContext(params.req, params.res, params.options, 'explicit-required', params.body);
  if (!context) return null;

  try {
    const built = await buildAxhubProjectPublishSite({
      context,
      handlers: params.handlers,
      targetPath,
    });
    return {
      ...built,
      context,
    };
  } catch (error: any) {
    if (error instanceof AxhubApiError && error.code === 'SOURCE_METADATA_REQUIRED') {
      const details = (error.details && typeof error.details === 'object') ? error.details as Record<string, unknown> : {};
      params.handlers.sendDisabledCapability(params.res, 424, {
        error: error.message,
        code: 'SOURCE_METADATA_REQUIRED',
        projectId: stringValue(details.projectId) || context.project.id,
        projectRoot: stringValue(details.projectRoot) || context.project.root,
        path: stringValue(details.path) || targetPath,
        sourceRequired: true,
      });
      return null;
    }
    throw error;
  }
}

export function handleAxhubApi(
  req: IncomingMessage,
  res: ServerResponse,
  options: ManagementApiOptions,
  pathname: string,
  handlers: AxhubApiHandlers,
): boolean {
  if (!pathname.startsWith('/api/axhub/')) {
    return false;
  }

  const client = createClient(options);
  const url = getRequestUrl(req);

  if (pathname === '/api/axhub/status') {
    if (req.method !== 'GET') {
      sendJson(res, { error: 'Method not allowed' }, { status: 405 });
      return true;
    }
    const status = client.getStatus();
    if (!status.connected) {
      sendJson(res, status);
      return true;
    }
    client.getMe()
      .then((me) => sendJson(res, { ...status, me: sanitizeAxhubMe(me) }))
      .catch((error) => sendError(res, error, '读取 Axhub 登录状态失败'));
    return true;
  }

  if (pathname === '/api/axhub/connect') {
    if (req.method !== 'POST') {
      sendJson(res, { error: 'Method not allowed' }, { status: 405 });
      return true;
    }
    try {
      const session = client.beginAuthorization(resolveRequestOrigin(req));
      sendJson(res, {
        authorizeUrl: session.authorizeUrl,
        state: session.state,
      });
    } catch (error) {
      sendError(res, error, '创建 Axhub 授权链接失败');
    }
    return true;
  }

  if (pathname === '/api/axhub/connect-enterprise') {
    if (req.method !== 'POST') {
      sendJson(res, { error: 'Method not allowed' }, { status: 405 });
      return true;
    }
    readJsonBody(req)
      .then((body) => client.connectEnterprise({
        serverUrl: stringValue(body?.serverUrl),
        token: stringValue(body?.token),
      }))
      .then((me) => {
        const status = client.getStatus();
        sendJson(res, {
          ...status,
          provider: 'enterprise',
          serverUrl: stringValue(me.serverUrl) || ('serverUrl' in status ? stringValue(status.serverUrl) : ''),
          tokenPrefix: stringValue(me.tokenPrefix) || ('tokenPrefix' in status ? stringValue(status.tokenPrefix) : ''),
          me: sanitizeAxhubMe(me),
        });
      })
      .catch((error) => sendError(res, error, '连接企业版失败'));
    return true;
  }

  if (pathname === '/api/axhub/callback') {
    if (req.method !== 'GET') {
      sendJson(res, { error: 'Method not allowed' }, { status: 405 });
      return true;
    }
    client.completeAuthorization(url.searchParams)
      .then(() => {
        sendText(res, [
          '<!doctype html><meta charset="utf-8">',
          '<title>Axhub 授权成功</title>',
          '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:15px -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#111827;">',
          '<div id="message">Axhub 授权成功，正在返回 Axhub Make...</div>',
          '<script>',
          'try{window.opener&&window.opener.postMessage({type:"axhub-auth-success"},"*")}catch(e){}',
          'setTimeout(function(){window.close();setTimeout(function(){document.getElementById("message").textContent="Axhub 授权成功，可以关闭此窗口。"},300)},500);',
          '</script>',
          '</body>',
        ].join(''), 'text/html; charset=utf-8');
      })
      .catch((error) => {
        sendText(res, `Axhub 授权失败：${error?.message || '请重新授权'}`, 'text/plain; charset=utf-8', 400);
      });
    return true;
  }

  if (pathname === '/api/axhub/disconnect') {
    if (req.method !== 'POST') {
      sendJson(res, { error: 'Method not allowed' }, { status: 405 });
      return true;
    }
    client.disconnect()
      .then(() => sendJson(res, { success: true }))
      .catch((error) => sendError(res, error, '断开 Axhub 授权失败'));
    return true;
  }

  if (pathname === '/api/axhub/html-projects') {
    if (req.method === 'GET') {
      client.listHtmlProjects(stringValue(url.searchParams.get('keyword')))
        .then((projects) => sendJson(res, { projects }))
        .catch((error) => sendError(res, error, '加载 Axhub HTML 项目失败'));
      return true;
    }
    if (req.method === 'POST') {
      readJsonBody(req)
        .then((body) => client.createHtmlProject(stringValue(body?.name)))
        .then((project) => sendJson(res, { project }))
        .catch((error) => sendError(res, error, '创建 Axhub HTML 项目失败'));
      return true;
    }
    sendJson(res, { error: 'Method not allowed' }, { status: 405 });
    return true;
  }

  const reviewReportsMatch = pathname.match(/^\/api\/axhub\/html-projects\/(\d+)\/review-reports$/u);
  if (reviewReportsMatch) {
    if (req.method !== 'DELETE') {
      sendJson(res, { error: 'Method not allowed' }, { status: 405 });
      return true;
    }
    const pid = Number(reviewReportsMatch[1]);
    client.clearHtmlProjectReviewReports(pid)
      .then((result) => sendJson(res, result))
      .catch((error) => sendError(res, error, '清空 Axhub 评审报告失败'));
    return true;
  }

  if (pathname === '/api/axhub/publish') {
    if (req.method !== 'POST') {
      sendJson(res, { error: 'Method not allowed' }, { status: 405 });
      return true;
    }
    readJsonBody(req)
      .then(async (body) => {
        const pid = Number(body?.pid);
        if (!Number.isInteger(pid) || pid <= 0) {
          throw new AxhubApiError('请选择要发布的 Axhub HTML 项目', {
            status: 400,
            code: 'AXHUB_PROJECT_REQUIRED',
          });
        }
        const built = await buildPublishFiles({ req, res, options, handlers, body });
        if (!built) return;
        const rawResult = await client.publishHtmlProject(pid, normalizeFilesForAxhub(built.files), built.reviewContext);
        const result = normalizeAxhubPublishResultUrl(rawResult, client.getActiveBaseUrl());
        const communicationStore = createProjectCommunicationStore(built.context.project.root);
        communicationStore.ensureDirectories();
        communicationStore.appendExportRecord({
          projectId: built.context.project.id,
          resourceId: built.context.project.id,
          resourceType: 'project',
          operationType: 'cloud.publish.axhub',
          status: 'success',
          timestamp: result.generateTime,
          metadata: {
            path: built.normalizedTargetPath,
            url: result.url,
            axhubProjectId: result.pid,
            axhubProjectPath: result.path,
            htmlUsedSpace: result.htmlUsedSpace,
            prototypeId: built.reviewContext?.prototypeId,
            pageCount: built.pageCount,
            pageSlugs: built.pageSlugs,
            scope: 'project',
          },
        });
        sendJson(res, {
          url: result.url,
          project: result,
          path: built.normalizedTargetPath,
          pageCount: built.pageCount,
          pageSlugs: built.pageSlugs,
        });
      })
      .catch((error) => sendError(res, error, '发布到 Axhub 失败'));
    return true;
  }

  return false;
}
