import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { listImportPoolMoveTargets } from './importPoolSidebar';
import { moveImportPoolPage } from './importPool.api';
import type { ImportPoolProjectRef } from './constants';

export interface ImportPoolMovePage {
  name: string;
  displayName?: string;
}

interface ImportPoolMoveDialogProps {
  page: ImportPoolMovePage | null;
  projects: Array<ImportPoolProjectRef & { name?: string }>;
  activeProjectId?: string | null;
  onClose: () => void;
  onMoved: () => void | Promise<void>;
}

export function ImportPoolMoveDialog({
  page,
  projects,
  activeProjectId,
  onClose,
  onMoved,
}: ImportPoolMoveDialogProps) {
  const targets = useMemo(
    () => listImportPoolMoveTargets(projects, activeProjectId),
    [activeProjectId, projects],
  );
  const [targetProjectId, setTargetProjectId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setTargetProjectId(targets[0]?.id || '');
  }, [page?.name, targets]);

  const handleSubmit = async () => {
    if (!page || !targetProjectId) {
      toast.error('请选择目标项目');
      return;
    }
    setSubmitting(true);
    try {
      await moveImportPoolPage({
        outputRelativeDir: page.name,
        targetProjectId,
        displayName: page.displayName || page.name,
      });
      const targetName = targets.find((project) => project.id === targetProjectId)?.name || targetProjectId;
      toast.success(`已移动到项目：${targetName}`);
      await onMoved();
    } catch (error: any) {
      toast.error(error?.message || '移动到项目失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={Boolean(page)}
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
    >
      <DialogContent className="w-[min(92vw,420px)] max-w-[420px] rounded-[20px] border-border bg-card p-0 text-sm shadow-md">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle>移动到项目</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 px-5 py-4">
          <div className="rounded-xl bg-muted/40 px-3 py-2">
            <div className="text-xs text-muted-foreground">导入页面</div>
            <div className="mt-1 font-medium text-foreground">
              {page?.displayName || page?.name || '未命名页面'}
            </div>
          </div>
          <label className="block space-y-2">
            <span className="text-xs text-muted-foreground">目标项目</span>
            <select
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
              value={targetProjectId}
              onChange={(event) => setTargetProjectId(event.target.value)}
              disabled={submitting || targets.length === 0}
            >
              {targets.length === 0 ? (
                <option value="">暂无可用项目</option>
              ) : (
                targets.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name || project.id}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>
        <DialogFooter className="gap-2 border-t border-border px-5 py-4 sm:justify-end">
          <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>
            取消
          </Button>
          <Button type="button" disabled={submitting || !targetProjectId} onClick={() => void handleSubmit()}>
            移动到所选项目
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
