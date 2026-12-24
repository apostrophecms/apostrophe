// Same as parse-style.js, for the browser.
//
// The main entry point of postcss loads "fs", "path", "url" and "source-map-js"
// to deal with files and source maps, which style attributes don't have. Its
// parser needs none of them, so it is used directly here.

const Parser = require('postcss/lib/parser');

module.exports = css => {
  const parser = new Parser({
    css,
    error: message => new Error(message),
    // Only used for the positions in the tree, which nobody reads
    fromOffset: offset => ({
      line: 1,
      col: offset + 1
    })
  });
  parser.parse();
  return parser.root;
};
