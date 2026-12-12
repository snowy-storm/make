import fs from 'node:fs';
import path from 'node:path';

import { getProjectAiConfigPath } from './paths.ts';
import type { MakeServerConfig } from './server-config.ts';
import type { AiStrategyTemplatePayload } from './ai-strategy-templates.ts';

export type ProjectAiConfig = AiStrategyTemplatePayload;

function stripSecretsFromAi(ai: MakeServerConfig['ai']): MakeServerConfig['ai'] {
  return {
    imageGeneration: { ...ai.imageGeneration, apiKey: '' },
    doubao: { ...ai.doubao, accessKey: '' },
    processing: { ...ai.processing, apiKey: '' },
    vision: { ...ai.vision, apiKey: '' },
  };
}

export function readProjectAiConfig(projectRoot: string): ProjectAiConfig | null {
  const filePath = getProjectAiConfigPath(projectRoot);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<ProjectAiConfig>;
    if (!parsed?.automation || !parsed?.ai) {
      return null;
    }
    return {
      automation: parsed.automation as MakeServerConfig['automation'],
      ai: stripSecretsFromAi(parsed.ai as MakeServerConfig['ai']),
      ...(parsed.toolOpenState && typeof parsed.toolOpenState === 'object'
        ? { toolOpenState: parsed.toolOpenState as MakeServerConfig['toolOpenState'] }
        : {}),
      ...(parsed.assistant && typeof parsed.assistant === 'object'
        ? { assistant: parsed.assistant as MakeServerConfig['assistant'] }
        : {}),
    };
  } catch {
    return null;
  }
}

export function writeProjectAiConfig(projectRoot: string, config: ProjectAiConfig): ProjectAiConfig {
  const filePath = getProjectAiConfigPath(projectRoot);
  const payload: ProjectAiConfig = {
    automation: config.automation,
    ai: stripSecretsFromAi(config.ai),
    ...(config.toolOpenState && typeof config.toolOpenState === 'object'
      ? { toolOpenState: config.toolOpenState }
      : {}),
    ...(config.assistant && typeof config.assistant === 'object'
      ? { assistant: config.assistant }
      : {}),
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return payload;
}

export function applyProjectAiOverlay(
  serverConfig: MakeServerConfig,
  projectRoot: string,
): MakeServerConfig {
  const projectAi = readProjectAiConfig(projectRoot);
  if (!projectAi) {
    return serverConfig;
  }
  return {
    ...serverConfig,
    automation: {
      ...serverConfig.automation,
      ...projectAi.automation,
    },
    ai: {
      imageGeneration: {
        ...serverConfig.ai.imageGeneration,
        ...projectAi.ai.imageGeneration,
        // Keep global secrets unless project explicitly set a non-empty key (templates never do).
        apiKey: projectAi.ai.imageGeneration.apiKey || serverConfig.ai.imageGeneration.apiKey,
      },
      doubao: {
        ...serverConfig.ai.doubao,
        ...projectAi.ai.doubao,
        accessKey: projectAi.ai.doubao.accessKey || serverConfig.ai.doubao.accessKey,
      },
      processing: {
        ...serverConfig.ai.processing,
        ...projectAi.ai.processing,
        apiKey: projectAi.ai.processing.apiKey || serverConfig.ai.processing.apiKey,
      },
      vision: {
        ...serverConfig.ai.vision,
        ...projectAi.ai.vision,
        apiKey: projectAi.ai.vision.apiKey || serverConfig.ai.vision.apiKey,
      },
    },
    toolOpenState: {
      ...serverConfig.toolOpenState,
      ...(projectAi.toolOpenState || {}),
    },
    assistant: {
      ...serverConfig.assistant,
      ...(projectAi.assistant || {}),
    },
  };
}
