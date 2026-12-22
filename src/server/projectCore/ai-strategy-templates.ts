import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { getAiStrategyTemplatesPath } from './paths.ts';
import type { MakeServerConfig } from './server-config.ts';

export type AiStrategyTemplatePayload = {
  automation: MakeServerConfig['automation'];
  ai: MakeServerConfig['ai'];
  toolOpenState?: MakeServerConfig['toolOpenState'];
  assistant?: MakeServerConfig['assistant'];
};

function normalizeTemplateAssistant(
  value: MakeServerConfig['assistant'] | null | undefined,
): MakeServerConfig['assistant'] {
  const source = value && typeof value === 'object' ? value : { webBaseUrl: null, apiBaseUrl: null };
  const webBaseUrl = typeof source.webBaseUrl === 'string' && source.webBaseUrl.trim()
    ? source.webBaseUrl.trim().replace(/\/+$/u, '')
    : null;
  const apiBaseUrl = typeof source.apiBaseUrl === 'string' && source.apiBaseUrl.trim()
    ? source.apiBaseUrl.trim().replace(/\/+$/u, '')
    : null;
  return {
    webBaseUrl,
    apiBaseUrl,
  };
}

function normalizeTemplateToolOpenState(
  value: MakeServerConfig['toolOpenState'] | null | undefined,
): MakeServerConfig['toolOpenState'] {
  if (!value || typeof value !== 'object') {
    return {};
  }
  const next: MakeServerConfig['toolOpenState'] = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const normalized: MakeServerConfig['toolOpenState'][string] = {};
    if (typeof entry.executablePath === 'string' && entry.executablePath.trim()) {
      normalized.executablePath = entry.executablePath.trim();
    }
    if (typeof entry.commandPath === 'string' && entry.commandPath.trim()) {
      normalized.commandPath = entry.commandPath.trim();
    }
    if (typeof entry.appPathName === 'string' && entry.appPathName.trim()) {
      normalized.appPathName = entry.appPathName.trim();
    }
    if (typeof entry.lastOpenMode === 'string' && entry.lastOpenMode.trim()) {
      normalized.lastOpenMode = entry.lastOpenMode.trim() as MakeServerConfig['toolOpenState'][string]['lastOpenMode'];
    }
    if (Object.keys(normalized).length > 0) {
      next[key] = normalized;
    }
  }
  return next;
}

export interface AiStrategyTemplate {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  payload: AiStrategyTemplatePayload;
}

interface AiStrategyTemplateStore {
  schemaVersion: 1;
  templates: AiStrategyTemplate[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function stripSecretsFromAi(ai: MakeServerConfig['ai']): MakeServerConfig['ai'] {
  return {
    imageGeneration: {
      ...ai.imageGeneration,
      apiKey: '',
    },
    doubao: {
      ...ai.doubao,
      accessKey: '',
    },
    processing: {
      ...ai.processing,
      apiKey: '',
    },
    vision: {
      ...ai.vision,
      apiKey: '',
    },
  };
}

export function createAiStrategyPayloadFromConfig(config: MakeServerConfig): AiStrategyTemplatePayload {
  return {
    automation: { ...config.automation },
    ai: stripSecretsFromAi(config.ai),
    toolOpenState: normalizeTemplateToolOpenState(config.toolOpenState),
    assistant: normalizeTemplateAssistant(config.assistant),
  };
}

function readStore(homeDir?: string): AiStrategyTemplateStore {
  const filePath = getAiStrategyTemplatesPath(homeDir);
  if (!fs.existsSync(filePath)) {
    return { schemaVersion: 1, templates: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<AiStrategyTemplateStore>;
    const templates = Array.isArray(parsed.templates)
      ? parsed.templates.filter((item): item is AiStrategyTemplate => Boolean(item?.id && item?.name && item?.payload))
      : [];
    return { schemaVersion: 1, templates };
  } catch {
    return { schemaVersion: 1, templates: [] };
  }
}

function writeStore(store: AiStrategyTemplateStore, homeDir?: string): void {
  const filePath = getAiStrategyTemplatesPath(homeDir);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
}

export function listAiStrategyTemplates(homeDir?: string): AiStrategyTemplate[] {
  return readStore(homeDir).templates;
}

export function getAiStrategyTemplate(id: string, homeDir?: string): AiStrategyTemplate | null {
  return readStore(homeDir).templates.find((item) => item.id === id) || null;
}

export function createAiStrategyTemplate(params: {
  name: string;
  description?: string;
  payload: AiStrategyTemplatePayload;
  homeDir?: string;
}): AiStrategyTemplate {
  const name = String(params.name || '').trim();
  if (!name) {
    throw Object.assign(new Error('Template name is required'), { status: 400, code: 'AI_TEMPLATE_NAME_REQUIRED' });
  }
  const store = readStore(params.homeDir);
  const timestamp = nowIso();
  const template: AiStrategyTemplate = {
    id: randomUUID(),
    name,
    description: String(params.description || '').trim(),
    createdAt: timestamp,
    updatedAt: timestamp,
    payload: {
      automation: params.payload.automation,
      ai: stripSecretsFromAi(params.payload.ai),
      toolOpenState: normalizeTemplateToolOpenState(params.payload.toolOpenState),
      assistant: normalizeTemplateAssistant(params.payload.assistant),
    },
  };
  store.templates.unshift(template);
  writeStore(store, params.homeDir);
  return template;
}

export function updateAiStrategyTemplate(params: {
  id: string;
  name?: string;
  description?: string;
  payload?: AiStrategyTemplatePayload;
  homeDir?: string;
}): AiStrategyTemplate {
  const store = readStore(params.homeDir);
  const index = store.templates.findIndex((item) => item.id === params.id);
  if (index < 0) {
    throw Object.assign(new Error('Template not found'), { status: 404, code: 'AI_TEMPLATE_NOT_FOUND' });
  }
  const current = store.templates[index];
  const next: AiStrategyTemplate = {
    ...current,
    ...(params.name !== undefined ? { name: String(params.name).trim() || current.name } : {}),
    ...(params.description !== undefined ? { description: String(params.description).trim() } : {}),
    ...(params.payload
      ? {
        payload: {
          automation: params.payload.automation,
          ai: stripSecretsFromAi(params.payload.ai),
          toolOpenState: normalizeTemplateToolOpenState(params.payload.toolOpenState),
          assistant: normalizeTemplateAssistant(params.payload.assistant),
        },
      }
      : {}),
    updatedAt: nowIso(),
  };
  store.templates[index] = next;
  writeStore(store, params.homeDir);
  return next;
}

export function deleteAiStrategyTemplate(id: string, homeDir?: string): boolean {
  const store = readStore(homeDir);
  const next = store.templates.filter((item) => item.id !== id);
  if (next.length === store.templates.length) {
    return false;
  }
  writeStore({ schemaVersion: 1, templates: next }, homeDir);
  return true;
}
