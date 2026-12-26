// Make existing pixel font sizes adjustable without scaling the viewport or icons.
// Leave the root font relative to the user's preferred browser size.
module.exports = {
  plugins: [{
    postcssPlugin: 'hh-readable-type',
    Once(root) {
      root.walkDecls(/^font(-size)?$/, d => {
        if (d.value.includes('px')) {
          d.value = d.value.replace(/(\d*\.?\d+)px\b/, 'calc($1 * var(--hh-type-unit, 1px))');
        }
      });
    },
  }],
};
