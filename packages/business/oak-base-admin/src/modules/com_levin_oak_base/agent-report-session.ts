import type { ReportPageDesign } from './api/report-definition-management-service';

interface Editor {
  current: () =>
    | {
        id: string;
        version: number;
        lock: number;
        revision: string;
        selectedComponentId?: string;
        design: ReportPageDesign;
        editable: boolean;
      }
    | undefined;
  replace: (design: ReportPageDesign) => void;
}

// 设计会话只存在当前页面内存中，卸载时只注销自身，避免旧页清除新页。
const editors = new Set<Editor>();
export function bindReportEditor(editor: Editor) {
  editors.add(editor);
  return () => {
    editors.delete(editor);
  };
}

// 以完整快照核对未保存的人工编辑，版本相同也不能覆盖本地变化。
export function openReportSession(id: string, version: number, lock: number) {
  for (const editor of editors) {
    const initial = editor.current();
    if (!initial || initial.id !== id) continue;
    const snapshot = JSON.stringify(initial.design);
    const { revision, selectedComponentId } = initial;
    function check() {
      const now = editor.current();
      if (
        !editors.has(editor) ||
        !now?.editable ||
        now.revision !== revision ||
        now.selectedComponentId !== selectedComponentId ||
        now.id !== id ||
        now.version !== version ||
        now.lock !== lock ||
        JSON.stringify(now.design) !== snapshot
      )
        throw new Error(
          '当前设计正在编辑、占用失效或内容已变更，请结束局部编辑并重新读取',
        );
    }
    check();
    return {
      selectedComponentId,
      design: JSON.parse(snapshot) as ReportPageDesign,
      check,
      apply(next: ReportPageDesign) {
        check();
        editor.replace(structuredClone(next));
      },
    };
  }
}
