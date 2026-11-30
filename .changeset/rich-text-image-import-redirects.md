---
"apostrophe": patch
---

Security: rich text HTML import (`import.html` on a rich text widget) checked `imageImportAllowedHostnames` only for each image's initial URL and then let the request follow redirects to any host, and it fetched the images before checking that the request was allowed to upload them, so a logged out visitor could trigger these requests through the widget validation route. Every redirect is now checked against the allowlist, and no image is fetched unless the request has permission to upload attachments. Only sites that configure a nonempty `imageImportAllowedHostnames` list were affected, reaching a host outside the list required a listed host that redirects to it, and the response body was not returned to a logged out visitor (CWE-918, CWE-862, GHSA-vq82-pjqv-jgjm).

Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
