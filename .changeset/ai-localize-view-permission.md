---
"apostrophe": patch
---

Security: the tools of an AI localization pass read the whole document, including fields hidden from the editor who started the localization by `viewPermission`. Their values were sent to the site's AI provider, and the agent could carry them into content the editor can see, for instance by copying a widget of a hidden area into a visible one. The tools now read the source and target copies as that editor may view them, the same way REST API responses do; saves still keep the stored values of hidden fields. Only sites that use `viewPermission` and have AI localization enabled are affected, and only editors who can edit the document could take advantage of it (CWE-200, CWE-863, GHSA-mvx8-jpmc-r523).

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
