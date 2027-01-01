// PGlite 同时分发浏览器和 Node 存储。报表只使用内存数据库。
const browserNodeFS = '\0oak-report:unsupported-nodefs';

export function reportWorker() {
  return {
    format: 'es',
    plugins: () => [{
      name: 'oak-report-browser-storage',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source === './fs/nodefs.js' &&
            importer?.replaceAll('\\', '/').includes('/@electric-sql/pglite/dist/')) {
          return browserNodeFS;
        }
      },
      load(id) {
        if (id === browserNodeFS) {
          return 'export class NodeFS { constructor() { throw new Error("浏览器报表模拟器不支持 NodeFS"); } }';
        }
      },
    }],
  };
}
