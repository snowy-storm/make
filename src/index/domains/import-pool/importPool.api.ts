async function readError(response: Response, fallback: string): Promise<string> {
  const payload = await response.json().catch(() => null) as { error?: string } | null;
  return payload?.error || fallback;
}

export async function fetchActiveImportPoolIds(): Promise<string[]> {
  const response = await fetch('/api/import-pool/active');
  if (!response.ok) {
    throw new Error(await readError(response, '读取导入池失败'));
  }
  const payload = await response.json().catch(() => null) as { items?: Array<{ importId?: string }> } | null;
  const items = Array.isArray(payload?.items) ? payload.items : [];
  return items
    .map((item) => (item && typeof item.importId === 'string' ? item.importId : ''))
    .filter(Boolean);
}

export async function moveImportPoolPage(params: {
  outputRelativeDir: string;
  targetProjectId: string;
  displayName?: string;
}): Promise<void> {
  const response = await fetch('/api/import-pool/assign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    throw new Error(await readError(response, '移动到项目失败'));
  }
}

export async function renameImportPoolPage(outputRelativeDir: string, displayName: string): Promise<void> {
  const response = await fetch('/api/import-pool/rename', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ outputRelativeDir, displayName }),
  });
  if (!response.ok) {
    throw new Error(await readError(response, '重命名失败'));
  }
}

export async function deleteImportPoolPage(outputRelativeDir: string): Promise<void> {
  const response = await fetch('/api/import-pool/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ outputRelativeDir }),
  });
  if (!response.ok) {
    throw new Error(await readError(response, '删除失败'));
  }
}
