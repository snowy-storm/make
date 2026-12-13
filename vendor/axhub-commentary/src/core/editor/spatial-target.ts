import type { ElementLocator } from '../../web-editor-types';

export const SPATIAL_ANCHOR_ATTR = 'data-axhub-spatial-anchor';
export const SPATIAL_KIND_ATTR = 'data-axhub-spatial-kind';
export const SPATIAL_HOST_ID = 'axhub-spatial-anchor-host';
export const SPATIAL_ELEMENT_KEY_PREFIX = 'spatial:';
export const POINT_ANCHOR_SIZE = 12;
export const MIN_RECT_DRAG_PX = 8;

export type SpatialTargetKind = 'point' | 'rect';

export interface SpatialTarget {
  kind: SpatialTargetKind;
  /** 0-1 of the preview document scroll size. */
  x: number;
  y: number;
  width: number;
  height: number;
  documentWidth: number;
  documentHeight: number;
}

export interface SpatialViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function documentSize(): { width: number; height: number } {
  const root = document.documentElement;
  return {
    width: Math.max(root?.scrollWidth || 0, window.innerWidth || 0, 1),
    height: Math.max(root?.scrollHeight || 0, window.innerHeight || 0, 1),
  };
}

export function isSpatialElementKey(elementKey: string | null | undefined): boolean {
  return String(elementKey ?? '').startsWith(SPATIAL_ELEMENT_KEY_PREFIX);
}

export function spatialElementKey(anchorId: string): string {
  return `${SPATIAL_ELEMENT_KEY_PREFIX}${anchorId}`;
}

export function spatialAnchorIdFromElementKey(elementKey: string | null | undefined): string {
  const key = String(elementKey ?? '');
  if (!key.startsWith(SPATIAL_ELEMENT_KEY_PREFIX)) return '';
  return key.slice(SPATIAL_ELEMENT_KEY_PREFIX.length);
}

export function isSpatialAnchorElement(element: Element | null | undefined): element is HTMLElement {
  return element instanceof HTMLElement && Boolean(element.getAttribute(SPATIAL_ANCHOR_ATTR));
}

export function readSpatialAnchorId(element: Element | null | undefined): string {
  if (!(element instanceof HTMLElement)) return '';
  return String(element.getAttribute(SPATIAL_ANCHOR_ATTR) ?? '').trim();
}

export function readSpatialAnchorKind(element: Element | null | undefined): SpatialTargetKind {
  if (!(element instanceof HTMLElement)) return 'point';
  return element.getAttribute(SPATIAL_KIND_ATTR) === 'rect' ? 'rect' : 'point';
}

export function createSpatialLocator(anchorId: string): ElementLocator {
  const id = String(anchorId ?? '').trim();
  return {
    selectors: id ? [`[${SPATIAL_ANCHOR_ATTR}="${id}"]`] : ['html'],
    fingerprint: `spatial:${id || 'page'}`,
    path: [],
  };
}

export function isSpatialTarget(value: unknown): value is SpatialTarget {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<SpatialTarget>;
  return (record.kind === 'point' || record.kind === 'rect')
    && Number.isFinite(Number(record.x))
    && Number.isFinite(Number(record.y));
}

export function normalizeSpatialTarget(value: unknown): SpatialTarget | null {
  if (!isSpatialTarget(value)) return null;
  const kind = value.kind;
  const size = documentSize();
  return {
    kind,
    x: clamp01(Number(value.x)),
    y: clamp01(Number(value.y)),
    width: kind === 'rect' ? clamp01(Number(value.width) || 0) : 0,
    height: kind === 'rect' ? clamp01(Number(value.height) || 0) : 0,
    documentWidth: Number.isFinite(Number(value.documentWidth)) && Number(value.documentWidth) > 0
      ? Number(value.documentWidth)
      : size.width,
    documentHeight: Number.isFinite(Number(value.documentHeight)) && Number(value.documentHeight) > 0
      ? Number(value.documentHeight)
      : size.height,
  };
}

export function readSpatialTargetFromAnchor(element: Element | null | undefined): SpatialTarget | null {
  if (!isSpatialAnchorElement(element)) return null;
  const rect = element.getBoundingClientRect();
  return measureSpatialTarget(readSpatialAnchorKind(element), {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  });
}

export function hydrateSpatialTarget(meta: {
  elementKey: string;
  spatialTarget?: SpatialTarget | null;
}): void {
  if (meta.spatialTarget) return;
  const anchorId = spatialAnchorIdFromElementKey(meta.elementKey);
  if (!anchorId || typeof document === 'undefined') return;
  const escapedId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(anchorId)
    : anchorId.replace(/["\\]/g, '\\$&');
  const anchor = document.querySelector(`[${SPATIAL_ANCHOR_ATTR}="${escapedId}"]`);
  const target = readSpatialTargetFromAnchor(anchor);
  if (target) meta.spatialTarget = target;
}

export function measureSpatialTarget(
  kind: SpatialTargetKind,
  clientRect: SpatialViewportRect,
): SpatialTarget {
  const size = documentSize();
  const scrollX = window.scrollX || 0;
  const scrollY = window.scrollY || 0;
  if (kind === 'point') {
    const centerX = clientRect.left + clientRect.width / 2;
    const centerY = clientRect.top + clientRect.height / 2;
    return {
      kind,
      x: clamp01((centerX + scrollX) / size.width),
      y: clamp01((centerY + scrollY) / size.height),
      width: 0,
      height: 0,
      documentWidth: size.width,
      documentHeight: size.height,
    };
  }
  const left = clientRect.left + scrollX;
  const top = clientRect.top + scrollY;
  return {
    kind,
    x: clamp01(left / size.width),
    y: clamp01(top / size.height),
    width: clamp01(Math.max(clientRect.width, 0) / size.width),
    height: clamp01(Math.max(clientRect.height, 0) / size.height),
    documentWidth: size.width,
    documentHeight: size.height,
  };
}

export function spatialTargetViewportRect(target: SpatialTarget): SpatialViewportRect {
  const size = documentSize();
  const scrollX = window.scrollX || 0;
  const scrollY = window.scrollY || 0;
  if (target.kind === 'point') {
    return {
      left: target.x * size.width - scrollX,
      top: target.y * size.height - scrollY,
      width: 1,
      height: 1,
    };
  }
  return {
    left: target.x * size.width - scrollX,
    top: target.y * size.height - scrollY,
    width: Math.max(MIN_RECT_DRAG_PX, target.width * size.width),
    height: Math.max(MIN_RECT_DRAG_PX, target.height * size.height),
  };
}

export function spatialTargetPixelSize(target: SpatialTarget): { width: number; height: number } {
  return {
    width: Math.max(0, Math.round(target.width * (target.documentWidth || 0))),
    height: Math.max(0, Math.round(target.height * (target.documentHeight || 0))),
  };
}

function spatialHost(): HTMLElement {
  const existing = document.getElementById(SPATIAL_HOST_ID);
  if (existing instanceof HTMLElement) return existing;
  const host = document.createElement('div');
  host.id = SPATIAL_HOST_ID;
  host.setAttribute('data-axhub-spatial-host', 'true');
  host.style.position = 'absolute';
  host.style.left = '0';
  host.style.top = '0';
  host.style.width = '0';
  host.style.height = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '1';
  document.body.append(host);
  return host;
}

export function ensureSpatialAnchor(anchorId: string, target: SpatialTarget): HTMLElement {
  const id = String(anchorId ?? '').trim();
  const host = spatialHost();
  const existing = host.querySelector(`[${SPATIAL_ANCHOR_ATTR}="${CSS.escape(id)}"]`);
  const anchor = existing instanceof HTMLElement ? existing : document.createElement('div');
  if (!(existing instanceof HTMLElement)) {
    anchor.setAttribute(SPATIAL_ANCHOR_ATTR, id);
    host.append(anchor);
  }
  const size = documentSize();
  const scrollX = window.scrollX || 0;
  const scrollY = window.scrollY || 0;
  anchor.setAttribute(SPATIAL_KIND_ATTR, target.kind);
  anchor.setAttribute('aria-hidden', 'true');
  anchor.style.position = 'absolute';
  anchor.style.pointerEvents = 'none';
  anchor.style.margin = '0';
  anchor.style.padding = '0';
  anchor.style.border = '0';
  anchor.style.background = 'transparent';
  if (target.kind === 'point') {
    const left = target.x * size.width - POINT_ANCHOR_SIZE / 2;
    const top = target.y * size.height - POINT_ANCHOR_SIZE / 2;
    anchor.style.left = `${left}px`;
    anchor.style.top = `${top}px`;
    anchor.style.width = `${POINT_ANCHOR_SIZE}px`;
    anchor.style.height = `${POINT_ANCHOR_SIZE}px`;
  } else {
    anchor.style.left = `${target.x * size.width}px`;
    anchor.style.top = `${target.y * size.height}px`;
    anchor.style.width = `${Math.max(MIN_RECT_DRAG_PX, target.width * size.width)}px`;
    anchor.style.height = `${Math.max(MIN_RECT_DRAG_PX, target.height * size.height)}px`;
  }
  void scrollX;
  void scrollY;
  return anchor;
}

export function removeSpatialAnchor(anchorId: string): void {
  const id = String(anchorId ?? '').trim();
  if (!id) return;
  const host = document.getElementById(SPATIAL_HOST_ID);
  host?.querySelector(`[${SPATIAL_ANCHOR_ATTR}="${CSS.escape(id)}"]`)?.remove();
}

export function removeSpatialAnchorByElementKey(elementKey: string): void {
  removeSpatialAnchor(spatialAnchorIdFromElementKey(elementKey));
}

export function createSpatialAnchorId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  return `spatial-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
