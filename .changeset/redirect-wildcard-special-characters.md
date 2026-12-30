---
"@apostrophecms/redirect": patch
---

Wildcard redirects that reuse the rest of the old URL no longer lose escaped `?`, `#` and `%` characters. For example, with `/old/*` redirecting to `/new/*`, `/old/faq%3F` now goes to `/new/faq%3F` rather than `/new/faq?`. Sequences such as `$$` and `$&` in the old URL are also kept as they are. Thanks to [Vinay Joshi](https://github.com/wenayy) for the fix.
