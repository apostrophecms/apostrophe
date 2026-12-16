# Changelog

## 1.2.1 (2026-12-16)

### Fixes

- Several large libraries are now loaded when first used rather than when their module loads: `googleapis` in `@apostrophecms/form-submission-google` (about 64MB of heap), `jsdom` in the attachment module (16MB), the xlsx library in `@apostrophecms/import-export-xlsx` (12MB) and the database drivers in the db module (9MB). Tasks that never use them, such as the asset build, no longer pay for them, so the asset build needs less memory.

## 1.2.0 (2026-09-30)

### Changes

- Diagnostics are structured events rather than raw `console` calls; task listings and reports still print as program output.
- Updated README links that pointed at the standalone repositories of modules since migrated into this monorepo. They now point at the corresponding extension page on apostrophecms.com.

## 1.1.0 (2026-07-10)

### Changes

- Replaced the off-registry SheetJS `xlsx` tarball dependency with the registry-published `@e965/xlsx` mirror, which exposes the same SheetJS Community Edition API. The module now installs entirely from the npm registry, avoiding install failures on networks restricted to the registry and the npm v12 restriction on non-registry (remote tarball) sources.

## 1.0.0 (2024-05-15)

### Adds

- Initial release.
