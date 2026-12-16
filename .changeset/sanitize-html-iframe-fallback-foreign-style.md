---
"sanitize-html": patch
---

Security: since 2.18.0 the fallback markup of a discarded `<iframe>` is re-sanitized by a nested call, and that call did not know whether the iframe was inside `svg` or `math`. Allowed `<style>` content in that fallback therefore skipped the escaping of `<` added for GHSA-6wrv-5cp6-h3c5, and once the discarded elements were removed a browser could read that content as markup, including tags and attributes the configuration does not allow. The nested call now inherits the enclosing svg/math context. Only configurations that allow `style` together with `svg` or `math` were affected (CWE-79, GHSA-6378-xpwf-68gg).

Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
