import type { IncomingMessage, ServerResponse } from 'node:http';

import {
  createAiStrategyPayloadFromConfig,
  createAiStrategyTemplate,
  deleteAiStrategyTemplate,
  getAiStrategyTemplate,
  listAiStrategyTemplates,
  updateAiStrategyTemplate,
} from './projectCore/ai-strategy-templates.ts';
import { createServerConfigStore, writeProjectAiConfig } from './projectCore/index.ts';
import { readJsonBody, sendJson } from './http.ts';
import type { ManagementApiOptions } from './managementApi.ts';

type ProjectContextResolver = (
  req: IncomingMessage,
  res: ServerResponse,
  options: ManagementApiOptions,
  mode: 'explicit-required',
  body?: unknown,
) => { project: { id: string; root: string } } | null;

export function handleAiStrategyTemplatesApi(
  req: IncomingMessage,
  res: ServerResponse,
  options: ManagementApiOptions,
  pathname: string,
  handlers?: {
    resolveProjectContext?: ProjectContextResolver;
  },
): boolean {
  const homeDir = options.serverInfoHomeDir;
  const itemMatch = pathname.match(/^\/api\/ai-strategy-templates\/([^/]+)$/u);
  const applyMatch = pathname.match(/^\/api\/ai-strategy-templates\/([^/]+)\/apply$/u);

  if (pathname === '/api/ai-strategy-templates' && req.method === 'GET') {
    sendJson(res, { success: true, templates: listAiStrategyTemplates(homeDir) });
    return true;
  }

  if (pathname === '/api/project-ai' && req.method === 'PUT') {
    readJsonBody(req).then((body) => {
      const resolveProjectContext = handlers?.resolveProjectContext;
      if (!resolveProjectContext) {
        sendJson(res, { error: 'Project context unavailable', code: 'PROJECT_CONTEXT_UNAVAILABLE' }, { status: 500 });
        return;
      }
      const context = resolveProjectContext(req, res, options, 'explicit-required', body);
      if (!context) {
        return;
      }
      const payload = body?.payload;
      if (!payload?.automation || !payload?.ai) {
        sendJson(res, { error: 'Missing project AI payload', code: 'PROJECT_AI_PAYLOAD_REQUIRED' }, { status: 400 });
        return;
      }
      const projectAi = writeProjectAiConfig(context.project.root, payload);
      sendJson(res, {
        success: true,
        projectId: context.project.id,
        payload: projectAi,
      });
    }).catch((error: any) => {
      sendJson(res, {
        error: error?.message || 'Save project AI failed',
        code: error?.code || 'PROJECT_AI_SAVE_FAILED',
      }, { status: Number(error?.status || 500) });
    });
    return true;
  }

  if (pathname === '/api/ai-strategy-templates' && req.method === 'POST') {
    readJsonBody(req).then((body) => {
      const store = createServerConfigStore(homeDir ? { homeDir } : undefined);
      const globalConfig = store.getConfig({});
      const fromCurrent = body?.fromCurrentGlobal === true;
      const payload = fromCurrent
        ? createAiStrategyPayloadFromConfig(globalConfig)
        : body?.payload;
      if (!payload?.automation || !payload?.ai) {
        sendJson(res, { error: 'Missing template payload', code: 'AI_TEMPLATE_PAYLOAD_REQUIRED' }, { status: 400 });
        return;
      }
      const template = createAiStrategyTemplate({
        name: String(body?.name || '').trim() || '未命名策略',
        description: typeof body?.description === 'string' ? body.description : '',
        payload,
        homeDir,
      });
      sendJson(res, { success: true, template }, { status: 201 });
    }).catch((error: any) => {
      sendJson(res, {
        error: error?.message || 'Create template failed',
        code: error?.code || 'AI_TEMPLATE_CREATE_FAILED',
      }, { status: Number(error?.status || 500) });
    });
    return true;
  }

  if (itemMatch && req.method === 'GET') {
    const id = decodeURIComponent(itemMatch[1]);
    const template = getAiStrategyTemplate(id, homeDir);
    if (!template) {
      sendJson(res, { error: 'Template not found', code: 'AI_TEMPLATE_NOT_FOUND' }, { status: 404 });
      return true;
    }
    sendJson(res, { success: true, template });
    return true;
  }

  if (itemMatch && req.method === 'PUT') {
    const id = decodeURIComponent(itemMatch[1]);
    readJsonBody(req).then((body) => {
      const template = updateAiStrategyTemplate({
        id,
        name: typeof body?.name === 'string' ? body.name : undefined,
        description: typeof body?.description === 'string' ? body.description : undefined,
        payload: body?.payload,
        homeDir,
      });
      sendJson(res, { success: true, template });
    }).catch((error: any) => {
      sendJson(res, {
        error: error?.message || 'Update template failed',
        code: error?.code || 'AI_TEMPLATE_UPDATE_FAILED',
      }, { status: Number(error?.status || 500) });
    });
    return true;
  }

  if (itemMatch && req.method === 'DELETE') {
    const id = decodeURIComponent(itemMatch[1]);
    const removed = deleteAiStrategyTemplate(id, homeDir);
    if (!removed) {
      sendJson(res, { error: 'Template not found', code: 'AI_TEMPLATE_NOT_FOUND' }, { status: 404 });
      return true;
    }
    sendJson(res, { success: true });
    return true;
  }

  if (applyMatch && req.method === 'POST') {
    const id = decodeURIComponent(applyMatch[1]);
    readJsonBody(req).then((body) => {
      const resolveProjectContext = handlers?.resolveProjectContext;
      if (!resolveProjectContext) {
        sendJson(res, { error: 'Project context unavailable', code: 'PROJECT_CONTEXT_UNAVAILABLE' }, { status: 500 });
        return;
      }
      const context = resolveProjectContext(req, res, options, 'explicit-required', body);
      if (!context) {
        return;
      }
      const template = getAiStrategyTemplate(id, homeDir);
      if (!template) {
        sendJson(res, { error: 'Template not found', code: 'AI_TEMPLATE_NOT_FOUND' }, { status: 404 });
        return;
      }
      const projectAi = writeProjectAiConfig(context.project.root, template.payload);
      sendJson(res, {
        success: true,
        projectId: context.project.id,
        templateId: template.id,
        templateName: template.name,
        payload: projectAi,
      });
    }).catch((error: any) => {
      sendJson(res, {
        error: error?.message || 'Apply template failed',
        code: error?.code || 'AI_TEMPLATE_APPLY_FAILED',
      }, { status: Number(error?.status || 500) });
    });
    return true;
  }

  return false;
}
