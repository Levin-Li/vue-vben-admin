import regular from '@yudaocode/univer-pdf-fonts/fonts/NotoSansSC-Regular.ttf?url';
import bold from '@yudaocode/univer-pdf-fonts/fonts/NotoSansSC-Bold.ttf?url';

// 主线程与 Worker 共用同一份构建资源，避免字库复制和相对路径偏移。
export function fonts() {
  return {regular:new URL(regular,document.baseURI).href, bold:new URL(bold,document.baseURI).href};
}
