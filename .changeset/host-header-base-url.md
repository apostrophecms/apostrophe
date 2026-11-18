---
"apostrophe": patch
---

Security: when no `baseUrl` and no locale hostname are configured, `req.baseUrl` falls back to the request's host, and that fallback accepted a `Host` header containing a path or query string. The pretty file URL proxy (`prettyUrls: true` on `@apostrophecms/file`) resolves its self-request against `req.baseUrl`, so such a header could steer that request to an arbitrary path on another server and return the response. The fallback now only accepts a host name or IP literal with an optional port, and otherwise leaves the base URL empty. Sites that configure `baseUrl` (as recommended for production) or locale hostnames, or that do not enable `prettyUrls` for files, were not affected (CWE-918, GHSA-mc5w-wm6j-r8cx).

Thanks to [Rex Liu](https://github.com/rexpository) and [EZO Labs Security](https://github.com/superbot-helper) for reporting the vulnerability.
