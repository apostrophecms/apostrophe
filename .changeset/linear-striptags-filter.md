---
"apostrophe": patch
---

Security: the `striptags` Nunjucks filter used a regular expression that took quadratic time on input containing many unclosed `<` characters, so a project template that pipes visitor-supplied text through `| striptags` could be made to block the Node.js event loop. No core template uses this filter. The filter now runs in linear time and strips tags exactly as before (CWE-1333, GHSA-cxp8-r8mc-6crq).

Thanks to [Nishadhul Hasan](https://github.com/nishadhulhasan) for reporting the vulnerability.
