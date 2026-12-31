import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { test } = process.env.VITEST
  ? await import('vitest')
  : await import('node:test');
import { pageDocuments, verifyPageDocumentArchive } from './page-documents.mjs';

test('页面和按钮必须精确绑定，发布包必须保留指定文件的完整字节', () => {
  const dir = mkdtempSync(join(tmpdir(), 'page-docs-'));
  try {
    const root = join(dir, 'package');
    const page = join(root, 'src/modules/demo/views/orders');
    const folder = 'docs/pages/demo/orders';
    mkdirSync(page, { recursive: true });
    mkdirSync(join(root, folder), { recursive: true });
    const component = join(page, 'index.vue');
    const button = `const downloadPageDocument = createPageDocumentDownloader(import.meta.glob<string>('../../../../../${folder}/*.md'))
    <button @click="downloadPageDocument('对接.md')">下载</button>`;
    writeFileSync(component, button);
    writeFileSync(join(root, folder, '说明.md'), '另一份');
    assert.throws(() => pageDocuments(root), /缺失/);
    const file = folder + '/对接.md';
    writeFileSync(join(root, file), '说明与签名');
    assert.deepEqual(pageDocuments(root), [file]);
    writeFileSync(component, button.replace('demo/orders', 'demo/other'));
    assert.throws(() => pageDocuments(root), /目录不匹配/);
    writeFileSync(component, button.replace("'对接.md'", 'record.name'));
    assert.throws(() => pageDocuments(root), /指定文档文件名/);
    writeFileSync(component, button.replace('对接.md', '../对接.md'));
    assert.throws(() => pageDocuments(root), /非法/);
    writeFileSync(component, button);
    const archive = join(dir, 'out.tgz');
    execFileSync('tar', ['-czf', archive, '-C', dir, 'package/docs']);
    const entries = execFileSync('tar', ['-tzf', archive], {
      encoding: 'utf8',
    });
    verifyPageDocumentArchive(root, archive, entries);
    assert.throws(() => verifyPageDocumentArchive(root, archive, ''), /缺少/);
    writeFileSync(join(root, file), '新版本');
    assert.throws(
      () => verifyPageDocumentArchive(root, archive, entries),
      /不一致/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
