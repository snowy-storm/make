import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  assignImportPoolItem,
  deleteImportPoolItem,
  getImportPoolRoot,
  ingestChromeExportToImportPool,
  listActiveImportPoolItems,
  listPendingImportPoolItems,
  renameImportPoolItem,
} from '../importPool.ts';

function makeTempHome(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'axhub-import-pool-'));
}

function writeSourcePrototype(root: string, name: string): string {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.tsx'), `export default function ${name}() { return null; }\n`, 'utf8');
  return dir;
}

describe('import pool transit station', () => {
  const homes: string[] = [];

  afterEach(() => {
    for (const home of homes.splice(0)) {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('ingests uniquely, renames, assigns with cleanup, and deletes', () => {
    const homeDir = makeTempHome();
    homes.push(homeDir);
    const sourceRoot = path.join(homeDir, 'source');
    const targetRoot = path.join(homeDir, 'target-project');
    fs.mkdirSync(path.join(targetRoot, 'src', 'prototypes'), { recursive: true });

    const sourceA = writeSourcePrototype(sourceRoot, 'PageA');
    const first = ingestChromeExportToImportPool({
      homeDir,
      pageName: 'PageA',
      displayName: '页面 A',
      sourceDir: sourceA,
    });
    expect(first.status).toBe('kept');
    expect(listPendingImportPoolItems(homeDir)).toHaveLength(0);
    expect(listActiveImportPoolItems(homeDir)).toHaveLength(1);
    const originalFile = path.join(getImportPoolRoot(homeDir), 'src', 'prototypes', first.outputRelativeDir, 'index.tsx');
    fs.writeFileSync(originalFile, 'original-page\n', 'utf8');

    const sourceB = writeSourcePrototype(sourceRoot, 'PageA-copy');
    const second = ingestChromeExportToImportPool({
      homeDir,
      pageName: 'PageA',
      sourceDir: sourceB,
      preferredRelativeDir: 'PageA',
    });
    expect(second.outputRelativeDir).not.toBe(first.outputRelativeDir);
    expect(fs.readFileSync(originalFile, 'utf8')).toBe('original-page\n');

    const renamed = renameImportPoolItem({
      homeDir,
      importId: first.importId,
      displayName: '登录页',
    });
    expect(renamed.displayName).toBe('登录页');
    expect(renamed.outputRelativeDir).toBe('登录页');
    expect(fs.existsSync(path.join(getImportPoolRoot(homeDir), 'src', 'prototypes', '登录页'))).toBe(true);

    const kept = assignImportPoolItem({
      homeDir,
      importId: first.importId,
      targetProjectRoot: '',
      targetProjectId: 'axhub-import-pool',
      keepInPool: true,
      displayName: '登录页-暂存',
    });
    expect(kept.status).toBe('kept');
    expect(kept.displayName).toBe('登录页-暂存');
    expect(listPendingImportPoolItems(homeDir).some((item) => item.importId === first.importId)).toBe(false);
    expect(listActiveImportPoolItems(homeDir).some((item) => item.importId === first.importId)).toBe(true);

    const occupiedDir = path.join(targetRoot, 'src', 'prototypes', kept.displayName || kept.pageName);
    fs.mkdirSync(occupiedDir, { recursive: true });
    fs.writeFileSync(path.join(occupiedDir, 'index.tsx'), 'keep-existing\n', 'utf8');

    const assigned = assignImportPoolItem({
      homeDir,
      importId: first.importId,
      targetProjectRoot: targetRoot,
      targetProjectId: 'target-1',
    });
    expect(assigned.status).toBe('assigned');
    expect(assigned.assignedProjectId).toBe('target-1');
    expect(assigned.outputRelativeDir).not.toBe(kept.displayName);
    expect(fs.readFileSync(path.join(occupiedDir, 'index.tsx'), 'utf8')).toBe('keep-existing\n');
    expect(fs.existsSync(path.join(targetRoot, 'src', 'prototypes', assigned.outputRelativeDir))).toBe(true);
    expect(fs.existsSync(path.join(getImportPoolRoot(homeDir), 'src', 'prototypes', '登录页'))).toBe(false);
    expect(fs.existsSync(path.join(getImportPoolRoot(homeDir), 'src', 'prototypes', '登录页-暂存'))).toBe(false);

    const deleted = deleteImportPoolItem({
      homeDir,
      importId: second.importId,
    });
    expect(deleted.importId).toBe(second.importId);
    expect(listActiveImportPoolItems(homeDir).some((item) => item.importId === second.importId)).toBe(false);
  });

  it('moves a prototype that exists on disk but is missing from the index', () => {
    const homeDir = makeTempHome();
    homes.push(homeDir);
    const poolRoot = getImportPoolRoot(homeDir);
    const targetRoot = path.join(homeDir, 'target-project');
    fs.mkdirSync(path.join(targetRoot, 'src', 'prototypes'), { recursive: true });
    const pageDir = path.join(poolRoot, 'src', 'prototypes', '组织结构管理');
    fs.mkdirSync(pageDir, { recursive: true });
    fs.writeFileSync(path.join(pageDir, 'index.tsx'), 'export default function Page() { return null; }\n', 'utf8');

    const assigned = assignImportPoolItem({
      homeDir,
      outputRelativeDir: '组织结构管理',
      targetProjectRoot: targetRoot,
      targetProjectId: 'target-1',
      displayName: '组织结构管理',
    });

    expect(assigned.status).toBe('assigned');
    expect(assigned.assignedProjectId).toBe('target-1');
    expect(fs.existsSync(path.join(targetRoot, 'src', 'prototypes', assigned.outputRelativeDir, 'index.tsx'))).toBe(true);
    expect(fs.existsSync(pageDir)).toBe(false);
    expect(listActiveImportPoolItems(homeDir).some((item) => item.importId === assigned.importId)).toBe(false);
  });
});
