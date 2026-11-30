---
"apostrophe": patch
---

Security: when the editing interface refreshed the current page, it inserted whatever the request returned as HTML, even if a redirect led it to an uploaded text file or to another site. A user able to create redirects (e.g. an editor, with `@apostrophecms/redirect`) and upload files could use this to run script in the browser of another user editing that page. The refresh now only uses an HTML response from the site itself. `apos.http` responses requested with `fullResponse: true` now also include the final `url` (CWE-79, GHSA-g37m-hv47-m6w8).

Thanks to [garnetarc](https://github.com/garnetarc) for reporting the vulnerability.
