---
"apostrophe": patch
---

Security: the HTML import feature of the rich text widget now checks every redirect against the `imageImportAllowedHostnames` option before following it, so an allowed host can no longer redirect the image fetch to a host that is not allowed. Images are also no longer fetched for a user who may not upload attachments.
