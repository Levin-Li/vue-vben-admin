const parse = require('postcss-value-parser');

// Run after Tailwind, including generated utilities. Leave media queries,
// quoted text, URLs, root font sizing and original line widths unchanged.
module.exports = () => ({
  postcssPlugin: 'admin-design-rem',
  OnceExit(root) {
    // A drawing surface can own a local coordinate system shared with SVG and pointer events.
    const preserved = new Set();
    let keep = false;
    root.each((node) => {
      if (node.type === 'comment' && node.text === '! design-rem: off')
        keep = true;
      if (node.type === 'comment' && node.text === '! design-rem: on')
        keep = false;
      if (keep) preserved.add(node);
    });
    root.walkDecls((decl) => {
      if (preserved.size) {
        let owner = decl;
        while (owner.parent && owner.parent !== root) owner = owner.parent;
        if (preserved.has(owner)) return;
      }
      if (!decl.value.includes('px') || decl.prop === '--font-size-base')
        return;
      if (
        decl.prop === 'font-size' &&
        /(^|,|\s)(html|:root)\b/.test(decl.parent.selector || '')
      )
        return;
      // Border and stroke thickness is independent of the root font size.
      // Keep radius, spacing and outline-offset on the regular design scale.
      if (
        /^(?:border(?:-(?:top|bottom|left|right|(?:block|inline)(?:-start|-end)?))?(?:-width)?|outline(?:-width)?|stroke-width|column-rule(?:-width)?|text-decoration-thickness|(?:-webkit-)?text-stroke(?:-width)?|--(?:[\w-]+-)?(?:line|border|stroke|outline)-width)$/i.test(
          decl.prop,
        )
      )
        return;
      const shadow = /^(?:box-shadow|--tw-shadow(?:-colored)?)$/.test(
        decl.prop,
      );
      const value = parse(decl.value);
      value.walk((node, _index, nodes) => {
        // A zero-offset, zero-blur spread draws a ring. Other shadows still scale.
        if (
          shadow &&
          nodes === value.nodes &&
          node.type === 'word' &&
          /(?:^|[\s,])0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+$/.test(
            decl.value.slice(0, node.sourceIndex),
          )
        )
          return;
        if (node.type === 'function' && node.value.toLowerCase() === 'url')
          return false;
        if (node.type !== 'word') return;
        const match = /^([+-]?(?:\d+\.?\d*|\.\d+))px$/.exec(node.value);
        if (!match) return;
        const length = Number(match[1]);
        if (Math.abs(length) > 1) {
          node.value = length / 16 + 'rem';
        }
      });
      decl.value = value.toString();
    });
  },
});
module.exports.postcss = true;
