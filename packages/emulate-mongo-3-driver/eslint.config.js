const apostrophe = require('eslint-config-apostrophe/strict').default;
const { defineConfig } = require('eslint/config');

module.exports = defineConfig([
  // Kept as published by MongoDB, see legacy/README.md
  { ignores: [ 'legacy/**' ] },
  apostrophe
]);
