import { describe, expect, it } from 'vitest';

import { isImportPoolProject, isImportPoolProjectId } from './constants';
import { applyImportPoolSidebarRules, listImportPoolMoveTargets } from './importPoolSidebar';

const projectRules = {
  canDuplicateItem: true,
  canDeleteItem: true,
  showVersionAction: true,
  showPublishAction: true,
};

describe('import pool module', () => {
  it('recognizes the import pool separately from ordinary projects', () => {
    expect(isImportPoolProjectId('axhub-import-pool')).toBe(true);
    expect(isImportPoolProjectId('no1')).toBe(false);
    expect(isImportPoolProject({ id: 'custom', systemKind: 'import-pool' })).toBe(true);
    expect(isImportPoolProject({ id: 'no1' })).toBe(false);
  });

  it('limits sidebar actions to move and delete for pooled pages', () => {
    const pooled = applyImportPoolSidebarRules(true, true, projectRules);
    expect(pooled).toMatchObject({
      canDuplicateItem: false,
      canDeleteItem: true,
      canMoveImportItem: true,
      showVersionAction: false,
      showPublishAction: false,
    });

    const ordinary = applyImportPoolSidebarRules(false, true, projectRules);
    expect(ordinary.canDuplicateItem).toBe(true);
    expect(ordinary.canMoveImportItem).toBe(false);
    expect(ordinary.showPublishAction).toBe(true);
  });

  it('offers only ordinary projects as move targets', () => {
    const targets = listImportPoolMoveTargets([
      { id: 'axhub-import-pool', systemKind: 'import-pool', name: '导入池' },
      { id: 'no1', name: '测试项目1' },
      { id: 'ceshi2', name: 'ceshi2' },
    ], 'axhub-import-pool');
    expect(targets.map((project) => project.id)).toEqual(['no1', 'ceshi2']);
  });
});
