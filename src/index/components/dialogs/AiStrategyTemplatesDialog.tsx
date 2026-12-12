import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { ACP_PROVIDER_OPTIONS } from '@/common/acpModelConfig';
import { MAIN_IDE_OPTIONS } from '@/common/ide';
import { normalizePromptClientPreference } from '@/common/promptExecution';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { PromptClientPreference } from '../../types';
import { LocalAgentPathSettings } from '../settings/LocalAgentPathSettings';
import {
  buildAiStrategyTemplatesAiPrompt,
  LOCAL_DESKTOP_AGENT_PATH_OPTIONS,
  readLocalAgentPathEntries,
  type LocalAgentPathEntry,
  type LocalAgentToolOpenState,
} from '../settings/localAgentSettings';

type AiStrategyTemplatePayload = {
  automation: {
    conversationPromptClient: PromptClientPreference;
    conversationModel: string | null;
    defaultIDE: string;
    injectLocalAiEntry: boolean;
    launchLocalAiApp: boolean;
    acp: {
      mode: 'prompt' | 'exec';
      permission: 'approve-all';
      timeout: number;
    };
    annotationPromptClient: PromptClientPreference;
    annotationModel: string | null;
    canvasPromptClient: PromptClientPreference;
    canvasModel: string | null;
    agentRunConcurrency: number;
    autoClearCompletedComments: boolean;
  };
  ai: {
    imageGeneration: { baseUrl: string; apiKey: string; model: string; lastTest?: unknown };
    doubao: { appId: string; accessKey: string; speaker: string };
    processing: { baseUrl: string; apiKey: string; model: string };
    vision: {
      endpoint: string;
      apiKey: string;
      model: string;
      family: '' | 'qwen3' | 'doubao-seed';
      responseFormat: 'auto' | 'none';
    };
  };
  toolOpenState: LocalAgentToolOpenState;
  assistant: {
    webBaseUrl: string | null;
    apiBaseUrl: string | null;
  };
};

export interface AiStrategyTemplateItem {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  payload: AiStrategyTemplatePayload;
}

interface AiStrategyTemplatesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const DEFAULT_CLI_AGENT: NonNullable<PromptClientPreference> = 'acp:cursor';
const DEFAULT_LOCAL_APP = 'cursor';

function desktopEntriesToToolOpenState(entries: readonly LocalAgentPathEntry[]): LocalAgentToolOpenState {
  const optionMap = new Map(LOCAL_DESKTOP_AGENT_PATH_OPTIONS.map((option) => [option.agent, option]));
  const next: LocalAgentToolOpenState = {};
  for (const entry of entries) {
    const option = optionMap.get(String(entry.agent || '').trim());
    const path = String(entry.path || '').trim();
    if (!option || !path) {
      continue;
    }
    next[option.stateKey] = {
      [option.pathField]: path,
    };
  }
  return next;
}

function mergeDesktopToolOpenState(
  current: LocalAgentToolOpenState | undefined,
  desktopEntries: readonly LocalAgentPathEntry[],
): LocalAgentToolOpenState {
  const preserved = Object.fromEntries(
    Object.entries(current || {}).filter(([key]) => !key.startsWith('ide:') && !key.startsWith('local-app:')),
  );
  return {
    ...preserved,
    ...desktopEntriesToToolOpenState(desktopEntries),
  };
}

function createDefaultPayload(): AiStrategyTemplatePayload {
  return {
    automation: {
      conversationPromptClient: DEFAULT_CLI_AGENT,
      conversationModel: null,
      defaultIDE: DEFAULT_LOCAL_APP,
      injectLocalAiEntry: true,
      launchLocalAiApp: true,
      acp: {
        mode: 'prompt',
        permission: 'approve-all',
        timeout: 1800,
      },
      annotationPromptClient: DEFAULT_CLI_AGENT,
      annotationModel: null,
      canvasPromptClient: DEFAULT_CLI_AGENT,
      canvasModel: null,
      agentRunConcurrency: 5,
      autoClearCompletedComments: true,
    },
    ai: {
      imageGeneration: {
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-image-2',
      },
      doubao: {
        appId: '',
        accessKey: '',
        speaker: '',
      },
      processing: {
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-4.1-mini',
      },
      vision: {
        endpoint: '',
        apiKey: '',
        model: '',
        family: '',
        responseFormat: 'auto',
      },
    },
    toolOpenState: {},
    assistant: {
      webBaseUrl: null,
      apiBaseUrl: null,
    },
  };
}

function normalizeAssistantUrl(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().replace(/\/+$/u, '');
  return trimmed || null;
}

function resolveSharedCliAgent(payload: AiStrategyTemplatePayload): PromptClientPreference {
  const clients = [
    payload.automation.conversationPromptClient,
    payload.automation.annotationPromptClient,
    payload.automation.canvasPromptClient,
  ];
  const first = clients[0];
  if (!first || first === 'manual') {
    return null;
  }
  return clients.every((client) => client === first) ? first : null;
}

function applySharedCliAgent(
  payload: AiStrategyTemplatePayload,
  client: NonNullable<PromptClientPreference>,
): AiStrategyTemplatePayload {
  const normalized = client === 'manual' ? DEFAULT_CLI_AGENT : client;
  return {
    ...payload,
    automation: {
      ...payload.automation,
      conversationPromptClient: normalized,
      annotationPromptClient: normalized,
      canvasPromptClient: normalized,
    },
  };
}

function normalizeCliAgentPreference(value: unknown): PromptClientPreference {
  const normalized = normalizePromptClientPreference(value);
  if (!normalized || normalized === 'manual') {
    return DEFAULT_CLI_AGENT;
  }
  return normalized;
}

function normalizeToolOpenState(value: unknown): LocalAgentToolOpenState {
  if (!value || typeof value !== 'object') {
    return {};
  }
  const next: LocalAgentToolOpenState = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const normalized: LocalAgentToolOpenState[string] = {};
    if (typeof record.executablePath === 'string' && record.executablePath.trim()) {
      normalized.executablePath = record.executablePath.trim();
    }
    if (typeof record.commandPath === 'string' && record.commandPath.trim()) {
      normalized.commandPath = record.commandPath.trim();
    }
    if (typeof record.appPathName === 'string' && record.appPathName.trim()) {
      normalized.appPathName = record.appPathName.trim();
    }
    if (typeof record.lastOpenMode === 'string' && record.lastOpenMode.trim()) {
      normalized.lastOpenMode = record.lastOpenMode.trim();
    }
    if (Object.keys(normalized).length > 0) {
      next[key] = normalized;
    }
  }
  return next;
}

function normalizeDefaultIde(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || raw === 'none') {
    return DEFAULT_LOCAL_APP;
  }
  return raw;
}

function normalizePayload(input: unknown): AiStrategyTemplatePayload {
  const fallback = createDefaultPayload();
  const source = input && typeof input === 'object' ? input as Record<string, any> : {};
  const automation = source.automation && typeof source.automation === 'object' ? source.automation : {};
  const ai = source.ai && typeof source.ai === 'object' ? source.ai : {};
  return {
    automation: {
      ...fallback.automation,
      conversationPromptClient: normalizeCliAgentPreference(automation.conversationPromptClient),
      conversationModel: typeof automation.conversationModel === 'string' ? automation.conversationModel : null,
      defaultIDE: normalizeDefaultIde(automation.defaultIDE),
      injectLocalAiEntry: automation.injectLocalAiEntry !== false,
      launchLocalAiApp: automation.launchLocalAiApp !== false,
      annotationPromptClient: normalizeCliAgentPreference(automation.annotationPromptClient),
      annotationModel: typeof automation.annotationModel === 'string' ? automation.annotationModel : null,
      canvasPromptClient: normalizeCliAgentPreference(automation.canvasPromptClient),
      canvasModel: typeof automation.canvasModel === 'string' ? automation.canvasModel : null,
      agentRunConcurrency: Number.isFinite(Number(automation.agentRunConcurrency))
        ? Math.min(10, Math.max(1, Math.trunc(Number(automation.agentRunConcurrency))))
        : 5,
      autoClearCompletedComments: automation.autoClearCompletedComments !== false,
      acp: {
        mode: automation?.acp?.mode === 'exec' ? 'exec' : 'prompt',
        permission: 'approve-all',
        timeout: Number.isFinite(Number(automation?.acp?.timeout))
          ? Math.max(1, Math.trunc(Number(automation.acp.timeout)))
          : 1800,
      },
    },
    ai: {
      imageGeneration: {
        baseUrl: String(ai?.imageGeneration?.baseUrl || fallback.ai.imageGeneration.baseUrl),
        apiKey: '',
        model: String(ai?.imageGeneration?.model || fallback.ai.imageGeneration.model),
      },
      doubao: {
        appId: String(ai?.doubao?.appId || ''),
        accessKey: '',
        speaker: String(ai?.doubao?.speaker || ''),
      },
      processing: {
        baseUrl: String(ai?.processing?.baseUrl || fallback.ai.processing.baseUrl),
        apiKey: '',
        model: String(ai?.processing?.model || fallback.ai.processing.model),
      },
      vision: {
        endpoint: String(ai?.vision?.endpoint || ''),
        apiKey: '',
        model: String(ai?.vision?.model || ''),
        family: ai?.vision?.family === 'qwen3' || ai?.vision?.family === 'doubao-seed'
          ? ai.vision.family
          : '',
        responseFormat: ai?.vision?.responseFormat === 'none' ? 'none' : 'auto',
      },
    },
    toolOpenState: normalizeToolOpenState(source.toolOpenState),
    assistant: {
      webBaseUrl: normalizeAssistantUrl(source?.assistant?.webBaseUrl),
      apiBaseUrl: normalizeAssistantUrl(source?.assistant?.apiBaseUrl),
    },
  };
}

async function fetchTemplates(): Promise<AiStrategyTemplateItem[]> {
  const response = await fetch('/api/ai-strategy-templates');
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error || '读取 AI 策略模板失败');
  }
  return Array.isArray(payload?.templates)
    ? payload.templates.map((item: any) => ({
      id: String(item.id),
      name: String(item.name || '未命名策略'),
      description: String(item.description || ''),
      createdAt: String(item.createdAt || ''),
      updatedAt: String(item.updatedAt || ''),
      payload: normalizePayload(item.payload),
    }))
    : [];
}

export function AiStrategyTemplatesDialog({ open, onOpenChange }: AiStrategyTemplatesDialogProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [templates, setTemplates] = useState<AiStrategyTemplateItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [payload, setPayload] = useState<AiStrategyTemplatePayload>(createDefaultPayload);

  const selected = useMemo(
    () => templates.find((item) => item.id === selectedId) || null,
    [selectedId, templates],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchTemplates();
      setTemplates(next);
      setSelectedId((current) => {
        if (current && next.some((item) => item.id === current)) {
          return current;
        }
        return next[0]?.id || null;
      });
    } catch (error: any) {
      toast.error(error?.message || '读取 AI 策略模板失败');
      setTemplates([]);
      setSelectedId(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    void load();
  }, [load, open]);

  useEffect(() => {
    if (!selected) {
      setName('');
      setDescription('');
      setPayload(createDefaultPayload());
      return;
    }
    setName(selected.name);
    setDescription(selected.description);
    setPayload(normalizePayload(selected.payload));
  }, [selected]);

  const updateAutomation = <K extends keyof AiStrategyTemplatePayload['automation']>(
    key: K,
    value: AiStrategyTemplatePayload['automation'][K],
  ) => {
    setPayload((previous) => ({
      ...previous,
      automation: {
        ...previous.automation,
        [key]: value,
      },
    }));
  };

  const handleCreate = async () => {
    setSaving(true);
    try {
      const response = await fetch('/api/ai-strategy-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `策略 ${templates.length + 1}`,
          description: '默认使用 Cursor（本地应用 / 本地 ACP / 本地 CLI Agent）',
          payload: createDefaultPayload(),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || '创建模板失败');
      }
      toast.success('已创建策略模板');
      await load();
      if (typeof body?.template?.id === 'string') {
        setSelectedId(body.template.id);
      }
    } catch (error: any) {
      toast.error(error?.message || '创建模板失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!selectedId) {
      toast.error('请先选择模板');
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error('请填写模板名称');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/ai-strategy-templates/${encodeURIComponent(selectedId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          description: description.trim(),
          payload: normalizePayload(payload),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || '保存模板失败');
      }
      toast.success('模板已保存');
      await load();
    } catch (error: any) {
      toast.error(error?.message || '保存模板失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) {
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/ai-strategy-templates/${encodeURIComponent(selectedId)}`, {
        method: 'DELETE',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || '删除模板失败');
      }
      toast.success('模板已删除');
      setSelectedId(null);
      await load();
    } catch (error: any) {
      toast.error(error?.message || '删除模板失败');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyStrategyPrompt = async () => {
    try {
      const makeApiOrigin = window.location.origin;
      await navigator.clipboard.writeText(buildAiStrategyTemplatesAiPrompt({
        makeApiOrigin,
        templateId: selectedId || undefined,
        homeDirHint: '研发环境 ~/.axhub-make-dev/.axhub/make；正式环境 ~/.axhub/make',
      }));
      toast.success('已复制 AI 策略配置提示词');
    } catch {
      toast.error('复制 AI 策略配置提示词失败');
    }
  };

  const renderPurposeRow = (
    label: string,
    clientKey: 'conversationPromptClient' | 'annotationPromptClient' | 'canvasPromptClient',
    modelKey: 'conversationModel' | 'annotationModel' | 'canvasModel',
    allowManual = true,
  ) => {
    const clientValue = payload.automation[clientKey];
    return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
        <div className="text-sm font-medium">{label}</div>
        <Select
          value={clientValue || undefined}
          onValueChange={(value) => updateAutomation(clientKey, normalizePromptClientPreference(value))}
        >
          <SelectTrigger clearable hasValue={Boolean(clientValue)} onClear={() => updateAutomation(clientKey, null)} className="h-8">
            <SelectValue placeholder="选择 Agent" />
          </SelectTrigger>
          <SelectContent>
            {ACP_PROVIDER_OPTIONS.map((option) => (
              <SelectItem key={option.client} value={option.client}>
                {option.label}
              </SelectItem>
            ))}
            {allowManual ? <SelectItem value="manual">手动</SelectItem> : null}
          </SelectContent>
        </Select>
        <Input
          className="h-8"
          value={payload.automation[modelKey] || ''}
          onChange={(event) => updateAutomation(modelKey, event.target.value || null)}
          placeholder="模型（可选）"
          disabled={!clientValue}
        />
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(860px,calc(100vh-48px))] w-[min(96vw,980px)] max-w-[980px] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle>AI 策略模板</DialogTitle>
          <DialogDescription>
            配置可复用的 AI 策略模板。新建项目时可选择模板，把策略写入该项目。
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="flex min-h-0 flex-col border-b md:border-b-0 md:border-r">
            <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
              <span className="text-xs font-medium text-muted-foreground">模板列表</span>
              <Button type="button" size="sm" className="h-7 gap-1" onClick={() => void handleCreate()} disabled={loading || saving}>
                <Plus className="h-3.5 w-3.5" />
                新建
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {loading ? (
                <div className="flex h-32 items-center justify-center text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </div>
              ) : templates.length === 0 ? (
                <div className="px-2 py-8 text-center text-xs text-muted-foreground">还没有模板，点击新建开始配置</div>
              ) : (
                templates.map((template) => {
                  const active = template.id === selectedId;
                  return (
                    <button
                      key={template.id}
                      type="button"
                      className={`mb-1 flex w-full flex-col rounded-md px-2.5 py-2 text-left transition-colors ${
                        active ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/70'
                      }`}
                      onClick={() => setSelectedId(template.id)}
                    >
                      <span className="truncate text-[13px] font-medium">{template.name}</span>
                      {template.description ? (
                        <span className="truncate text-[11px] text-muted-foreground">{template.description}</span>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          <section className="min-h-0 overflow-y-auto px-5 py-4">
            {!selected ? (
              <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-muted-foreground">
                选择左侧模板，或新建一个模板
              </div>
            ) : (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-1">
                    <Label htmlFor="ai-strategy-name">模板名称</Label>
                    <Input id="ai-strategy-name" className="h-8" value={name} onChange={(event) => setName(event.target.value)} />
                  </div>
                  <div className="space-y-1.5 sm:col-span-1">
                    <Label htmlFor="ai-strategy-description">说明</Label>
                    <Input
                      id="ai-strategy-description"
                      className="h-8"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="可选"
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border p-3">
                  <div className="text-sm font-medium">本地 CLI Agent</div>
                  <div className="space-y-1.5">
                    <Label>默认 CLI Agent</Label>
                    <Select
                      value={resolveSharedCliAgent(payload) || undefined}
                      onValueChange={(value) => {
                        const next = normalizePromptClientPreference(value);
                        if (!next || next === 'manual') {
                          return;
                        }
                        setPayload((previous) => applySharedCliAgent(previous, next));
                      }}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue placeholder="选择默认 CLI Agent（将同步到对话/批注/画布）" />
                      </SelectTrigger>
                      <SelectContent>
                        {ACP_PROVIDER_OPTIONS.map((option) => (
                          <SelectItem key={option.client} value={option.client}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="text-[11px] text-muted-foreground">
                      默认使用 Cursor CLI。修改后会同步到下方三个用途。
                    </div>
                  </div>
                  {renderPurposeRow('对话 AI', 'conversationPromptClient', 'conversationModel')}
                  {renderPurposeRow('批注 AI', 'annotationPromptClient', 'annotationModel', false)}
                  {renderPurposeRow('画布 AI', 'canvasPromptClient', 'canvasModel')}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>批注并发数</Label>
                      <Input
                        className="h-8 w-28"
                        type="number"
                        min={1}
                        max={10}
                        value={payload.automation.agentRunConcurrency}
                        onChange={(event) => updateAutomation(
                          'agentRunConcurrency',
                          Math.min(10, Math.max(1, Math.trunc(Number(event.target.value) || 1))),
                        )}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                      <div className="text-sm">任务完成后自动清空批注</div>
                      <Switch
                        checked={payload.automation.autoClearCompletedComments}
                        onCheckedChange={(checked) => updateAutomation('autoClearCompletedComments', checked === true)}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border p-3">
                  <div className="text-sm font-medium">本地应用</div>
                  <div className="space-y-1.5">
                    <Label>默认打开应用</Label>
                    <Select
                      value={payload.automation.defaultIDE || DEFAULT_LOCAL_APP}
                      onValueChange={(value) => updateAutomation('defaultIDE', value || DEFAULT_LOCAL_APP)}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue placeholder="选择默认本地应用" />
                      </SelectTrigger>
                      <SelectContent>
                        {MAIN_IDE_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="text-[11px] text-muted-foreground">
                      默认使用 Cursor。用于「打开 AI / 打开项目」时的首选本地应用。
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                    <div>
                      <div className="text-sm">注入 Axhub Make 入口</div>
                      <div className="text-[11px] text-muted-foreground">打开本地 AI 应用时注入 Make 入口</div>
                    </div>
                    <Switch
                      checked={payload.automation.injectLocalAiEntry}
                      onCheckedChange={(checked) => updateAutomation('injectLocalAiEntry', checked === true)}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                    <div>
                      <div className="text-sm">额外启动应用</div>
                      <div className="text-[11px] text-muted-foreground">关闭后优先复用已打开的本地 AI 应用</div>
                    </div>
                    <Switch
                      checked={payload.automation.launchLocalAiApp}
                      onCheckedChange={(checked) => updateAutomation('launchLocalAiApp', checked === true)}
                    />
                  </div>
                  <LocalAgentPathSettings
                    group="desktop"
                    options={LOCAL_DESKTOP_AGENT_PATH_OPTIONS}
                    value={readLocalAgentPathEntries(payload.toolOpenState, 'desktop')}
                    onChange={(entries) => setPayload((previous) => ({
                      ...previous,
                      toolOpenState: mergeDesktopToolOpenState(previous.toolOpenState, entries),
                    }))}
                  />
                </div>

                <div className="space-y-3 rounded-xl border p-3">
                  <div className="text-sm font-medium">本地 ACP</div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>ACP Web 地址</Label>
                      <Input
                        className="h-8"
                        value={payload.assistant.webBaseUrl || ''}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          assistant: {
                            ...previous.assistant,
                            webBaseUrl: event.target.value.trim() || null,
                          },
                        }))}
                        placeholder="例如 http://localhost:32124"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>ACP API 地址</Label>
                      <Input
                        className="h-8"
                        value={payload.assistant.apiBaseUrl || ''}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          assistant: {
                            ...previous.assistant,
                            apiBaseUrl: event.target.value.trim() || null,
                          },
                        }))}
                        placeholder="例如 http://localhost:32124/api"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>执行模式</Label>
                      <Select
                        value={payload.automation.acp.mode}
                        onValueChange={(value) => setPayload((previous) => ({
                          ...previous,
                          automation: {
                            ...previous.automation,
                            acp: {
                              ...previous.automation.acp,
                              mode: value === 'exec' ? 'exec' : 'prompt',
                            },
                          },
                        }))}
                      >
                        <SelectTrigger className="h-8">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="prompt">prompt</SelectItem>
                          <SelectItem value="exec">exec</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>超时（秒）</Label>
                      <Input
                        className="h-8"
                        type="number"
                        min={60}
                        value={payload.automation.acp.timeout}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          automation: {
                            ...previous.automation,
                            acp: {
                              ...previous.automation.acp,
                              timeout: Math.max(60, Math.trunc(Number(event.target.value) || 1800)),
                            },
                          },
                        }))}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border p-3">
                  <div className="text-sm font-medium">AI 服务（不含密钥）</div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>生图 Base URL</Label>
                      <Input
                        className="h-8"
                        value={payload.ai.imageGeneration.baseUrl}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          ai: {
                            ...previous.ai,
                            imageGeneration: { ...previous.ai.imageGeneration, baseUrl: event.target.value },
                          },
                        }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>生图模型</Label>
                      <Input
                        className="h-8"
                        value={payload.ai.imageGeneration.model}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          ai: {
                            ...previous.ai,
                            imageGeneration: { ...previous.ai.imageGeneration, model: event.target.value },
                          },
                        }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>网页任务 Base URL</Label>
                      <Input
                        className="h-8"
                        value={payload.ai.processing.baseUrl}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          ai: {
                            ...previous.ai,
                            processing: { ...previous.ai.processing, baseUrl: event.target.value },
                          },
                        }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>网页任务模型</Label>
                      <Input
                        className="h-8"
                        value={payload.ai.processing.model}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          ai: {
                            ...previous.ai,
                            processing: { ...previous.ai.processing, model: event.target.value },
                          },
                        }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>视觉 Endpoint</Label>
                      <Input
                        className="h-8"
                        value={payload.ai.vision.endpoint}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          ai: {
                            ...previous.ai,
                            vision: { ...previous.ai.vision, endpoint: event.target.value },
                          },
                        }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>视觉模型</Label>
                      <Input
                        className="h-8"
                        value={payload.ai.vision.model}
                        onChange={(event) => setPayload((previous) => ({
                          ...previous,
                          ai: {
                            ...previous.ai,
                            vision: { ...previous.ai.vision, model: event.target.value },
                          },
                        }))}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <DialogFooter className="gap-2 border-t px-5 py-3 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="gap-1 text-destructive hover:text-destructive"
              disabled={!selectedId || saving || loading}
              onClick={() => void handleDelete()}
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除模板
            </Button>
            <Button type="button" variant="outline" onClick={() => void handleCopyStrategyPrompt()}>
              复制 AI 策略提示词
            </Button>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              关闭
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={!selectedId || saving || loading}>
              {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
              保存
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default AiStrategyTemplatesDialog;
