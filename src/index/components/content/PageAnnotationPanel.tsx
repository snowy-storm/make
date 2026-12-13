import { useEffect, useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { PageAnnotationSummary } from '@/common/web-editor-types';

interface PageAnnotationPanelProps {
    annotations: PageAnnotationSummary[];
    executing?: boolean;
    onClose: () => void;
    onFocus: (elementKey: string) => void;
    onDelete: (elementKey: string) => void;
    onExecute: (elementKeys: string[], overallInstruction: string) => void | Promise<unknown>;
}

const KIND_LABEL: Record<PageAnnotationSummary['kind'], string> = {
    element: '元素',
    point: '点',
    rect: '框',
};

const TASK_LABEL: Record<PageAnnotationSummary['taskState'], string> = {
    idle: '未处理',
    editing: '执行中',
    completed: '已完成',
    error: '失败',
};

function noteExcerpt(note: string): string {
    const text = note.replace(/\s+/g, ' ').trim();
    if (!text) return '还没有写下想法';
    return text.length > 72 ? `${text.slice(0, 72)}…` : text;
}

export default function PageAnnotationPanel({
    annotations,
    executing = false,
    onClose,
    onFocus,
    onDelete,
    onExecute,
}: PageAnnotationPanelProps) {
    const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
    const [overallInstruction, setOverallInstruction] = useState('');
    const [focusedKey, setFocusedKey] = useState<string | null>(null);

    const annotationKeys = useMemo(
        () => annotations.map((item) => item.elementKey),
        [annotations],
    );

    useEffect(() => {
        setSelectedKeys((current) => current.filter((key) => annotationKeys.includes(key)));
        setFocusedKey((current) => (current && annotationKeys.includes(current) ? current : null));
    }, [annotationKeys]);

    const toggleSelected = (elementKey: string) => {
        setSelectedKeys((current) => (
            current.includes(elementKey)
                ? current.filter((key) => key !== elementKey)
                : [...current, elementKey]
        ));
    };

    const handleExecute = () => {
        if (selectedKeys.length === 0 || executing) return;
        void onExecute(selectedKeys, overallInstruction);
    };

    return (
        <aside className="flex w-[320px] shrink-0 flex-col border-l border-border bg-background">
            <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <div>
                    <div className="text-sm font-medium text-foreground">本页标注</div>
                    <div className="text-xs text-muted-foreground">{annotations.length} 条</div>
                </div>
                <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="关闭本页标注" onClick={onClose}>
                    <X />
                </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
                {annotations.length === 0 ? (
                    <p className="px-3 py-6 text-sm leading-6 text-muted-foreground">
                        还没有标注。先用选点、选框或选择元素，在页面上写下想法。
                    </p>
                ) : (
                    <ul className="flex flex-col">
                        {annotations.map((item) => {
                            const selected = selectedKeys.includes(item.elementKey);
                            const focused = focusedKey === item.elementKey;
                            return (
                                <li key={item.elementKey} className={cn('border-b border-border', focused && 'bg-secondary/60')}>
                                    <div className="flex items-start gap-2 px-3 py-2">
                                        <input
                                            type="checkbox"
                                            className="mt-1 size-3.5 shrink-0 accent-primary"
                                            checked={selected}
                                            aria-label={`选择${KIND_LABEL[item.kind]}标注`}
                                            onChange={() => toggleSelected(item.elementKey)}
                                        />
                                        <button
                                            type="button"
                                            className="min-w-0 flex-1 text-left"
                                            onClick={() => {
                                                setFocusedKey(item.elementKey);
                                                onFocus(item.elementKey);
                                            }}
                                        >
                                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                <span>{KIND_LABEL[item.kind]}</span>
                                                <span>{TASK_LABEL[item.taskState]}</span>
                                            </div>
                                            <div className="mt-1 text-sm leading-5 text-foreground">{noteExcerpt(item.note)}</div>
                                        </button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="size-7 shrink-0"
                                            aria-label="删除标注"
                                            onClick={() => onDelete(item.elementKey)}
                                        >
                                            <Trash2 />
                                        </Button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
            <div className="flex flex-col gap-2 border-t border-border p-3">
                <label className="text-xs text-muted-foreground" htmlFor="page-annotation-overall-instruction">
                    整体指令
                </label>
                <Textarea
                    id="page-annotation-overall-instruction"
                    value={overallInstruction}
                    placeholder="说明这几条标注如何配合。留空则按各条原文执行。"
                    className="min-h-[72px]"
                    onChange={(event) => setOverallInstruction(event.target.value)}
                />
                <Button
                    type="button"
                    size="sm"
                    disabled={selectedKeys.length === 0 || executing}
                    onClick={handleExecute}
                >
                    {executing ? '正在交给 AI…' : '交给 AI 执行'}
                </Button>
            </div>
        </aside>
    );
}
