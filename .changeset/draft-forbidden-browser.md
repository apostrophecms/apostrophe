---
"apostrophe": patch
---

A logged-out visitor opening a page with `?aposMode=draft` in the browser now gets a plain "Forbidden" 403 response instead of a raw JSON body. API and external front requests still get the JSON answer.
