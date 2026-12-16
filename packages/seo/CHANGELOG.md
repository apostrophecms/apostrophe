# Changelog

## 1.8.0 (2026-12-16)

### Adds

- Adds the Content Management Assistant, `@apostrophecms/assistant`: an AI chat panel in the admin UI where editors ask and the model reads and edits the site's content for them, every change saved as a draft, marked as made by AI and revertable. Off until enabled by adding `enabled: true` to the module's configuration, outside of `options`, as in `'@apostrophecms/assistant': { enabled: true }`; until then it is not loaded and adds nothing to the admin UI build.

### Security

- The Google Tag Manager container ID and Google Analytics tracking ID fields of the global document (`seoGoogleTagManager` and `seoGoogleTrackingId`, present only when enabled with the `seoGoogleTagManager` or `seoGoogleAnalytics` options) can now only be seen and changed by admins. These IDs choose which remote script runs on every page of the site, including the login page, which is admin-level power. A contributor could previously set them on the global draft and have that script run in the browser of an editor previewing the draft, and an editor could point them at an analytics property of their own, which then received the full address of the login page, including password reset links when `passwordReset` is enabled. Users who are not admins can still edit the other SEO fields, and the tracking code still runs for every visitor (CWE-863, CWE-598, GHSA-5rvg-vmhc-3w9w, GHSA-w5g4-jf94-76rw).

  Thanks to [swinshu1](https://github.com/swinshu1) and [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.

## 1.7.1 (2026-10-14)

### Fixes

- `llms.txt` and `robots.txt` no longer answer 200 when they have nothing to serve: a disabled `llms.txt` answers 404, and a failure while generating either file answers 500.

## 1.7.0 (2026-09-30)

### Changes

- Diagnostics are structured events rather than raw `console` calls; task listings and reports still print as program output.
- Corrected typos and grammar in the README documentation.
- Sets code-like or configuration-like fields to be non-translated by automatic-translations

## 1.6.0 (2026-07-10)

### Adds

- The generated `robots.txt` and `llms.txt` files are now declared as _literal content_ routes, so external front-end integrations (such as the Astro integration) serve them correctly in SSR mode automatically, with no per-route configuration. Requires a compatible version of Apostrophe core.

## 1.5.0 (2026-06-10)

### Adds

- 958d162: Removes unimplemented hreflang output; use @apostrophecms/sitemap for hreflang support

### Changes

- 958d162: Removes the `seoSiteCanonicalUrl` field from global settings. The base URL is now derived automatically from `APOS_BASE_URL` or the `baseUrl` option. The value remains available at `req.data.global.seoSiteCanonicalUrl` for backwards compatibility.

### Security

- The Google Analytics tracking ID (`seoGoogleTrackingId`) and Google Tag Manager ID (`seoGoogleTagManager`) global SEO fields were interpolated directly into the bodies of inline `<script>` tags without escaping. Any user permitted to edit the global document, including editors and contributors (if their submission were approved), could set these fields to a value that broke out of the surrounding script and executed arbitrary JavaScript for every visitor on every page (stored XSS). These values are now emitted as escaped `json` nodes, matching the JSON-LD handling, so they can no longer terminate the `<script>` element or escape the string literal they sit in. All projects using `@apostrophecms/seo` with untrusted editors should upgrade promptly to close this vulnerability. Thanks to [H3xV0rT3x](https://github.com/H3xV0rT3x) and [hibrian827](https://github.com/hibrian827) for reporting the issue.

## 1.4.2

### Security

- Fix an XSS vulnerability allowing arbitrary markup to be inserted via the "SEO Title" or "Meta Description" fields provided by the @apostrophecms/seo module. The fix requires upgrading BOTH apostrophe and @apostrophecms/seo. A new mechanism for safely emitting JSON nodes has been introduced to make this type of vulnerability unlikely in the future. Thanks to [K Shanmukha Srinivasulu Royal](https://github.com/Chittu13) for reporting the vulnerability.

## 1.4.1

### Fixes

- Fixes README error in `fieldMappings` option

## 1.4.0

### Adds

- Adds Structured data and the related fields to page and piece types.
- Adds basic organization information to all pages.
- Adds unit tests.

## 1.3.2 (2025-09-03)

### Changes

- README improved

## 1.3.1 (2025-08-06)

### Changes

- Bumps `eslint-config-apostrophe` to `5`, fixes errors, removes unused dependencies.
- Removes circle ci, adds github actions.
- Inject nodes instead of async Nunjucks component to support external frontends.

## 1.3.0 (2024-10-31)

- Adds a selection for adding a `robots.txt` "file" to the site through the global configuration.

## 1.2.3 (2024-09-05)

- Add AI and community-reviewed translation strings.

## 1.2.2 (2024-08-08)

- Corrected inaccurate information about enabling the module for piece types.
  It is enabled by default and can be expressly disabled via `seoFields: false`.
- Edits package description.

## 1.2.1 (2023-11-03)

### Changes

- Removes CircleCI and adds logo. No code changes.

## 1.2.0 (2023-03-29)

### Adds

- Canonical links for pieces, not only for pages from now on.

## 1.1.2 (2023-02-13)

### Changes

- Remove `apostrophe` as a peer dependency.

## 1.1.1 (2021-12-21)

### Adds

- Compatible with the `@apostrophecms/security-headers` module.

## 1.1.0 (2021-10-28)

### Adds

- Adds English (`en`) locale strings for static text.
- Adds Spanish (`es`) localization to static text. Thanks to [Eugenio Gonzalez](https://github.com/egonzalezg9) for the contribution.
- Adds Slovak (`sk`) locale strings for static text. Thanks to [Michael Huna](https://github.com/Miselrkba) for the contribution.

### Fixes

- Fixes the `_seoCanonical` projection option property, previously using Apostrophe 2 syntax.

## 1.0.0 (2021-06-16)

- Initial Apostrophe 3 Release
