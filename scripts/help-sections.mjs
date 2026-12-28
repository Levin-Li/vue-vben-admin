// 位置相对于链接重写后的发布文本。保留原换行，避免中文、CRLF 或重复标题定位错段。
export function indexSections(markdown) {
  const sections = [];
  let fence;
  for (const match of markdown.matchAll(/^.*$/gm)) {
    const line = match[0];
    if (fence) {
      if (fence.test(line)) fence = undefined;
      continue;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      fence = new RegExp(
        '^ {0,3}' + marker[0] + '{' + marker.length + ',}\\s*$',
      );
      continue;
    }
    const title = /^ {0,3}#{1,6}[ \t]+(.+)/
      .exec(line)?.[1]
      ?.replace(/\s+#+\s*$/, '')
      .trim();
    if (title)
      sections.push({ title: title.slice(0, 128), start: match.index });
  }
  if (!sections.length || markdown.slice(0, sections[0].start).trim())
    sections.unshift({ title: '导语', start: 0 });
  else sections[0].start = 0;
  return sections.map((s, i) => {
    const end = sections[i + 1]?.start ?? markdown.length;
    const keywords = new Set();
    for (const m of markdown
      .slice(s.start, end)
      .matchAll(/「([^」\r\n]{2,24})」|【([^】\r\n]{2,24})】/g)) {
      keywords.add(m[1] ?? m[2]);
      if (keywords.size === 12) break;
    }
    return { ...s, end, keywords: [...keywords] };
  });
}
