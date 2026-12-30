---
"@apostrophecms/redirect": patch
---

A wildcard redirect to the root of the site, such as `/old/*` redirecting to `/*`, now always stays on the site. Previously a request with an extra slash or backslash, such as `/old//example.com`, was redirected to another site.
