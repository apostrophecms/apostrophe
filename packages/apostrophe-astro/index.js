import { vitePluginApostropheGeneratedConfig } from './vite/vite-plugin-apostrophe-generated-config.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  setStaticCacheDir,
  writeConfigCache,
  writeLiteralContent,
  writeAttachments,
  writePostBuildSummary,
  cleanupCache
} from './lib/static.js';

// Parse a comma-separated env var into an array, or return undefined
// when the variable is not present.
function csvEnv(name) {
  if (!(name in process.env)) {
    return undefined;
  }
  const val = process.env[name];
  if (!val) {
    return [];
  }
  return val.split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * @typedef {object} StaticBuildOptions
 * @property {boolean} [attachments=true] - Whether to copy attachments
 *   into the static build output.  Overridden when `APOS_SKIP_ATTACHMENTS`
 *   env var is present (`1` disables, `0` enables).
 * @property {string[]} [attachmentSizes] - Explicit image sizes to
 *   include (e.g. `['max', 'full']`).  Overridden when the
 *   `APOS_ATTACHMENT_SIZES` env var is present (comma-separated,
 *   e.g. `max,full`).
 * @property {string[]} [attachmentSkipSizes=['original']] - Image sizes
 *   to exclude.  Overridden when `APOS_ATTACHMENT_SKIP_SIZES` env var
 *   is present (comma-separated, e.g. `original,max`).
 * @property {'all'|'prettyOnly'} [attachmentFilter='all'] - Controls
 *   which attachment types to include in the build output.
 *   `'all'` (default) writes both regular uploadfs attachments and
 *   pretty URL files.  `'prettyOnly'` skips regular uploadfs
 *   attachments (useful when those are served by a CDN) but still
 *   writes pretty URL files which are always backend-served.
 *   This option has no effect when `attachments` is `false`.
 *   Overridden when `APOS_ATTACHMENT_FILTER` env var is present.
 * @property {'used'|'all'} [attachmentScope='used'] - `'used'` limits
 *   to attachments referenced by built pages; `'all'` includes every
 *   attachment in the database.  Overridden when `APOS_ATTACHMENT_SCOPE`
 *   env var is present.
 */

/**
 * @typedef {object} ApostropheIntegrationOptions
 * @property {string} aposHost - The Apostrophe backend URL
 *   (e.g. `http://localhost:3000`).  Can also be set at build
 *   time via the `APOS_HOST` environment variable.
 * @property {string} widgetsMapping - Import path to the widgets
 *   mapping module (e.g. `'./src/widgets/index.js'`).
 * @property {string} templatesMapping - Import path to the templates
 *   mapping module (e.g. `'./src/templates/index.js'`).
 * @property {((widget: object) => object|void)} [onBeforeWidgetRender] -
 *   Optional callback invoked before each widget is rendered.
 * @property {string[]} [forwardHeaders] - Response headers to forward
 *   from the Apostrophe backend to the client.  Deprecated in favour
 *   of `includeResponseHeaders`.
 * @property {boolean} [viewTransitionWorkaround] - Enable the Astro
 *   view-transition workaround.
 * @property {string[]} [includeResponseHeaders] - Response headers to
 *   include when proxying Apostrophe responses.  Takes precedence
 *   over `forwardHeaders`.
 * @property {string[]} [excludeRequestHeaders] - Request headers to
 *   strip before forwarding to the Apostrophe backend.
 * @property {string[]} [proxyRoutes] - Additional route patterns to
 *   proxy to the Apostrophe backend in SSR mode.
 * @property {string} [aposPrefix] - URL path prefix matching the
 *   Apostrophe backend `prefix` option (e.g. `'/my-repo'`).
 *   Auto-inferred from Astro's `base` config when omitted.
 *   Can also be set at build time via the `APOS_PREFIX`
 *   environment variable.
 * @property {StaticBuildOptions} [staticBuild] - Options controlling
 *   static build behaviour (attachments, sizes, scope).
 */

/**
 * Apostrophe integration for Astro.
 *
 * @param {ApostropheIntegrationOptions} options
 * @returns {import('astro').AstroIntegration}
 */
export default function apostropheIntegration(options) {
  let isStaticBuild = false;
  // Resolved once and reused by the `astro:build:done` hook (which
  // cannot access the Vite virtual module).
  let resolvedAposHost;
  let resolvedAposPrefix;
  let resolvedStaticBuild;
  return {
    name: 'apostrophe-integration',
    hooks: {
      "astro:config:setup": async ({ config, injectRoute, addMiddleware, updateConfig, injectScript }) => {
        isStaticBuild = config.output === 'static';
        if (!options.widgetsMapping || !options.templatesMapping) {
          throw new Error('Missing required options')
        }

        // Resolve aposHost and aposPrefix once.  Environment variables
        // take precedence over integration options.  The resolved
        // values are emitted into the virtual config module so that
        // helpers and library code never need to re-check process.env.
        resolvedAposHost = process.env.APOS_HOST || options.aposHost;
        const aposPrefix = process.env.APOS_PREFIX
          || options.aposPrefix
          || config.base?.replace(/\/+$/, '')
          || '';
        resolvedAposPrefix = aposPrefix;

        // Resolve static build configuration.
        // Environment variables take precedence over integration
        // options so that CI/deployment pipelines can override
        // without changing code.
        const userStatic = options.staticBuild || {};
        const staticBuild = {
          attachments: process.env.APOS_SKIP_ATTACHMENTS
            ? process.env.APOS_SKIP_ATTACHMENTS !== '1'
            : (userStatic.attachments ?? true),
          attachmentFilter: process.env.APOS_ATTACHMENT_FILTER
            ? process.env.APOS_ATTACHMENT_FILTER
            : (userStatic.attachmentFilter || 'all'),
          attachmentSizes: csvEnv('APOS_ATTACHMENT_SIZES')
            ?? userStatic.attachmentSizes,
          attachmentSkipSizes: csvEnv('APOS_ATTACHMENT_SKIP_SIZES')
            ?? userStatic.attachmentSkipSizes
            ?? [ 'original' ],
          attachmentScope: process.env.APOS_ATTACHMENT_SCOPE
            ? process.env.APOS_ATTACHMENT_SCOPE
            : (userStatic.attachmentScope || 'used')
        };

        // config.root is a URL in Astro 5+ — convert to a file-system path.
        const projectRoot = config.root instanceof URL
          ? fileURLToPath(config.root)
          : config.root;

        // Persist static build config so `lib/static.js` can read
        // it without depending on the Vite virtual module (which
        // is unavailable at config load time).
        if (isStaticBuild) {
          resolvedStaticBuild = staticBuild;
          setStaticCacheDir(path.join(
            projectRoot,
            'node_modules',
            '.apostrophe-astro-static'
          ));
          await writeConfigCache(staticBuild);
          // Set a process-level flag so aposRequest can reliably detect
          // the static build context across all Vite environments and
          // module instances, avoiding Astro.request.headers access
          // during prerendering which triggers a warning in Astro v6.
          process.env.APOS_ASTRO_STATIC_BUILD = '1';
        }

        // Build the integration config object that will be serialised
        // into node_modules/.apostrophe-astro-config/config.js.
        // forwardHeaders is normalised into includeResponseHeaders so
        // the generated file has a single canonical field.
        const integrationConfig = {
          aposHost: resolvedAposHost,
          aposPrefix,
          includeResponseHeaders:
            options.includeResponseHeaders || options.forwardHeaders || null,
          excludeRequestHeaders: options.excludeRequestHeaders || null,
          viewTransitionWorkaround: options.viewTransitionWorkaround || false,
          staticBuild: isStaticBuild ? staticBuild : null
        };

        const generatedDir = path.join(
          projectRoot,
          'node_modules',
          '.apostrophe-astro-config'
        );

        updateConfig({
          vite: {
            plugins: [
              vitePluginApostropheGeneratedConfig(
                options,
                integrationConfig,
                projectRoot
              )
            ],
            define: {
              'process.env.APOS_ASTRO_STATIC_BUILD': JSON.stringify(isStaticBuild ? '1' : '')
            },
            resolve: {
              alias: {
                'apostrophe-astro-config/config': path.join(generatedDir, 'config.js'),
                'apostrophe-astro-config/doctypes': path.join(generatedDir, 'doctypes.js')
              }
            },
            // Ensure this package is always processed by Vite (not externalized)
            // so that the generated-config aliases are applied. In Astro v6 the
            // `vite.ssr` option only covers the SSR environment; the prerender
            // environment used for static builds needs the same treatment via
            // `vite.environments.prerender`. We set both for forward-compat.
            ssr: {
              noExternal: [ '@apostrophecms/apostrophe-astro' ]
            },
            environments: {
              prerender: {
                resolve: {
                  noExternal: [ '@apostrophecms/apostrophe-astro' ]
                },
                define: {
                  'process.env.APOS_ASTRO_STATIC_BUILD': JSON.stringify(isStaticBuild ? '1' : '')
                }
              }
            }
          }
        });
        // Astro's cross-site form check (`security.checkOrigin`) refuses the
        // form posts outside tools send to Apostrophe's OAuth endpoints (an
        // AI client connecting to the MCP server), and can't leave out one
        // route. So it's turned off, and the same check runs as middleware,
        // first, as Astro's does, leaving out those endpoints only. A site
        // that turned the check off keeps it off. Static builds proxy
        // nothing, so they're left alone.
        if (!isStaticBuild && (config.security?.checkOrigin !== false)) {
          updateConfig({
            security: {
              checkOrigin: false
            }
          });
          addMiddleware({
            order: 'pre',
            entrypoint: '@apostrophecms/apostrophe-astro/lib/aposOriginCheckMiddleware.js'
          });
        }
        // `Astro.locals.aposFetch`, scoped to the current request. Needed in
        // both modes: prerendered pages get the unscoped `aposFetch`.
        addMiddleware({
          order: 'pre',
          entrypoint: '@apostrophecms/apostrophe-astro/lib/aposFetchMiddleware.js'
        });
        // Proxy routes are only needed for SSR — in static mode all data
        // is fetched at build time via getStaticPaths / aposPageFetch.
        if (isStaticBuild) {
          return;
        }
        // Runtime literal-content routing: a per-request middleware sends
        // module-declared literal URLs (robots.txt, sitemap.xml, …) to the raw
        // proxy instead of the page renderer. Additive to `proxyRoutes` below.
        addMiddleware({
          order: 'pre',
          entrypoint: '@apostrophecms/apostrophe-astro/lib/aposLiteralContentMiddleware.js'
        });
        const inject = [
          '/apos-frontend/[...slug]',
          '/api/v1/[...slug]',
          '/[locale]/api/v1/[...slug]',
          '/login',
          '/[locale]/login',
          '/uploads/[...slug]',
          ...(options.proxyRoutes || [])
        ];
        for (const pattern of inject) {
          injectRoute({
            pattern,
            entrypoint: '@apostrophecms/apostrophe-astro/endpoints/aposProxy.js'
          });
        }
        // Different pattern from the rest
        injectRoute({
          pattern: '/[locale]/api/v1/@apostrophecms/area/render-widget',
          entrypoint: '@apostrophecms/apostrophe-astro/endpoints/renderWidget.astro'
        });
        injectRoute({
          pattern: '/api/v1/@apostrophecms/area/render-widget',
          entrypoint: '@apostrophecms/apostrophe-astro/endpoints/renderWidget.astro'
        });
      },
      // Type `Astro.locals.aposFetch`, provided by aposFetchMiddleware.js
      "astro:config:done": ({ injectTypes }) => {
        injectTypes({
          filename: 'locals.d.ts',
          content: [
            'declare namespace App {',
            '  interface Locals {',
            '    aposFetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;',
            '  }',
            '}',
            ''
          ].join('\n')
        });
      },
      // Write literal content entries (CSS, robots.txt, etc.) and
      // attachment files to the build output directory.
      "astro:build:done": async ({ dir, logger }) => {
        if (!isStaticBuild) {
          return;
        }
        const aposHost = resolvedAposHost;
        const aposExternalFrontKey = process.env.APOS_EXTERNAL_FRONT_KEY;
        if (!aposHost || !aposExternalFrontKey) {
          return;
        }
        try {
          const literal = await writeLiteralContent({
            aposHost,
            aposExternalFrontKey,
            aposPrefix: resolvedAposPrefix,
            outDir: dir.pathname,
            logger
          });
          const filter = resolvedStaticBuild?.attachmentFilter || 'all';
          const attachments = await writeAttachments({
            aposHost,
            aposPrefix: resolvedAposPrefix,
            outDir: dir.pathname,
            logger,
            attachmentFilter: filter
          });
          writePostBuildSummary({ literal, attachments, logger });
        } finally {
          await cleanupCache();
        }
      }
    }
  };
};
