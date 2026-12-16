---
"@apostrophecms/redirect": patch
---

Security: creating and publishing redirects now requires the `admin` role by default. A redirect can send any URL on the site elsewhere, which is admin-level power. Editors could abuse it, for example by redirecting the login page to an external site with "Forward query string" enabled, which forwarded password reset links and their reset token when `passwordReset` was enabled, or by redirecting a page an admin was editing so that the editing UI inserted unexpected content. Sites that want editors to manage redirects can set the `editRole` and `publishRole` options of `@apostrophecms/redirect` back to `editor` (CWE-269, GHSA-75jm-f628-p542).

Thanks to [Grape Albacore](https://github.com/grapealbacore) and [garnetarc](https://github.com/garnetarc) for reporting the vulnerability.
