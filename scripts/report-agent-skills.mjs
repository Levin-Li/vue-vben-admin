// 在现有覆盖测试完成后运行。只消费固定的清单结构，页面只写入转义后的纯文本。
import { readFileSync, writeFileSync } from 'node:fs';

const [src, dest] = process.argv.slice(2);
if (!src || !dest) throw new Error('请指定测试导出的 JSON 和新 HTML 文件名');
const { rows, pages, unresolved } = JSON.parse(readFileSync(src, 'utf8'));
const business = rows.filter(
  (r) => r.controller && r.layer === 'oak-base-admin',
);
const groups = Object.entries(Object.groupBy(business, (r) => r.title));
const bound = (r) => !!r.direct || r.special.length > 0;
const auto = groups.filter(([, list]) => list.some((r) => r.auto));
const missing = groups.filter(([, list]) => !list.some(bound));
const escape = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
function table(headers, data) {
  return (
    '<table><thead><tr>' +
    headers.map((t) => '<th>' + escape(t) + '</th>').join('') +
    '</tr></thead><tbody>' +
    data
      .map(
        (row) =>
          '<tr>' +
          row.map((t) => '<td>' + escape(t) + '</td>').join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table>'
  );
}
function card(tag, name, count, body) {
  return (
    '<details data-tag="' +
    escape(tag) +
    '"><summary><b>' +
    escape(name) +
    '</b><span>' +
    escape(tag) +
    '</span><small>' +
    escape(count) +
    '</small></summary>' +
    body +
    '</details>'
  );
}
const items = groups.map(([name, list]) => {
  const n = list.filter(bound).length;
  const tag =
    n === 0
      ? '未直接绑定'
      : list.some((r) => r.auto)
        ? '自动识别'
        : list.some((r) => r.special.length)
          ? '含专用引用'
          : '仅原通用';
  return card(
    tag,
    name,
    n + ' / ' + list.length,
    table(
      ['操作', '服务方法', '通用策略', '专用技能引用或拒绝原因'],
      list.map((r) => [
        r.action || '未声明',
        r.owner + '.' + r.method,
        r.direct?.endsWith('.read') ? '查询' : r.direct ? '确认写入' : '—',
        r.special.join('、') || (!r.direct ? r.reason : '—'),
      ]),
    ),
  );
});
const menus = pages.map((p) =>
  card(
    '页面操作',
    p.title || p.resource,
    p.operations.length + ' 项',
    '<p>' +
      escape(p.path) +
      ' · ' +
      escape(p.classification || '独立页面') +
      '</p>' +
      table(
        ['操作', '按钮标识', '同名接口策略', '技能引用'],
        p.operations.map((op) => [
          op.label,
          op.op,
          op.direct || '未确认',
          op.refs.join('、') || '—',
        ]),
      ),
  ),
);
const html = `<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width"><title>AI 助手 · 业务能力清单</title>
<style>*{box-sizing:border-box}body{max-width:1160px;margin:auto;padding:26px 4%;background:#f4f7fa;color:#1b3446;font:15px/1.7 system-ui,sans-serif}h1{font-size:26px;margin:0}p{color:#455c6b}header{position:sticky;top:0;display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:10px 0;background:#f4f7fa}select,input{border:1px solid #c5d2df;padding:8px;font:inherit;border-radius:8px;background:white;max-width:100%}input{flex:1;min-width:150px}details{background:white;margin:.4rem 0;border:1px solid #dce5ed;border-radius:9px;overflow:auto}summary{display:grid;grid-template-columns:auto 1fr 6em 5em;align-items:center;gap:6px;padding:12px;cursor:pointer}summary:before{content:'＋'}details[open] summary:before{content:'−'}span{color:#026e64}details[data-tag=未直接绑定] span{color:#a44316}table{width:100%;min-width:640px;table-layout:fixed;border-collapse:collapse;font-size:13px}td,th{padding:8px;text-align:left;border-top:1px solid #e2ebf1;overflow-wrap:anywhere}th{background:#edf3f7}details p{padding:0 12px}small{color:#496276}</style>
<h1>AI 助手 · 业务能力清单</h1>
<p>按基础业务包候选接口标题归类，${groups.length} 类中 ${groups.length - missing.length} 类有直接绑定，${missing.length} 类未绑定。自动规则命中 ${auto.length} 类、${business.filter((r) => r.auto).length} 个接口。共计 ${business.filter(bound).length} / ${business.length} 个业务方法有绑定或专用引用。</p>
<p>展开查看详情。接口数量包含技能使用的辅助读取，不能等同于可直接执行的操作数。实际执行仍取决于账号和页面权限。页面操作按同一资源及方法精确匹配；无直接绑定仍可能由标准页面技能处理。另有 ${unresolved.length} 项动态导出未解析。</p>
<header><select aria-label="分类"><option>未直接绑定</option><option>自动识别</option><option>含专用引用</option><option>仅原通用</option><option>全部业务</option><option>页面操作</option></select><input aria-label="搜索" placeholder="按业务、操作、接口或技能搜索"><small id="total"></small></header>
${items.join('')}${menus.join('')}
<script>
const select=document.querySelector('select'), input=document.querySelector('input');
function filter(){let n=0;for(const row of document.querySelectorAll('details')){
 const ok=select.value==='全部业务'?row.dataset.tag!=='页面操作':select.value===row.dataset.tag;
 row.hidden=!ok||!row.textContent.toLowerCase().includes(input.value.trim().toLowerCase()); if(!row.hidden)n++;
}document.getElementById('total').textContent=n+' 项'}
document.addEventListener('input',filter);filter();
</script></html>`;
writeFileSync(dest, html, { flag: 'wx' });
