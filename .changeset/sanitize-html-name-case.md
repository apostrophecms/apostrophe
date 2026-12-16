---
"sanitize-html": patch
---

Security: when the `parser` options preserved the case of names (`lowerCaseAttributeNames: false`, which the README recommends for SVG, or `lowerCaseTags: false`), several security checks compared names case-sensitively while browsers fold them to lower case. An attribute spelled `HREF`, `SRC` or `SRCSET` skipped the URL scheme check, an upper-case `src` skipped the `allowedIframeHostnames`/`allowedIframeDomains` and `allowedScriptHostnames`/`allowedScriptDomains` checks, `STYLE` and `CLASS` skipped `allowedStyles` and `allowedClasses` filtering, an `<SVG>` element did not trigger the escaping of `<` in style content added for GHSA-6wrv-5cp6-h3c5, and upper-case `nonTextTags` elements kept their content. These checks now compare lowercased names, while the output keeps the original spelling so SVG's camelCase names still work. The default parser options lowercase names and were not affected. With case preserved, an attribute also had to be admitted by `allowedAttributes` (an upper-case entry, a `*` glob, or `allowedAttributes: false`); the element checks also needed `lowerCaseTags: false` and the element admitted by `allowedTags` (an upper-case entry or `allowedTags: false`), except for the `nonTextTags` discard (CWE-178, CWE-79, GHSA-4m5f-qw5x-r9c8).

Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
