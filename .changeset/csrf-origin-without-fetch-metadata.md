---
"apostrophe": patch
---

Security: the CSRF protection added for same-site, cross-origin requests relied on the `Sec-Fetch-Site` header, which browsers only send to secure origins. On sites served over plain HTTP, a page on a sibling subdomain could still submit unsafe requests with the logged-in user's cookies. When `Sec-Fetch-Site` is absent, Apostrophe now compares the `Origin` header, if any, with the hostname of the request and of `baseUrl`, and rejects other origins unless they are listed in `csrf.allowedOrigins`. Requests without an `Origin` header, such as those from non-browser clients, are unaffected. Sites served over HTTPS were already protected in current browsers (CWE-352, GHSA-r93h-8x4r-hmqw).

Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
