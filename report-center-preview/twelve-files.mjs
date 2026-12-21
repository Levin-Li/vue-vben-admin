// 在浏览器内调用产品的工作簿、排版和 PDF 生成器。仅对隔离验收的授权核对表执行。
export async function files({ root, reportId }) {
  const d = await window.svc.getDraft(reportId);
  const version = window.version(d);
  const report = await window.view.page(version);
  const component = report.components.find((c) => c.id === 'detail');
  const data = await window.view.query(version, 'detail', {});
  if (
    !component ||
    component.outputRestricted ||
    data.hasMore ||
    JSON.stringify(component.outputFieldIds) !==
      JSON.stringify(data.outputFieldIds)
  )
    throw Error('列或权限发生变化');
  const { buildExcelXlsx } = await import(
    root +
      '/../../../../admin-framework/src/framework-commons/shared/crud-file-export.ts'
  );
  const base = root + '/views/report-view/printing/';
  const [{ defaults }, { prepare }, { paginate }, { createPdf }] =
    await Promise.all(
      ['print-types', 'print-data', 'print-layout', 'print-pdf'].map(
        (f) => import(base + f + '.ts'),
      ),
    );
  const fields = component.columns.map((label, i) => ({
    key: String(i),
    label,
    type: 'text',
  }));
  const bytes = buildExcelXlsx({
    fields,
    worksheetName: component.title,
    records: data.rows,
    getFieldHeader: (f) => f.label,
    getFieldWidth: () => 22,
    formatCellValue: (f, r) => String(r[Number(f.key)] ?? ''),
  });
  const template = defaults();
  const options = {
    mode: 'DATA',
    breakBefore: false,
    columns: component.outputFieldIds.map((id) => ({
      id,
      repeat: false,
      width: 118,
      blocked: false,
    })),
  };
  const values = {
    title: d.name,
    org: '测试组织',
    user: '验收',
    filters: '',
    time: '2026-12-21',
  };
  const parts = prepare({
    template,
    values,
    parts: [
      {
        component,
        params: {},
        current: true,
        options,
        file: {
          ...data,
          columns: component.columns,
          formats: component.formats ?? [],
          title: component.title,
        },
      },
    ],
  });
  const pages = paginate(parts, template, values);
  const pdf = await createPdf(
    pages,
    template,
    () => {},
    () => true,
  );
  const encode = (b) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(',')[1]);
      r.onerror = reject;
      r.readAsDataURL(b);
    });
  return {
    xlsx: await encode(new Blob([bytes])),
    pdf: await encode(pdf),
    rows: data.rows,
    pages: pages.length,
    version: version.expectedDefinitionVersion,
  };
}
