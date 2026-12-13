import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const appRoot = path.resolve(__dirname, '../../..');

function read(relativePath: string): string {
  return fs.readFileSync(path.join(appRoot, relativePath), 'utf8');
}

describe('host annotation execution status', () => {
  it('clears spinning markers after a host AI run finishes', () => {
    const lifecycle = read('vendor/axhub-commentary/src/core/editor/lifecycle.ts');
    const persistence = read('vendor/axhub-commentary/src/core/editor/persistence.ts');
    const bundle = read('vendor/axhub-commentary/dist/index.mjs');

    expect(lifecycle).toContain('function settleHostExternalEditing(');
    expect(lifecycle).toContain("settleHostExternalEditing(editingRun, 'completed')");
    expect(lifecycle).toContain("settleHostExternalEditing(editingRun, 'error')");
    expect(lifecycle).toContain('clearExternalEditingStateByElementKey?.(target.elementKey)');
    expect(persistence).toContain('function isUntrackedEditingState(');
    expect(persistence).toContain('if (!commentState || isUntrackedEditingState(commentState)) return null;');
    expect(bundle).toContain('function settleHostExternalEditing(editingRun, terminalState)');
    expect(bundle).toContain('settleHostExternalEditing(editingRun, "completed")');
    expect(bundle).toContain('function isUntrackedEditingState(commentState)');
  });
});
