---
"apostrophe": patch
---

Security: the login route is exempt from CSRF protection, so a page on another site could submit a login form with the attacker's own credentials and `session: true`, replacing a visitor's session with one logged into the attacker's account and capturing whatever the visitor then entered there (login CSRF). Session logins are now refused when the browser reports, via the `Sec-Fetch-Site` header, that they come from another origin, other than an origin listed in the `allowedOrigins` subproperty of the `@apostrophecms/express` module's `csrf` option. Bearer token logins, which do not create a session, first-visit logins without the CSRF cookie, non-browser clients and external front ends such as `@apostrophecms/apostrophe-astro`, which proxy same-origin requests, are unaffected. The attacker needed an account on the site (CWE-352, GHSA-wfvq-8qrq-c9qx).

Thanks to [Santh](https://github.com/santhreal) for reporting the vulnerability.
