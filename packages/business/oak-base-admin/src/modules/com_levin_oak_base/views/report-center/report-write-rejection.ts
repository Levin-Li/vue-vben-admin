/** 仅识别报表写入接口明确拒绝的响应。网络错误与状态矛盾时不能推断写入失败。 */
export function isReportWriteRejected(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  type ResponseBody = { httpStatusCode?: unknown; msg?: unknown };
  const value = error as ResponseBody & { status?: unknown; response?: { status?: unknown; data?: ResponseBody } };
  const body = value.response?.data ?? value;
  const transport = value.response?.status ?? value.status;
  return (transport === undefined || transport === 400) && body.httpStatusCode === 400
    && body.msg === '报表配置无效或无权操作，请检查配置';
}
