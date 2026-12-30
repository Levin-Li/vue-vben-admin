// 查询语言只决定名称映射和语法能力，不修改调用方的条件树。
export function sourceName(source, language) {
  if (language === 'sql') return source.table;
  if (!source.entity) throw new Error(`${source.label} 只有数据表，没有实体映射`);
  return source.entity;
}

export function joinKeyword(kind, language) {
  if (language === 'jpql' && !['LEFT JOIN', 'INNER JOIN'].includes(kind)) {
    throw new Error('JPQL 演示仅支持 LEFT / INNER JOIN');
  }
  return kind;
}

export function mappedFields(objects, catalog, language) {
  return objects.flatMap((object) => {
    const source = catalog.find((item) => item.key === object.key);
    return source.fields.map(([column, label, property]) => {
      const name = language === 'jpql' && source.entity ? property || column : column;
      return {
        value: `${object.alias}.${column}`,
        label: `${object.alias}.${name} · ${label}`,
        expression: `${object.alias}.${name}`,
      };
    });
  });
}
