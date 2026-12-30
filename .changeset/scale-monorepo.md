---
"@apostrophecms/scale": patch
---

`@apostrophecms/scale` now lives in the ApostropheCMS monorepo. Fixes several bugs: a file the browser can't decode is now reported as an error, or returned as is with `fallback: true`, instead of never settling; `type` now works when it is an object or a function; very long, thin images no longer fail; and object URLs are released after use.
