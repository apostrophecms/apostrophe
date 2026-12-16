---
"apostrophe": patch
---

Security: the widget validation and rendering routes of `@apostrophecms/area`, which exist for the editing UI, were available to logged out visitors. Sanitizing a rich text widget's `import.html` downloads its images before checking upload permission, so on sites that configure a nonempty `imageImportAllowedHostnames` list, a logged out visitor could make the server download any number of files from the listed hosts. The response was not returned to the visitor. These routes now require a user who can view drafts (CWE-862, GHSA-vq82-pjqv-jgjm).

Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
