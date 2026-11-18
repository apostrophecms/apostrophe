---
"apostrophe": patch
---

Security: the `json` Nunjucks filter, and the `apos.template.jsonForHtml()` method behind it, escaped only the exact `</script>` spelling, so a script end tag with trailing whitespace such as `</script >` in editor-supplied content could close a `<script>` element in which a project template embedded that data, allowing stored cross-site scripting. No core template embeds data this way. Every `<` is now escaped as `<`, which keeps the JSON valid and neutralizes all script end tags and comment openers. The output is otherwise unchanged and `undefined` still renders as `null` (CWE-79, CWE-116, GHSA-cf4c-75pc-88hx).

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
