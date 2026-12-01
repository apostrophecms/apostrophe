---
"@apostrophecms/apostrophe-astro": patch
---

Security: when the Apostrophe server cannot be reached, proxied routes such as `/api/v1/...`, `/login` and literal content like `robots.txt` now answer a plain "Server error" instead of the underlying error message, which could reveal the backend's internal address. The details are still logged on the server.
