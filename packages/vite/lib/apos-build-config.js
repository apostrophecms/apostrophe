// The Vite config of the `apos` (admin UI) build, made from plain data only.
//
// The `apos` build is not customizable (see the README): no module or project
// configuration is merged into it. That is what lets the production build run
// in a child process (see `apos-build-child.js`), which receives this plain
// data instead of a config full of plugin objects, and builds the same config
// as the parent would.
const viteBaseConfig = require('./vite-base-config');
const viteAposConfig = require('./vite-apos-config');
const vitePostcssConfig = require('./vite-postcss-config');

// The PostCSS plugins of the `apos` build
function getAposPostcssPlugins() {
  return [ require('autoprefixer')() ];
}

// `params` is what `getAposBuildParams` returns: `base` is the plain data
// `vite-base-config.js` takes, `sourceRoot` and `input` what
// `vite-apos-config.js` takes. Returns the final inline config for
// `vite.build`, apart from the logger.
async function getAposBuildConfig({
  base, sourceRoot, input
}) {
  const vite = await import('vite');
  const aposConfig = vite.mergeConfig(
    await viteAposConfig({
      sourceRoot,
      input
    }),
    await vitePostcssConfig({ plugins: getAposPostcssPlugins() })
  );
  const config = vite.mergeConfig(viteBaseConfig(base), aposConfig, true);
  config.configFile = false;
  config.envFile = false;
  return config;
}

module.exports = {
  getAposPostcssPlugins,
  getAposBuildConfig
};
