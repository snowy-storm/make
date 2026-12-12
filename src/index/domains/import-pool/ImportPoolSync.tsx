import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

import { fetchActiveImportPoolIds } from './importPool.api';

interface ImportPoolSyncProps {
  pollMs?: number;
  onPoolChanged?: () => void;
}

export function ImportPoolSync({
  pollMs = 2500,
  onPoolChanged,
}: ImportPoolSyncProps) {
  const onPoolChangedRef = useRef(onPoolChanged);
  onPoolChangedRef.current = onPoolChanged;

  useEffect(() => {
    let stopped = false;
    const seen = new Set<string>();
    let ready = false;

    const tick = async () => {
      try {
        const ids = await fetchActiveImportPoolIds();
        if (stopped) return;
        if (ready) {
          const fresh = ids.filter((id) => !seen.has(id));
          if (fresh.length > 0) {
            toast.success(fresh.length === 1 ? '页面已进入导入池' : `${fresh.length} 个页面已进入导入池`);
            onPoolChangedRef.current?.();
          }
        }
        seen.clear();
        for (const id of ids) seen.add(id);
        ready = true;
      } catch {
        // Ignore transient poll failures.
      }
    };

    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, pollMs);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [pollMs]);

  return null;
}
