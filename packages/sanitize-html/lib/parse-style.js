// Parses a CSS rule such as "p {color: red}" and returns its syntax tree.
//
// Bundlers replace this file with parse-style.browser.js, see the "browser"
// field of package.json.

const { parse } = require('postcss');

module.exports = css => parse(css, { map: false });
