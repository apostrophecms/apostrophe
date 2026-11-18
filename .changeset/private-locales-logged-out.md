---
"apostrophe": patch
---

Security: locales configured with `private: true` were hidden from logged out visitors only when selected by URL. A logged out visitor could still read published documents in a private locale through the REST APIs by giving a document `_id` (or `_ids`) with that locale's suffix, could be redirected to a document's URL in a private locale through the `:_id/locale/:toLocale` route and the locale switching route, and could list private locales through `GET /api/v1/@apostrophecms/i18n/locales`. These now treat private locales as unknown for logged out visitors, and an `aposLocale` query parameter naming a private locale now falls back to the default locale for them instead of causing a server error. Only sites with private locales were affected, and reading document content this way required a `publicApiProjection` on the type (CWE-639, CWE-200, GHSA-xwxc-8rv8-frrj).

Thanks to [Rex Liu](https://github.com/rexpository) and [iski01](https://github.com/iski01) for reporting the vulnerability.
