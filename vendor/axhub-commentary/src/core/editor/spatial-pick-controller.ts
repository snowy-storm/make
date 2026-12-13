import type { CommentaryPickMode } from '../../web-editor-types';
import { MIN_RECT_DRAG_PX, type SpatialViewportRect } from './spatial-target';

export interface SpatialPickCommit {
  kind: 'point' | 'rect';
  rect: SpatialViewportRect;
}

export function createSpatialPickController(options: {
  container: HTMLElement;
  onCommit: (commit: SpatialPickCommit) => void;
}): {
  setMode: (mode: CommentaryPickMode) => void;
  setSuspended: (suspended: boolean) => void;
  dispose: () => void;
} {
  const overlay = document.createElement('div');
  overlay.setAttribute('data-axhub-spatial-pick', 'true');
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.zIndex = '8000';
  overlay.style.background = 'transparent';
  overlay.style.pointerEvents = 'none';
  overlay.style.cursor = 'crosshair';
  const draft = document.createElement('div');
  draft.style.position = 'fixed';
  draft.style.display = 'none';
  draft.style.border = '1.5px solid #008F5D';
  draft.style.background = 'rgba(0, 143, 93, 0.16)';
  draft.style.pointerEvents = 'none';
  overlay.append(draft);
  options.container.append(overlay);

  let mode: CommentaryPickMode = 'off';
  let suspended = false;
  let dragging = false;
  let startX = 0;
  let startY = 0;

  function syncPointerEvents(): void {
    const active = (mode === 'point' || mode === 'rect') && !suspended;
    overlay.style.pointerEvents = active ? 'auto' : 'none';
    overlay.style.cursor = active ? 'crosshair' : 'default';
    if (!active) {
      dragging = false;
      draft.style.display = 'none';
    }
  }

  function commitRect(kind: 'point' | 'rect', left: number, top: number, width: number, height: number): void {
    options.onCommit({
      kind,
      rect: { left, top, width, height },
    });
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    if (mode !== 'point' && mode !== 'rect') return;
    if (suspended) return;
    event.preventDefault();
    event.stopPropagation();
    if (mode === 'point') {
      commitRect('point', event.clientX, event.clientY, 1, 1);
      return;
    }
    dragging = true;
    startX = event.clientX;
    startY = event.clientY;
    draft.style.display = 'block';
    draft.style.left = `${startX}px`;
    draft.style.top = `${startY}px`;
    draft.style.width = '0px';
    draft.style.height = '0px';
    overlay.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent): void {
    if (!dragging || mode !== 'rect') return;
    event.preventDefault();
    event.stopPropagation();
    const left = Math.min(startX, event.clientX);
    const top = Math.min(startY, event.clientY);
    const width = Math.abs(event.clientX - startX);
    const height = Math.abs(event.clientY - startY);
    draft.style.left = `${left}px`;
    draft.style.top = `${top}px`;
    draft.style.width = `${width}px`;
    draft.style.height = `${height}px`;
  }

  function finishDrag(event: PointerEvent, commit: boolean): void {
    if (!dragging) return;
    dragging = false;
    draft.style.display = 'none';
    try {
      overlay.releasePointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture may already be released.
    }
    if (!commit || mode !== 'rect') return;
    const left = Math.min(startX, event.clientX);
    const top = Math.min(startY, event.clientY);
    const width = Math.abs(event.clientX - startX);
    const height = Math.abs(event.clientY - startY);
    if (width < MIN_RECT_DRAG_PX || height < MIN_RECT_DRAG_PX) return;
    commitRect('rect', left, top, width, height);
  }

  function onPointerUp(event: PointerEvent): void {
    if (!dragging) return;
    event.preventDefault();
    event.stopPropagation();
    finishDrag(event, true);
  }

  function onPointerCancel(event: PointerEvent): void {
    finishDrag(event, false);
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !dragging) return;
    dragging = false;
    draft.style.display = 'none';
    event.preventDefault();
    event.stopPropagation();
  }

  overlay.addEventListener('pointerdown', onPointerDown);
  overlay.addEventListener('pointermove', onPointerMove);
  overlay.addEventListener('pointerup', onPointerUp);
  overlay.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('keydown', onKeyDown, true);

  return {
    setMode(nextMode) {
      mode = nextMode;
      syncPointerEvents();
    },
    setSuspended(nextSuspended) {
      suspended = nextSuspended;
      syncPointerEvents();
    },
    dispose() {
      overlay.removeEventListener('pointerdown', onPointerDown);
      overlay.removeEventListener('pointermove', onPointerMove);
      overlay.removeEventListener('pointerup', onPointerUp);
      overlay.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
    },
  };
}
