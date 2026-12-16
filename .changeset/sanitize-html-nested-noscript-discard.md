---
"sanitize-html": patch
---

Security: the fix for GHSA-x3q4-9hxx-gx8m kept discarding `<noscript>` content up to the end tag a browser would honor only when the `<noscript>` itself started the discard. A `<noscript>` opened inside another discarded `nonTextTags` element, such as `<option>`, did not, so when an ancestor's end tag closed the outer element early, the rest of the noscript's content was emitted as markup although a browser with scripting enabled keeps it as inert text. Such a `<noscript>` now extends the discard the same way. `disallowedTagsMode: 'recursiveEscape'` had the same gap: when an ancestor's end tag closed an escaped `<noscript>` early, the escaping ended there and the rest of its content was emitted as markup. That content is now escaped as text, up to the end tag a browser would honor. Only tags, attributes and URL schemes the allowlist permits were emitted; this matters where an application relies on `nonTextTags` discarding, or `recursiveEscape` escaping, that content (CWE-79, GHSA-8mgp-5mfc-m69w).

Thanks to [EZO Labs Security](https://github.com/superbot-helper) for reporting the vulnerability.
