import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

const converterPath = path.resolve(__dirname, '../scripts/chrome-export-converter.mjs');

function runFilter() {
  const sourceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-export-head-'));
  fs.writeFileSync(path.join(sourceDir, 'extra.css'), 'body{}');
  const script = `
    import { filterHeadContentForPreview, generateComponent } from ${JSON.stringify(pathToFileURL(converterPath).href)};
    const filtered = filterHeadContentForPreview({
      links: [
        { href: '/output/@nvwa/icon/iconfont.css', rel: 'stylesheet', crossorigin: false },
        { href: 'style.css', rel: 'stylesheet', crossorigin: false },
        { href: 'extra.css', rel: 'stylesheet', crossorigin: false },
        { href: 'https://cdn.example.com/font.css', rel: 'stylesheet', crossorigin: true },
        { href: '/favicon.ico', rel: 'icon', crossorigin: false },
      ],
      scripts: [
        { src: '/output/app.js' },
        { src: 'https://cdn.example.com/app.js' },
        { id: 'inline', content: 'console.log(1)' },
      ],
    }, ${JSON.stringify(sourceDir)});
    const previewCode = generateComponent('demo', 'Demo', '<div />', filtered);
    process.stdout.write(JSON.stringify({
      links: filtered.links.map((link) => link.href),
      scripts: filtered.scripts.map((script) => script.src || script.id),
      hasMissingIconFont: previewCode.includes('/output/@nvwa/icon/iconfont.css'),
      hasBundledStyleLink: previewCode.includes('"href":"style.css"'),
      hasExtraCss: previewCode.includes('extra.css'),
      hasCdnScript: previewCode.includes('https://cdn.example.com/app.js'),
    }));
  `;
  return spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
  });
}

describe('chrome export head resources', () => {
  it('drops site-root stylesheets the preview server cannot serve', () => {
    const result = runFilter();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      links: ['extra.css', 'https://cdn.example.com/font.css'],
      scripts: ['https://cdn.example.com/app.js', 'inline'],
      hasMissingIconFont: false,
      hasBundledStyleLink: false,
      hasExtraCss: true,
      hasCdnScript: true,
    });
  });
});
