# Changelog

## 1.5.2 (2026-12-16)

### Fixes

- Fixed an intermittent hang in the sitemap test suite when testing with PostgreSQL.

## 1.5.1 (2026-09-30)

### Fixes

- Per-locale sitemap generation (`perLocale: true`) now uses the scheme (`http`/`https`) of the site's configured `baseUrl` for locales with their own hostname (`separateHost: true` / a `hostname` locale option), instead of always defaulting to `http`. Previously, `<loc>` and `xhtml:link hreflang` URLs for such locales could be emitted as `http://` even when the site and that host are served exclusively over HTTPS.

## 1.5.0 (2026-07-10)

### Adds

- The generated `sitemap.xml` (or per-locale sitemaps) is now declared as a _literal content_ route, so external front-end integrations (such as the Astro integration) serve it correctly in SSR mode automatically, with no per-route configuration. Requires a compatible version of Apostrophe core.

## 1.4.0 (2026-04-15)

### Adds

- Added x-default hreflang tag to sitemap entries for improved international SEO targeting

## 1.3.0 (2026-03-19)

### Adds

- Adds support for static URLs and static build. Refactoring performed to use core internal URL enumeration. Piece filters and pagination URLs will be included in sitemap now.

## 1.2.0 (2025-08-05)

### Adds

- Factors out a `getReq(locale)` method to allow extension of that logic, no behavior change
- Adds tests for the `perLocale` option

### Changes

- Updates the README to include the `perLocale` option

### Fixes

## 1.1.1 (2025-07-09)

### Fixes

- Sitemaps per locale are generated correctly. Thanks to [Eduardo Correal](https://github.com/ecb34) for this change.

### Changes

- Bumps `eslint-config-apostrophe` to `5`, fixes errors, removes unused dependencies.

## 1.1.0 (2024-12-18)

- Adds support for multiple locales (localization).

## 1.0.3 (2024-08-08)

- Edits README and package description. No code changes.
- Fix module configuration example in README.

## 1.0.2 - 2022-12-21

- Fixes the `package.json` file to point to the correct URLs for the homepage and repository. No functional changes.

## 1.0.1 - 2021-12-08

- Replaces the symlink in the tests with the `testModule` option.

## 1.0.0

- Initial release for Apostrophe 3.x.
