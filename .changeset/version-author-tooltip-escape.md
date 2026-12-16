---
"apostrophe": patch
---

Security: the tooltip of a document version's author, and the tooltip listing the other authors of a change in See Changes, inserted the authors' display names as HTML. Where users can change their own display name (the `displayName` subform of `@apostrophecms/settings`, not enabled by default), a user could run script in the browser of another user viewing the document's versions. Display names are now escaped in these tooltips (CWE-79, GHSA-xgc7-74v8-2jf2).

Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
