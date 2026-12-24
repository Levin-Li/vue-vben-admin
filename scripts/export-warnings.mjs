const fatalCodes = new Set([
  'AMBIGUOUS_EXTERNAL_NAMESPACES',
  'DUPLICATE_EXPORT',
  'MISSING_EXPORT',
  'NAMESPACE_CONFLICT',
  'SHIMMED_EXPORT',
]);

// 插件转发的诊断可能只保留原始消息。
export function checkExportWarning(warning, forward) {
  if (
    fatalCodes.has(warning.code) ||
    /conflicting namespaces|duplicate exports?\b|multiple exports with the same name|\b(?:re-)?exports?\b.*\b(?:will be |is )ignored\b/i.test(
      warning.message,
    )
  ) {
    throw new Error(
      `公共导出检查失败 [${warning.code ?? 'Rollup'}] ${warning.message}`,
    );
  }
  forward(warning);
}
