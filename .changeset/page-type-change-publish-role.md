---
"apostrophe": patch
---

Security: a user can no longer change the type of a page to a type they are allowed to publish when they are not allowed to publish the page as its current type. Previously a user who could edit a page draft, but not publish it because its type has a stricter `publishRole`, could switch the draft to a compatible page type they are allowed to publish and then publish it, bypassing the original type's publication requirement. This applies to the page REST `PUT` and `PATCH` routes (including imports, which use them) and to localizing a page over an existing page of another type. Only sites with page types that set a stricter `publishRole` than other page types were exposed. Users who can publish neither type, such as contributors, can still change a page's type (CWE-863, GHSA-j233-vh8c-gvw2).

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
