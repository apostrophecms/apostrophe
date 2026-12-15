import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import apostropheIntegration from '../index.js';

const ORIGIN_CHECK = '@apostrophecms/apostrophe-astro/lib/aposOriginCheckMiddleware.js';

// Runs the `astro:config:setup` hook with `config`, recording what it does
async function setup(config) {
  const updates = [];
  const middleware = [];
  const integration = apostropheIntegration({
    aposHost: 'http://localhost:3000',
    widgetsMapping: './src/widgets/index.js',
    templatesMapping: './src/templates/index.js'
  });
  await integration.hooks['astro:config:setup']({
    config: {
      root: pathToFileURL(process.cwd() + '/'),
      output: 'server',
      base: '/',
      security: { checkOrigin: true },
      ...config
    },
    injectRoute: () => {},
    addMiddleware: (entry) => middleware.push(entry),
    updateConfig: (update) => updates.push(update),
    injectScript: () => {}
  });
  return {
    checkOrigin: updates.find((update) => update.security)?.security.checkOrigin,
    middleware: middleware.map(({ entrypoint }) => entrypoint)
  };
}

describe('integration: the cross-site form check', function () {
  it('turns Astro\'s check off and runs its own first, on a server build', async function () {
    const { checkOrigin, middleware } = await setup({});
    assert.equal(checkOrigin, false);
    assert.equal(middleware[0], ORIGIN_CHECK);
  });

  it('leaves a site that turned the check off alone', async function () {
    const { checkOrigin, middleware } = await setup({ security: { checkOrigin: false } });
    assert.equal(checkOrigin, undefined);
    assert.ok(!middleware.includes(ORIGIN_CHECK));
  });

  it('leaves a static build alone', async function () {
    const { checkOrigin, middleware } = await setup({ output: 'static' });
    assert.equal(checkOrigin, undefined);
    assert.ok(!middleware.includes(ORIGIN_CHECK));
  });
});
