import {reportHint} from '../report-errors';
import { readId, type ReportReader } from '../report-runtime';
import { checkBatch } from '../use-report-export-job';
import type {
  PrintSource,
  DataFile,
  SourceData,
  PrintOptions,
} from './print-types';

const invalid = () => new Error('数据范围、字段或版本已变化，请重新打开报表');
export function printRead(
  reader: ReportReader,
  version: string,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  let cells = 0,
    chars = 0,
    rows = 0;
  function active() {
    if (signal.aborted) throw Error('打印已取消');
  }
  async function read(source: PrintSource, index: number, size: number, transferId:string, currentOnly:boolean, verifyOnly=false) {
    active();
    const requestId = readId();
    const abort = () => void reader.cancel(requestId).catch(() => {});
    signal.addEventListener('abort', abort, { once: true });
    try {
      const response = await reader.read(
        {
          componentId: source.component.id,
          parameters: source.params,
          selection: source.selection,
          exporting: true, transferId, currentOnly, verifyOnly,
          pageIndex: index,
          pageSize: size,
          requestId,
        },
        signal,
      ).catch(error=>{throw Error(reportHint(error)??'打印数据不可用，请核对筛选条件和权限');});
      active();
      const { component: c } = source;
      const file = response.file;
      if (
        !file ||
        response.pageIndex !== index ||
        response.pageSize !== size ||
        !response.scopeKey
      )
        throw invalid();
      if (source.result?.pivot) {
        if (
          (!verifyOnly && !file.pivot) ||
          file.snapshotId !== version ||
          JSON.stringify(file.outputFieldIds) !==
            JSON.stringify(c.outputFieldIds) ||
          JSON.stringify(file.columns) !== JSON.stringify(c.columns)
        )
          throw invalid();
      } else checkBatch(response, c, version);
      return { file, total: response.total, key: response.scopeKey };
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }
  async function collect(
    source: PrintSource,
    options: PrintOptions,
    current: boolean,
  ): Promise<SourceData> {
    const c = source.component;
    const stub: DataFile = {
      columns: [],
      title: c.title,
      formats: [],
      hasMore: false,
      rows: [],
    };
    if (c.type === 'DECORATION')
      return { ...source, options, current, file: stub };
    if (!source.result || c.outputRestricted)
      throw Error('请先完成筛选并加载 ' + c.title);
    const pivot = source.result.pivot;
    const size =
      current && !pivot ? (source.result.stats?.pageSize ?? 100) : 500;
    const start = current && !pivot ? (source.result.stats?.pageIndex ?? 1) : 1;
    progress('读取 ' + c.title);
    const transferId=readId();
    const first = await read(source, start, size,transferId,current);
    const { file, total, key } = first;
    const all: unknown[][] = [];
    const computedCells: Record<string,string>[] = [];
    function append(part: DataFile, page: number) {
      if (
        !pivot &&
        part.rows.length !==
          Math.min(size, Math.max(0, total - (page - 1) * size))
      )
        throw invalid();
      rows += part.rows.length;
      cells += part.rows.length * part.columns.length;
      chars += JSON.stringify(part).length;
      if (rows > 100000 || cells > 600000 || chars > 12000000)
        throw Error('超过打印容量，请减少组件、列数或筛选范围');
      if(!!file.cells!==!!part.cells||part.cells&&part.cells.length!==part.rows.length)throw invalid();
      if(part.cells)computedCells.push(...part.cells);
      all.push(...part.rows);
    }
    append(file, start);
    if (!current && !pivot)
      for (let index = 2; all.length < total; index++) {
        progress('读取 ' + c.title + ' · ' + all.length + ' / ' + total);
        const batch = await read(source, index, size,transferId,current);
        if (batch.key !== key || batch.total !== total) throw invalid();
        append(batch.file, index);
      }
    return {
      ...source,
      result: undefined,
      options,
      current,transferId,
      key,
      total,
      file: { ...file, rows: all, cells: file.cells?computedCells:undefined },
    };
  }
  async function confirm(data: SourceData) {
    if(!data.transferId)throw invalid();
    const fresh = await read({ ...data, result: data.file }, 1, 1,data.transferId,data.current,true);
    if (
      fresh.total !== data.total ||
      fresh.key !== data.key ||
      (data.file.pivot && fresh.file.pivot &&
        JSON.stringify(fresh.file.pivot) !== JSON.stringify(data.file.pivot))
    )
      throw invalid();
  }
  return { collect, confirm };
}
