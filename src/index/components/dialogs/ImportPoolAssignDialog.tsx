import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface ImportPoolPendingItem {
  importId: string;
  pageName: string;
  displayName?: string;
  outputRelativeDir: string;
  createdAt: string;
  status: 'pending' | 'assigned' | 'kept';
}

export interface ImportPoolProjectOption {
  id: string;
  name: string;
}

interface ImportPoolAssignDialogProps {
  projects: ImportPoolProjectOption[];
  poolProjectId?: string;
  pollMs?: number;
  onAssigned?: (item: ImportPoolPendingItem, targetProjectId: string | null) => void;
}

async function fetchPendingImports(): Promise<{
  poolProjectId: string;
  items: ImportPoolPendingItem[];
}> {
  const response = await fetch('/api/import-pool/pending');
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error || '读取导入池失败');
  }
  return {
    poolProjectId: typeof payload?.poolProjectId === 'string' ? payload.poolProjectId : 'axhub-import-pool',
    items: Array.isArray(payload?.items) ? payload.items : [],
  };
}

async function assignImport(params: {
  importId: string;
  targetProjectId?: string;
  keepInPool?: boolean;
}): Promise<ImportPoolPendingItem> {
  const response = await fetch('/api/import-pool/assign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error || '分配导入失败');
  }
  return payload?.item as ImportPoolPendingItem;
}

export function ImportPoolAssignDialog({
  projects,
  poolProjectId = 'axhub-import-pool',
  pollMs = 2500,
  onAssigned,
}: ImportPoolAssignDialogProps) {
  const [pending, setPending] = useState<ImportPoolPendingItem[]>([]);
  const [activeImportId, setActiveImportId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const result = await fetchPendingImports();
      setPending(result.items);
      setActiveImportId((current) => {
        if (current && result.items.some((item) => item.importId === current)) {
          return current;
        }
        return result.items[0]?.importId || null;
      });
    } catch {
      // Ignore transient poll failures.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [pollMs, refresh]);

  const activeItem = useMemo(
    () => pending.find((item) => item.importId === activeImportId) || null,
    [activeImportId, pending],
  );

  const projectOptions = useMemo(
    () => projects.filter((project) => project.id !== poolProjectId),
    [poolProjectId, projects],
  );

  useEffect(() => {
    if (!selectedProjectId && projectOptions[0]?.id) {
      setSelectedProjectId(projectOptions[0].id);
    }
  }, [projectOptions, selectedProjectId]);

  const open = Boolean(activeItem);

  const handleKeepInPool = async () => {
    if (!activeItem) return;
    setSubmitting(true);
    try {
      const item = await assignImport({ importId: activeItem.importId, keepInPool: true });
      toast.success('已保留在导入池');
      onAssigned?.(item, null);
      await refresh();
    } catch (error: any) {
      toast.error(error?.message || '保留失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssign = async () => {
    if (!activeItem || !selectedProjectId) {
      toast.error('请选择要加入的项目');
      return;
    }
    setSubmitting(true);
    try {
      const item = await assignImport({
        importId: activeItem.importId,
        targetProjectId: selectedProjectId,
      });
      const targetName = projectOptions.find((project) => project.id === selectedProjectId)?.name || selectedProjectId;
      toast.success(`已加入项目：${targetName}`);
      onAssigned?.(item, selectedProjectId);
      await refresh();
    } catch (error: any) {
      toast.error(error?.message || '加入项目失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent className="w-[min(92vw,460px)] max-w-[460px] overflow-hidden rounded-[20px] border-border bg-card p-0 text-sm shadow-md [&>[data-dialog-close]]:hidden">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle>网页导入确认</DialogTitle>
          <DialogDescription>
            扩展采集的页面已进入导入池。请选择加入哪个项目；也可以暂时留在导入池，避免覆盖其他项目内容。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 px-5 py-4">
          <div className="rounded-xl bg-muted/40 px-3 py-2">
            <div className="text-xs text-muted-foreground">导入页面</div>
            <div className="mt-1 font-medium text-foreground">
              {activeItem?.displayName || activeItem?.pageName || '未命名页面'}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {activeItem?.outputRelativeDir}
            </div>
          </div>
          <label className="block space-y-2">
            <span className="text-xs text-muted-foreground">加入项目</span>
            <select
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
              value={selectedProjectId}
              onChange={(event) => setSelectedProjectId(event.target.value)}
              disabled={submitting || projectOptions.length === 0}
            >
              {projectOptions.length === 0 ? (
                <option value="">暂无可用项目</option>
              ) : (
                projectOptions.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name || project.id}
                  </option>
                ))
              )}
            </select>
          </label>
          {pending.length > 1 ? (
            <div className="text-xs text-muted-foreground">
              还有 {pending.length - 1} 个待处理导入
            </div>
          ) : null}
        </div>
        <DialogFooter className="gap-2 border-t border-border px-5 py-4 sm:justify-between">
          <Button type="button" variant="outline" disabled={submitting} onClick={() => void handleKeepInPool()}>
            留在导入池
          </Button>
          <Button type="button" disabled={submitting || !selectedProjectId} onClick={() => void handleAssign()}>
            加入所选项目
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default ImportPoolAssignDialog;
