---
"apostrophe": patch
---

Security: with `prettyUrls: true` on `@apostrophecms/file`, the pretty file URL route fetched local uploads from the site itself, resolving the upload's relative URL against `req.baseUrl`. When no `baseUrl` and no locale hostname are configured, `req.baseUrl` falls back to the request's `Host` header, so an unauthenticated request could make the server fetch from a server and path of the requester's choosing and return the response. The route now reads local uploads directly through uploadfs and no longer makes a request whose destination is derived from the incoming request. Sites that configure `baseUrl` (as recommended for production) or locale hostnames, or that do not enable `prettyUrls` for files, were not affected (CWE-918, GHSA-mc5w-wm6j-r8cx).

Thanks to [Rex Liu](https://github.com/rexpository), [EZO Labs Security](https://github.com/superbot-helper), and [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
