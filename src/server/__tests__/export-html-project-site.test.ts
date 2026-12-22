import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../onDemandBuild.ts', () => ({
  buildOnDemand: vi.fn(async (_projectRoot: string, sourceFile: string) => ({
    jsCode: `var UserComponent = function Page(){ return ${JSON.stringify(path.basename(path.dirname(sourceFile)))}; var media="/media/logo.svg"; };`,
    cssText: 'body{margin:0;background:url(/media/logo.svg)}',
    metadata: { usesAnnotationRuntime: false },
  })),
}));

import { buildExportHtmlProjectSiteFiles } from '../exportHtmlArchive.ts';

function createTempProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axhub-export-project-site-'));
  const mediaDir = path.join(root, 'src', 'resources', 'assets');
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.writeFileSync(path.join(mediaDir, 'logo.svg'), '<svg />');

  const homeDir = path.join(root, 'src', 'prototypes', 'home');
  const settingsDir = path.join(root, 'src', 'prototypes', 'settings');
  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(settingsDir, { recursive: true });
  fs.writeFileSync(path.join(homeDir, 'index.tsx'), 'export default function Home(){ return null; }');
  fs.writeFileSync(path.join(settingsDir, 'index.tsx'), 'export default function Settings(){ return null; }');

  // Vendor React UMD files expected by the offline exporter.
  for (const packageName of ['react', 'react-dom']) {
    const umdDir = path.join(root, 'node_modules', packageName, 'umd');
    fs.mkdirSync(umdDir, { recursive: true });
    fs.writeFileSync(
      path.join(umdDir, packageName === 'react' ? 'react.production.min.js' : 'react-dom.production.min.js'),
      `/* ${packageName} */`,
    );
  }

  return root;
}

describe('buildExportHtmlProjectSiteFiles', () => {
  const tempRoots: string[] = [];

  afterEach(() => {
    for (const root of tempRoots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('builds a multi-page site with a shelled preferred page at the root and shared media', async () => {
    const projectRoot = createTempProject();
    tempRoots.push(projectRoot);

    const files = await buildExportHtmlProjectSiteFiles({
      projectRoot,
      projectName: 'Demo Project',
      preferredPageId: 'settings',
      mediaRoot: path.join(projectRoot, 'src', 'resources', 'assets'),
      pages: [
        {
          id: 'home',
          slug: 'home',
          title: '首页',
          sourceFile: path.join(projectRoot, 'src', 'prototypes', 'home', 'index.tsx'),
          entryName: 'home',
          group: 'prototypes',
        },
        {
          id: 'settings',
          slug: 'settings',
          title: '设置',
          sourceFile: path.join(projectRoot, 'src', 'prototypes', 'settings', 'index.tsx'),
          entryName: 'settings',
          group: 'prototypes',
        },
      ],
    });

    const paths = files.map((file) => file.path).sort();
    expect(paths).toEqual(expect.arrayContaining([
      'index.html',
      'index.js',
      'pages.html',
      'home/index.html',
      'home/index.js',
      'settings/index.html',
      'settings/index.js',
      'media/logo.svg',
    ]));
    expect(paths.filter((filePath) => filePath === 'media/logo.svg')).toHaveLength(1);
    expect(paths.some((filePath) => filePath.startsWith('home/media/'))).toBe(false);
    expect(paths.some((filePath) => filePath.startsWith('settings/media/'))).toBe(false);

    const rootHtml = files.find((file) => file.path === 'index.html')?.body.toString('utf8') || '';
    expect(rootHtml).toContain('<title>设置</title>');
    expect(rootHtml).toContain('window.__AXHUB_MAKE_PAGE_ID__="settings"');
    expect(rootHtml).toContain('"./index.html"');
    expect(rootHtml).toContain('"./home/index.html"');
    expect(rootHtml).not.toContain('本站包含 2 个原型页面');

    const pagesHtml = files.find((file) => file.path === 'pages.html')?.body.toString('utf8') || '';
    expect(pagesHtml).toContain('Demo Project');
    expect(pagesHtml).toContain('本站包含 2 个原型页面');
    expect(pagesHtml).toContain('href="./settings/index.html"');
    expect(pagesHtml).toContain('href="./home/index.html"');
    expect(pagesHtml.indexOf('href="./settings/index.html"')).toBeLessThan(pagesHtml.indexOf('href="./home/index.html"'));
    expect(pagesHtml).toContain('data-preferred="true"');

    const homeHtml = files.find((file) => file.path === 'home/index.html')?.body.toString('utf8') || '';
    expect(homeHtml).toContain('window.__AXHUB_MAKE_PAGE_ID__="home"');
    expect(homeHtml).toContain('"../index.html"');
    expect(homeHtml).toContain('"./index.html"');

    const rootJs = files.find((file) => file.path === 'index.js')?.body.toString('utf8') || '';
    expect(rootJs).toContain('./media/');
    const homeJs = files.find((file) => file.path === 'home/index.js')?.body.toString('utf8') || '';
    expect(homeJs).toContain('../media/');
  });
});
